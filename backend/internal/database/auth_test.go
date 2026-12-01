package database

import (
	"strings"
	"testing"
)

func TestNormalizePhone(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{name: "international formatted number", input: "+1 (415) 555-0134", want: "14155550134"},
		{name: "spaces and dashes", input: "  415-555-0134  ", want: "4155550134"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := NormalizePhone(test.input)
			if err != nil {
				t.Fatalf("NormalizePhone() error = %v", err)
			}
			if got != test.want {
				t.Fatalf("NormalizePhone() = %q, want %q", got, test.want)
			}
		})
	}
}

func TestNormalizePhoneRejectsMalformedNumbers(t *testing.T) {
	for _, input := range []string{"12345", "+1+4155550134", "415abc5550134", "1234567890123456"} {
		if _, err := NormalizePhone(input); err == nil {
			t.Errorf("NormalizePhone(%q) succeeded, want validation error", input)
		}
	}
}

func TestGeneratedTeamCodeIsFormattedAndNormalizedForHashing(t *testing.T) {
	code, err := generateTeamCode()
	if err != nil {
		t.Fatalf("generateTeamCode() error = %v", err)
	}
	if len(code) != teamCodeLength+1 || code[5] != '-' {
		t.Fatalf("generated code %q has an unexpected format", code)
	}
	if normalizeTeamCode(code) != normalizeTeamCode(strings.ReplaceAll(code, "-", "")) {
		t.Fatalf("team code normalization did not remove the display separator")
	}
	if hashTeamCode(code) != hashTeamCode(strings.ReplaceAll(code, "-", "")) {
		t.Fatalf("team code hashes differ when only the display separator changes")
	}
}
