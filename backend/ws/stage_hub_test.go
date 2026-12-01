package ws

import (
	"encoding/json"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestStageHubSendsInitialStateAndBroadcastsLeaderChanges(t *testing.T) {
	hub := NewStageHub()
	hub.SetState(StageState{SetlistID: "setlist-a", SongID: "song-a"})
	server := httptest.NewServer(hub)
	defer server.Close()
	url := "ws" + server.URL[len("http"):]

	leader := dialStageClient(t, url)
	defer leader.Close()
	secondLeader := dialStageClient(t, url)
	defer secondLeader.Close()
	follower := dialStageClient(t, url)
	defer follower.Close()

	assertStageState(t, leader, "setlist-a", "song-a", 0)
	assertStageState(t, secondLeader, "setlist-a", "song-a", 0)
	assertStageState(t, follower, "setlist-a", "song-a", 0)

	if err := leader.WriteJSON(map[string]any{
		"type":      "CHANGE_SONG",
		"setlistId": "setlist-a",
		"songId":    "song-b",
	}); err != nil {
		t.Fatalf("send change-song command: %v", err)
	}
	assertStageState(t, leader, "setlist-a", "song-b", 0)
	assertStageState(t, secondLeader, "setlist-a", "song-b", 0)
	assertStageState(t, follower, "setlist-a", "song-b", 0)

	if err := leader.WriteJSON(map[string]any{"type": "TRANSPOSE", "transpose": -2}); err != nil {
		t.Fatalf("send transpose command: %v", err)
	}
	assertStageState(t, leader, "setlist-a", "song-b", -2)
	assertStageState(t, secondLeader, "setlist-a", "song-b", -2)
	assertStageState(t, follower, "setlist-a", "song-b", -2)

	speed := 2.5
	if err := secondLeader.WriteJSON(map[string]any{
		"type":        "AUTO_SCROLL",
		"autoScroll":  true,
		"scrollSpeed": speed,
	}); err != nil {
		t.Fatalf("send auto-scroll command: %v", err)
	}
	assertStageAutoScroll(t, leader, true, speed)
	assertStageAutoScroll(t, secondLeader, true, speed)
	assertStageAutoScroll(t, follower, true, speed)

	scrollOffset := 0.4
	scrollLine := 7
	if err := leader.WriteJSON(map[string]any{
		"type":         "SCROLL_POSITION",
		"scrollLine":   scrollLine,
		"scrollOffset": scrollOffset,
	}); err != nil {
		t.Fatalf("send scroll-position command: %v", err)
	}
	assertStageScrollPosition(t, leader, scrollLine, scrollOffset)
	assertStageScrollPosition(t, secondLeader, scrollLine, scrollOffset)
	assertStageScrollPosition(t, follower, scrollLine, scrollOffset)

	for line := 0; line < 60; line++ {
		if err := leader.WriteJSON(map[string]any{
			"type":         "SCROLL_POSITION",
			"scrollLine":   line,
			"scrollOffset": float64(line) / 100,
		}); err != nil {
			t.Fatalf("send scroll-position burst: %v", err)
		}
	}
	if err := follower.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("set websocket read deadline: %v", err)
	}
	for {
		var state StageState
		if err := follower.ReadJSON(&state); err != nil {
			t.Fatalf("read latest Stage Hub scroll position: %v", err)
		}
		if state.ScrollLine == 59 {
			if state.Type != "STATE_UPDATE" || state.ScrollOffset != 0.59 || state.UpdatedAt == 0 {
				t.Fatalf("unexpected latest scroll position: %+v", state)
			}
			break
		}
		if state.ScrollLine > 59 {
			t.Fatalf("received an out-of-order scroll position: %+v", state)
		}
	}
}

func TestStageHubCarriesTheCategoryOfARepeatedSong(t *testing.T) {
	hub := NewStageHub()
	hub.applyCommand(command{Type: "CHANGE_SONG", SetlistID: "gig", SongID: "reprise", CategoryID: "encore"})
	state := hub.Snapshot()
	if state.SongID != "reprise" || state.CategoryID != "encore" {
		t.Fatalf("state = %+v, want the song and its Encore category", state)
	}
	hub.applyCommand(command{Type: "CHANGE_SONG", SetlistID: "gig", SongID: "opener"})
	if got := hub.Snapshot().CategoryID; got != "" {
		t.Fatalf("category %q leaked from the previous song to a client that sent none", got)
	}
}

func TestStageHubCapHoldsUnderSimultaneousConnects(t *testing.T) {
	hub := NewStageHub()
	server := httptest.NewServer(hub)
	defer server.Close()
	url := "ws" + server.URL[len("http"):]

	var mu sync.Mutex
	accepted := make([]*websocket.Conn, 0, maxClients+20)
	var wg sync.WaitGroup
	for range maxClients + 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			connection, _, err := websocket.DefaultDialer.Dial(url, nil)
			if err != nil {
				return
			}
			mu.Lock()
			accepted = append(accepted, connection)
			mu.Unlock()
		}()
	}
	wg.Wait()
	defer func() {
		for _, connection := range accepted {
			connection.Close()
		}
	}()
	if len(accepted) != maxClients {
		t.Fatalf("%d simultaneous connections were accepted, want exactly %d", len(accepted), maxClients)
	}
}

func TestStageHubSongChangeCarriesThatSongsKey(t *testing.T) {
	hub := NewStageHub()
	up := 2
	hub.applyCommand(command{Type: "TRANSPOSE", Transpose: &up})
	written := 0
	hub.applyCommand(command{Type: "CHANGE_SONG", SetlistID: "gig", SongID: "next", Transpose: &written})
	if got := hub.Snapshot().Transpose; got != 0 {
		t.Fatalf("new song kept the previous song's key: transpose %d", got)
	}
	hub.applyCommand(command{Type: "TRANSPOSE", Transpose: &up})
	hub.applyCommand(command{Type: "CHANGE_SONG", SetlistID: "gig", SongID: "older-client"})
	if got := hub.Snapshot().Transpose; got != up {
		t.Fatalf("a song change without a key changed the transpose to %d", got)
	}
}

func TestStageHubIgnoresOutOfRangeTranspose(t *testing.T) {
	hub := NewStageHub()
	hub.SetState(StageState{SetlistID: "setlist-a", SongID: "song-a"})
	for _, transpose := range []int{-500, 13, -13} {
		hub.applyCommand(command{Type: "TRANSPOSE", Transpose: &transpose})
		if got := hub.Snapshot().Transpose; got != 0 {
			t.Fatalf("transpose %d was applied (state now %d), want it ignored", transpose, got)
		}
	}
	valid := -12
	hub.applyCommand(command{Type: "TRANSPOSE", Transpose: &valid})
	if got := hub.Snapshot().Transpose; got != valid {
		t.Fatalf("transpose = %d, want %d", got, valid)
	}
}

func TestStageHubRejectsConnectionsBeyondCapacity(t *testing.T) {
	hub := NewStageHub()
	server := httptest.NewServer(hub)
	defer server.Close()
	url := "ws" + server.URL[len("http"):]

	connections := make([]*websocket.Conn, 0, maxClients)
	defer func() {
		for _, connection := range connections {
			connection.Close()
		}
	}()
	for range maxClients {
		connections = append(connections, dialStageClient(t, url))
	}
	for _, connection := range connections {
		assertStageState(t, connection, "", "", 0)
	}
	_, response, err := websocket.DefaultDialer.Dial(url, nil)
	if err == nil {
		t.Fatal("connection beyond capacity was accepted")
	}
	if response == nil || response.StatusCode != 503 {
		t.Fatalf("over-capacity response = %v, want HTTP 503", response)
	}
}

func assertStageAutoScroll(t *testing.T, connection *websocket.Conn, enabled bool, speed float64) {
	t.Helper()
	if err := connection.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("set websocket read deadline: %v", err)
	}
	var state StageState
	if err := connection.ReadJSON(&state); err != nil {
		t.Fatalf("read Stage Hub auto-scroll state: %v", err)
	}
	if state.Type != "STATE_UPDATE" || state.AutoScroll != enabled || state.ScrollSpeed != speed || state.UpdatedAt == 0 {
		t.Fatalf("unexpected auto-scroll state: %+v", state)
	}
}

func assertStageScrollPosition(t *testing.T, connection *websocket.Conn, line int, offset float64) {
	t.Helper()
	if err := connection.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("set websocket read deadline: %v", err)
	}
	var state StageState
	if err := connection.ReadJSON(&state); err != nil {
		t.Fatalf("read Stage Hub scroll position: %v", err)
	}
	if state.Type != "STATE_UPDATE" || state.ScrollLine != line || state.ScrollOffset != offset || state.UpdatedAt == 0 {
		t.Fatalf("unexpected scroll position state: %+v", state)
	}
}

func dialStageClient(t *testing.T, url string) *websocket.Conn {
	t.Helper()
	connection, response, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		if response != nil {
			t.Fatalf("connect Stage Hub (HTTP %d): %v", response.StatusCode, err)
		}
		t.Fatalf("connect Stage Hub: %v", err)
	}
	return connection
}

func assertStageState(t *testing.T, connection *websocket.Conn, setlistID, songID string, transpose int) {
	t.Helper()
	if err := connection.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("set websocket read deadline: %v", err)
	}
	var state StageState
	if err := connection.ReadJSON(&state); err != nil {
		t.Fatalf("read Stage Hub state: %v", err)
	}
	encoded, err := json.Marshal(state)
	if err != nil {
		t.Fatalf("marshal state for assertion: %v", err)
	}
	if state.Type != "STATE_UPDATE" || state.SetlistID != setlistID || state.SongID != songID || state.Transpose != transpose || state.UpdatedAt == 0 {
		t.Fatalf("unexpected state %s", encoded)
	}
}
