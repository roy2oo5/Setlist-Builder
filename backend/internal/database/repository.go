package database

import (
	"errors"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

var ErrNotFound = errors.New("resource not found")

func newID() string {
	return primitive.NewObjectID().Hex()
}
