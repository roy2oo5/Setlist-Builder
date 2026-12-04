package ws

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// attachServer serves a hub the way the hosted API does: the connection is
// upgraded outside the hub and handed over with the client's permission.
func attachServer(t *testing.T, hub *StageHub) (leaderURL, followerURL string) {
	t.Helper()
	upgrader := websocket.Upgrader{}
	mux := http.NewServeMux()
	attach := func(canLead bool) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			connection, err := upgrader.Upgrade(w, r, nil)
			if err != nil {
				return
			}
			hub.Attach(connection, canLead)
		}
	}
	mux.HandleFunc("/leader", attach(true))
	mux.HandleFunc("/follower", attach(false))
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	base := "ws" + server.URL[len("http"):]
	return base + "/leader", base + "/follower"
}

func TestBandHubsGiveEachBandItsOwnHub(t *testing.T) {
	hubs := NewBandHubs()
	first := hubs.Hub("band-a")
	if hubs.Hub("band-a") != first {
		t.Fatal("the same band got two different hubs")
	}
	other := hubs.Hub("band-b")
	if other == first {
		t.Fatal("two bands share one hub")
	}
	first.applyCommand(command{Type: "CHANGE_SONG", SetlistID: "gig-a", SongID: "song-a"})
	if got := other.Snapshot().SongID; got != "" {
		t.Fatalf("band B's hub moved to %q when band A changed song", got)
	}
}

func TestStageHubIgnoresCommandsFromFollowOnlyClients(t *testing.T) {
	hub := NewStageHub()
	hub.SetState(StageState{SetlistID: "gig", SongID: "opener"})
	leaderURL, followerURL := attachServer(t, hub)

	member := dialStageClient(t, followerURL)
	defer member.Close()
	assertStageState(t, member, "gig", "opener", 0)
	if err := member.WriteJSON(map[string]any{"type": "CHANGE_SONG", "setlistId": "gig", "songId": "hijack"}); err != nil {
		t.Fatalf("send member command: %v", err)
	}

	leader := dialStageClient(t, leaderURL)
	defer leader.Close()
	// The leader connects after the member's command was read: if the hub had
	// applied it, the leader's first state would already say "hijack".
	assertStageState(t, leader, "gig", "opener", 0)
	if err := leader.WriteJSON(map[string]any{"type": "CHANGE_SONG", "setlistId": "gig", "songId": "second"}); err != nil {
		t.Fatalf("send leader command: %v", err)
	}
	assertStageState(t, member, "gig", "second", 0)
}

func TestStageHubMarkContentChangedSendsANewerVersion(t *testing.T) {
	hub := NewStageHub()
	_, followerURL := attachServer(t, hub)
	member := dialStageClient(t, followerURL)
	defer member.Close()
	initial := readStageState(t, member)

	hub.MarkContentChanged()
	first := readStageState(t, member)
	if first.ContentVersion <= initial.ContentVersion {
		t.Fatalf("content version %d did not move past %d", first.ContentVersion, initial.ContentVersion)
	}
	hub.MarkContentChanged()
	second := readStageState(t, member)
	if second.ContentVersion <= first.ContentVersion {
		t.Fatalf("second change has version %d, not newer than %d", second.ContentVersion, first.ContentVersion)
	}
}

func TestBandHubsMarkContentChangedTouchesOnlyThatBand(t *testing.T) {
	hubs := NewBandHubs()
	bandA := hubs.Hub("band-a")
	bandB := hubs.Hub("band-b")
	hubs.MarkContentChanged("band-a")
	if bandA.Snapshot().ContentVersion == 0 {
		t.Fatal("band A was not told its songs changed")
	}
	if bandB.Snapshot().ContentVersion != 0 {
		t.Fatal("band B was told about band A's change")
	}
	// A band nobody has opened Stage View for needs no hub.
	hubs.MarkContentChanged("band-without-devices")
	hubs.mu.Lock()
	_, created := hubs.hubs["band-without-devices"]
	hubs.mu.Unlock()
	if created {
		t.Fatal("a content change created a hub for a band with no devices")
	}
}

func TestStageHubAttachRefusesConnectionsBeyondCapacity(t *testing.T) {
	hub := NewStageHub()
	_, followerURL := attachServer(t, hub)
	connections := make([]*websocket.Conn, 0, maxClients)
	defer func() {
		for _, connection := range connections {
			connection.Close()
		}
	}()
	for range maxClients {
		connection := dialStageClient(t, followerURL)
		connections = append(connections, connection)
		readStageState(t, connection)
	}
	extra := dialStageClient(t, followerURL)
	defer extra.Close()
	if err := extra.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("set read deadline: %v", err)
	}
	_, _, err := extra.ReadMessage()
	if !websocket.IsCloseError(err, websocket.CloseTryAgainLater) {
		t.Fatalf("connection beyond capacity got %v, want close code %d", err, websocket.CloseTryAgainLater)
	}
}

func readStageState(t *testing.T, connection *websocket.Conn) StageState {
	t.Helper()
	if err := connection.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("set websocket read deadline: %v", err)
	}
	var state StageState
	if err := connection.ReadJSON(&state); err != nil {
		t.Fatalf("read Stage Hub state: %v", err)
	}
	return state
}
