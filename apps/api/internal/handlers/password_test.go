package handlers

import "testing"

func TestHashPasswordRejectsShort(t *testing.T) {
	if _, err := hashPassword("1234567"); err == nil {
		t.Fatal("expected short password to fail")
	}
}

func TestHashAndCheckPassword(t *testing.T) {
	hash, err := hashPassword("secret-ok")
	if err != nil {
		t.Fatalf("hash: %v", err)
	}
	if hash == "" || hash == "secret-ok" {
		t.Fatal("hash must not be empty or plaintext")
	}
	if !passwordMatches(hash, "secret-ok") {
		t.Fatal("matching password should pass")
	}
	if passwordMatches(hash, "wrong-pass") {
		t.Fatal("wrong password should fail")
	}
	if passwordMatches("", "secret-ok") {
		t.Fatal("empty hash should fail")
	}
}

func TestIssuedRoleForPasswordLogin(t *testing.T) {
	role, errMsg := issuedRoleForPasswordLogin("customer", "admin")
	if errMsg != "" || role != "admin" {
		t.Fatalf("admin override: role=%q err=%q", role, errMsg)
	}
	role, errMsg = issuedRoleForPasswordLogin("courier", "admin")
	if errMsg != "" || role != "admin" {
		t.Fatalf("admin on courier login: role=%q err=%q", role, errMsg)
	}
	role, errMsg = issuedRoleForPasswordLogin("courier", "courier")
	if errMsg != "" || role != "courier" {
		t.Fatalf("courier: role=%q err=%q", role, errMsg)
	}
	_, errMsg = issuedRoleForPasswordLogin("courier", "customer")
	if errMsg == "" {
		t.Fatal("customer must not courier-login")
	}
	role, errMsg = issuedRoleForPasswordLogin("customer", "courier")
	if errMsg != "" || role != "customer" {
		t.Fatalf("courier on sender login: role=%q err=%q", role, errMsg)
	}
}
