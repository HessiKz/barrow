package handlers

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/go-chi/chi/v5"
)

const maxStreamsPerUser = 4

var (
	streamMu     sync.Mutex
	streamCount  = map[string]int{}
	streamsDone  = make(chan struct{})
	closeStreams sync.Once
)

// CloseStreams ends every live stream so the server can shut down.
func CloseStreams() { closeStreams.Do(func() { close(streamsDone) }) }

func acquireStream(user string) bool {
	streamMu.Lock()
	defer streamMu.Unlock()
	if streamCount[user] >= maxStreamsPerUser {
		return false
	}
	streamCount[user]++
	return true
}

func releaseStream(user string) {
	streamMu.Lock()
	defer streamMu.Unlock()
	if streamCount[user]--; streamCount[user] <= 0 {
		delete(streamCount, user)
	}
}

func orderFinished(status string) bool {
	switch status {
	case "delivered", "cancelled", "paid", "closed":
		return true
	}
	return false
}

var sseInterval = 3 * time.Second

// OrderLocationSSE streams the courier position to the participants of an
// active order. A finished order answers 204, which stops EventSource retries.
func OrderLocationSSE(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	o, err := db.GetOrder(ctx, dbPool(), chi.URLParam(r, "id"))
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if !isOrderParticipant(c, o) {
		writeErr(w, 403, "forbidden")
		return
	}
	if orderFinished(o.Status) {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		writeErr(w, 500, "SSE not supported")
		return
	}
	if !acquireStream(c.Sub) {
		writeErr(w, 429, tooManyFA)
		return
	}
	defer releaseStream(c.Sub)

	// The server's read and write timeouts must not cut a live stream.
	rc := http.NewResponseController(w)
	_ = rc.SetReadDeadline(time.Time{})
	_ = rc.SetWriteDeadline(time.Time{})

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")

	ticker := time.NewTicker(sseInterval)
	defer ticker.Stop()
	fmt.Fprint(w, "data: {\"event\":\"connected\"}\n\n")

	send := func(ctx context.Context) bool {
		current, err := db.GetOrder(ctx, dbPool(), o.ID)
		// A courier who gave the order up stops seeing it.
		if err != nil || !isOrderParticipant(c, current) {
			return false
		}
		if orderFinished(current.Status) {
			fmt.Fprintf(w, "data: {\"event\":\"end\",\"status\":%q}\n\n", current.Status)
			flusher.Flush()
			return false
		}
		if current.CourierID == nil {
			fmt.Fprint(w, ": waiting\n\n")
		} else if loc, err := db.GetLatestLocationForOrder(ctx, dbPool(), o.ID); err == nil {
			fmt.Fprintf(w, "data: %s\n\n", loc)
		} else {
			fmt.Fprint(w, ": waiting\n\n")
		}
		flusher.Flush()
		return true
	}

	for open := send(ctx); open; {
		select {
		case <-ctx.Done():
			return
		case <-streamsDone:
			return
		case <-ticker.C:
			open = send(ctx)
		}
	}
}
