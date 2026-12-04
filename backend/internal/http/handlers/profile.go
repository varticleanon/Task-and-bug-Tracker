package handlers

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"task-bug-tracker/backend/internal/attachments"
	"task-bug-tracker/backend/internal/http/middleware"
	"task-bug-tracker/backend/internal/http/response"
	"task-bug-tracker/backend/internal/storage"
)

type ProfileHandler struct {
	pool    *pgxpool.Pool
	storage storage.Storage
}

func NewProfileHandler(pool *pgxpool.Pool, store storage.Storage) *ProfileHandler {
	return &ProfileHandler{pool: pool, storage: store}
}

func (h *ProfileHandler) GetAvatar(w http.ResponseWriter, r *http.Request) {
	user, ok := middleware.GetUserFromContext(r.Context())
	if !ok {
		response.SendError(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		return
	}

	var key string
	if err := h.pool.QueryRow(r.Context(),
		"SELECT COALESCE(avatar_key, '') FROM users WHERE id = $1", user.ID,
	).Scan(&key); err != nil {
		response.SendError(w, r, http.StatusNotFound, "AVATAR_NOT_FOUND", "Avatar tidak ditemukan")
		return
	}
	if strings.TrimSpace(key) == "" {
		response.SendError(w, r, http.StatusNotFound, "AVATAR_NOT_FOUND", "Avatar belum diunggah")
		return
	}

	file, err := h.storage.Open(key)
	if err != nil {
		response.SendError(w, r, http.StatusNotFound, "AVATAR_NOT_FOUND", "Avatar tidak ditemukan")
		return
	}
	defer file.Close()

	data, err := io.ReadAll(file)
	if err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to read avatar")
		return
	}

	ext := strings.ToLower(key[strings.LastIndex(key, ".")+1:])
	switch ext {
	case "png":
		w.Header().Set("Content-Type", "image/png")
	case "jpg", "jpeg":
		w.Header().Set("Content-Type", "image/jpeg")
	default:
		w.Header().Set("Content-Type", "application/octet-stream")
	}
	w.Header().Set("Cache-Control", "private, max-age=3600")
	http.ServeContent(w, r, key, time.Time{}, bytes.NewReader(data))
}

func (h *ProfileHandler) UploadAvatar(w http.ResponseWriter, r *http.Request) {
	user, ok := middleware.GetUserFromContext(r.Context())
	if !ok {
		response.SendError(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, attachments.MaxFileBytes+1024*1024)
	if err := r.ParseMultipartForm(attachments.MaxFileBytes + 1024*1024); err != nil {
		response.SendError(w, r, http.StatusRequestEntityTooLarge, "FILE_TOO_LARGE", "Ukuran file melebihi batas 5 MiB")
		return
	}

	file, header, err := r.FormFile("image")
	if err != nil {
		response.SendError(w, r, http.StatusBadRequest, "MISSING_FILE", "File gambar 'image' wajib diunggah")
		return
	}
	defer file.Close()

	processed, err := attachments.ProcessAndNormalizeImage(file, header.Filename)
	if err != nil {
		response.SendError(w, r, http.StatusBadRequest, "INVALID_IMAGE", err.Error())
		return
	}

	ext := "png"
	if processed.Format == "jpeg" || processed.Format == "jpg" {
		ext = "jpg"
	}
	key := fmt.Sprintf("avatars/%s.%s", strings.ReplaceAll(user.ID.String(), "-", ""), ext)

	var oldKey string
	if err := h.pool.QueryRow(r.Context(),
		"SELECT COALESCE(avatar_key, '') FROM users WHERE id = $1", user.ID,
	).Scan(&oldKey); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to read avatar")
		return
	}

	if err := h.storage.Save(key, processed.Data); err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to save avatar")
		return
	}
	if oldKey != "" && oldKey != key {
		_ = h.storage.Delete(oldKey)
	}

	if _, err := h.pool.Exec(r.Context(),
		"UPDATE users SET avatar_key = $1, updated_at = NOW() WHERE id = $2", key, user.ID,
	); err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update avatar")
		return
	}

	response.SendJSON(w, http.StatusOK, map[string]interface{}{
		"data": map[string]interface{}{
			"avatar_url": "/api/v1/auth/me/avatar",
			"has_avatar": true,
			"mime_type":  processed.MIMEType,
			"byte_size":  processed.ByteSize,
		},
	})
}

func (h *ProfileHandler) DeleteAvatar(w http.ResponseWriter, r *http.Request) {
	user, ok := middleware.GetUserFromContext(r.Context())
	if !ok {
		response.SendError(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		return
	}

	var key string
	if err := h.pool.QueryRow(r.Context(),
		"SELECT COALESCE(avatar_key, '') FROM users WHERE id = $1", user.ID,
	).Scan(&key); err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to read avatar")
		return
	}
	if key != "" {
		_ = h.storage.Delete(key)
	}
	if _, err := h.pool.Exec(r.Context(),
		"UPDATE users SET avatar_key = NULL, updated_at = NOW() WHERE id = $1", user.ID,
	); err != nil {
		response.SendError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to delete avatar")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
