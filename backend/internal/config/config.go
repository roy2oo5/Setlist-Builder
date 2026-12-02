package config

import (
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
	"github.com/nyaruka/phonenumbers"
)

type Config struct {
	MongoURI              string
	MongoUsername         string
	MongoPassword         string
	MongoDatabase         string
	ServerPort            string
	TeamCodeEncryptionKey []byte
	// AuthAttemptBurst and AuthAttemptInterval limit sign-in attempts per
	// client IP: a burst of attempts, then one more per interval.
	AuthAttemptBurst    int
	AuthAttemptInterval time.Duration
	// TrustedProxySecret is shared with the Cloudflare Worker that passes
	// requests on to the hosted API. Requests carrying it name the visitor's
	// address for the rate limiter (httpx.ProxyTrust). Empty when the API is
	// reached directly, as in development.
	TrustedProxySecret string
	// OnFly is true on Fly.io, which sets FLY_APP_NAME on every Machine. The
	// rate limiter then believes the Fly-Client-IP header Fly's proxy adds.
	OnFly bool
	// PhoneRegion (DEFAULT_PHONE_REGION) is the country, as an ISO 3166 code,
	// assumed for phone numbers typed without a country code.
	PhoneRegion string
}

// DefaultPhoneRegion is used when DEFAULT_PHONE_REGION is not set.
const DefaultPhoneRegion = "IN"

const (
	defaultAuthAttemptBurst    = 10
	defaultAuthAttemptInterval = 6 * time.Second
	// minProxySecretLength keeps the Worker's secret too long to guess.
	minProxySecretLength = 32
)

func Load() (Config, error) {
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		return Config{}, fmt.Errorf("load .env: %w", err)
	}

	cfg := Config{
		MongoURI:      os.Getenv("MONGODB_URI"),
		MongoUsername: os.Getenv("MONGODB_USERNAME"),
		MongoPassword: os.Getenv("MONGODB_PASSWORD"),
		MongoDatabase: os.Getenv("MONGODB_DATABASE"),
		ServerPort:    os.Getenv("SERVER_PORT"),

		TrustedProxySecret: os.Getenv("TRUSTED_PROXY_SECRET"),
		OnFly:              os.Getenv("FLY_APP_NAME") != "",
	}
	if cfg.TrustedProxySecret != "" && len(cfg.TrustedProxySecret) < minProxySecretLength {
		return Config{}, fmt.Errorf("TRUSTED_PROXY_SECRET must be at least %d characters", minProxySecretLength)
	}
	if cfg.MongoURI == "" {
		return Config{}, errors.New("MONGODB_URI is required")
	}
	encryptionKey, err := hex.DecodeString(os.Getenv("TEAM_CODE_ENCRYPTION_KEY"))
	if err != nil || len(encryptionKey) != 32 {
		return Config{}, errors.New("TEAM_CODE_ENCRYPTION_KEY must be 64 hexadecimal characters (32 bytes)")
	}
	cfg.TeamCodeEncryptionKey = encryptionKey
	if cfg.MongoDatabase == "" {
		cfg.MongoDatabase = "setlist_builder"
	}
	if cfg.ServerPort == "" {
		cfg.ServerPort = "8080"
	}
	cfg.AuthAttemptBurst, err = positiveIntFromEnv("AUTH_RATE_LIMIT_BURST", defaultAuthAttemptBurst)
	if err != nil {
		return Config{}, err
	}
	intervalSeconds, err := positiveIntFromEnv("AUTH_RATE_LIMIT_INTERVAL_SECONDS", int(defaultAuthAttemptInterval/time.Second))
	if err != nil {
		return Config{}, err
	}
	cfg.AuthAttemptInterval = time.Duration(intervalSeconds) * time.Second
	cfg.PhoneRegion, err = phoneRegionFromEnv()
	if err != nil {
		return Config{}, err
	}
	return cfg, nil
}

func phoneRegionFromEnv() (string, error) {
	region := strings.ToUpper(strings.TrimSpace(os.Getenv("DEFAULT_PHONE_REGION")))
	if region == "" {
		return DefaultPhoneRegion, nil
	}
	if phonenumbers.GetCountryCodeForRegion(region) == 0 {
		return "", fmt.Errorf("DEFAULT_PHONE_REGION %q is not a known country code such as IN or US", region)
	}
	return region, nil
}

func positiveIntFromEnv(name string, fallback int) (int, error) {
	raw := os.Getenv(name)
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 {
		return 0, fmt.Errorf("%s must be a positive whole number", name)
	}
	return value, nil
}
