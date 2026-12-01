package config

import (
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/joho/godotenv"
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
}

const (
	defaultAuthAttemptBurst    = 10
	defaultAuthAttemptInterval = 6 * time.Second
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
	return cfg, nil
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
