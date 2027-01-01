package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const announcementKey = "site.announcements.v1"

type announcement struct {
	ID         string `json:"id"`
	Version    string `json:"version"`
	Title      string `json:"title"`
	Body       string `json:"body"`
	UpdatedAt  string `json:"updatedAt"`
	Public     bool   `json:"public"`
	LoginPopup bool   `json:"loginPopup"`
	Pinned     bool   `json:"pinned"`
	Published  bool   `json:"published"`
	EmailCount int    `json:"emailCount,omitempty"`
}

type announcementBoard struct {
	Revision string         `json:"revision"`
	Items    []announcement `json:"items"`
}

type announcementChange struct {
	Revision         string `json:"revision"`
	Action           string `json:"action"`
	ID               string `json:"id"`
	Title            string `json:"title"`
	Body             string `json:"body"`
	Public           bool   `json:"public"`
	LoginPopup       bool   `json:"loginPopup"`
	Pinned           bool   `json:"pinned"`
	NotifyByEmail    bool   `json:"notifyByEmail,omitempty"`
	AudienceRevision string `json:"audienceRevision,omitempty"`
}

func (a *App) readAnnouncements(ctx context.Context) (announcementBoard, string, error) {
	board := announcementBoard{Items: []announcement{}}
	var raw string
	err := readSystemSetting(ctx, a.db, a.cfg.DBDriver, announcementKey).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return board, "", nil
	}
	if err == nil {
		err = json.Unmarshal([]byte(raw), &board)
	}
	return board, raw, err
}

func (a *App) listAnnouncements(publicOnly bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		board, _, err := a.readAnnouncements(r.Context())
		if err != nil {
			respondError(w, 500, "announcements unavailable")
			return
		}
		// Do not expose the admin revision or any draft, even with a session cookie.
		items := slices.DeleteFunc(board.Items, func(item announcement) bool {
			return !item.Published || (publicOnly && !item.Public)
		})
		for i := range items {
			items[i].EmailCount = 0
		}
		respondJSON(w, 200, map[string]any{"items": items})
	}
}

func (b *announcementBoard) apply(change announcementChange, now string) int {
	if change.NotifyByEmail && change.Action != "publish" {
		return 409
	}
	idx := slices.IndexFunc(b.Items, func(item announcement) bool { return item.ID == change.ID })
	if change.ID != "" && idx < 0 {
		return 404
	}
	switch change.Action {
	case "delete", "withdraw":
		if idx < 0 {
			return 400
		}
		if change.Action == "delete" {
			if b.Items[idx].Published {
				return 400
			}
			b.Items = slices.Delete(b.Items, idx, idx+1)
		} else {
			b.Items[idx].Published = false
			b.Items[idx].UpdatedAt = now
		}
	case "publish", "draft":
		// A popup must never implicitly promote a private announcement.
		if change.LoginPopup && !change.Public {
			return 400
		}
		title, body := strings.TrimSpace(change.Title), strings.TrimSpace(change.Body)
		if title == "" || body == "" || utf8.RuneCountInString(title) > 80 || utf8.RuneCountInString(body) > 2000 ||
			strings.IndexFunc(title, unicode.IsControl) >= 0 || strings.ContainsRune(body, 0) {
			return 400
		}
		emailCount := 0
		if idx >= 0 {
			emailCount = b.Items[idx].EmailCount
			if change.NotifyByEmail && emailCount > 0 {
				return 409
			}
			if b.Items[idx].Published && change.Action == "draft" {
				return 400
			}
			b.Items = slices.Delete(b.Items, idx, idx+1)
		} else {
			if len(b.Items) >= 30 {
				return 422
			}
			change.ID = newID("ann")
		}
		item := announcement{
			ID: change.ID, Version: newID("rev"), Title: title, Body: body, UpdatedAt: now,
			Public: change.Public, LoginPopup: change.LoginPopup, Pinned: change.Pinned,
			Published: change.Action == "publish", EmailCount: emailCount,
		}
		b.Items = slices.Insert(b.Items, 0, item)
	default:
		return 400
	}
	b.Revision = newID("board")
	return 0
}

func (a *App) handleAdminAnnouncements(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	board, raw, err := a.readAnnouncements(r.Context())
	if err != nil {
		respondError(w, 500, "announcements unavailable")
		return
	}
	if r.Method == http.MethodGet {
		audience, _, err := loadAnnouncementAudience(r.Context(), a.db, a.now().UTC().Format(time.RFC3339Nano))
		if err != nil {
			respondError(w, 500, "announcement audience unavailable")
			return
		}
		respondJSON(w, 200, adminAnnouncementBoard{board, audience})
		return
	}
	var change announcementChange
	media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 24<<10))
	dec.DisallowUnknownFields()
	if media != "application/json" || r.Header.Get("Sec-Fetch-Site") == "cross-site" ||
		dec.Decode(&change) != nil || dec.Decode(new(any)) != io.EOF {
		respondError(w, 400, "invalid announcement request")
		return
	}
	if change.Revision != board.Revision {
		respondError(w, 409, "announcements changed")
		return
	}
	publishedAt := a.now().UTC()
	now := publishedAt.Format(time.RFC3339Nano)
	if code := board.apply(change, now); code != 0 {
		respondError(w, code, "invalid announcement change")
		return
	}
	ctx := r.Context()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		respondError(w, 500, "cannot save announcements")
		return
	}
	defer tx.Rollback()
	audience, recipients, err := loadAnnouncementAudience(ctx, tx, now)
	if err != nil {
		respondError(w, 500, "announcement audience unavailable")
		return
	}
	if change.NotifyByEmail {
		if audience.Mailboxes == 0 || change.AudienceRevision != audience.Revision {
			respondError(w, 409, "announcement audience changed")
			return
		}
		// publish always places the new version first. Keep this receipt even
		// after withdrawal and after terminal delivery jobs have been purged.
		board.Items[0].EmailCount = audience.Mailboxes
	}
	value, err := json.Marshal(board)
	if err != nil {
		respondError(w, 500, "cannot encode announcements")
		return
	}
	var result sql.Result
	if raw == "" {
		result, err = insertSystemSettingIfAbsent(ctx, tx, a.cfg.DBDriver, announcementKey, string(value), now)
	} else {
		result, err = updateSystemSettingCAS(ctx, tx, a.cfg.DBDriver, announcementKey, string(value), now, raw)
	}
	if err != nil {
		respondError(w, 500, "cannot save announcements")
		return
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		respondError(w, 409, "announcements changed")
		return
	}
	if change.NotifyByEmail {
		if err := enqueueAnnouncement(ctx, tx, board.Items[0], recipients, publishedAt); err != nil {
			respondError(w, 500, "cannot queue announcement")
			return
		}
	}
	if err := tx.Commit(); err != nil {
		respondError(w, 500, "cannot save announcements")
		return
	}
	respondJSON(w, 200, adminAnnouncementBoard{board, audience})
}
