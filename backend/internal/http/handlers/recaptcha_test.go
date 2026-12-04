package handlers

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestVerifyRecaptcha(t *testing.T) {
	oldURL := recaptchaVerifyURL
	defer func() { recaptchaVerifyURL = oldURL }()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseForm(); err != nil {
			t.Errorf("ParseForm: %v", err)
		}
		if r.Form.Get("secret") != "test-secret" || r.Form.Get("response") != "valid-token" {
			t.Errorf("unexpected siteverify payload: %v", r.Form)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"success":true,"hostname":"taskbugtracker.skyxserver.online"}`))
	}))
	defer server.Close()
	recaptchaVerifyURL = server.URL

	if !verifyRecaptcha("test-secret", "valid-token", "127.0.0.1", []string{"taskbugtracker.skyxserver.online"}) {
		t.Fatal("expected valid token from allowed hostname to pass")
	}
	if verifyRecaptcha("test-secret", "valid-token", "127.0.0.1", []string{"evil.example.com"}) {
		t.Fatal("expected token from unexpected hostname to fail")
	}
	if verifyRecaptcha("test-secret", "", "127.0.0.1", nil) {
		t.Fatal("expected empty token to fail")
	}
	if !verifyRecaptcha("", "anything", "127.0.0.1", nil) {
		t.Fatal("expected verification to be skipped when secret is not configured")
	}
}

func TestVerifyRecaptchaRejectsNonSuccess(t *testing.T) {
	oldURL := recaptchaVerifyURL
	defer func() { recaptchaVerifyURL = oldURL }()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"success":false,"error-codes":["timeout-or-duplicate"]}`))
	}))
	defer server.Close()
	recaptchaVerifyURL = server.URL

	if verifyRecaptcha("test-secret", "replayed-token", "127.0.0.1", nil) {
		t.Fatal("expected non-success siteverify response to fail")
	}
}

func TestVerifyRecaptchaSingleUse(t *testing.T) {
	oldURL := recaptchaVerifyURL
	defer func() { recaptchaVerifyURL = oldURL }()

	used := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if used {
			_, _ = w.Write([]byte(`{"success":false,"error-codes":["timeout-or-duplicate"]}`))
			return
		}
		used = true
		_, _ = w.Write([]byte(`{"success":true}`))
	}))
	defer server.Close()
	recaptchaVerifyURL = server.URL

	if !verifyRecaptcha("test-secret", "one-time-token", "127.0.0.1", nil) {
		t.Fatal("expected first verification to succeed")
	}
	if verifyRecaptcha("test-secret", "one-time-token", "127.0.0.1", nil) {
		t.Fatal("expected replayed token to fail")
	}
}

func TestVerifyRecaptchaFormIncludesRemoteIP(t *testing.T) {
	oldURL := recaptchaVerifyURL
	defer func() { recaptchaVerifyURL = oldURL }()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseForm(); err != nil {
			t.Errorf("ParseForm: %v", err)
		}
		if r.Form.Get("remoteip") != "203.0.113.9" {
			t.Errorf("expected remoteip in siteverify payload, got %q", r.Form.Get("remoteip"))
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"success":true}`))
	}))
	defer server.Close()
	recaptchaVerifyURL = server.URL

	if !verifyRecaptcha("test-secret", "valid-token", "203.0.113.9", nil) {
		t.Fatal("expected valid token to pass")
	}
}
