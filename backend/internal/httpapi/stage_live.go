package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/models"
	stagews "setlist-builder/backend/ws"
)

// Live sync on the hosted app: the same messages as the stage relay
// (backend/ws), with one hub per band. Browsers cannot send an
// Authorization header on a WebSocket, and a token in the URL would end up
// in proxy logs, so a device signs in with its first message:
//
//	{"type": "AUTH", "token": "<session token>"}
//
// Leaders and Admins steer their band; members only follow.

// Variables, not constants, so tests can shorten them.
var (
	// stageSignInWait is how long a new socket may take to sign in. The app
	// signs in as soon as the socket opens, so this is many round trips.
	stageSignInWait = 5 * time.Second
	// stageRecheckInterval is how often an open socket's sign-in and role
	// are checked again, so signing out, removal or a role change applies
	// mid-gig, not only at the next connect.
	stageRecheckInterval = time.Minute
)

const (
	// Live sync connection attempts per client IP: a burst, then one more
	// every interval.
	stageLiveAttemptBurst    = 20
	stageLiveAttemptInterval = 3 * time.Second

	stageLookupWait = 5 * time.Second
	stageCloseWait  = time.Second
	// maxStageSignInBytes is ample for {"type":"AUTH","token":"<64 hex>"}.
	maxStageSignInBytes = 512
	// maxStageHandshakes bounds sockets that are open but not signed in yet
	// (each holds a goroutine and small buffers). New ones get 503.
	maxStageHandshakes = 256
	// maxStageDevicesPerAccount bounds one account's screens (phone, tablet,
	// a stale socket after a network switch...). A new screen closes the
	// oldest, so one account can never fill its band's hub.
	maxStageDevicesPerAccount = 5

	// Close codes 4000-4999 are free for applications. The app stops
	// reconnecting on these, since trying again cannot succeed.
	closeSignInRequired = 4401
	closeNotInBand      = 4403
	closeReplaced       = 4409
)

type sessionLookup func(ctx context.Context, token string) (models.User, error)

type stageSignIn struct {
	Type  string `json:"type"`
	Token string `json:"token"`
}

type stageLive struct {
	lookup     sessionLookup
	hubs       *stagews.BandHubs
	upgrader   websocket.Upgrader
	handshakes atomic.Int32

	mu sync.Mutex
	// screens holds each account's open sockets, oldest first.
	screens map[string][]*websocket.Conn
}

func stageLiveHandler(lookup sessionLookup, hubs *stagews.BandHubs) http.Handler {
	return &stageLive{
		lookup: lookup,
		hubs:   hubs,
		upgrader: websocket.Upgrader{
			ReadBufferSize:  1024,
			WriteBufferSize: 1024,
			// Any origin may open the socket: nothing happens until it signs
			// in with a token, which another site's page cannot read. (Origin
			// checks matter for cookie sign-in, which this API does not use.)
			// Behind the Cloudflare Worker the Origin (bandbook.co) never
			// matches the Host (the Fly app), so a same-host check would
			// refuse everyone. The router limits attempts per client IP.
			CheckOrigin: func(*http.Request) bool { return true },
		},
		screens: make(map[string][]*websocket.Conn),
	}
}

func (s *stageLive) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	connection, user, token, ok := s.handshake(w, r)
	if !ok {
		return
	}
	s.track(user.ID, connection)
	defer s.untrack(user.ID, connection)
	stopWatching := s.watchSession(connection, token, user)
	defer stopWatching()
	s.hubs.Hub(user.BandID).Attach(connection, canLeadStage(user))
}

// handshake upgrades the request and reads the sign-in. On failure the
// connection is already closed (or an HTTP error was sent).
func (s *stageLive) handshake(w http.ResponseWriter, r *http.Request) (*websocket.Conn, models.User, string, bool) {
	if s.handshakes.Add(1) > maxStageHandshakes {
		s.handshakes.Add(-1)
		writeError(w, http.StatusServiceUnavailable, errors.New("live sync is busy, try again in a moment"))
		return nil, models.User{}, "", false
	}
	defer s.handshakes.Add(-1)
	connection, err := s.upgrader.Upgrade(w, r, nil)
	if err != nil {
		// The upgrader has already answered with an HTTP error.
		return nil, models.User{}, "", false
	}
	user, token, ok := signInStageSocket(r.Context(), connection, s.lookup)
	return connection, user, token, ok
}

func canLeadStage(user models.User) bool {
	return user.Role == "leader" || user.Role == "admin"
}

// track adds a screen for the account, closing its oldest beyond the limit.
func (s *stageLive) track(accountID string, connection *websocket.Conn) {
	s.mu.Lock()
	screens := append(slices.Clone(s.screens[accountID]), connection)
	var oldest *websocket.Conn
	if len(screens) > maxStageDevicesPerAccount {
		oldest, screens = screens[0], screens[1:]
	}
	s.screens[accountID] = screens
	s.mu.Unlock()
	if oldest != nil {
		endStageSocket(oldest, closeReplaced, "this account opened Stage View on another screen")
	}
}

func (s *stageLive) untrack(accountID string, connection *websocket.Conn) {
	s.mu.Lock()
	defer s.mu.Unlock()
	screens := slices.DeleteFunc(slices.Clone(s.screens[accountID]), func(c *websocket.Conn) bool { return c == connection })
	if len(screens) == 0 {
		delete(s.screens, accountID)
		return
	}
	s.screens[accountID] = screens
}

// watchSession checks the sign-in again every stageRecheckInterval. An ended
// session (signed out, removed, expired) closes the socket for good; a role
// change makes the app reconnect, so the new role applies. A database error
// keeps the device connected: a blip must not stop the band's screens.
func (s *stageLive) watchSession(connection *websocket.Conn, token string, user models.User) (stop func()) {
	done := make(chan struct{})
	go func() {
		ticker := time.NewTicker(stageRecheckInterval)
		defer ticker.Stop()
		for {
			select {
			case <-done:
				return
			case <-ticker.C:
			}
			ctx, cancel := context.WithTimeout(context.Background(), stageLookupWait)
			current, err := s.lookup(ctx, token)
			cancel()
			switch {
			case errors.Is(err, database.ErrNotFound) || (err == nil && current.BandID != user.BandID):
				endStageSocket(connection, closeSignInRequired, "your sign-in has ended")
				return
			case err == nil && canLeadStage(current) != canLeadStage(user):
				endStageSocket(connection, websocket.CloseServiceRestart, "your role changed")
				return
			case err != nil && !errors.Is(err, database.ErrNotFound):
				log.Printf("live sync sign-in recheck: %v", err)
			}
		}
	}()
	return func() { close(done) }
}

// signInStageSocket reads the first message and checks its token. On any
// failure it closes the connection with a code saying why.
func signInStageSocket(ctx context.Context, connection *websocket.Conn, lookup sessionLookup) (models.User, string, bool) {
	connection.SetReadLimit(maxStageSignInBytes)
	if err := connection.SetReadDeadline(time.Now().Add(stageSignInWait)); err != nil {
		_ = connection.Close()
		return models.User{}, "", false
	}
	_, payload, err := connection.ReadMessage()
	if err != nil {
		// Nothing arrived in time (no token on that device) or the message
		// was too large: still say why, so the app stops retrying.
		closeStageSocket(connection, closeSignInRequired, "sign in to follow the band")
		return models.User{}, "", false
	}
	var hello stageSignIn
	token := ""
	if json.Unmarshal(payload, &hello) == nil && hello.Type == "AUTH" {
		token = strings.TrimSpace(hello.Token)
	}
	if token == "" {
		closeStageSocket(connection, closeSignInRequired, "sign in to follow the band")
		return models.User{}, "", false
	}
	lookupCtx, cancel := context.WithTimeout(ctx, stageLookupWait)
	defer cancel()
	user, err := lookup(lookupCtx, token)
	if errors.Is(err, database.ErrNotFound) {
		closeStageSocket(connection, closeSignInRequired, "your sign-in has expired")
		return models.User{}, "", false
	}
	if err != nil {
		log.Printf("live sync sign-in: %v", err)
		closeStageSocket(connection, websocket.CloseInternalServerErr, "could not check your sign-in")
		return models.User{}, "", false
	}
	if user.BandID == "" {
		closeStageSocket(connection, closeNotInBand, "this account is not in a band")
		return models.User{}, "", false
	}
	// The hub sets its own read limit and deadlines from here on.
	return user, token, true
}

// closeStageSocket closes a socket nothing else reads from. It waits briefly
// for the device's answering close frame: closing with the device's last
// messages still unread can reset the connection and lose the close code,
// and the app relies on the code to stop retrying.
func closeStageSocket(connection *websocket.Conn, code int, reason string) {
	message := websocket.FormatCloseMessage(code, reason)
	_ = connection.WriteControl(websocket.CloseMessage, message, time.Now().Add(stageCloseWait))
	if connection.SetReadDeadline(time.Now().Add(stageCloseWait)) == nil {
		for {
			if _, _, err := connection.NextReader(); err != nil {
				break
			}
		}
	}
	_ = connection.Close()
}

// endStageSocket closes a socket that its hub is still reading: the hub sees
// the device's answering close frame and lets go. If none comes, the socket
// is closed anyway.
func endStageSocket(connection *websocket.Conn, code int, reason string) {
	message := websocket.FormatCloseMessage(code, reason)
	_ = connection.WriteControl(websocket.CloseMessage, message, time.Now().Add(stageCloseWait))
	time.AfterFunc(2*stageCloseWait, func() { _ = connection.Close() })
}

// notifyStageOnContentChange tells a band's Stage View devices to download
// the gig again after an Admin saves or deletes a song or a setlist.
func notifyStageOnContentChange(hubs *stagews.BandHubs, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !changesStageContent(r) {
			next.ServeHTTP(w, r)
			return
		}
		recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(recorder, r)
		if recorder.status < 200 || recorder.status > 299 {
			return
		}
		if user, ok := userFromContext(r.Context()); ok && user.BandID != "" {
			hubs.MarkContentChanged(user.BandID)
		}
	})
}

func changesStageContent(r *http.Request) bool {
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return false
	}
	return strings.HasPrefix(r.URL.Path, "/api/admin/songs") || strings.HasPrefix(r.URL.Path, "/api/admin/setlists")
}

// statusRecorder notes the status a handler answered with.
type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(status int) {
	s.status = status
	s.ResponseWriter.WriteHeader(status)
}

// Unwrap lets http.ResponseController reach the real writer.
func (s *statusRecorder) Unwrap() http.ResponseWriter {
	return s.ResponseWriter
}
