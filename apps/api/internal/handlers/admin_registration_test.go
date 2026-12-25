package handlers

import (
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func registrationRouter() http.Handler {
	r := chi.NewRouter()
	r.Mount("/", adminRouter())
	r.Get("/couriers/{id}", AdminGetCourier)
	r.Post("/kyc/{userId}", DecideKYC)
	r.Post("/identity", SaveCourierIdentity)
	r.Get("/profile", GetCourierProfile)
	r.Post("/submit", SubmitCourierKYC)
	return r
}

// A courier who only filled the identity step is not waiting for review.
func TestUnfinishedRegistrationIsNotPendingReview(t *testing.T) {
	e := setup(t)
	e.router = registrationRouter()
	admin, draft := e.user("admin"), e.user("courier")
	ready := e.courier("on_foot", "pending")
	e.exec(`UPDATE users SET full_name='Reg_Ready' WHERE id=$1`, ready.id)
	code, _, raw := e.call(draft, "POST", "/identity", `{"fullName":"Reg_Draft","tier":"two_wheel","nationalIdNumber":"0013542419","birthDate":"1990-01-01"}`)
	if code != 200 {
		t.Fatalf("identity: %d %s", code, raw)
	}
	e.exec(`UPDATE courier_profiles SET national_id_back_url='/back.jpg' WHERE user_id=$1`, draft.id)

	has := func(path, id string) bool {
		t.Helper()
		ids, total := e.list(admin, path, "userId")
		if total != len(ids) {
			t.Errorf("%s: total %d, %d ids", path, total, len(ids))
		}
		return strings.Contains(strings.Join(ids, " "), id)
	}
	for path, want := range map[string]bool{
		"/kyc?q=Reg_Draft": false, "/kyc?q=Reg_Draft&status=pending": false, "/kyc?q=Reg_Draft&status=incomplete": true,
		"/couriers?q=Reg_Draft&status=pending": false, "/couriers?q=Reg_Draft&status=incomplete": true, "/couriers?q=Reg_Draft": true,
	} {
		if got := has(path, draft.id); got != want {
			t.Errorf("%s: listed %v, want %v", path, got, want)
		}
	}
	if !has("/kyc?q=Reg_Ready&status=pending", ready.id) || has("/kyc?q=Reg_Ready&status=incomplete", ready.id) {
		t.Error("a submitted courier must be in the pending queue only")
	}

	pending := e.num(`SELECT count(*) FROM courier_profiles cp JOIN users u ON u.id=cp.user_id
		WHERE kyc_status='pending' AND submitted_at IS NOT NULL AND u.phone NOT LIKE 'd%'`)
	_, over, _ := e.call(admin, "GET", "/overview", "")
	_, queue, _ := e.call(admin, "GET", "/kyc?status=pending", "")
	if over["pendingKyc"] != float64(pending) || queue["pendingCount"] != float64(pending) {
		t.Errorf("pending: overview %v, queue %v, want %d", over["pendingKyc"], queue["pendingCount"], pending)
	}
	if n, _ := over["incompleteRegistrations"].(float64); n < 1 {
		t.Errorf("incompleteRegistrations = %v", over["incompleteRegistrations"])
	}

	_, detail, _ := e.call(admin, "GET", "/couriers/"+draft.id, "")
	if detail["submitted"] != false || detail["kycStatus"] != "pending" || detail["nationalIdBackUrl"] != "/back.jpg" ||
		detail["selfiePhotoUrl"] != "" || detail["registrationComplete"] != false {
		t.Errorf("detail: %v", detail)
	}
	_, mine, _ := e.call(draft, "GET", "/profile", "")
	if mine["submitted"] != false {
		t.Errorf("profile submitted = %v", mine["submitted"])
	}

	for _, body := range []string{`{"decision":"approved"}`, `{"decision":"rejected","reason":"no documents"}`, `{"decision":"needs_in_person_review"}`} {
		code, out, raw := e.call(admin, "POST", "/kyc/"+draft.id, body)
		if code != 409 || out["code"] != "not_submitted" {
			t.Errorf("%s on a draft: %d %s", body, code, raw)
		}
	}
	if code, _, raw = e.call(draft, "POST", "/submit", `{}`); code != 400 {
		t.Errorf("submit without documents: %d %s", code, raw)
	}

	e.exec(`UPDATE courier_profiles SET national_id_photo_url='/a.jpg', selfie_photo_url='/b.jpg', birth_cert_photo_url='/c.jpg',
		liveness_video_url='/d.webm', vehicle_photo_url='/e.jpg' WHERE user_id=$1`, draft.id)
	if has("/kyc?q=Reg_Draft&status=pending", draft.id) {
		t.Error("complete documents without a submission must not be queued")
	}
	if code, _, raw = e.call(draft, "POST", "/submit", `{}`); code != 200 {
		t.Fatalf("submit: %d %s", code, raw)
	}
	if !has("/kyc?q=Reg_Draft&status=pending", draft.id) {
		t.Error("submitted courier is not in the queue")
	}
	if code, _, raw = e.call(admin, "POST", "/kyc/"+draft.id, `{"decision":"approved"}`); code != 200 {
		t.Errorf("approve submitted: %d %s", code, raw)
	}
}

func TestAdminListsLeaveOutDeletedAndNonCustomers(t *testing.T) {
	e := setup(t)
	e.router = registrationRouter()
	admin := e.user("admin")
	live, gone, boss := e.user("customer"), e.user("customer"), e.user("admin")
	cour := e.courier("on_foot", "pending")
	for _, p := range []person{live, gone, boss, cour} {
		e.exec(`UPDATE users SET full_name='Del_Case' WHERE id=$1`, p.id)
	}
	_, before, _ := e.call(admin, "GET", "/overview", "")
	for _, p := range []person{gone, cour} {
		e.exec(`UPDATE users SET is_active=false, phone='d'||substr(replace(id::text,'-',''),1,19) WHERE id=$1`, p.id)
	}
	want := func(path, idKey string, ids ...string) {
		t.Helper()
		got, total := e.list(admin, path, idKey)
		ok := total == len(ids) && len(got) == len(ids)
		for _, id := range ids {
			ok = ok && strings.Contains(strings.Join(got, " "), id)
		}
		if !ok {
			t.Errorf("%s: total %d ids %v, want %v", path, total, got, ids)
		}
	}
	want("/customers?q=Del_Case", "id", live.id)
	want("/customers?q=Del_Case&deleted=include", "id", live.id, gone.id)
	want("/users?q=Del_Case", "id", live.id, boss.id)
	want("/users?q=Del_Case&deleted=include", "id", live.id, gone.id, boss.id, cour.id)
	want("/couriers?q=Del_Case", "userId")
	want("/kyc?q=Del_Case", "userId")

	_, after, _ := e.call(admin, "GET", "/overview", "")
	for key, drop := range map[string]float64{"newCustomers": 1, "totalCouriers": 1, "pendingKyc": 1} {
		if before[key].(float64)-after[key].(float64) != drop {
			t.Errorf("%s: %v then %v after deleting", key, before[key], after[key])
		}
	}
	_, total := e.list(admin, "/customers?pageSize=1", "id")
	if n := e.num(`SELECT count(*) FROM users WHERE role='customer' AND phone NOT LIKE 'd%'`); total != n {
		t.Errorf("customers total %d, want %d", total, n)
	}
}

func TestAdminOrdersByCourier(t *testing.T) {
	e := setup(t)
	e.router = registrationRouter()
	admin, cust := e.user("admin"), e.user("customer")
	one, two := e.courier("on_foot", "approved"), e.courier("on_foot", "approved")
	mine := e.order(cust, one, "delivered", "cash")
	e.order(cust, two, "delivered", "cash")
	ids, total := e.list(admin, "/orders?courierId="+one.id, "id")
	if total != 1 || len(ids) != 1 || ids[0] != mine {
		t.Errorf("courierId: total %d ids %v, want %s", total, ids, mine)
	}
	if code, body, raw := e.call(admin, "GET", "/orders?courierId=nope", ""); code != 400 || body["field"] != "courierId" {
		t.Errorf("bad courierId: %d %s", code, raw)
	}
}
