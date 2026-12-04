package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/mail"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"task-bug-tracker/backend/internal/auth"
	"task-bug-tracker/backend/internal/http/middleware"
	"task-bug-tracker/backend/internal/http/response"
)

type AuthHandler struct {
	pool               *pgxpool.Pool
	sessionStore       *auth.SessionStore
	csrfSecret         []byte
	isProd             bool
	recaptchaSecret    string
	recaptchaHostnames []string
}

func NewAuthHandler(pool *pgxpool.Pool, sessionStore *auth.SessionStore, csrfSecret []byte, isProd bool, recaptchaSecret string, recaptchaHostnames ...string) *AuthHandler {
	return &AuthHandler{
		pool:               pool,
		sessionStore:       sessionStore,
		csrfSecret:         csrfSecret,
		isProd:             isProd,
		recaptchaSecret:    recaptchaSecret,
		recaptchaHostnames: recaptchaHostnames,
	}
}

type LoginRequest struct {
	Email          string `json:"email"`
	Password       string `json:"password"`
	RecaptchaToken string `json:"g-recaptcha-response"`
}

type ChangePasswordRequest struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
	RecaptchaToken  string `json:"g-recaptcha-response"`
}

type UpdateProfileRequest struct {
	Name            string `json:"name"`
	Email           string `json:"email"`
	CurrentPassword string `json:"current_password,omitempty"`
	NewPassword     string `json:"new_password,omitempty"`
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.SendError(w, r, http.StatusBadRequest, "BAD_REQUEST", "Invalid request payload")
		return
	}

	if !verifyRecaptcha(h.recaptchaSecret, req.RecaptchaToken, requestRemoteIP(r), h.recaptchaHostnames) {
		response.SendError(w, r, http.StatusBadRequest, "RECAPTCHA_FAILED", "reCAPTCHA verification failed")
		return
	}

	email := auth.NormalizeEmail(req.Email)
	if email == "" || req.Password == "" {
		response.SendError(w, r, http.StatusBadRequest, "INVALID_INPUT", "Email and password are required")
		return
	}

	query := `
		SELECT id, email, name, password_hash, global_role, is_active, must_change_password,
		       COALESCE(avatar_key, '') <> ''
		FROM users
		WHERE lower(email) = $1
	`
	var user struct {
		middleware.AuthUser
		PasswordHash string
	}

	err := h.pool.QueryRow(r.Context(), query, email).Scan(
		&user.ID, &user.Email, &user.Name, &user.PasswordHash,
		&user.GlobalRole, &user.IsActive, &user.MustChangePassword,
		&user.HasAvatar,
	)

	if err != nil {
		response.SendError(w, r, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
		return
	}

	if !user.IsActive {
		response.SendError(w, r, http.StatusUnauthorized, "ACCOUNT_DISABLED", "Account is disabled")
		return
	}

	match, err := auth.ComparePassword(req.Password, user.PasswordHash)
	if err != nil || !match {
		response.SendError(w, r, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
		return
	}

	tokenStr, session, err := h.sessionStore.CreateSession(r.Context(), user.ID, r.RemoteAddr, r.UserAgent())
	if err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to create session")
		return
	}

	_, _ = h.pool.Exec(r.Context(), "UPDATE users SET last_login_at = NOW() WHERE id = $1", user.ID)

	h.setSessionCookies(w, tokenStr, session)

	response.SendJSON(w, http.StatusOK, map[string]interface{}{
		"data": map[string]interface{}{
			"user": user.AuthUser,
		},
	})
}

func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	user, ok := middleware.GetUserFromContext(r.Context())
	if !ok {
		response.SendError(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		return
	}

	response.SendJSON(w, http.StatusOK, map[string]interface{}{
		"data": map[string]interface{}{
			"user": user,
		},
	})
}

func (h *AuthHandler) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	user, ok := middleware.GetUserFromContext(r.Context())
	if !ok {
		response.SendError(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		return
	}

	var req UpdateProfileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.SendError(w, r, http.StatusBadRequest, "BAD_REQUEST", "Invalid request payload")
		return
	}

	name := strings.TrimSpace(req.Name)
	email := auth.NormalizeEmail(req.Email)
	if nameLen := len([]rune(name)); nameLen < 2 || nameLen > 100 {
		response.SendError(w, r, http.StatusUnprocessableEntity, "VALIDATION_ERROR", "Name must be 2-100 characters")
		return
	}
	addr, err := mail.ParseAddress(email)
	if err != nil || !strings.EqualFold(addr.Address, email) {
		response.SendError(w, r, http.StatusUnprocessableEntity, "VALIDATION_ERROR", "Invalid email address")
		return
	}

	var emailInUse bool
	if err := h.pool.QueryRow(r.Context(),
		"SELECT EXISTS(SELECT 1 FROM users WHERE lower(email) = $1 AND id <> $2)",
		email, user.ID,
	).Scan(&emailInUse); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to validate email")
		return
	}
	if emailInUse {
		response.SendError(w, r, http.StatusConflict, "EMAIL_IN_USE", "Email already used by another account")
		return
	}

	changingPassword := strings.TrimSpace(req.NewPassword) != ""
	var currentHash string
	if err := h.pool.QueryRow(r.Context(),
		"SELECT password_hash FROM users WHERE id = $1", user.ID,
	).Scan(&currentHash); err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to fetch user credentials")
		return
	}

	if changingPassword {
		if err := auth.ValidatePassword(req.NewPassword); err != nil {
			response.SendError(w, r, http.StatusUnprocessableEntity, "VALIDATION_ERROR", "Password must be 8-128 characters and include uppercase, lowercase, number, and symbol")
			return
		}
		if req.CurrentPassword == "" {
			response.SendError(w, r, http.StatusUnprocessableEntity, "VALIDATION_ERROR", "Current password is required to set a new password")
			return
		}
		match, err := auth.ComparePassword(req.CurrentPassword, currentHash)
		if err != nil || !match {
			response.SendError(w, r, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Current password is incorrect")
			return
		}
	}

	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to begin transaction")
		return
	}
	defer tx.Rollback(r.Context())

	if _, err = tx.Exec(r.Context(),
		"UPDATE users SET name = $1, email = $2, updated_at = NOW() WHERE id = $3",
		name, email, user.ID,
	); err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update profile")
		return
	}

	if changingPassword {
		newHash, err := auth.HashPassword(req.NewPassword)
		if err != nil {
			response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to hash new password")
			return
		}
		if _, err = tx.Exec(r.Context(),
			"UPDATE users SET password_hash = $1, must_change_password = false, updated_at = NOW() WHERE id = $2",
			newHash, user.ID,
		); err != nil {
			response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update password")
			return
		}
		_ = h.sessionStore.RevokeAllUserSessions(r.Context(), user.ID)
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit profile update")
		return
	}

	user.Name = name
	user.Email = email
	if changingPassword {
		user.MustChangePassword = false
	}

	if changingPassword {
		tokenStr, session, err := h.sessionStore.CreateSession(r.Context(), user.ID, r.RemoteAddr, r.UserAgent())
		if err != nil {
			response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to create new session")
			return
		}
		h.setSessionCookies(w, tokenStr, session)
	}

	response.SendJSON(w, http.StatusOK, map[string]interface{}{
		"data": map[string]interface{}{
			"user":    user,
			"message": "Profil berhasil diperbarui",
		},
	})
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	session, ok := middleware.GetSessionFromContext(r.Context())
	if ok {
		_ = h.sessionStore.RevokeSession(r.Context(), session.ID)
	}

	cookieName := "sid"
	if h.isProd {
		cookieName = "__Host-sid"
	}

	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   h.isProd,
		SameSite: http.SameSiteLaxMode,
	})

	http.SetCookie(w, &http.Cookie{
		Name:     "XSRF-TOKEN",
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: false,
		Secure:   h.isProd,
		SameSite: http.SameSiteLaxMode,
	})

	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	user, ok := middleware.GetUserFromContext(r.Context())
	if !ok {
		response.SendError(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		return
	}

	var req ChangePasswordRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.SendError(w, r, http.StatusBadRequest, "BAD_REQUEST", "Invalid request payload")
		return
	}

	if !verifyRecaptcha(h.recaptchaSecret, req.RecaptchaToken, requestRemoteIP(r), h.recaptchaHostnames) {
		response.SendError(w, r, http.StatusBadRequest, "RECAPTCHA_FAILED", "reCAPTCHA verification failed")
		return
	}

	if err := auth.ValidatePassword(req.NewPassword); err != nil {
		response.SendError(w, r, http.StatusUnprocessableEntity, "VALIDATION_ERROR", "Password must be 8-128 characters and include uppercase, lowercase, number, and symbol")
		return
	}

	var currentHash string
	err := h.pool.QueryRow(r.Context(), "SELECT password_hash FROM users WHERE id = $1", user.ID).Scan(&currentHash)
	if err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to fetch user credentials")
		return
	}

	match, err := auth.ComparePassword(req.CurrentPassword, currentHash)
	if err != nil || !match {
		response.SendError(w, r, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Current password is incorrect")
		return
	}

	newHash, err := auth.HashPassword(req.NewPassword)
	if err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to hash new password")
		return
	}

	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to begin transaction")
		return
	}
	defer tx.Rollback(r.Context())

	_, err = tx.Exec(r.Context(), "UPDATE users SET password_hash = $1, must_change_password = false, updated_at = NOW() WHERE id = $2", newHash, user.ID)
	if err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update password")
		return
	}

	_ = h.sessionStore.RevokeAllUserSessions(r.Context(), user.ID)

	if err := tx.Commit(r.Context()); err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit transaction")
		return
	}

	tokenStr, session, err := h.sessionStore.CreateSession(r.Context(), user.ID, r.RemoteAddr, r.UserAgent())
	if err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to create new session")
		return
	}

	h.setSessionCookies(w, tokenStr, session)

	user.MustChangePassword = false
	response.SendJSON(w, http.StatusOK, map[string]interface{}{
		"data": map[string]interface{}{
			"user":    user,
			"message": "Password successfully updated",
		},
	})
}

func (h *AuthHandler) setSessionCookies(w http.ResponseWriter, tokenStr string, session *auth.Session) {
	cookieName := "sid"
	if h.isProd {
		cookieName = "__Host-sid"
	}

	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    tokenStr,
		Path:     "/",
		HttpOnly: true,
		Secure:   h.isProd,
		SameSite: http.SameSiteLaxMode,
		Expires:  session.AbsoluteExpiresAt,
	})

	csrfToken := middleware.GenerateCSRFToken(session.ID.String(), h.csrfSecret)
	http.SetCookie(w, &http.Cookie{
		Name:     "XSRF-TOKEN",
		Value:    csrfToken,
		Path:     "/",
		HttpOnly: false,
		Secure:   h.isProd,
		SameSite: http.SameSiteLaxMode,
		Expires:  session.AbsoluteExpiresAt,
	})
}
