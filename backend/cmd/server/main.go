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
	// Before serving, so members are matched in the new form from the first
	// request. A failure does not stop the API: sign-in still finds accounts
	// in their old form, and the migration tries again at the next start.
	phoneReport, err := db.MigratePhoneNumbers(context.Background())
	if err != nil {
		log.Printf("warning: migrating stored phone numbers stopped part way (it will run again at the next start): %v", err)
	}
	if phoneReport.Changed() {
		log.Printf("phone numbers (region %s): %d rewritten to the international form, %d duplicate accounts merged %v, %d left unchanged because another band's Leader holds the number %v",
			cfg.PhoneRegion, phoneReport.Updated, len(phoneReport.Merged), phoneReport.Merged, len(phoneReport.Skipped), phoneReport.Skipped)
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
