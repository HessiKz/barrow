package handlers

import "testing"

func TestValidateKYCDecision(t *testing.T) {
	if err := validateKYCDecision("approved", nil); err != nil {
		t.Errorf("approved without reason should pass: %v", err)
	}
	if err := validateKYCDecision("needs_in_person_review", nil); err != nil {
		t.Errorf("in-person without reason should pass: %v", err)
	}
	r := "مدارک ناقص است"
	if err := validateKYCDecision("rejected", &r); err != nil {
		t.Errorf("rejected with reason should pass: %v", err)
	}
	if err := validateKYCDecision("rejected", nil); err == nil {
		t.Error("rejected without reason must fail")
	}
	short := "رد"
	if err := validateKYCDecision("rejected", &short); err == nil {
		t.Error("rejected with too-short reason must fail")
	}
	if err := validateKYCDecision("maybe", nil); err == nil {
		t.Error("unknown decision must fail")
	}
}
