package db

import "testing"

// Unknown statuses must normalize to "no filter", never inject arbitrary SQL values.
func TestNormalizeKYCStatusFilter(t *testing.T) {
	for in, want := range map[string]string{
		"":                       "",
		"pending":                "pending",
		"approved":               "approved",
		"rejected":               "rejected",
		"needs_in_person_review": "needs_in_person_review",
		"hacked":                 "",
	} {
		if got := normalizeKYCStatus(in); got != want {
			t.Errorf("normalizeKYCStatus(%q) = %q, want %q", in, got, want)
		}
	}
}
