package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"mime"
	"net"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/net/publicsuffix"
)

const senderIconSetting = "appearance.sender-icons.v1"

type senderIconPolicy struct {
	Enabled    bool `json:"enabled"`
	Builtin    bool `json:"builtin"`
	Auto       bool `json:"auto"`
	Colors     bool `json:"colors"`
	Days       int  `json:"days"`
	RetryHours int  `json:"retryHours"`
}

type customSenderIcon struct {
	Name string `json:"name"`
	PNG  []byte `json:"png"`
}

type senderIconSettings struct {
	Policy   senderIconPolicy            `json:"policy"`
	Revision string                      `json:"revision"`
	Custom   map[string]customSenderIcon `json:"custom"`
}

func validIconDomain(domain string) bool {
	if len(domain) > 253 || !domainRe.MatchString(domain) || net.ParseIP(domain) != nil {
		return false
	}
	for _, label := range strings.Split(domain, ".") {
		if len(label) > 63 {
			return false
		}
	}
	suffix, icann := publicsuffix.PublicSuffix(domain)
	return icann && suffix != domain
}

func iconSenderDomain(from string) string {
	_, domain, _ := strings.Cut(strings.ToLower(from), "@")
	if !validRecipientAddress(from) || !validIconDomain(domain) {
		return ""
	}
	return domain
}

func autoIconDomain(domain string) bool {
	// Shared mail services do not identify individual senders. Never grant
	// personal addresses a provider's logo merely because DKIM passed.
	switch domain {
	case "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "yahoo.com", "proton.me", "protonmail.com", "qq.com", "foxmail.com", "163.com", "126.com", "yeah.net", "sina.com", "aliyun.com", "outlook.cn", "yandex.com", "aol.com":
		return false
	}
	return validIconDomain(domain)
}

func (a *App) readSenderIcons(ctx context.Context) (senderIconSettings, error) {
	cfg := senderIconSettings{Policy: senderIconPolicy{Enabled: true, Builtin: true, Colors: true, Days: 30, RetryHours: 24}, Custom: make(map[string]customSenderIcon)}
	var value string
	err := a.db.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+keyColumnSQL(a.cfg.DBDriver)+"=?", senderIconSetting).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return cfg, nil
	}
	if err != nil {
		return cfg, err
	}
	if json.Unmarshal([]byte(value), &cfg) != nil || cfg.Custom == nil || !cfg.Policy.valid() || cfg.Revision == "" {
		return senderIconSettings{}, errors.New("invalid sender settings")
	}
	return cfg, nil
}

func (p senderIconPolicy) valid() bool {
	return p.Days >= 1 && p.Days <= 90 && p.RetryHours >= 1 && p.RetryHours <= 168
}

func (a *App) saveSenderIcons(ctx context.Context, cfg *senderIconSettings) error {
	key := keyColumnSQL(a.cfg.DBDriver)
	prev := cfg.Revision
	cfg.Revision = newID("avatars")
	encoded, err := json.Marshal(cfg)
	if err != nil {
		return err
	}
	var result sql.Result
	if prev == "" {
		query := insertIgnoreSQL(a.cfg.DBDriver, "INSERT INTO system_settings("+key+",value,updated_at) VALUES(?,?,?)", "("+key+")")
		result, err = a.db.ExecContext(ctx, query, senderIconSetting, string(encoded), a.now().UTC().Format(time.RFC3339Nano))
	} else {
		var current string
		err = a.db.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+key+"=?", senderIconSetting).Scan(&current)
		if err != nil {
			return err
		}
		var stored struct {
			Revision string `json:"revision"`
		}
		if json.Unmarshal([]byte(current), &stored) != nil || stored.Revision != prev {
			return errIconConflict
		}
		result, err = a.db.ExecContext(ctx, "UPDATE system_settings SET value=?,updated_at=? WHERE "+key+"=? AND value=?", string(encoded), a.now().UTC().Format(time.RFC3339Nano), senderIconSetting, current)
	}
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return errIconConflict
	}
	return nil
}

var errIconConflict = errors.New("sender settings changed")

type senderIconChange struct {
	Action   string            `json:"action"`
	Revision string            `json:"revision"`
	Policy   *senderIconPolicy `json:"policy"`
	Domain   string            `json:"domain"`
	Name     string            `json:"name"`
	Image    []byte            `json:"image"`
}

func (a *App) handleSenderIcons(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	cfg, err := a.readSenderIcons(r.Context())
	if err != nil {
		respondError(w, 500, "sender settings unavailable")
		return
	}
	if r.Method == http.MethodPost {
		var change senderIconChange
		media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if media != "application/json" || r.Header.Get("Sec-Fetch-Site") == "cross-site" || decodeJSONWithLimit(r, &change, 360<<10) != nil {
			respondError(w, 400, "invalid sender icon request")
			return
		}
		if change.Revision != cfg.Revision {
			respondError(w, 409, errIconConflict.Error())
			return
		}
		domain := normalizeDomain(change.Domain)
		switch change.Action {
		case "settings":
			if change.Policy == nil || !change.Policy.valid() {
				respondError(w, 400, "invalid sender settings")
				return
			}
			cfg.Policy = *change.Policy
		case "save":
			name := strings.TrimSpace(change.Name)
			if !autoIconDomain(domain) || name == "" || utf8.RuneCountInString(name) > 64 || strings.IndexFunc(name, unicode.IsControl) >= 0 {
				respondError(w, 400, "invalid sender icon")
				return
			}
			item, exists := cfg.Custom[domain]
			if !exists && len(cfg.Custom) >= 48 {
				respondError(w, 422, "custom icon limit")
				return
			}
			if change.Image != nil {
				item.PNG, err = normalizeSenderIcon(change.Image)
			}
			if err != nil || len(item.PNG) == 0 {
				respondError(w, 415, "unsupported icon")
				return
			}
			item.Name = name
			cfg.Custom[domain] = item
		case "delete":
			if _, exists := cfg.Custom[domain]; !exists {
				respondError(w, 404, "icon not found")
				return
			}
			delete(cfg.Custom, domain)
		case "clear":
			if err := a.senderIcons.clear(); err != nil {
				respondError(w, 500, "icon cache unavailable")
				return
			}
		default:
			respondError(w, 400, "invalid sender icon action")
			return
		}
		if change.Action != "clear" {
			err = a.saveSenderIcons(r.Context(), &cfg)
			if errors.Is(err, errIconConflict) {
				respondError(w, 409, err.Error())
				return
			}
			if err != nil {
				respondError(w, 500, "sender settings unavailable")
				return
			}
			a.senderIcons.cancelPending()
		}
	}
	respondJSON(w, 200, struct {
		senderIconSettings
		Cache []senderCacheItem `json:"cache"`
	}{cfg, a.senderIcons.list(cfg.Policy, a.now())})
}

func (a *App) decorateSender(ctx context.Context, msg *MailMessage) {
	a.prioritizeSenderBrandBackfill(msg)
	items := []MailMessage{*msg}
	a.decorateSenders(ctx, items)
	*msg = items[0]
}

// Only called after mailbox, share or admin authorization. No list of
// domains or remote image URLs is sent to ordinary clients.
func (a *App) decorateSenders(ctx context.Context, items []MailMessage) {
	if len(items) == 0 {
		return
	}
	// The legacy threads endpoint is unpaginated. Bound inline PNGs per
	// response independently of how many messages reference the same domain.
	remaining := 1 << 20
	cfg, err := a.readSenderIcons(ctx)
	for i := range items {
		msg := &items[i]
		msg.SenderIcon, msg.SenderIconRemote = nil, false
		domain := msg.verifiedDomain
		if err != nil || domain == "" || !cfg.Policy.Enabled {
			msg.SenderBrand = ""
			continue
		}
		if custom, ok := cfg.Custom[domain]; ok {
			msg.SenderBrand = ""
			if len(custom.PNG) <= remaining {
				msg.SenderIcon = custom.PNG
				remaining -= len(custom.PNG)
			}
			continue
		}
		if brand := senderBrandForDomain(domain); brand != "" && cfg.Policy.Builtin {
			msg.SenderBrand = brand
			continue
		}
		msg.SenderBrand = ""
		// Keep local icons, but don't contact a sender's domain for junk.
		if msg.SpamFolder || msg.Folder == "Spam" || (msg.SpamScore != nil && *msg.SpamScore >= 4) {
			continue
		}
		if remaining > 0 && cfg.canFetch(domain) {
			if icon := a.senderIcons.icon(domain, cfg, a.now()); len(icon) > 0 && len(icon) <= remaining {
				msg.SenderIcon = icon
				msg.SenderIconRemote = true
				remaining -= len(icon)
			}
		}
	}
}
