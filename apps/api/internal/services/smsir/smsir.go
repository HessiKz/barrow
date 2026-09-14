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
	"strconv"
	"strings"
	"time"
)

const defaultBaseURL = "https://api.sms.ir/v1"

// ErrSandbox means the configured key/template is sms.ir's test environment,
// which acknowledges sends but never delivers a real message.
var ErrSandbox = errors.New("sms.ir sandbox key does not deliver messages")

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
		if err != nil {
			return err
		}
		templateID = id
		if name != "" {
			param = name
		}
		c.TemplateID = templateID
		c.ParamName = param
	}
	if c.liveSandbox(templateID) {
		return ErrSandbox
	}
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
	log.Printf("smsir otp sent to %s", phone)
	return nil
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
	return env.Status, env.Data, nil
}
