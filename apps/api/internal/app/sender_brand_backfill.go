package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const senderBrandBackfillSetting = "appearance.sender-brand-backfill.v1"
const senderBrandBackfillPriorityLimit = 64
const senderBrandRawLimit = 8 << 20

type senderBrandBackfillStatus struct {
	State    string `json:"state"`
	Pending  int64  `json:"pending"`
	Scanned  int64  `json:"scanned"`
	Verified int64  `json:"verified"`
	Skipped  int64  `json:"skipped"`
	Failed   int64  `json:"failed"`
}

type senderBrandBackfillState struct {
	senderBrandBackfillStatus
	Policy        string   `json:"policy"`
	Cutoff        string   `json:"cutoff"`
	Cursor        string   `json:"cursor"`
	PriorityDone  []string `json:"priorityDone"`
	RetryID       string   `json:"retryID,omitempty"`
	RetryPriority bool     `json:"retryPriority,omitempty"`
	Total         int64    `json:"total"`
}

type senderBrandBackfillRow struct {
	ID, Mailbox, Path, From, FromName, Subject, MessageID, DKIM, Updated, FolderRole string
}

func senderBrandBackfillPolicy(cfg senderIconSettings) string {
	domains := make([]string, 0, len(cfg.Custom))
	for domain := range cfg.Custom {
		domains = append(domains, domain)
	}
	sort.Strings(domains)
	flags := "0"
	if cfg.Policy.Enabled {
		flags = "1"
	}
	if cfg.Policy.Builtin {
		flags += "1"
	} else {
		flags += "0"
	}
	if cfg.Policy.Auto {
		flags += "1"
	} else {
		flags += "0"
	}
	return hashToken(flags + "\n" + strings.Join(domains, "\n"))
}

func senderBrandBackfillEnabled(cfg senderIconSettings) bool {
	return cfg.Policy.Enabled && (cfg.Policy.Builtin || cfg.Policy.Auto || len(cfg.Custom) > 0)
}

func senderBrandBackfillEligible(cfg senderIconSettings, domain string) bool {
	if !cfg.Policy.Enabled || domain == "" {
		return false
	}
	return cfg.Policy.Builtin && senderBrandForDomain(domain) != "" || cfg.Custom[domain].Name != "" || cfg.canFetch(domain)
}

func (a *App) loadSenderBrandBackfill(ctx context.Context) (senderBrandBackfillState, string, error) {
	s := senderBrandBackfillState{senderBrandBackfillStatus: senderBrandBackfillStatus{State: "idle"}}
	var raw string
	err := a.db.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+keyColumnSQL(a.cfg.DBDriver)+"=?", senderBrandBackfillSetting).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return s, "", nil
	}
	if err != nil {
		return s, "", err
	}
	if err := json.Unmarshal([]byte(raw), &s); err != nil || s.Policy == "" || len(s.PriorityDone) > senderBrandBackfillPriorityLimit {
		return senderBrandBackfillState{}, "", errors.New("invalid sender brand backfill checkpoint")
	}
	return s, raw, nil
}

func (a *App) saveSenderBrandBackfill(ctx context.Context, db dbExecutor, previous string, s senderBrandBackfillState) error {
	raw, err := json.Marshal(s)
	if err != nil {
		return err
	}
	key := keyColumnSQL(a.cfg.DBDriver)
	var result sql.Result
	now := a.now().UTC().Format(time.RFC3339Nano)
	if previous == "" {
		query := insertIgnoreSQL(a.cfg.DBDriver, "INSERT INTO system_settings("+key+",value,updated_at) VALUES(?,?,?)", "("+key+")")
		result, err = db.ExecContext(ctx, query, senderBrandBackfillSetting, string(raw), now)
	} else {
		result, err = db.ExecContext(ctx, "UPDATE system_settings SET value=?,updated_at=? WHERE "+key+"=? AND value=?", string(raw), now, senderBrandBackfillSetting, previous)
	}
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return errIconConflict
	}
	return nil
}

// Initial count is done by the worker, not the request. It is a snapshot
// estimate; deletions during the run do not prevent completing the scan.
func (a *App) newSenderBrandBackfill(cfg senderIconSettings) senderBrandBackfillState {
	return senderBrandBackfillState{
		senderBrandBackfillStatus: senderBrandBackfillStatus{State: "queued"},
		Policy:                    senderBrandBackfillPolicy(cfg), Cutoff: a.now().UTC().Format(time.RFC3339Nano),
	}
}

func (a *App) handleSenderBrandBackfill(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	ctx := r.Context()
	if r.Method == http.MethodPost {
		var req struct {
			Action string `json:"action"`
		}
		media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if media != "application/json" || r.Header.Get("Sec-Fetch-Site") == "cross-site" || decodeJSONWithLimit(r, &req, 1024) != nil || (req.Action != "start" && req.Action != "pause") {
			respondError(w, 400, "invalid sender brand backfill action")
			return
		}
		a.senderBrandBackfillMu.Lock()
		defer a.senderBrandBackfillMu.Unlock()
		cfg, err := a.readSenderIcons(ctx)
		if err != nil {
			respondError(w, 500, "sender settings unavailable")
			return
		}
		s, raw, err := a.loadSenderBrandBackfill(ctx)
		if err != nil {
			respondError(w, 500, "sender brand backfill unavailable")
			return
		}
		if req.Action == "start" {
			if !senderBrandBackfillEnabled(cfg) {
				respondError(w, 409, "sender icons disabled")
				return
			}
			policy := senderBrandBackfillPolicy(cfg)
			switch {
			case s.Policy != policy || s.State == "done" || s.State == "idle" || s.State == "disabled":
				s = a.newSenderBrandBackfill(cfg)
			case s.State == "paused":
				if s.Total == 0 && s.Scanned == 0 {
					s.State = "queued"
				} else {
					s.State = "running"
				}
			default:
				respondJSON(w, 200, s.senderBrandBackfillStatus)
				return
			}
		} else {
			if s.State != "running" && s.State != "queued" {
				respondJSON(w, 200, s.senderBrandBackfillStatus)
				return
			}
			s.State = "paused"
		}
		if err = a.saveSenderBrandBackfill(ctx, a.db, raw, s); err != nil {
			respondError(w, 409, "sender brand backfill state changed")
			return
		}
		respondJSON(w, 200, s.senderBrandBackfillStatus)
		return
	}
	s, _, err := a.loadSenderBrandBackfill(ctx)
	if err != nil {
		respondError(w, 500, "sender brand backfill unavailable")
		return
	}
	cfg, err := a.readSenderIcons(ctx)
	if err != nil {
		respondError(w, 500, "sender settings unavailable")
		return
	}
	if !senderBrandBackfillEnabled(cfg) {
		s.State = "disabled"
	}
	respondJSON(w, 200, s.senderBrandBackfillStatus)
}

// Detail reads can enqueue only an ID already authorized by the existing
// message handler. No filesystem or DNS work is performed in the read path.
func (a *App) prioritizeSenderBrandBackfill(msg *MailMessage) {
	if msg.ID == "" || msg.verifiedDomain != "" || iconSenderDomain(msg.From) == "" {
		return
	}
	select {
	case a.senderBrandBackfillPriority <- msg.ID:
	default:
	}
}

func (a *App) senderBrandBackfillWorker(ctx context.Context) {
	delay := 2 * time.Second
	timer := time.NewTimer(delay)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			// Up to eight cheap rows per tick, budget 500ms before starting
			// another row, and at most one actual DNS verification (up to
			// three aligned queries / 800ms in the local verifier).
			started := time.Now()
			usedDNS := false
			lookup := func(ctx context.Context, name string) ([]string, error) {
				usedDNS = true
				return net.DefaultResolver.LookupTXT(ctx, name)
			}
			delay = 2 * time.Second
			for i := 0; i < 8 && time.Since(started) < 500*time.Millisecond && !usedDNS; i++ {
				if err := a.senderBrandBackfillStep(ctx, lookup); err != nil {
					// No raw paths, sender addresses or error details in logs.
					if ctx.Err() == nil {
						a.log.Warn("historical sender brand scan deferred")
						delay = 30 * time.Second
					}
					break
				}
				s, _, err := a.loadSenderBrandBackfill(ctx)
				if err != nil || s.RetryID != "" || (s.State != "queued" && s.State != "running") {
					break
				}
			}
			timer.Reset(delay)
		}
	}
}

func (a *App) senderBrandBackfillPriorityRow(ctx context.Context, cutoff, id, cursor string) (senderBrandBackfillRow, error) {
	return scanSenderBrandBackfillRow(a.db.QueryRowContext(ctx, `SELECT m.id,COALESCE(m.mailbox_id,''),m.raw_path,m.from_addr,m.from_name,m.subject,m.message_id,m.auth_dkim,m.updated_at,COALESCE(f.role,'') FROM messages m LEFT JOIN folders f ON f.id=m.folder_id WHERE m.created_at<=? AND m.id=? AND m.id>?`, cutoff, id, cursor))
}

func (a *App) senderBrandBackfillNextRow(ctx context.Context, cutoff, cursor string) (senderBrandBackfillRow, error) {
	return scanSenderBrandBackfillRow(a.db.QueryRowContext(ctx, `SELECT m.id,COALESCE(m.mailbox_id,''),m.raw_path,m.from_addr,m.from_name,m.subject,m.message_id,m.auth_dkim,m.updated_at,COALESCE(f.role,'') FROM messages m LEFT JOIN folders f ON f.id=m.folder_id WHERE m.created_at<=? AND m.id>? ORDER BY m.id LIMIT 1`, cutoff, cursor))
}

func scanSenderBrandBackfillRow(row *sql.Row) (senderBrandBackfillRow, error) {
	var m senderBrandBackfillRow
	err := row.Scan(&m.ID, &m.Mailbox, &m.Path, &m.From, &m.FromName, &m.Subject, &m.MessageID, &m.DKIM, &m.Updated, &m.FolderRole)
	return m, err
}

func (a *App) senderBrandBackfillStep(ctx context.Context, lookup func(context.Context, string) ([]string, error)) error {
	a.senderBrandBackfillMu.Lock()
	defer a.senderBrandBackfillMu.Unlock()
	cfg, err := a.readSenderIcons(ctx)
	if err != nil {
		return err
	}
	s, raw, err := a.loadSenderBrandBackfill(ctx)
	if err != nil {
		return err
	}
	if !senderBrandBackfillEnabled(cfg) {
		// Persist the disabled policy so enabling again can include mail
		// imported while disabled. A manual pause remains a manual pause.
		policy := senderBrandBackfillPolicy(cfg)
		if raw != "" && s.Policy != policy {
			s.Policy = policy
			if s.State != "paused" {
				s.State = "disabled"
			}
			return a.saveSenderBrandBackfill(ctx, a.db, raw, s)
		}
		return nil
	}
	if s.Policy == "" && strings.TrimSpace(a.cfg.MaildirRoot) == "" {
		return nil
	}
	if s.Policy != senderBrandBackfillPolicy(cfg) {
		// A changed set of eligible domains starts a new sweep; a manually
		// paused sweep stays paused until explicitly resumed.
		paused := s.State == "paused"
		s = a.newSenderBrandBackfill(cfg)
		if paused {
			s.State = "paused"
		}
		return a.saveSenderBrandBackfill(ctx, a.db, raw, s)
	}
	if s.State == "paused" || s.State == "done" {
		return nil
	}
	if s.State == "queued" {
		if err := a.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM messages WHERE created_at<=?", s.Cutoff).Scan(&s.Total); err != nil {
			return err
		}
		s.Pending = s.Total
		s.State = "running"
		return a.saveSenderBrandBackfill(ctx, a.db, raw, s)
	}
	if s.State != "running" {
		return errors.New("invalid sender brand backfill state")
	}
	// Keep a bounded persisted list of priority IDs already counted. Once
	// the normal cursor catches up they are removed without a second scan.
	var msg senderBrandBackfillRow
	priority := false
	hasPriority := func(id string) bool {
		for _, done := range s.PriorityDone {
			if done == id {
				return true
			}
		}
		return false
	}
	if s.RetryID != "" {
		msg, err = a.senderBrandBackfillPriorityRow(ctx, s.Cutoff, s.RetryID, s.Cursor)
		if errors.Is(err, sql.ErrNoRows) {
			s.RetryID = ""
			s.RetryPriority = false
			return a.saveSenderBrandBackfill(ctx, a.db, raw, s)
		}
		if err != nil {
			return err
		}
		priority = s.RetryPriority
	} else if len(s.PriorityDone) < senderBrandBackfillPriorityLimit {
		for i := 0; i < 8; i++ {
			var id string
			select {
			case id = <-a.senderBrandBackfillPriority:
			default:
			}
			if id == "" {
				break
			}
			if hasPriority(id) {
				continue
			}
			msg, err = a.senderBrandBackfillPriorityRow(ctx, s.Cutoff, id, s.Cursor)
			if errors.Is(err, sql.ErrNoRows) {
				continue
			}
			if err != nil {
				return err
			}
			priority = true
			break
		}
	}
	if msg.ID == "" {
		msg, err = a.senderBrandBackfillNextRow(ctx, s.Cutoff, s.Cursor)
		if errors.Is(err, sql.ErrNoRows) {
			s.State = "done"
			s.Pending = 0
			s.PriorityDone = nil
			return a.saveSenderBrandBackfill(ctx, a.db, raw, s)
		}
		if err != nil {
			return err
		}
		if hasPriority(msg.ID) {
			s.Cursor = msg.ID
			s.PriorityDone = removePriorityID(s.PriorityDone, s.Cursor)
			return a.saveSenderBrandBackfill(ctx, a.db, raw, s)
		}
	}
	outcome, proof, err := a.verifyHistoricalSenderBrand(ctx, cfg, msg, lookup)
	if err != nil {
		return err
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	// Do not persist a proof against a policy that changed during DNS.
	fresh, err := a.readSenderIcons(ctx)
	if err != nil {
		return err
	}
	if !senderBrandBackfillEnabled(fresh) || senderBrandBackfillPolicy(fresh) != s.Policy {
		return nil
	}

	// A detectable transient DNS failure (or local verifier contention)
	// gets exactly one later attempt per sweep, persisted across restarts.
	if outcome == "retry" && s.RetryID != msg.ID {
		s.RetryID = msg.ID
		s.RetryPriority = priority
		return a.saveSenderBrandBackfill(ctx, a.db, raw, s)
	}
	if outcome == "retry" {
		outcome = "failed"
	}
	s.RetryID = ""
	s.RetryPriority = false
	if priority {
		s.PriorityDone = append(s.PriorityDone, msg.ID)
	} else {
		s.Cursor = msg.ID
	}
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if proof != "" {
		result, err := tx.ExecContext(ctx, `UPDATE messages SET auth_dkim=? WHERE id=? AND raw_path=? AND auth_dkim=? AND updated_at=? AND from_addr=?`, verifiedBrandPrefix+proof, msg.ID, msg.Path, msg.DKIM, msg.Updated, msg.From)
		if err != nil {
			return err
		}
		if n, err := result.RowsAffected(); err != nil {
			return err
		} else if n != 1 {
			outcome = "skipped"
		}
	}
	s.Scanned++
	switch outcome {
	case "verified":
		s.Verified++
	case "failed":
		s.Failed++
	default:
		s.Skipped++
	}
	s.Pending = max(0, s.Total-s.Scanned)
	if err = a.saveSenderBrandBackfill(ctx, tx, raw, s); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	if outcome == "verified" && msg.Mailbox != "" {
		a.publishSyncEventForMailboxes(ctx, []string{msg.Mailbox})
	}
	return nil
}

func removePriorityID(ids []string, current string) []string {
	out := ids[:0]
	for _, id := range ids {
		if id != current {
			out = append(out, id)
		}
	}
	return out
}

// Historical raw files are untrusted. Use os.Root to constrain the open to the
// configured Maildir even if directory entries are symlinks, and read at most
// the same bounded size accepted by the existing verifier.
func readSenderBrandRaw(rootPath, path string) ([]byte, error) {
	if strings.TrimSpace(rootPath) == "" || path == "" {
		return nil, os.ErrNotExist
	}
	rootPath, err := filepath.Abs(rootPath)
	if err != nil {
		return nil, err
	}
	path, err = filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	rel, err := filepath.Rel(rootPath, path)
	if err != nil || !filepath.IsLocal(rel) || rel == "." {
		return nil, os.ErrInvalid
	}
	root, err := os.OpenRoot(rootPath)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	info, err := root.Lstat(rel)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > senderBrandRawLimit {
		return nil, os.ErrInvalid
	}
	f, err := root.Open(rel)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	opened, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !opened.Mode().IsRegular() || !os.SameFile(info, opened) {
		return nil, os.ErrInvalid
	}
	raw, err := io.ReadAll(io.LimitReader(f, senderBrandRawLimit+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > senderBrandRawLimit {
		return nil, os.ErrInvalid
	}
	return raw, nil
}

func (a *App) verifyHistoricalSenderBrand(ctx context.Context, cfg senderIconSettings, msg senderBrandBackfillRow, lookup func(context.Context, string) ([]string, error)) (string, string, error) {
	if msg.Path == "" || verifiedSenderBrand(msg.From, msg.DKIM) != "" || !senderBrandBackfillEligible(cfg, iconSenderDomain(msg.From)) || msg.FolderRole == "drafts" {
		return "skipped", "", nil
	}
	raw, err := readSenderBrandRaw(a.cfg.MaildirRoot, msg.Path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) || errors.Is(err, os.ErrInvalid) {
			return "skipped", "", nil
		}
		return "failed", "", nil
	}
	// Avoid a full MIME parse or DNS for unsigned or reconstructed originals.
	if !strings.Contains(strings.ToLower(string(raw[:min(len(raw), 65536)])), "dkim-signature:") {
		return "skipped", "", nil
	}
	parsed, _, err := a.parseMaildirMessage(raw, "")
	if err != nil {
		return "failed", "", nil
	}
	if !strings.EqualFold(parsed.From, msg.From) || parsed.FromName != msg.FromName || parsed.Subject != decodeMIMEHeader(msg.Subject) || (parsed.MessageID != "" && parsed.MessageID != msg.MessageID) {
		return "failed", "", nil
	}
	// Confirm the raw is actually the displayed message, not another signed
	// message from the same domain, before storing a proof for this ID.
	var bodyText, bodyHTML string
	err = a.db.QueryRowContext(ctx, "SELECT body_text,body_html FROM messages WHERE id=? AND updated_at=? AND raw_path=?", msg.ID, msg.Updated, msg.Path).Scan(&bodyText, &bodyHTML)
	if errors.Is(err, sql.ErrNoRows) {
		return "skipped", "", nil
	}
	if err != nil {
		return "", "", err
	}
	if parsed.BodyText != bodyText || parsed.BodyHTML != bodyHTML {
		return "failed", "", nil
	}
	// Shared verifier slots are also used by delivery: let that path win
	// rather than consuming a historical row's only attempt under load.
	if len(brandVerificationSlots) >= cap(brandVerificationSlots) {
		return "retry", "", nil
	}
	transient := false
	proof := verifySenderBrandWithLookup(ctx, raw, msg.From, func(lookupCtx context.Context, name string) ([]string, error) {
		values, err := lookup(lookupCtx, name)
		var dnsErr *net.DNSError
		var netErr net.Error
		if errors.Is(err, context.DeadlineExceeded) || lookupCtx.Err() == context.DeadlineExceeded ||
			(errors.As(err, &dnsErr) && (dnsErr.IsTimeout || dnsErr.IsTemporary)) ||
			(errors.As(err, &netErr) && netErr.Timeout()) {
			transient = true
		}
		return values, err
	})
	if proof == "" {
		if transient {
			return "retry", "", nil
		}
		return "failed", "", nil
	}
	return "verified", proof, nil
}
