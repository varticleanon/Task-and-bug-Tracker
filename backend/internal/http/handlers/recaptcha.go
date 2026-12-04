package handlers

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type recaptchaResponse struct {
	Success    bool     `json:"success"`
	Hostname   string   `json:"hostname"`
	ErrorCodes []string `json:"error-codes"`
}

var (
	recaptchaHTTPClient = &http.Client{Timeout: 10 * time.Second}
	recaptchaVerifyURL  = "https://www.google.com/recaptcha/api/siteverify"
)

func verifyRecaptcha(secret, token, remoteIP string, allowedHostnames []string) bool {
	if strings.TrimSpace(secret) == "" {
		// Skip verification when not configured (dev/test convenience).
		return true
	}
	if strings.TrimSpace(token) == "" || len(token) > 2048 {
		return false
	}

	form := url.Values{}
	form.Set("secret", secret)
	form.Set("response", token)
	if remoteIP != "" {
		form.Set("remoteip", remoteIP)
	}

	resp, err := recaptchaHTTPClient.PostForm(recaptchaVerifyURL, form)
	if err != nil {
		return false
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return false
	}

	var body recaptchaResponse
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return false
	}

	if !body.Success {
		return false
	}

	if len(allowedHostnames) > 0 {
		match := false
		for _, host := range allowedHostnames {
			if strings.EqualFold(strings.TrimSpace(host), body.Hostname) {
				match = true
				break
			}
		}
		if !match {
			return false
		}
	}

	return true
}

func requestRemoteIP(r *http.Request) string {
	ip := r.RemoteAddr
	if idx := strings.LastIndex(ip, ":"); idx != -1 {
		ip = ip[:idx]
	}
	return strings.Trim(ip, "[]")
}
