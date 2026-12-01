package httpapi

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// scalesCatalog is embedded so the endpoint works from any working directory
// and is never re-read from disk per request.
//
//go:embed scales_chords.json
var scalesCatalog []byte

const (
	maxSongTitleChars   = 200
	maxSongShortChars   = 100
	maxSongContentBytes = 200_000
	maxSearchQueryChars = 100
	maxSongBPM          = 400
)

// characters counts what a person sees, so titles in Malayalam, Hindi or
// Japanese (2-3 bytes per character) get the same limit as English ones.
func characters(text string) int {
	return utf8.RuneCountInString(text)
}

func validateSongInput(song models.Song) error {
	switch {
	case strings.TrimSpace(song.Title) == "":
		return errors.New("title is required")
	case characters(song.Title) > maxSongTitleChars:
		return fmt.Errorf("title must be at most %d characters", maxSongTitleChars)
	case characters(song.Artist) > maxSongShortChars || characters(song.DefaultKey) > maxSongShortChars ||
		characters(song.TimeSignature) > maxSongShortChars:
		return fmt.Errorf("artist, key and time signature must be at most %d characters", maxSongShortChars)
	case len(song.Content) > maxSongContentBytes:
		return fmt.Errorf("song content must be at most %d KB", maxSongContentBytes/1000)
	case song.BPM < 0 || song.BPM > maxSongBPM:
		return fmt.Errorf("BPM must be between 0 and %d", maxSongBPM)
	}
	return nil
}

// songListFilter builds the band-scoped library query. The search text is
// escaped so characters like "(", "[" or "*" in song titles are matched
// literally instead of being interpreted as a regular expression.
func songListFilter(bandID, query, key string) (bson.M, error) {
	query = strings.TrimSpace(query)
	key = strings.TrimSpace(key)
	if characters(query) > maxSearchQueryChars {
		return nil, fmt.Errorf("search text must be at most %d characters", maxSearchQueryChars)
	}
	conditions := bson.A{bson.M{"bandId": bandID}}
	if query != "" {
		pattern := primitive.Regex{Pattern: regexp.QuoteMeta(query), Options: "i"}
		conditions = append(conditions, bson.M{"$or": bson.A{
			bson.M{"title": pattern},
			bson.M{"artist": pattern},
		}})
	}
	if key != "" && key != "All" {
		conditions = append(conditions, bson.M{"defaultKey": key})
	}
	return bson.M{"$and": conditions}, nil
}

// removeSongFromSetlists drops a deleted song from every setlist of the band,
// including category song lists, which Stage View reads from.
func removeSongFromSetlists(ctx context.Context, db *database.MongoDB, bandID string, songID primitive.ObjectID) error {
	setlists := db.Database.Collection("setlists")
	if _, err := setlists.UpdateMany(ctx,
		bson.M{"bandId": bandID, "songIds": songID},
		bson.M{"$pull": bson.M{"songIds": songID}}); err != nil {
		return fmt.Errorf("remove deleted song from setlists: %w", err)
	}
	// The array filter only touches categories that contain the song, so older
	// setlists whose other categories store songIds as null do not fail.
	if _, err := setlists.UpdateMany(ctx,
		bson.M{"bandId": bandID, "categories.songIds": songID},
		bson.M{"$pull": bson.M{"categories.$[category].songIds": songID}},
		options.Update().SetArrayFilters(options.ArrayFilters{
			Filters: []any{bson.M{"category.songIds": songID}},
		})); err != nil {
		return fmt.Errorf("remove deleted song from setlist categories: %w", err)
	}
	return nil
}

// withEmptySetlistSlices stores empty arrays instead of null so every reader
// can iterate the setlist without nil checks.
func withEmptySetlistSlices(setlist models.Setlist) models.Setlist {
	if setlist.SongIDs == nil {
		setlist.SongIDs = []primitive.ObjectID{}
	}
	categories := make([]models.SetlistCategory, 0, len(setlist.Categories))
	for _, category := range setlist.Categories {
		if category.SongIDs == nil {
			category.SongIDs = []primitive.ObjectID{}
		}
		categories = append(categories, category)
	}
	setlist.Categories = categories
	return setlist
}

// assembleGigPack orders the band's songs by category and drops references to
// songs that no longer exist, so one stale ID can never stop the whole band
// from loading Stage View. The returned setlist is self-consistent: its
// top-level songIds match the songs list, which the Stage Relay requires.
func assembleGigPack(setlist models.Setlist, bandSongs []models.Song) (models.Setlist, []models.Song) {
	songsByID := make(map[primitive.ObjectID]models.Song, len(bandSongs))
	for _, song := range bandSongs {
		songsByID[song.ID] = song
	}
	orderedIDs := make([]primitive.ObjectID, 0)
	seen := make(map[primitive.ObjectID]struct{})
	categories := make([]models.SetlistCategory, 0, len(setlist.Categories))
	for _, category := range setlist.Categories {
		kept := make([]primitive.ObjectID, 0, len(category.SongIDs))
		for _, songID := range category.SongIDs {
			if _, exists := songsByID[songID]; !exists {
				continue
			}
			kept = append(kept, songID)
			if _, already := seen[songID]; !already {
				seen[songID] = struct{}{}
				orderedIDs = append(orderedIDs, songID)
			}
		}
		category.SongIDs = kept
		categories = append(categories, category)
	}
	songs := make([]models.Song, 0, len(orderedIDs))
	for _, songID := range orderedIDs {
		songs = append(songs, songsByID[songID])
	}
	setlist.Categories = categories
	setlist.SongIDs = orderedIDs
	return setlist, songs
}
