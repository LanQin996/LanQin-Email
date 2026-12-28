package app

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	"database/sql"
	_ "embed"
	"encoding/base64"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Scope this trust root to the signed catalog. It never authorizes arbitrary ZIPs.
//
//go:embed catalog.pub
var officialCatalogPublicKey string

func (a *App) catalogTrust() (ed25519.PublicKey, string) {
	value := strings.TrimSpace(a.cfg.ThemeCatalogPublicKey)
	source := "custom"
	if strings.EqualFold(value, "off") {
		return nil, "disabled"
	}
	if value == "" {
		source = "official"
		value = strings.TrimSpace(officialCatalogPublicKey)
	}
	key := singleThemeKey(value)
	if key == nil {
		return nil, "invalid"
	}
	der, err := x509.MarshalPKIXPublicKey(key)
	if err != nil || base64.StdEncoding.EncodeToString(der) != value {
		return nil, "invalid"
	}
	return key, source
}

func (a *App) catalogKey() ed25519.PublicKey {
	key, _ := a.catalogTrust()
	return key
}

func catalogFingerprint(key ed25519.PublicKey) string {
	if key == nil {
		return ""
	}
	der, err := x509.MarshalPKIXPublicKey(key)
	if err != nil {
		return ""
	}
	return fmt.Sprintf("%x", sha256.Sum256(der))
}

const remoteThemeSetting = "appearance.remote-market"

var errMarketOffline = errors.New("remote theme access disabled")

type remoteThemeState struct {
	Enabled bool `json:"remoteEnabled"`
	Locked  bool `json:"remoteLocked"`
}

// The environment can force offline mode, but never override a site's opt-out.
func (a *App) remoteThemeState(ctx context.Context) (remoteThemeState, error) {
	if a.cfg.ThemeMarketDisabled {
		return remoteThemeState{Locked: true}, nil
	}
	var value string
	err := a.db.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+keyColumnSQL(a.cfg.DBDriver)+"=?", remoteThemeSetting).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return remoteThemeState{Enabled: true}, nil
	}
	if err != nil {
		return remoteThemeState{}, err
	}
	return remoteThemeState{Enabled: value == "true"}, nil
}

func (a *App) handleSetThemeRemote(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || media != "application/json" {
		respondError(w, 415, "expected application/json")
		return
	}
	enabled, ok := decodeThemeField[bool](r, "enabled")
	if !ok {
		respondError(w, 400, "invalid remote theme setting")
		return
	}
	if a.cfg.ThemeMarketDisabled {
		if enabled {
			respondError(w, 403, "remote themes locked by deployment")
			return
		}
		respondJSON(w, 200, remoteThemeState{Locked: true})
		return
	}
	_, err := a.db.ExecContext(r.Context(), systemSettingUpsertSQL(a.cfg.DBDriver), remoteThemeSetting, strconv.FormatBool(enabled), a.now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	respondJSON(w, 200, remoteThemeState{Enabled: enabled})
}

func (a *App) allowRemoteTheme(w http.ResponseWriter, r *http.Request) bool {
	state, err := a.remoteThemeState(r.Context())
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return false
	}
	if !state.Enabled {
		respondError(w, 403, errMarketOffline.Error())
		return false
	}
	return true
}

// Recheck at every outbound hop, including asset redirects, in case a different
// API replica switched the site offline since the initial request.
type themePolicyTransport struct {
	app  *App
	next http.RoundTripper
}

func (t themePolicyTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	state, err := t.app.remoteThemeState(r.Context())
	if err != nil {
		return nil, err
	}
	if !state.Enabled {
		return nil, errMarketOffline
	}
	return t.next.RoundTrip(r)
}

func (a *App) guardedThemeClient(client *http.Client) *http.Client {
	c := *client
	next := client.Transport
	if next == nil {
		next = http.DefaultTransport
	}
	c.Transport = themePolicyTransport{a, next}
	return &c
}
