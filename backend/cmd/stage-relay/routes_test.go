package main

import (
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/gorilla/websocket"

	stagews "setlist-builder/backend/ws"
)

func TestRelayServesLiveSyncOnBothPaths(t *testing.T) {
	_, store, hub, _ := newTestRelay(t)
	hub.SetState(stagews.StageState{SetlistID: "gig", SongID: "opener"})
	frontend := fstest.MapFS{"index.html": {Data: []byte("<!doctype html>")}}
	server := httptest.NewServer(relayRoutes(store, hub, frontend))
	defer server.Close()
	base := "ws" + strings.TrimPrefix(server.URL, "http")

	// The app's path, and /ws for pages built before it.
	for _, path := range []string{"/api/stage/live", "/ws"} {
		t.Run(path, func(t *testing.T) {
			connection, _, err := websocket.DefaultDialer.Dial(base+path, nil)
			if err != nil {
				t.Fatalf("connect %s: %v", path, err)
			}
			defer connection.Close()
			// The app signs in first on every server; the relay ignores it.
			if err := connection.WriteJSON(map[string]string{"type": "AUTH", "token": "band-token"}); err != nil {
				t.Fatalf("send sign-in: %v", err)
			}
			if err := connection.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
				t.Fatalf("set read deadline: %v", err)
			}
			var state stagews.StageState
			if err := connection.ReadJSON(&state); err != nil {
				t.Fatalf("read state on %s: %v", path, err)
			}
			if state.SongID != "opener" {
				t.Fatalf("state on %s = %+v, want the opener", path, state)
			}
		})
	}
}
