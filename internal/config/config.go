package config

import (
	"crypto/rand"
	"encoding/hex"
	"os"
	"path/filepath"
	"strconv"
	"time"
)

// Config holds every runtime knob, all sourced from environment variables so
// that the same binary works for local development and docker compose.
type Config struct {
	Port            string
	DataDir         string
	BaseURL         string
	UploadToken     string
	MaxUploadBytes  int64
	Secret          string
	CleanupInterval time.Duration
	MaxTTL          time.Duration
	DefaultTTL      time.Duration
}

const defaultMaxUpload = 50 << 20 // 50 MiB

func Load() Config {
	c := Config{
		Port:            env("PORT", "8080"),
		DataDir:         env("DATA_DIR", "data"),
		BaseURL:         env("BASE_URL", ""),
		UploadToken:     env("UPLOAD_TOKEN", ""),
		MaxUploadBytes:  envInt64("MAX_UPLOAD_BYTES", defaultMaxUpload),
		Secret:          env("SECRET", ""),
		CleanupInterval: time.Duration(envInt64("CLEANUP_INTERVAL_SECONDS", 600)) * time.Second,
		MaxTTL:          time.Duration(envInt64("MAX_TTL_DAYS", 365)) * 24 * time.Hour,
		DefaultTTL:      time.Duration(envInt64("DEFAULT_TTL_SECONDS", 86400)) * time.Second,
	}
	if c.MaxUploadBytes <= 0 {
		c.MaxUploadBytes = defaultMaxUpload
	}
	return c
}

// EnsureSecret returns the HMAC secret used to sign unlock cookies. When it is
// not provided through the environment it is generated once and persisted in
// the data directory so that restarts do not invalidate open sessions.
func (c Config) EnsureSecret() (string, error) {
	if c.Secret != "" {
		return c.Secret, nil
	}
	path := filepath.Join(c.DataDir, "secret")
	if b, err := os.ReadFile(path); err == nil && len(b) >= 32 {
		return string(b), nil
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	secret := hex.EncodeToString(buf)
	if err := os.MkdirAll(c.DataDir, 0o755); err != nil {
		return "", err
	}
	if err := os.WriteFile(path, []byte(secret), 0o600); err != nil {
		return "", err
	}
	return secret, nil
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envInt64(key string, fallback int64) int64 {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.ParseInt(v, 10, 64)
	if err != nil {
		return fallback
	}
	return n
}
