package config

import (
	"encoding/hex"
	"errors"
	"fmt"
	"os"

	"github.com/joho/godotenv"
)

type Config struct {
	MongoURI              string
	MongoUsername         string
	MongoPassword         string
	MongoDatabase         string
	ServerPort            string
	TeamCodeEncryptionKey []byte
}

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
	return cfg, nil
}
