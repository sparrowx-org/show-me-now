package store

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

// ErrNotFound is returned when a share id is unknown or already removed.
var ErrNotFound = errors.New("share not found")

// ErrDuplicate is returned when a custom alias is already taken.
var ErrDuplicate = errors.New("share id already exists")

// Kinds of content a share can hold.
const (
	KindText     = "text"
	KindCode     = "code"
	KindHTML     = "html"
	KindMarkdown = "markdown"
	KindFile     = "file"
)

// Share is the metadata row for one shared item. The payload itself lives in
// a content addressed blob file under <data>/blobs.
type Share struct {
	ID              string `json:"id"`
	Kind            string `json:"kind"`
	Title           string `json:"title"`
	Filename        string `json:"filename"`
	MIME            string `json:"mime"`
	Lang            string `json:"lang"`
	Size            int64  `json:"size"`
	SHA256          string `json:"-"`
	PasswordHash    string `json:"-"`
	ExpiresAt       int64  `json:"expires_at"`
	Views           int64  `json:"views"`
	DeleteTokenHash string `json:"-"`
	CreatedAt       int64  `json:"created_at"`
}

// Expired reports whether the share is past its TTL.
func (s *Share) Expired() bool {
	return s.ExpiresAt > 0 && time.Now().Unix() >= s.ExpiresAt
}

// Locked reports whether a password is required before the payload is served.
func (s *Share) Locked() bool { return s.PasswordHash != "" }

// Store owns the SQLite database and the blob directory.
type Store struct {
	db      *sql.DB
	blobDir string
}

// Open prepares the data directory, runs migrations and returns a ready store.
func Open(dataDir string) (*Store, error) {
	blobDir := filepath.Join(dataDir, "blobs")
	if err := os.MkdirAll(blobDir, 0o755); err != nil {
		return nil, err
	}
	dsn := fmt.Sprintf("file:%s?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)",
		filepath.Join(dataDir, "show-me-now.db"))
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	// SQLite handles one writer at a time; a small pool avoids lock churn.
	db.SetMaxOpenConns(1)
	if err := migrate(db); err != nil {
		db.Close()
		return nil, err
	}
	return &Store{db: db, blobDir: blobDir}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func migrate(db *sql.DB) error {
	_, err := db.Exec(`
CREATE TABLE IF NOT EXISTS shares (
  id                TEXT PRIMARY KEY,
  kind              TEXT NOT NULL,
  title             TEXT NOT NULL DEFAULT '',
  filename          TEXT NOT NULL DEFAULT '',
  mime              TEXT NOT NULL DEFAULT '',
  lang              TEXT NOT NULL DEFAULT '',
  size              INTEGER NOT NULL DEFAULT 0,
  sha256            TEXT NOT NULL,
  password_hash     TEXT NOT NULL DEFAULT '',
  expires_at        INTEGER NOT NULL DEFAULT 0,
  views             INTEGER NOT NULL DEFAULT 0,
  delete_token_hash TEXT NOT NULL,
  created_at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shares_sha ON shares(sha256);
CREATE INDEX IF NOT EXISTS idx_shares_expires ON shares(expires_at);
`)
	if err != nil {
		return err
	}
	// Databases created by an earlier version still carry the burn columns.
	for _, column := range []string{"burn_after_read", "burn_claimed", "burned_at"} {
		if !hasColumn(db, column) {
			continue
		}
		if _, err := db.Exec(`ALTER TABLE shares DROP COLUMN ` + column); err != nil {
			return err
		}
	}
	return nil
}

func hasColumn(db *sql.DB, column string) bool {
	var name string
	err := db.QueryRow(`SELECT name FROM pragma_table_info('shares') WHERE name = ?`, column).Scan(&name)
	return err == nil
}

const columns = `id, kind, title, filename, mime, lang, size, sha256, password_hash,
expires_at, views, delete_token_hash, created_at`

func scanShare(row *sql.Row) (*Share, error) {
	var sh Share
	err := row.Scan(&sh.ID, &sh.Kind, &sh.Title, &sh.Filename, &sh.MIME, &sh.Lang, &sh.Size,
		&sh.SHA256, &sh.PasswordHash, &sh.ExpiresAt, &sh.Views, &sh.DeleteTokenHash, &sh.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &sh, nil
}

// Create inserts a share row. ErrDuplicate is returned when the id is taken.
func (s *Store) Create(sh *Share) error {
	_, err := s.db.Exec(`INSERT INTO shares (`+columns+`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
		sh.ID, sh.Kind, sh.Title, sh.Filename, sh.MIME, sh.Lang, sh.Size, sh.SHA256,
		sh.PasswordHash, sh.ExpiresAt, sh.Views, sh.DeleteTokenHash, sh.CreatedAt)
	if err != nil && isUniqueViolation(err) {
		return ErrDuplicate
	}
	return err
}

func isUniqueViolation(err error) bool {
	return strings.Contains(err.Error(), "UNIQUE constraint failed")
}

// Get returns live (non expired) share metadata.
func (s *Store) Get(id string) (*Share, error) {
	sh, err := scanShare(s.db.QueryRow(`SELECT `+columns+` FROM shares WHERE id = ?`, id))
	if err != nil {
		return nil, err
	}
	if sh.Expired() {
		return nil, ErrNotFound
	}
	return sh, nil
}

// IncrViews bumps the view counter, ignoring failures (best effort metric).
func (s *Store) IncrViews(id string) {
	_, _ = s.db.Exec(`UPDATE shares SET views = views + 1 WHERE id = ?`, id)
}

// Delete removes the row and garbage collects the blob when it is the last
// reference.
func (s *Store) Delete(id string) error {
	sh, err := scanShare(s.db.QueryRow(`SELECT `+columns+` FROM shares WHERE id = ?`, id))
	if err != nil {
		return err
	}
	if _, err := s.db.Exec(`DELETE FROM shares WHERE id = ?`, id); err != nil {
		return err
	}
	s.gcBlob(sh.SHA256)
	return nil
}

// PurgeExpired deletes every share past its TTL and returns how many went.
func (s *Store) PurgeExpired() (int, error) {
	rows, err := s.db.Query(`SELECT id, sha256 FROM shares WHERE expires_at > 0 AND expires_at <= ?`,
		time.Now().Unix())
	if err != nil {
		return 0, err
	}
	type victim struct{ id, sha string }
	var victims []victim
	for rows.Next() {
		var v victim
		if err := rows.Scan(&v.id, &v.sha); err != nil {
			rows.Close()
			return 0, err
		}
		victims = append(victims, v)
	}
	rows.Close()
	for _, v := range victims {
		if _, err := s.db.Exec(`DELETE FROM shares WHERE id = ?`, v.id); err != nil {
			return 0, err
		}
		s.gcBlob(v.sha)
	}
	return len(victims), nil
}

// gcBlob removes a blob file once no share references it any more.
func (s *Store) gcBlob(sha string) {
	if sha == "" {
		return
	}
	var n int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM shares WHERE sha256 = ?`, sha).Scan(&n); err != nil {
		return
	}
	if n > 0 {
		return
	}
	_ = os.Remove(s.blobPath(sha))
}

func (s *Store) blobPath(sha string) string {
	return filepath.Join(s.blobDir, sha[:2], sha[2:4], sha)
}

// PutBlob streams r into a content addressed file and returns its digest and
// size. Existing blobs with the same digest are reused.
func (s *Store) PutBlob(r io.Reader, limit int64) (sha string, size int64, err error) {
	tmp, err := os.CreateTemp(s.blobDir, ".upload-*")
	if err != nil {
		return "", 0, err
	}
	tmpName := tmp.Name()
	defer func() {
		tmp.Close()
		os.Remove(tmpName)
	}()

	h := sha256.New()
	size, err = io.Copy(io.MultiWriter(tmp, h), io.LimitReader(r, limit+1))
	if err != nil {
		return "", 0, err
	}
	if size > limit {
		return "", 0, fmt.Errorf("content exceeds the %d byte limit", limit)
	}
	sha = hex.EncodeToString(h.Sum(nil))
	dst := s.blobPath(sha)
	if _, err := os.Stat(dst); err == nil {
		return sha, size, nil
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return "", 0, err
	}
	if err := os.Rename(tmpName, dst); err != nil {
		return "", 0, err
	}
	return sha, size, nil
}

// ReadBlob loads the whole payload into memory.
func (s *Store) ReadBlob(sha string) ([]byte, error) { return os.ReadFile(s.blobPath(sha)) }

// OpenBlob opens the payload for streaming.
func (s *Store) OpenBlob(sha string) (*os.File, error) {
	f, err := os.Open(s.blobPath(sha))
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNotFound
	}
	return f, err
}
