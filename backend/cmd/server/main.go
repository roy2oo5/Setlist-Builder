package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"setlist-builder/backend/internal/config"
	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/httpapi"
	"setlist-builder/backend/internal/httpx"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load configuration: %v", err)
	}
	if cfg.OnFly && cfg.TrustedProxySecret == "" {
		// Behind the Cloudflare Worker every visitor would then share the
		// Worker's address, and so one sign-in allowance.
		log.Printf("warning: TRUSTED_PROXY_SECRET is not set; the sign-in rate limit cannot tell visitors apart behind the Cloudflare Worker")
	}

	db, err := database.Connect(context.Background(), cfg)
	if err != nil {
		log.Fatalf("connect to MongoDB: %v", err)
	}
	if err := db.EnsureCollections(context.Background()); err != nil {
		log.Fatalf("initialize MongoDB collections: %v", err)
	}
	defer func() {
		closeCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := db.Close(closeCtx); err != nil {
			log.Printf("close MongoDB connection: %v", err)
		}
	}()

	router := httpapi.NewRouter(db, httpapi.RouterOptions{
		AuthAttemptBurst:    cfg.AuthAttemptBurst,
		AuthAttemptInterval: cfg.AuthAttemptInterval,
		ProxyTrust:          httpx.ProxyTrust{Secret: cfg.TrustedProxySecret, Fly: cfg.OnFly},
	})
	server := &http.Server{
		Addr:              ":" + cfg.ServerPort,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		// Lyrics lookups call two upstream services with 8s timeouts each.
		WriteTimeout:   30 * time.Second,
		IdleTimeout:    120 * time.Second,
		MaxHeaderBytes: 64 << 10,
	}

	serverErrors := make(chan error, 1)
	go func() {
		log.Printf("API listening on http://localhost:%s", cfg.ServerPort)
		serverErrors <- server.ListenAndServe()
	}()

	shutdown := make(chan os.Signal, 1)
	signal.Notify(shutdown, os.Interrupt, syscall.SIGTERM)
	select {
	case err := <-serverErrors:
		if !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("HTTP server: %v", err)
		}
	case <-shutdown:
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			log.Printf("HTTP server shutdown: %v", err)
		}
	}
}
