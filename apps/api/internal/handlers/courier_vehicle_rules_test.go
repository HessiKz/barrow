package handlers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestNewVehicleKindTakesNoOrdersByItself(t *testing.T) {
	e := setup(t)
	r := e.router.(*chi.Mux)
	r.Get("/api/courier/vehicles", ListCourierVehicles)
	r.Post("/api/courier/vehicles", CreateCourierVehicle)
	r.Post("/api/courier/vehicles/{id}/activate", ActivateCourierVehicle)

	c := e.courier("on_foot", "approved")
	tier := func() string { return e.str(`SELECT tier::text FROM courier_profiles WHERE user_id=$1`, c.id) }
	active := func() string {
		return e.str(`SELECT string_agg(tier::text, ',') FROM courier_vehicles WHERE courier_id=$1 AND is_active`, c.id)
	}

	code, res, raw := e.call(c, "POST", "/api/courier/vehicles", `{"tier":"four_wheel","title":"گاری"}`)
	if code != 201 || res["isActive"] != false || tier() != "on_foot" {
		t.Fatalf("first vehicle of another kind: %d %s, tier %s", code, raw, tier())
	}
	cart := res["id"].(string)
	if code, _, raw := e.call(c, "POST", "/api/courier/vehicles/"+cart+"/activate", ""); code != 409 || tier() != "on_foot" {
		t.Fatalf("switch without a photo: %d %s, tier %s", code, raw, tier())
	}
	e.exec(`INSERT INTO courier_vehicle_photos (vehicle_id, url) VALUES ($1, '/p.jpg')`, cart)
	if code, _, raw := e.call(c, "POST", "/api/courier/vehicles/"+cart+"/activate", ""); code != 200 {
		t.Fatalf("switch with a photo: %d %s", code, raw)
	}
	if tier() != "four_wheel" || active() != "four_wheel" {
		t.Fatalf("after the switch: tier %s, active %s", tier(), active())
	}

	// The registered vehicle shows up in an empty garage, and is the active one.
	d := e.courier("two_wheel", "approved")
	if code, _, raw := e.call(d, "GET", "/api/courier/vehicles", ""); code != 200 {
		t.Fatal(raw)
	}
	if got := e.str(`SELECT v.tier::text || ' ' || v.is_active::text || ' ' || p.url FROM courier_vehicles v
		JOIN courier_vehicle_photos p ON p.vehicle_id=v.id WHERE v.courier_id=$1`, d.id); got != "two_wheel true /f.jpg" {
		t.Fatalf("registered vehicle: %s", got)
	}
}

// On the live site this last step failed: the address was stored with its port in an inet column.
func TestSubmitWithPublishedTerms(t *testing.T) {
	e := setup(t)
	c := e.courier("on_foot", "pending")
	terms := e.str(`INSERT INTO terms_versions (role, version, content, is_published, published_at, created_by)
		VALUES ('courier', 'submit-test', 'c', true, now(), $1) RETURNING id::text`, c.id)
	defer e.exec(`UPDATE terms_versions SET is_published=false WHERE id=$1`, terms)

	req := httptest.NewRequest(http.MethodPost, "/api/courier/kyc/submit",
		strings.NewReader(`{"termsVersionId":"`+terms+`","birthDate":"1991-03-05"}`))
	req.Header.Set("Authorization", "Bearer "+c.token)
	req.RemoteAddr = "127.0.0.1:43646" // the web server calling from the same host
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("submit: %d %s", rec.Code, rec.Body)
	}
	if ip := e.str(`SELECT host(ip_address) FROM terms_acceptances WHERE user_id=$1 AND terms_version_id=$2`, c.id, terms); ip != "127.0.0.1" {
		t.Fatalf("stored address %s", ip)
	}
}
