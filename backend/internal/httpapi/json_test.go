package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

// The login screen reads "code" to send a Leader or Admin to Log in, so the
// response must keep both the readable message and the stable code.
func TestWriteErrorWithCodeSendsMessageAndCode(t *testing.T) {
	response := httptest.NewRecorder()
	writeErrorWithCode(response, http.StatusConflict, errorCodePasswordSignIn, errors.New("use Log in"))

	if response.Code != http.StatusConflict {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusConflict)
	}
	var body map[string]string
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	if body["error"] != "use Log in" || body["code"] != "password_sign_in" {
		t.Fatalf("body = %v, want the message and the password_sign_in code", body)
	}
}
