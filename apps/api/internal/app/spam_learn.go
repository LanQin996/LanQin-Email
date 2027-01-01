package app

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
)

const maxSpamLearnBytes = 10 << 20

// The local classifier is shared by all administrators. Never queue raw mail
// or race two training requests against the same classifier.
var spamLearnMu sync.Mutex

func spamControllerTransport() *http.Transport {
	// A single RoundTrip never follows redirects. A fresh transport with a
	// nil Proxy ignores HTTP_PROXY and does not share application connections.
	return &http.Transport{
		DisableKeepAlives:      true,
		DisableCompression:     true,
		MaxResponseHeaderBytes: 16 << 10,
	}
}

func (a *App) handleSpamLearn(w http.ResponseWriter, r *http.Request) {
	a.serveSpamLearn(w, r, spamControllerTransport())
}

func (a *App) serveSpamLearn(w http.ResponseWriter, r *http.Request, transport http.RoundTripper) {
	w.Header().Set("Cache-Control", "no-store")
	user := currentUser(r)
	if user == nil || user.Role != "admin" || !userHasPermission(user, PermissionMessagesRead) {
		respondError(w, http.StatusForbidden, "permission required")
		return
	}
	id := chi.URLParam(r, "id")
	class, outcome := "", "denied"
	defer func() {
		a.log.Info("spam learning audit", "actor_ref", hashToken(user.ID)[:16],
			"message_ref", hashToken(id)[:16], "class", class, "outcome", outcome)
	}()
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		respondError(w, http.StatusMethodNotAllowed, "POST required")
		return
	}
	if !a.spamRequestAllowed(r) {
		respondError(w, http.StatusForbidden, "cross-origin request denied")
		return
	}
	if !a.spamLearningAvailable() {
		outcome = "disabled"
		respondError(w, http.StatusServiceUnavailable, "spam learning unavailable")
		return
	}
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		respondError(w, http.StatusBadRequest, "JSON required")
		return
	}
	value, _ := spamLearnField(http.MaxBytesReader(w, r.Body, 1024), "class").(string)
	if value != "spam" && value != "ham" {
		respondError(w, http.StatusBadRequest, "invalid learning class")
		return
	}
	class = value
	if !spamLearnMu.TryLock() {
		outcome = "busy"
		respondError(w, http.StatusServiceUnavailable, "spam learning busy")
		return
	}
	defer spamLearnMu.Unlock()
	// Recheck under the same lock as the switch, before reading any mail.
	if !a.spamLearningState().LearningEnabled {
		outcome = "disabled"
		respondError(w, http.StatusServiceUnavailable, "spam learning unavailable")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	raw, err := a.spamLearnOriginal(ctx, id)
	status := http.StatusServiceUnavailable
	if errors.Is(err, sql.ErrNoRows) || errors.Is(err, os.ErrNotExist) || errors.Is(err, errSpamLearnSample) {
		status = http.StatusUnprocessableEntity
	} else if err == nil && ctx.Err() == nil {
		status = a.learnSpamOnce(ctx, transport, class, raw)
	}
	switch status {
	case http.StatusOK:
		outcome = "learned"
		respondJSON(w, status, map[string]bool{"ok": true})
	case http.StatusUnprocessableEntity:
		outcome = "skipped"
		respondError(w, status, "message not eligible or already learned")
	default:
		outcome = "unavailable"
		respondError(w, http.StatusServiceUnavailable, "spam learning unavailable")
	}
}

// Some controller backends accept an identical ham sample more than once.
// Under spamLearnMu keep a bounded retry history across restarts, storing
// only a digest and the last confirmed class. Corrections are allowed.
func (a *App) learnSpamOnce(ctx context.Context, transport http.RoundTripper, class string, raw []byte) int {
	const name = "spam-learn-recent.json"
	const limit = 4096
	type sample struct {
		Digest string `json:"digest"`
		Class  string `json:"class"`
	}
	var recent []sample
	path := filepath.Join(a.cfg.DataDir, name)
	if info, err := os.Lstat(path); err == nil {
		if !info.Mode().IsRegular() || info.Size() > 512<<10 {
			return http.StatusServiceUnavailable
		}
		buf, err := os.ReadFile(path)
		if err != nil || json.Unmarshal(buf, &recent) != nil || len(recent) > limit {
			return http.StatusServiceUnavailable
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return http.StatusServiceUnavailable
	}
	sum := sha256.Sum256(raw)
	next := sample{Digest: hex.EncodeToString(sum[:]), Class: class}
	for i, previous := range recent {
		if previous == next {
			return http.StatusUnprocessableEntity
		}
		if previous.Digest == next.Digest {
			recent = append(recent[:i], recent[i+1:]...)
			break
		}
	}
	status := rspamdLearn(ctx, transport, class, raw)
	if status == http.StatusOK {
		if len(recent) == limit {
			recent = recent[1:]
		}
		if err := writeSpamJSON(a.cfg.DataDir, name, 0600, append(recent, next)); err != nil {
			// Training already succeeded. Do not invite a retry.
			a.log.Warn("could not persist spam learning retry history")
		}
	}
	return status
}

// Require exactly one scalar field. In particular, duplicate keys, mixed
// success/error replies and trailing JSON must never turn into a success.
func spamLearnField(r io.Reader, key string) json.Token {
	dec := json.NewDecoder(r)
	if tok, err := dec.Token(); err != nil || tok != json.Delim('{') {
		return nil
	}
	if tok, err := dec.Token(); err != nil || tok != key {
		return nil
	}
	value, err := dec.Token()
	if err != nil {
		return nil
	}
	if tok, err := dec.Token(); err != nil || tok != json.Delim('}') {
		return nil
	}
	if _, err := dec.Token(); err != io.EOF {
		return nil
	}
	return value
}

var errSpamLearnSample = errors.New("ineligible spam learning sample")

func (a *App) spamLearnOriginal(ctx context.Context, id string) ([]byte, error) {
	var domain, local, folder, path string
	err := a.db.QueryRowContext(ctx, `SELECT d.name,mb.local_part,f.name,m.raw_path
		FROM messages m
		JOIN mailboxes mb ON mb.id=m.mailbox_id AND mb.status='active'
		JOIN domains d ON d.id=mb.domain_id AND d.status='active'
		JOIN folders f ON f.id=m.folder_id AND f.mailbox_id=mb.id
		WHERE m.id=? AND ((f.name='Inbox' AND f.role='inbox') OR (f.name='Spam' AND f.role='spam'))
		AND NOT EXISTS (SELECT 1 FROM external_imap_messages em WHERE em.local_message_id=m.id)`, id).
		Scan(&domain, &local, &folder, &path)
	if err != nil {
		return nil, err
	}
	return readSpamLearnFile(strings.TrimSpace(a.cfg.MaildirRoot), domain, local, folder, path)
}

func readSpamLearnFile(base, domain, local, folder, path string) ([]byte, error) {
	if base == "" || path == "" || filepath.Clean(path) != path || strings.EqualFold(local, "__unregistered__") ||
		(folder != "Inbox" && folder != "Spam") {
		return nil, errSpamLearnSample
	}
	for _, part := range []string{domain, local} {
		if !filepath.IsLocal(part) || part == "." || strings.ContainsAny(part, "/\\:") {
			return nil, errSpamLearnSample
		}
	}
	dir, name := filepath.Dir(path), filepath.Base(path)
	sub := filepath.Base(dir)
	expected := maildirFolderPath(filepath.Join(base, domain, local, "Maildir"), folder)
	if (sub != "new" && sub != "cur") || filepath.Dir(dir) != expected || strings.HasPrefix(name, ".") {
		return nil, errSpamLearnSample
	}

	// Pin each directory independently: a symlink to a sibling mailbox would
	// otherwise be legal under a single os.Root covering all domains.
	root, err := os.OpenRoot(base)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	rel, err := filepath.Rel(base, dir)
	if err != nil || !filepath.IsLocal(rel) {
		return nil, errSpamLearnSample
	}
	for _, part := range strings.Split(rel, string(filepath.Separator)) {
		info, err := root.Lstat(part)
		if err != nil {
			return nil, err
		}
		if !info.IsDir() {
			return nil, errSpamLearnSample
		}
		root, err = root.OpenRoot(part)
		if err != nil {
			return nil, err
		}
		defer root.Close()
		opened, err := root.Stat(".")
		if err != nil || !os.SameFile(info, opened) {
			return nil, errSpamLearnSample
		}
	}
	info, err := root.Lstat(name)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > maxSpamLearnBytes {
		return nil, errSpamLearnSample
	}
	file, err := root.Open(name)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	actual, err := file.Stat()
	if err != nil || !actual.Mode().IsRegular() || !os.SameFile(info, actual) {
		return nil, errSpamLearnSample
	}
	raw := make([]byte, info.Size()+1)
	n, err := io.ReadFull(file, raw)
	if err != nil && err != io.ErrUnexpectedEOF && err != io.EOF {
		return nil, err
	}
	if int64(n) != info.Size() {
		return nil, errSpamLearnSample
	}
	return raw[:n], nil
}

func rspamdLearn(ctx context.Context, transport http.RoundTripper, class string, raw []byte) int {
	if class != "spam" && class != "ham" {
		return http.StatusUnprocessableEntity
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://127.0.0.1:11334/learn"+class, bytes.NewReader(raw))
	if err != nil {
		return http.StatusServiceUnavailable
	}
	req.Header.Set("Content-Type", "message/rfc822")
	resp, err := transport.RoundTrip(req)
	if err != nil {
		return http.StatusServiceUnavailable
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case http.StatusNoContent, http.StatusAlreadyReported, http.StatusConflict, http.StatusUnprocessableEntity:
		return http.StatusUnprocessableEntity
	case http.StatusOK, http.StatusNotFound:
		body := http.MaxBytesReader(nil, resp.Body, 4096)
		if resp.StatusCode == http.StatusOK {
			if spamLearnField(body, "success") == true {
				return http.StatusOK
			}
		} else {
			// Older controllers also use 404 for missing classifiers. Only
			// recognize the duplicate diagnostic, never return or log it.
			detail, _ := spamLearnField(body, "error").(string)
			if strings.HasSuffix(detail, "has been already learned as "+class+", ignore it") {
				return http.StatusUnprocessableEntity
			}
		}
	}
	return http.StatusServiceUnavailable
}
