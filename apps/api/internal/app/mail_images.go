package app

import (
	"bytes"
	"context"
	"encoding/base64"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	_ "golang.org/x/image/bmp"
	_ "golang.org/x/image/webp"
	"golang.org/x/net/html"
	"lanqin-email-api/internal/backup/storage"
)

const (
	maxMailImages     = 20
	maxMailImageBytes = 4 << 20
	maxMailImageBatch = 10 << 20
)

// Keep only per-user counters, never tracking URLs or private image data.
type mailImageLimiter struct {
	mu       sync.Mutex
	window   time.Time
	requests map[string]int
	active   int
}

func (l *mailImageLimiter) acquire(user string, count int, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.requests == nil || now.Sub(l.window) >= time.Minute {
		l.window = now
		l.requests = make(map[string]int)
	}
	if l.active >= 4 || l.requests[user]+count > 60 {
		return false
	}
	l.requests[user] += count
	l.active++
	return true
}

func (l *mailImageLimiter) release() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.active--
}

func (a *App) localImageBody(w http.ResponseWriter, r *http.Request) (string, bool) {
	msg, err := a.loadMessageForReadRequest(r, chi.URLParam(r, "id"), true)
	var external int
	if err != nil || a.db.QueryRowContext(r.Context(), "SELECT COUNT(*) FROM external_imap_messages WHERE local_message_id=?", msg.ID).Scan(&external) != nil || external != 0 {
		respondError(w, http.StatusNotFound, "message not found")
		return "", false
	}
	return msg.BodyHTML, true
}

func (a *App) adminImageBody(w http.ResponseWriter, r *http.Request) (string, bool) {
	msg, err := a.messageByID(r.Context(), chi.URLParam(r, "id"), true)
	if err != nil {
		respondError(w, http.StatusNotFound, "message not found")
		return "", false
	}
	return msg.BodyHTML, true
}

func (a *App) externalImageBody(w http.ResponseWriter, r *http.Request) (string, bool) {
	account, ok := a.externalIMAPAccountForMailRequest(w, r)
	if !ok {
		return "", false
	}
	id := chi.URLParam(r, "remoteId")
	if account.StorageMode == externalIMAPStorageLocal {
		var body string
		err := a.db.QueryRowContext(r.Context(), `SELECT m.body_html FROM external_imap_messages em JOIN messages m ON m.id=em.local_message_id
			WHERE em.account_id=? AND em.local_message_id=? AND m.mailbox_id=? LIMIT 1`, account.ID, id, account.MailboxID).Scan(&body)
		if err != nil {
			respondError(w, http.StatusNotFound, "message not found")
			return "", false
		}
		return body, true
	}
	folder, uid, ok := decodeExternalRemoteID(w, id)
	if !ok {
		return "", false
	}
	client, err := a.externalIMAP.openExternalIMAPClient(r.Context(), account)
	if err != nil {
		respondError(w, http.StatusBadGateway, "remote message unavailable")
		return "", false
	}
	defer client.Close()
	raw, _, err := client.FetchRaw(r.Context(), folder, uid)
	if err != nil {
		respondError(w, http.StatusNotFound, "message not found")
		return "", false
	}
	msg, _, err := a.parseMaildirMessage(raw, account.Username)
	if err != nil {
		respondError(w, http.StatusBadGateway, "remote message unavailable")
		return "", false
	}
	return msg.BodyHTML, true
}

// Client input selects only exact img sources, never a free-form fetch target.
func mailImageSources(body string, sources []string) bool {
	pending := make(map[string]bool)
	for _, src := range sources {
		if len(src) > 4096 || pending[src] {
			return false
		}
		u, err := url.Parse(mailImageURL(src))
		if err != nil || !validMailImageTarget(u) {
			return false
		}
		pending[src] = true
	}
	z := html.NewTokenizer(strings.NewReader(body))
	for len(pending) > 0 {
		switch z.Next() {
		case html.ErrorToken:
			return false
		case html.StartTagToken, html.SelfClosingTagToken:
			name, more := z.TagName()
			if string(name) != "img" {
				continue
			}
			for more {
				key, value, next := z.TagAttr()
				if string(key) == "src" {
					delete(pending, strings.TrimSpace(string(value)))
					break
				}
				more = next
			}
		}
	}
	return true
}

// Match the original attribute verbatim before fetching a protocol-relative
// image over HTTPS. Never resolve a relative path against the mail server.
func mailImageURL(src string) string {
	if strings.HasPrefix(src, "//") {
		return "https:" + src
	}
	return src
}

func (a *App) mailImages(load func(http.ResponseWriter, *http.Request) (string, bool)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		var input struct {
			Sources []string `json:"sources"`
		}
		media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if media != "application/json" || r.Header.Get("Sec-Fetch-Site") == "cross-site" ||
			decodeJSONWithLimit(r, &input, 128<<10) != nil || len(input.Sources) < 1 || len(input.Sources) > maxMailImages {
			respondError(w, http.StatusBadRequest, "invalid image selection")
			return
		}
		if !a.mailImageLimit.acquire(currentUser(r).ID, len(input.Sources), a.now()) {
			respondError(w, http.StatusTooManyRequests, "image requests busy")
			return
		}
		defer a.mailImageLimit.release()
		ctx, cancel := context.WithTimeout(r.Context(), 18*time.Second)
		defer cancel()
		body, ok := load(w, r.WithContext(ctx))
		if !ok {
			return
		}
		if !mailImageSources(body, input.Sources) {
			respondError(w, http.StatusNotFound, "image not found")
			return
		}
		images := make([]string, len(input.Sources))
		remaining := maxMailImageBatch
		for i, src := range input.Sources {
			if remaining <= 0 || ctx.Err() != nil {
				break
			}
			data, kind := fetchMailImage(ctx, a.mailImageTransport, mailImageURL(src), min(remaining, maxMailImageBytes))
			remaining -= len(data)
			if kind != "" {
				images[i] = "data:image/" + kind + ";base64," + base64.StdEncoding.EncodeToString(data)
			}
		}
		respondJSON(w, http.StatusOK, images)
	}
}

func validMailImageTarget(u *url.URL) bool {
	host := u.Hostname()
	if u.User != nil || host == "" || strings.ContainsAny(host, "%\\") || !strings.ContainsAny(host, ".:") || strings.HasSuffix(u.Host, ":") {
		return false
	}
	return u.Scheme == "http" && (u.Port() == "" || u.Port() == "80") ||
		u.Scheme == "https" && (u.Port() == "" || u.Port() == "443")
}

func newMailImageTransport() *http.Transport {
	return &http.Transport{
		DialContext:            storage.DialPublicContext,
		DisableKeepAlives:      true,
		DisableCompression:     true,
		MaxResponseHeaderBytes: 32 << 10,
	}
}

func fetchMailImage(ctx context.Context, transport http.RoundTripper, src string, limit int) ([]byte, string) {
	if transport == nil {
		return nil, ""
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, src, nil)
	if err != nil || !validMailImageTarget(req.URL) {
		return nil, ""
	}
	client := &http.Client{
		Transport: transport,
		Timeout:   5 * time.Second,
		CheckRedirect: func(next *http.Request, via []*http.Request) error {
			if len(via) > 3 || !validMailImageTarget(next.URL) || via[len(via)-1].URL.Scheme == "https" && next.URL.Scheme != "https" {
				return http.ErrUseLastResponse
			}
			next.Header.Del("Referer")
			return nil
		},
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, ""
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK || resp.ContentLength > int64(limit) {
		return nil, ""
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, int64(limit)+1))
	if err != nil || len(data) > limit {
		return data, ""
	}
	cfg, kind, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 8192 || cfg.Height > 8192 || cfg.Width*cfg.Height > 12_000_000 {
		return data, ""
	}
	switch kind {
	case "gif", "jpeg", "png", "bmp", "webp":
		if _, _, err := image.Decode(bytes.NewReader(data)); err == nil {
			return data, kind
		}
	}
	return data, ""
}
