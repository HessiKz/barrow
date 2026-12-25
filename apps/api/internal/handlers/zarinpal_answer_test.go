package handlers

import (
	"testing"

	"github.com/barrow/api/internal/db"
)

// Only -51 says the payment itself failed. The other codes say this merchant or
// authority could not be matched, which a configuration mistake also causes.
func TestZarinpalAnswer(t *testing.T) {
	for raw, want := range map[string]db.GatewayAnswer{
		`{"data":{"code":100,"ref_id":1},"errors":[]}`: db.AnswerPaid,
		`{"data":{"code":101,"ref_id":1},"errors":[]}`: db.AnswerPaid,
		`{"data":[],"errors":{"code":-51}}`:            db.AnswerRejected,
		`{"data":[],"errors":{"code":-50}}`:            db.AnswerUnknown,
		`{"data":[],"errors":{"code":-52}}`:            db.AnswerUnknown,
		`{"data":[],"errors":{"code":-53}}`:            db.AnswerUnknown,
		`{"data":[],"errors":{"code":-54}}`:            db.AnswerUnknown,
		`{"data":[],"errors":{"code":-55}}`:            db.AnswerUnknown,
		`<html>`:                                       db.AnswerUnknown,
	} {
		if _, got := zarinpalAnswer([]byte(raw)); got != want {
			t.Errorf("%s: %d, want %d", raw, got, want)
		}
	}
}
