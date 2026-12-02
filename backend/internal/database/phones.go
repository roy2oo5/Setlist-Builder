package database

import (
	"errors"
	"strings"

	"setlist-builder/backend/internal/config"

	"github.com/nyaruka/phonenumbers"
)

// NormalizePhone turns a typed phone number into the digits of its E.164
// form (country code first, no plus), so every way of writing one number,
// such as "098450 00002", "98450-00002" and "+91 98450 00002", is one account.
// A number without a country code is read as a number in region. A number
// the metadata cannot place (an unknown country code) keeps the digits as
// typed, as before this rule, so no existing account is locked out.
func NormalizePhone(phone, region string) (string, error) {
	typed, err := cleanPhone(phone)
	if err != nil {
		return "", err
	}
	digits := strings.TrimPrefix(typed, "+")
	if len(digits) < 8 || len(digits) > 15 {
		return "", errors.New("phone number must contain 8 to 15 digits")
	}
	parsed, err := phonenumbers.Parse(typed, region)
	if err != nil {
		return digits, nil
	}
	if !strings.HasPrefix(typed, "+") && !phonenumbers.IsValidNumber(parsed) {
		// Not a real number in region, but maybe a foreign one whose country
		// code was typed without the plus ("1 415 555 0134"); the old rule
		// made both spellings one account, so this one must as well.
		if international, err := phonenumbers.Parse("+"+digits, region); err == nil && phonenumbers.IsValidNumber(international) {
			parsed = international
		}
	}
	return strings.TrimPrefix(phonenumbers.Format(parsed, phonenumbers.E164), "+"), nil
}

// NormalizePhone normalizes a typed number for this deployment's region.
func (db *MongoDB) NormalizePhone(phone string) (string, error) {
	return NormalizePhone(phone, db.phoneRegion())
}

// phoneLookupKeys gives the stored forms to find a typed number by: first
// the digits exactly as typed, which is how numbers were stored before the
// international rule and how an account MigratePhoneNumbers had to leave
// alone is still stored, then the international form everyone else has.
// Trying the typed digits first means such an account signs in exactly as
// it always did, even when another account now holds the new form.
func (db *MongoDB) phoneLookupKeys(phone string) ([]string, error) {
	canonical, err := db.NormalizePhone(phone)
	if err != nil {
		return nil, err
	}
	typed, err := cleanPhone(phone)
	if err != nil {
		return nil, err
	}
	digits := strings.TrimPrefix(typed, "+")
	if digits == canonical {
		return []string{canonical}, nil
	}
	return []string{digits, canonical}, nil
}

func (db *MongoDB) phoneRegion() string {
	if db.PhoneRegion == "" {
		return config.DefaultPhoneRegion
	}
	return db.PhoneRegion
}

// cleanPhone keeps the digits and a leading plus, drops the separators people
// type, and refuses anything else (letters would let libphonenumber read a
// vanity number such as 1-800-FLOWERS as digits).
func cleanPhone(phone string) (string, error) {
	var cleaned strings.Builder
	for _, character := range strings.TrimSpace(phone) {
		switch {
		case character >= '0' && character <= '9':
			cleaned.WriteRune(character)
		case character == '+':
			if cleaned.Len() > 0 {
				return "", errors.New("plus sign must appear only at the start of the phone number")
			}
			cleaned.WriteRune(character)
		case character == '-' || character == '(' || character == ')' || character == ' ' || character == '.':
		default:
			return "", errors.New("phone number contains an unsupported character")
		}
	}
	return cleaned.String(), nil
}
