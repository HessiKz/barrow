package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/handlers"
	"github.com/barrow/api/internal/services/otp"
	"github.com/barrow/api/internal/services/storage"
	"github.com/go-chi/chi/v5/middleware"
)

const maxJSONBody = 1 << 20

// limitBody caps request bodies. Upload routes set their own larger caps.
func limitBody(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		upload := strings.HasSuffix(p, "/upload") || strings.HasSuffix(p, "/photos") ||
			strings.HasSuffix(p, "/avatar") || strings.HasSuffix(p, "/guardian-letter")
		if !upload && r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, maxJSONBody)
		}
		next.ServeHTTP(w, r)
	})
}

func checkStartup() {
	if _, err := storage.BaseDir(); err != nil {
		log.Fatalf("startup: %v", err)
	}
	if os.Getenv("OTP_DEV_CODE") != "" && os.Getenv("BARROW_ENV") != "staging" {
		log.Printf("startup: OTP_DEV_CODE is ignored because BARROW_ENV is not \"staging\"")
	}
}

// serve runs the API until SIGINT or SIGTERM, then drains it.
func serve(router http.Handler) {
	checkStartup()
	db.Init()
	otp.DefaultStore = db.OTPStore{Pool: db.Pool}

	// Loopback by default: the API is only ever reached through the Next.js
	// server on the same host, so there is no reason to expose it publicly.
	// Override with LISTEN_ADDR if that ever changes.
	addr := os.Getenv("LISTEN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	srv := &http.Server{
		Addr:              addr,
		Handler:           middleware.Recoverer(limitBody(router)),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       2 * time.Minute, // KYC video uploads
		WriteTimeout:      2 * time.Minute, // media playback; SSE clears it
		IdleTimeout:       2 * time.Minute,
		MaxHeaderBytes:    64 << 10,
	}
	srv.RegisterOnShutdown(handlers.CloseStreams)

	sweeper := make(chan struct{})
	go func() {
		defer close(sweeper)
		handlers.RunSweeper(ctx)
	}()

	dispatcher := make(chan struct{})
	go func() {
		defer close(dispatcher)
		handlers.RunDispatcher(ctx)
	}()

	drained := make(chan struct{})
	go func() {
		defer close(drained)
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdown); err != nil {
			log.Printf("shutdown: %v", err)
		}
		<-sweeper
		<-dispatcher
		handlers.WaitBackground(shutdown)
	}()

	log.Printf("barrow api listening on %s", addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("server error: %v", err)
	}
	<-drained
	db.Close()
}
