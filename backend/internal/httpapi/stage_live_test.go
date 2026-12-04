package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/models"
	stagews "setlist-builder/backend/ws"
)

var testSessions = map[string]models.User{
	"leader-token": {Role: "leader", BandID: "band-1"},
	"admin-token":  {Role: "admin", BandID: "band-1"},
	"member-token": {Role: "member", BandID: "band-1"},
	"other-band":   {Role: "member", BandID: "band-2"},
	"no-band":      {Role: "member"},
}

func fakeSessionLookup(_ context.Context, token string) (models.User, error) {
	user, ok := testSessions[token]
	if !ok {
		return models.User{}, database.ErrNotFound
	}
	return user, nil
}

func newStageLiveServer(t *testing.T) (string, *stagews.BandHubs) {
	t.Helper()
	hubs := stagews.NewBandHubs()
	server := httptest.NewServer(stageLiveHandler(fakeSessionLookup, hubs))
	t.Cleanup(server.Close)
	return "ws" + server.URL[len("http"):], hubs
}

func dialLive(t *testing.T, url string) *websocket.Conn {
	t.Helper()
	connection, response, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		if response != nil {
			t.Fatalf("connect live sync (HTTP %d): %v", response.StatusCode, err)
		}
		t.Fatalf("connect live sync: %v", err)
	}
	t.Cleanup(func() { connection.Close() })
	return connection
}

func signIn(t *testing.T, connection *websocket.Conn, token string) {
	t.Helper()
	if err := connection.WriteJSON(map[string]string{"type": "AUTH", "token": token}); err != nil {
		t.Fatalf("send sign-in: %v", err)
	}
}

func readLiveState(t *testing.T, connection *websocket.Conn) stagews.StageState {
	t.Helper()
	if err := connection.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("set read deadline: %v", err)
	}
	var state stagews.StageState
	if err := connection.ReadJSON(&state); err != nil {
		t.Fatalf("read live state: %v", err)
	}
	return state
}

func expectClose(t *testing.T, connection *websocket.Conn, code int) {
	t.Helper()
	if err := connection.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("set read deadline: %v", err)
	}
	_, _, err := connection.ReadMessage()
	if !websocket.IsCloseError(err, code) {
		t.Fatalf("got %v, want close code %d", err, code)
	}
}

func TestStageLiveClosesConnectionsThatDoNotSignIn(t *testing.T) {
	url, _ := newStageLiveServer(t)
	cases := map[string]any{
		"unknown token": map[string]string{"type": "AUTH", "token": "stolen-guess"},
		"empty token":   map[string]string{"type": "AUTH", "token": ""},
		"wrong message": map[string]string{"type": "CHANGE_SONG", "songId": "x"},
		"not JSON":      "hello",
	}
	for name, first := range cases {
		t.Run(name, func(t *testing.T) {
			connection := dialLive(t, url)
			var err error
			if text, ok := first.(string); ok {
				err = connection.WriteMessage(websocket.TextMessage, []byte(text))
			} else {
				err = connection.WriteJSON(first)
			}
			if err != nil {
				t.Fatalf("send first message: %v", err)
			}
			expectClose(t, connection, closeSignInRequired)
		})
	}
}

func TestStageLiveClosesAccountsWithoutABand(t *testing.T) {
	url, _ := newStageLiveServer(t)
	connection := dialLive(t, url)
	signIn(t, connection, "no-band")
	expectClose(t, connection, closeNotInBand)
}

func TestStageLiveLetsLeadersAndAdminsSteerTheirOwnBandOnly(t *testing.T) {
	url, _ := newStageLiveServer(t)
	member := dialLive(t, url)
	signIn(t, member, "member-token")
	readLiveState(t, member)
	otherBand := dialLive(t, url)
	signIn(t, otherBand, "other-band")
	readLiveState(t, otherBand)

	for _, token := range []string{"leader-token", "admin-token"} {
		t.Run(token, func(t *testing.T) {
			steering := dialLive(t, url)
			signIn(t, steering, token)
			readLiveState(t, steering)
			songID := "song-from-" + token
			if err := steering.WriteJSON(map[string]string{"type": "CHANGE_SONG", "setlistId": "gig", "songId": songID}); err != nil {
				t.Fatalf("send song change: %v", err)
			}
			if got := readLiveState(t, member).SongID; got != songID {
				t.Fatalf("member is on %q, want %q", got, songID)
			}
		})
	}

	// Band 2's device must have received nothing from band 1's song changes.
	if err := otherBand.SetReadDeadline(time.Now().Add(300 * time.Millisecond)); err != nil {
		t.Fatalf("set read deadline: %v", err)
	}
	var leaked stagews.StageState
	if err := otherBand.ReadJSON(&leaked); err == nil {
		t.Fatalf("band 2 received band 1's state: %+v", leaked)
	}
}

func TestStageLiveMembersOnlyFollow(t *testing.T) {
	url, hubs := newStageLiveServer(t)
	hubs.Hub("band-1").SetState(stagews.StageState{SetlistID: "gig", SongID: "opener"})
	member := dialLive(t, url)
	signIn(t, member, "member-token")
	readLiveState(t, member)
	if err := member.WriteJSON(map[string]string{"type": "CHANGE_SONG", "setlistId": "gig", "songId": "hijack"}); err != nil {
		t.Fatalf("send member song change: %v", err)
	}
	leader := dialLive(t, url)
	signIn(t, leader, "leader-token")
	if got := readLiveState(t, leader).SongID; got != "opener" {
		t.Fatalf("a member moved the band to %q", got)
	}
	if err := leader.WriteJSON(map[string]string{"type": "CHANGE_SONG", "setlistId": "gig", "songId": "second"}); err != nil {
		t.Fatalf("send leader song change: %v", err)
	}
	// Had the hub applied the member's command at any point, the member
	// would read a "hijack" update before or after the leader's.
	if got := readLiveState(t, member).SongID; got != "second" {
		t.Fatalf("member read %q, want the leader's song", got)
	}
	expectSilence(t, member)
}

func expectSilence(t *testing.T, connection *websocket.Conn) {
	t.Helper()
	if err := connection.SetReadDeadline(time.Now().Add(300 * time.Millisecond)); err != nil {
		t.Fatalf("set read deadline: %v", err)
	}
	var state stagews.StageState
	if err := connection.ReadJSON(&state); err == nil {
		t.Fatalf("unexpected update: %+v", state)
	}
}

// mutableSessions lets a test end a session or change a role mid-gig.
type mutableSessions struct {
	mu    sync.Mutex
	users map[string]models.User
	fail  bool
}

func (m *mutableSessions) lookup(_ context.Context, token string) (models.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.fail {
		return models.User{}, errors.New("database unreachable")
	}
	user, ok := m.users[token]
	if !ok {
		return models.User{}, database.ErrNotFound
	}
	return user, nil
}

func (m *mutableSessions) set(token string, user *models.User) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if user == nil {
		delete(m.users, token)
		return
	}
	m.users[token] = *user
}

func newMutableLiveServer(t *testing.T, recheck time.Duration) (string, *mutableSessions) {
	t.Helper()
	previous := stageRecheckInterval
	stageRecheckInterval = recheck
	t.Cleanup(func() { stageRecheckInterval = previous })
	sessions := &mutableSessions{users: map[string]models.User{
		"leader-token": {ID: "leader", Role: "leader", BandID: "band-1"},
		"member-token": {ID: "member", Role: "member", BandID: "band-1"},
	}}
	server := httptest.NewServer(stageLiveHandler(sessions.lookup, stagews.NewBandHubs()))
	t.Cleanup(server.Close)
	return "ws" + server.URL[len("http"):], sessions
}

func TestStageLiveClosesWithSignInRequiredWhenNoSignInArrives(t *testing.T) {
	previous := stageSignInWait
	stageSignInWait = 200 * time.Millisecond
	t.Cleanup(func() { stageSignInWait = previous })
	url, _ := newStageLiveServer(t)
	connection := dialLive(t, url)
	// Says nothing: the app has no token stored.
	expectClose(t, connection, closeSignInRequired)
}

func TestStageLiveClosesWhenASessionEndsMidGig(t *testing.T) {
	url, sessions := newMutableLiveServer(t, 100*time.Millisecond)
	member := dialLive(t, url)
	signIn(t, member, "member-token")
	readLiveState(t, member)
	sessions.set("member-token", nil) // signed out, removed, or expired
	expectClose(t, member, closeSignInRequired)
}

func TestStageLiveReconnectsADeviceWhoseRoleChanged(t *testing.T) {
	url, sessions := newMutableLiveServer(t, 100*time.Millisecond)
	leader := dialLive(t, url)
	signIn(t, leader, "leader-token")
	readLiveState(t, leader)
	sessions.set("leader-token", &models.User{ID: "leader", Role: "member", BandID: "band-1"})
	// The app reconnects on this code, and the new role applies then.
	expectClose(t, leader, websocket.CloseServiceRestart)
}

func TestStageLiveKeepsDevicesConnectedWhenTheDatabaseBlips(t *testing.T) {
	url, sessions := newMutableLiveServer(t, 50*time.Millisecond)
	member := dialLive(t, url)
	signIn(t, member, "member-token")
	readLiveState(t, member)
	sessions.mu.Lock()
	sessions.fail = true
	sessions.mu.Unlock()
	expectSilence(t, member)
}

func TestStageLiveTellsTheDeviceWhenTheSignInCannotBeChecked(t *testing.T) {
	sessions := &mutableSessions{users: map[string]models.User{}, fail: true}
	server := httptest.NewServer(stageLiveHandler(sessions.lookup, stagews.NewBandHubs()))
	t.Cleanup(server.Close)
	connection := dialLive(t, "ws"+server.URL[len("http"):])
	signIn(t, connection, "any-token")
	expectClose(t, connection, websocket.CloseInternalServerErr)
}

func TestStageLiveLimitsScreensPerAccount(t *testing.T) {
	url, _ := newMutableLiveServer(t, time.Hour)
	screens := make([]*websocket.Conn, 0, maxStageDevicesPerAccount)
	for range maxStageDevicesPerAccount {
		screen := dialLive(t, url)
		signIn(t, screen, "member-token")
		readLiveState(t, screen)
		screens = append(screens, screen)
	}
	newest := dialLive(t, url)
	signIn(t, newest, "member-token")
	readLiveState(t, newest)
	// The oldest screen makes room, so one account cannot fill the band's hub.
	expectClose(t, screens[0], closeReplaced)
	expectSilence(t, screens[1])
}

func TestStageLiveUpgradesThroughTheWholeRouter(t *testing.T) {
	// A real upgrade through every middleware: the first message is not a
	// sign-in, so the answer is "sign in", which needs no database.
	server := httptest.NewServer(NewRouter(&database.MongoDB{}, RouterOptions{}))
	t.Cleanup(server.Close)
	connection := dialLive(t, "ws"+server.URL[len("http"):]+"/api/stage/live")
	if err := connection.WriteMessage(websocket.TextMessage, []byte("hello")); err != nil {
		t.Fatalf("send first message: %v", err)
	}
	expectClose(t, connection, closeSignInRequired)
}

func TestStageLiveRouteIsNotBehindTheHeaderSignIn(t *testing.T) {
	// Browsers cannot put an Authorization header on a WebSocket, so the
	// route must reach the live handler, which checks the sign-in itself. A
	// plain GET (no upgrade) proves it: the live handler answers 400, the
	// header sign-in would answer 401.
	router := NewRouter(&database.MongoDB{}, RouterOptions{})
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/stage/live", nil))
	if response.Code != http.StatusBadRequest {
		t.Fatalf("GET /api/stage/live = %d, want 400 from the WebSocket handshake", response.Code)
	}
}

func TestNotifyStageOnContentChange(t *testing.T) {
	cases := []struct {
		method string
		path   string
		status int
		want   bool
	}{
		{http.MethodPost, "/api/admin/songs", http.StatusCreated, true},
		{http.MethodPut, "/api/admin/songs/abc", http.StatusOK, true},
		{http.MethodDelete, "/api/admin/songs/abc", http.StatusNoContent, true},
		{http.MethodPost, "/api/admin/setlists", http.StatusOK, true},
		{http.MethodGet, "/api/admin/songs", http.StatusOK, false},
		{http.MethodPost, "/api/admin/songs", http.StatusBadRequest, false},
		{http.MethodPost, "/api/admin/team-code", http.StatusOK, false},
		{http.MethodPut, "/api/admin/members/abc/role", http.StatusOK, false},
	}
	for _, tc := range cases {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			hubs := stagews.NewBandHubs()
			hub := hubs.Hub("band-1")
			handler := notifyStageOnContentChange(hubs, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(tc.status)
			}))
			request := httptest.NewRequest(tc.method, tc.path, nil)
			request = request.WithContext(context.WithValue(request.Context(), userContextKey{}, models.User{BandID: "band-1"}))
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != tc.status {
				t.Fatalf("status %d was changed to %d", tc.status, response.Code)
			}
			if got := hub.Snapshot().ContentVersion != 0; got != tc.want {
				t.Fatalf("band told about a change = %v, want %v", got, tc.want)
			}
		})
	}
}
