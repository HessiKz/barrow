package smsir

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const defaultBaseURL = "https://api.sms.ir/v1"

// ErrSandbox means the configured key/template is sms.ir's test environment,
// which acknowledges sends but never delivers a real message.
var ErrSandbox = errors.New("sms.ir sandbox key does not deliver messages")

// ErrLineInactive is sms.ir status 123: the sender line is not activated.
var ErrLineInactive = errors.New("sms.ir line needs activation")

// ErrBlacklist means the destination is on the promotional SMS block list.
var ErrBlacklist = errors.New("sms.ir blacklist")

// DeliveryError is a telecom delivery outcome that is not "reached the handset".
type DeliveryError struct {
	State int
}

func (e *DeliveryError) Error() string {
	if e == nil {
		return "sms.ir delivery"
	}
	return fmt.Sprintf("sms.ir delivery %d", e.State)
}

func UserMessage(err error) string {
	if err == nil {
		return ""
	}
	if errors.Is(err, ErrSandbox) {
		return "کلید sms.ir از نوع تست است و پیامک واقعی ارسال نمی‌شود. از پنل یک کلید عملیاتی بسازید."
	}
	if errors.Is(err, ErrLineInactive) {
		return "خط پیامک در پنل sms.ir فعال نیست. خط را فعال کنید یا قالب ارسال سریع بسازید."
	}
	if errors.Is(err, ErrBlacklist) {
		return "این شماره دریافت پیامک تبلیغاتی را بسته است. برای کد ورود باید قالب خدماتی (ارسال سریع) بسازید."
	}
	var de *DeliveryError
	if errors.As(err, &de) {
		return "مخابرات پیامک را به گوشی نرساند. خطهای فعلی تبلیغاتی‌اند؛ در پنل sms.ir یک قالب ارسال سریع بسازید تا کد خدماتی برود."
	}
	return "ارسال پیامک ناموفق بود. بعداً دوباره تلاش کنید."
}

var titleParamRE = regexp.MustCompile(`#([A-Za-z][A-Za-z0-9_]*)#`)

// Template is a sms.ir verify/bulk template.
type Template struct {
	ID     int      `json:"id"`
	Title  string   `json:"title"`
	Type   int      `json:"type"`
	Status int      `json:"status"`
	Params []string `json:"-"`
}

// Client talks to sms.ir v2 (x-api-key).
type Client struct {
	APIKey     string
	BaseURL    string
	TemplateID int
	ParamName  string
	LineNumber int64
	HTTP       *http.Client
}

func Configured() bool {
	return strings.TrimSpace(os.Getenv("SMS_IR_API_KEY")) != ""
}

func NewFromEnv() *Client {
	c := &Client{
		APIKey:    strings.TrimSpace(os.Getenv("SMS_IR_API_KEY")),
		BaseURL:   strings.TrimRight(strings.TrimSpace(os.Getenv("SMS_IR_BASE_URL")), "/"),
		ParamName: strings.TrimSpace(os.Getenv("SMS_IR_TEMPLATE_PARAM")),
		HTTP:      &http.Client{Timeout: 15 * time.Second},
	}
	if c.BaseURL == "" {
		c.BaseURL = defaultBaseURL
	}
	if c.ParamName == "" {
		c.ParamName = "CODE"
	}
	if raw := strings.TrimSpace(os.Getenv("SMS_IR_TEMPLATE_ID")); raw != "" {
		if id, err := strconv.Atoi(raw); err == nil {
			c.TemplateID = id
		}
	}
	if raw := strings.TrimSpace(os.Getenv("SMS_IR_LINE_NUMBER")); raw != "" {
		if n, err := strconv.ParseInt(raw, 10, 64); err == nil {
			c.LineNumber = n
		}
	}
	return c
}

func SendOTP(ctx context.Context, phone, code string) error {
	return NewFromEnv().SendOTP(ctx, phone, code)
}

func (c *Client) SendOTP(ctx context.Context, phone, code string) error {
	if c == nil || strings.TrimSpace(c.APIKey) == "" {
		return fmt.Errorf("sms.ir is not configured")
	}
	if c.HTTP == nil {
		c.HTTP = &http.Client{Timeout: 15 * time.Second}
	}
	if c.BaseURL == "" {
		c.BaseURL = defaultBaseURL
	}
	templateID := c.TemplateID
	param := c.ParamName
	if param == "" {
		param = "CODE"
	}
	if templateID == 0 {
		id, name, err := c.resolveTemplate(ctx)
		if err == nil && id != 0 {
			templateID = id
			if name != "" {
				param = name
			}
			c.TemplateID = templateID
			c.ParamName = param
		}
	}
	if templateID != 0 {
		if c.liveSandbox(templateID) {
			return ErrSandbox
		}
		// A transient provider rejection (e.g. status 104) used to strand the
		// visitor with no SMS at all. Retry once before falling back to bulk.
		var verifyErr error
		for attempt := 1; attempt <= 2; attempt++ {
			verifyErr = c.sendVerify(ctx, phone, code, templateID, param)
			if verifyErr == nil {
				return nil
			}
			log.Printf("smsir verify attempt %d failed: %v", attempt, verifyErr)
			if errors.Is(verifyErr, ErrBlacklist) || errors.Is(verifyErr, ErrLineInactive) {
				break
			}
			if attempt < 2 {
				select {
				case <-ctx.Done():
					return ctx.Err()
				case <-time.After(1500 * time.Millisecond):
				}
			}
		}
		log.Printf("smsir verify failed, trying bulk: %v", verifyErr)
	}
	return c.sendBulkOTP(ctx, phone, code)
}

func (c *Client) sendVerify(ctx context.Context, phone, code string, templateID int, param string) error {
	body := map[string]any{
		"mobile":     phone,
		"templateId": templateID,
		"parameters": []map[string]string{{"name": param, "value": code}},
	}
	status, _, err := c.postJSON(ctx, "/send/verify", body)
	if err != nil {
		return err
	}
	if status != 1 {
		return fmt.Errorf("sms.ir verify status %d", status)
	}
	log.Printf("smsir otp sent to %s", mask(phone))
	return nil
}

func (c *Client) sendBulkOTP(ctx context.Context, phone, code string) error {
	lines, err := c.resolveLines(ctx)
	if err != nil {
		return err
	}
	msg := "کد تایید بارو: " + code
	var errs []error
	for _, line := range lines {
		status, raw, err := c.postJSON(ctx, "/send/bulk", map[string]any{
			"lineNumber":  line,
			"messageText": msg,
			"mobiles":     []string{phone},
		})
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if status == 123 {
			errs = append(errs, ErrLineInactive)
			continue
		}
		if status == 115 {
			errs = append(errs, ErrBlacklist)
			continue
		}
		if status != 1 {
			errs = append(errs, fmt.Errorf("sms.ir bulk status %d", status))
			continue
		}
		ids, perr := parseMessageIDs(raw)
		if perr != nil {
			errs = append(errs, perr)
			continue
		}
		if len(ids) == 0 {
			errs = append(errs, fmt.Errorf("sms.ir bulk returned no message id"))
			continue
		}
		if err := c.waitDelivery(ctx, ids[0]); err != nil {
			errs = append(errs, err)
			continue
		}
		log.Printf("smsir otp delivered to %s via line %d id %d", phone, line, ids[0])
		return nil
	}
	if last := pickSendError(errs); last != nil {
		return last
	}
	return fmt.Errorf("sms.ir: no usable line")
}

func pickSendError(errs []error) error {
	for _, err := range errs {
		var de *DeliveryError
		if errors.As(err, &de) || errors.Is(err, ErrBlacklist) {
			return err
		}
	}
	if len(errs) == 0 {
		return nil
	}
	return errs[len(errs)-1]
}

var deliveryWait = 8 * time.Second
var deliveryPoll = time.Second

func parseMessageIDs(raw json.RawMessage) ([]int64, error) {
	var data struct {
		MessageIDs []json.RawMessage `json:"messageIds"`
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, err
	}
	ids := make([]int64, 0, len(data.MessageIDs))
	for _, item := range data.MessageIDs {
		s := strings.TrimSpace(string(item))
		if s == "" || s == "null" {
			return nil, fmt.Errorf("sms.ir rejected mobile or text")
		}
		n, err := strconv.ParseInt(s, 10, 64)
		if err != nil {
			return nil, err
		}
		if n == 0 {
			return nil, ErrBlacklist
		}
		ids = append(ids, n)
	}
	return ids, nil
}

func (c *Client) waitDelivery(ctx context.Context, messageID int64) error {
	deadline := time.Now().Add(deliveryWait)
	var lastState int
	saw := false
	for {
		status, raw, err := c.getJSON(ctx, fmt.Sprintf("/send/%d", messageID))
		if err == nil && status == 1 {
			var row struct {
				DeliveryState *int `json:"deliveryState"`
			}
			if jerr := json.Unmarshal(raw, &row); jerr == nil && row.DeliveryState != nil {
				saw = true
				lastState = *row.DeliveryState
				switch lastState {
				case 1:
					return nil
				case 7:
					return ErrBlacklist
				case 2, 4, 6:
					return &DeliveryError{State: lastState}
				}
			}
		}
		if time.Now().After(deadline) {
			if !saw {
				return fmt.Errorf("sms.ir delivery unknown for %d", messageID)
			}
			return &DeliveryError{State: lastState}
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(deliveryPoll):
		}
	}
}

func (c *Client) resolveLines(ctx context.Context) ([]int64, error) {
	var lines []int64
	if c.LineNumber != 0 {
		lines = append(lines, c.LineNumber)
	}
	status, raw, err := c.getJSON(ctx, "/line")
	if err == nil && status == 1 {
		for _, n := range parseInt64List(raw) {
			if n == 0 {
				continue
			}
			dup := false
			for _, have := range lines {
				if have == n {
					dup = true
					break
				}
			}
			if !dup {
				lines = append(lines, n)
			}
		}
	}
	if len(lines) == 0 {
		if err != nil {
			return nil, err
		}
		return nil, fmt.Errorf("sms.ir: no line numbers")
	}
	sort.SliceStable(lines, func(i, j int) bool {
		return digitLen(lines[i]) < digitLen(lines[j])
	})
	return lines, nil
}

func digitLen(n int64) int {
	if n < 0 {
		n = -n
	}
	if n == 0 {
		return 1
	}
	d := 0
	for n > 0 {
		n /= 10
		d++
	}
	return d
}

func parseInt64List(raw json.RawMessage) []int64 {
	var nums []int64
	if err := json.Unmarshal(raw, &nums); err == nil {
		return nums
	}
	var floats []float64
	if err := json.Unmarshal(raw, &floats); err != nil {
		return nil
	}
	out := make([]int64, 0, len(floats))
	for _, f := range floats {
		out = append(out, int64(f))
	}
	return out
}

func (c *Client) liveSandbox(templateID int) bool {
	if templateID != 123456 {
		return false
	}
	base := c.BaseURL
	if base == "" {
		base = defaultBaseURL
	}
	return strings.Contains(base, "api.sms.ir")
}

func (c *Client) resolveTemplate(ctx context.Context) (int, string, error) {
	status, raw, err := c.getJSON(ctx, "/templates")
	if err != nil {
		return 0, "", err
	}
	if status != 1 {
		return 0, "", fmt.Errorf("sms.ir templates status %d", status)
	}
	templates, err := parseTemplates(raw)
	if err != nil {
		return 0, "", err
	}
	id, param, ok := pickVerifyTemplate(templates)
	if !ok {
		return 0, "", fmt.Errorf("sms.ir: no verify template")
	}
	return id, param, nil
}

func pickVerifyTemplate(templates []Template) (int, string, bool) {
	bestIdx := -1
	bestScore := -1
	for i, t := range templates {
		if t.ID == 0 {
			continue
		}
		score := 0
		if t.Type == 1 {
			score += 10
		}
		switch t.Status {
		case 2:
			score += 5
		case 1:
			score += 1
		}
		param := paramFromTemplate(t)
		if isOTPParam(param) {
			score += 3
		}
		if score > bestScore {
			bestScore = score
			bestIdx = i
		}
	}
	if bestIdx < 0 {
		return 0, "", false
	}
	t := templates[bestIdx]
	return t.ID, paramFromTemplate(t), true
}

func paramFromTemplate(t Template) string {
	for _, p := range t.Params {
		if isOTPParam(p) {
			return p
		}
	}
	if m := titleParamRE.FindStringSubmatch(t.Title); len(m) == 2 {
		return m[1]
	}
	if len(t.Params) > 0 && t.Params[0] != "" {
		return t.Params[0]
	}
	return "CODE"
}

func isOTPParam(p string) bool {
	switch strings.ToUpper(strings.TrimSpace(p)) {
	case "CODE", "OTP", "TOKEN", "VERIFICATIONCODE":
		return true
	default:
		return false
	}
}

type envelope struct {
	Status  int             `json:"status"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type templateDTO struct {
	ID         int             `json:"id"`
	Title      string          `json:"title"`
	Type       int             `json:"type"`
	Status     int             `json:"status"`
	Params     json.RawMessage `json:"params"`
	Parameters json.RawMessage `json:"parameters"`
}

func parseTemplates(raw json.RawMessage) ([]Template, error) {
	if len(bytes.TrimSpace(raw)) == 0 || string(raw) == "null" {
		return nil, nil
	}
	var dtos []templateDTO
	if err := json.Unmarshal(raw, &dtos); err != nil {
		var wrap struct {
			Items []templateDTO `json:"items"`
		}
		if err2 := json.Unmarshal(raw, &wrap); err2 != nil {
			return nil, fmt.Errorf("sms.ir templates: %w", err)
		}
		dtos = wrap.Items
	}
	out := make([]Template, 0, len(dtos))
	for _, d := range dtos {
		t := Template{ID: d.ID, Title: d.Title, Type: d.Type, Status: d.Status}
		t.Params = decodeParamNames(d.Params)
		if len(t.Params) == 0 {
			t.Params = decodeParamNames(d.Parameters)
		}
		out = append(out, t)
	}
	return out, nil
}

func decodeParamNames(raw json.RawMessage) []string {
	if len(bytes.TrimSpace(raw)) == 0 || string(raw) == "null" {
		return nil
	}
	var names []string
	if err := json.Unmarshal(raw, &names); err == nil {
		return names
	}
	var objs []map[string]any
	if err := json.Unmarshal(raw, &objs); err != nil {
		return nil
	}
	out := make([]string, 0, len(objs))
	for _, o := range objs {
		for _, k := range []string{"name", "param", "key"} {
			if s, ok := o[k].(string); ok && s != "" {
				out = append(out, s)
				break
			}
		}
	}
	return out
}

func (c *Client) postJSON(ctx context.Context, path string, body any) (int, json.RawMessage, error) {
	raw, err := json.Marshal(body)
	if err != nil {
		return 0, nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+path, bytes.NewReader(raw))
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("x-api-key", c.APIKey)
	return c.do(req)
}

func (c *Client) getJSON(ctx context.Context, path string) (int, json.RawMessage, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.BaseURL+path, nil)
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("x-api-key", c.APIKey)
	return c.do(req)
}

func (c *Client) do(req *http.Request) (int, json.RawMessage, error) {
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return 0, nil, fmt.Errorf("sms.ir request: %w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return 0, nil, fmt.Errorf("sms.ir read: %w", err)
	}
	var env envelope
	if err := json.Unmarshal(raw, &env); err != nil {
		if resp.StatusCode >= 400 {
			return 0, nil, fmt.Errorf("sms.ir http %d", resp.StatusCode)
		}
		return 0, nil, fmt.Errorf("sms.ir decode")
	}
	if resp.StatusCode >= 400 && env.Status == 0 {
		return 0, env.Data, fmt.Errorf("sms.ir http %d", resp.StatusCode)
	}
	if env.Status != 0 && env.Status != 1 {
		// Keep the provider's own Persian reason in the journal so a failed
		// login can be diagnosed without guessing what the numeric code means.
		log.Printf("sms.ir %s status %d: %s", req.URL.Path, env.Status, env.Message)
	}
	return env.Status, env.Data, nil
}

func mask(phone string) string {
	if len(phone) < 7 {
		return "***"
	}
	return phone[:4] + "***" + phone[len(phone)-2:]
}
