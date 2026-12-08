package id

import (
	"crypto/rand"
	"math/big"
	"regexp"
	"strings"
)

const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

var aliasRe = regexp.MustCompile(`^[A-Za-z0-9_-]{3,32}$`)

// reserved aliases can never be handed out because they collide with routes.
var reserved = map[string]bool{
	"api": true, "raw": true, "d": true, "p": true, "s": true,
	"assets": true, "static": true, "health": true, "favicon.ico": true,
	"index.html": true, "robots.txt": true, "admin": true, "new": true,
}

// New returns a random base62 id of n characters.
func New(n int) (string, error) {
	max := big.NewInt(int64(len(alphabet)))
	b := make([]byte, n)
	for i := range b {
		idx, err := rand.Int(rand.Reader, max)
		if err != nil {
			return "", err
		}
		b[i] = alphabet[idx.Int64()]
	}
	return string(b), nil
}

// ValidAlias reports whether a user supplied alias is acceptable.
func ValidAlias(alias string) bool {
	if !aliasRe.MatchString(alias) {
		return false
	}
	return !reserved[strings.ToLower(alias)]
}
