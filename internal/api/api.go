package api

import (
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/sparrowx-org/show-me-now/internal/auth"
	"github.com/sparrowx-org/show-me-now/internal/config"
	"github.com/sparrowx-org/show-me-now/internal/store"
)

// Server wires the HTTP routes to the store and the embedded frontend.
type Server struct {
	cfg    config.Config
	store  *store.Store
	signer *auth.Signer
	assets fs.FS
	log    *slog.Logger
	limit  *attemptLimiter
}

func New(cfg config.Config, st *store.Store, signer *auth.Signer, assets fs.FS, log *slog.Logger) *Server {
	return &Server{cfg: cfg, store: st, signer: signer, assets: assets, log: log, limit: newAttemptLimiter()}
}

// Handler builds the router. Go 1.22 style patterns keep the routing table
// dependency free.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /api/config", s.handleConfig)
	mux.HandleFunc("POST /api/shares", s.handleCreate)
	mux.HandleFunc("GET /api/shares/{id}", s.handleGet)
	mux.HandleFunc("POST /api/shares/{id}/unlock", s.handleUnlock)
	mux.HandleFunc("DELETE /api/shares/{id}", s.handleDelete)

	mux.HandleFunc("GET /raw/{id}", func(w http.ResponseWriter, r *http.Request) { s.serveContent(w, r, modeRaw) })
	mux.HandleFunc("GET /p/{id}", func(w http.ResponseWriter, r *http.Request) { s.serveContent(w, r, modePreview) })
	mux.HandleFunc("GET /d/{id}", func(w http.ResponseWriter, r *http.Request) { s.serveContent(w, r, modeDownload) })

	mux.Handle("GET /", s.spaHandler())

	return s.securityHeaders(mux)
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Frame-Options", "SAMEORIGIN")
		next.ServeHTTP(w, r)
	})
}

// spaHandler serves the embedded frontend and falls back to index.html so
// that client side routes such as /s/Ab3xK9 survive a hard refresh.
func (s *Server) spaHandler() http.Handler {
	fileServer := http.FileServer(http.FS(s.assets))
	index, indexErr := fs.ReadFile(s.assets, "index.html")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		// Unknown API or content endpoints must not fall through to the SPA.
		if first, _, _ := strings.Cut(name, "/"); first == "api" || first == "raw" || first == "p" || first == "d" {
			writeError(w, http.StatusNotFound, "not found")
			return
		}
		if name == "" {
			name = "index.html"
		}
		if _, err := fs.Stat(s.assets, name); err != nil || name == "index.html" {
			// Serve the shell directly: http.FileServer would 301 /index.html.
			if indexErr != nil {
				http.Error(w, "frontend not built", http.StatusNotFound)
				return
			}
			w.Header().Set("Cache-Control", "no-cache")
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write(index)
			return
		} else if strings.HasPrefix(name, "assets/") {
			// Vite emits content hashed file names, so they are immutable.
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		fileServer.ServeHTTP(w, r)
	})
}

func (s *Server) handleConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"max_upload_bytes":      s.cfg.MaxUploadBytes,
		"upload_token_required": s.cfg.UploadToken != "",
		"max_ttl_seconds":       int64(s.cfg.MaxTTL.Seconds()),
		"default_ttl_seconds":   int64(s.cfg.DefaultTTL.Seconds()),
	})
}

// baseURL returns the externally reachable origin for generated links.
func (s *Server) baseURL(r *http.Request) string {
	if s.cfg.BaseURL != "" {
		return strings.TrimRight(s.cfg.BaseURL, "/")
	}
	scheme := "http"
	if r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	host := r.Host
	if fwd := r.Header.Get("X-Forwarded-Host"); fwd != "" {
		host = fwd
	}
	return scheme + "://" + host
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

// attemptLimiter throttles password guessing on a per share basis.
type attemptLimiter struct {
	mu       sync.Mutex
	attempts map[string][]time.Time
}

func newAttemptLimiter() *attemptLimiter {
	return &attemptLimiter{attempts: map[string][]time.Time{}}
}

const (
	maxAttempts = 10
	attemptSpan = 5 * time.Minute
)

func (l *attemptLimiter) allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	kept := l.attempts[key][:0]
	for _, t := range l.attempts[key] {
		if now.Sub(t) < attemptSpan {
			kept = append(kept, t)
		}
	}
	l.attempts[key] = kept
	return len(kept) < maxAttempts
}

func (l *attemptLimiter) fail(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.attempts[key] = append(l.attempts[key], time.Now())
	if len(l.attempts) > 4096 {
		l.attempts = map[string][]time.Time{}
	}
}

func (l *attemptLimiter) reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.attempts, key)
}
