package database

import (
	"strings"
	"testing"
)

// Every way of typing one number must give the same account, so a member who
// signs in again with the number written differently is not a new person.
func TestNormalizePhone(t *testing.T) {
	tests := []struct {
		name   string
		input  string
		region string
		want   string
	}{
		{name: "international with plus", input: "+91 98450 00002", region: "IN", want: "919845000002"},
		{name: "national number", input: "98450 00002", region: "IN", want: "919845000002"},
		{name: "national number with trunk zero", input: "098450 00002", region: "IN", want: "919845000002"},
		{name: "international with 00 prefix", input: "0091 98450 00002", region: "IN", want: "919845000002"},
		{name: "country code typed without plus", input: "91 98450 00002", region: "IN", want: "919845000002"},
		{name: "dashes and brackets", input: " (98450)-00002 ", region: "IN", want: "919845000002"},
		{name: "national number that starts with 91", input: "91234 56789", region: "IN", want: "919123456789"},
		{name: "another country keeps its own code", input: "+1 (415) 555-0134", region: "IN", want: "14155550134"},
		{name: "national number in another region", input: "  415-555-0134  ", region: "US", want: "14155550134"},
		{name: "unknown country code keeps the digits as typed", input: "+999 1234 5678", region: "IN", want: "99912345678"},
		// Not a number in India, but a real US number once read with a plus:
		// the old rule made these one account, so the new one must too.
		{name: "another country's code typed without plus", input: "1 415 555 0134", region: "IN", want: "14155550134"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := NormalizePhone(test.input, test.region)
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
	for _, input := range []string{"12345", "+1+4155550134", "415abc5550134", "1234567890123456", "98450+00002"} {
		if _, err := NormalizePhone(input, "IN"); err == nil {
			t.Errorf("NormalizePhone(%q) succeeded, want validation error", input)
		}
	}
}

// Sign-in looks a number up by the digits as typed first (the form numbers
// were stored in before the international rule), then by the new form.
func TestPhoneLookupKeys(t *testing.T) {
	db := &MongoDB{PhoneRegion: "IN"}
	tests := []struct {
		input string
		want  []string
	}{
		{input: "98450 00001", want: []string{"9845000001", "919845000001"}},
		{input: "+91 98450 00001", want: []string{"919845000001"}},
		{input: "098450 00001", want: []string{"09845000001", "919845000001"}},
	}
	for _, test := range tests {
		got, err := db.phoneLookupKeys(test.input)
		if err != nil {
			t.Fatalf("phoneLookupKeys(%q) error = %v", test.input, err)
		}
		if strings.Join(got, ",") != strings.Join(test.want, ",") {
			t.Errorf("phoneLookupKeys(%q) = %v, want %v", test.input, got, test.want)
		}
	}
}

func TestMongoDBNormalizePhoneUsesTheConfiguredRegion(t *testing.T) {
	india := &MongoDB{PhoneRegion: "IN"}
	if got, _ := india.NormalizePhone("98450 00002"); got != "919845000002" {
		t.Fatalf("IN NormalizePhone() = %q, want 919845000002", got)
	}
	unset := &MongoDB{}
	if got, _ := unset.NormalizePhone("98450 00002"); got != "919845000002" {
		t.Fatalf("unset region NormalizePhone() = %q, want the default region IN", got)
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

func TestEncryptTeamCodeRoundTripAndBandBinding(t *testing.T) {
	key := []byte("0123456789abcdef0123456789abcdef")
	encrypted, err := encryptTeamCode(key, "band-one", "ABCDE-FGHIJ")
	if err != nil {
		t.Fatalf("encryptTeamCode() error = %v", err)
	}

	got, err := decryptTeamCode(key, "band-one", encrypted)
	if err != nil {
		t.Fatalf("decryptTeamCode() error = %v", err)
	}
	if got != "ABCDE-FGHIJ" {
		t.Fatalf("decryptTeamCode() = %q, want original team code", got)
	}
	if _, err := decryptTeamCode(key, "band-two", encrypted); err == nil {
		t.Fatal("decryptTeamCode() succeeded with a different band ID")
	}
}
