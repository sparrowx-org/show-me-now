package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/sparrowx-org/show-me-now/internal/api"
	"github.com/sparrowx-org/show-me-now/internal/auth"
	"github.com/sparrowx-org/show-me-now/internal/config"
	"github.com/sparrowx-org/show-me-now/internal/store"
	"github.com/sparrowx-org/show-me-now/internal/webui"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	if err := run(log); err != nil {
		log.Error("fatal", "error", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg := config.Load()
	if err := os.MkdirAll(cfg.DataDir, 0o755); err != nil {
		return err
	}
	secret, err := cfg.EnsureSecret()
	if err != nil {
		return err
	}
	st, err := store.Open(cfg.DataDir)
	if err != nil {
		return err
	}
	defer st.Close()

	assets, err := webui.Assets()
	if err != nil {
		return err
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           api.New(cfg, st, auth.NewSigner(secret), assets, log).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       5 * time.Minute,
		WriteTimeout:      5 * time.Minute,
		IdleTimeout:       2 * time.Minute,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go cleanupLoop(ctx, st, cfg.CleanupInterval, log)

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", srv.Addr, "data", cfg.DataDir, "max_upload_mb", cfg.MaxUploadBytes>>20)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
		log.Info("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		return srv.Shutdown(shutdownCtx)
	}
}

// cleanupLoop removes expired shares in the background so that a share past
// its TTL disappears even if nobody ever opens it.
func cleanupLoop(ctx context.Context, st *store.Store, every time.Duration, log *slog.Logger) {
	if every <= 0 {
		every = 10 * time.Minute
	}
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			n, err := st.PurgeExpired()
			if err != nil {
				log.Warn("purge failed", "error", err)
				continue
			}
			if n > 0 {
				log.Info("purged expired shares", "count", n)
			}
		}
	}
}
