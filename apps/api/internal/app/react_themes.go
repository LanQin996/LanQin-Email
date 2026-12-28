package app

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
)

const (
	themeSettingPrefix = "appearance.bundle."
	maxThemeZip        = 1 << 20
	maxThemeModule     = 2 << 20
)

var installedThemeID = regexp.MustCompile("^zip-[0-9a-f]{40}$")
var errInvalidBundle = errors.New("invalid or untrusted theme")

type themeManifest struct {
	Format   string          `json:"format"`
	ThemeID  string          `json:"themeId"`
	Name     json.RawMessage `json:"name"`
	Version  string          `json:"version"`
	Surfaces []string        `json:"surfaces"`
}

type themeInfo struct {
	themeManifest
	ID        string `json:"id"`
	Official  bool   `json:"official,omitempty"`
	Community bool   `json:"community,omitempty"`
}

func (a *App) themeKeys() []ed25519.PublicKey {
	return parseThemeKeys(a.cfg.ThemePublicKeys)
}

func parseThemeKeys(raw string) []ed25519.PublicKey {
	var keys []ed25519.PublicKey
	for part := range strings.SplitSeq(raw, ",") {
		der, err := base64.StdEncoding.DecodeString(strings.TrimSpace(part))
		if err != nil || len(der) == 0 {
			continue
		}
		key, err := x509.ParsePKIXPublicKey(der)
		if pub, ok := key.(ed25519.PublicKey); err == nil && ok {
			keys = append(keys, pub)
		}
	}
	return keys
}

func validThemeManifest(m themeManifest) bool {
	if m.Format != "lanqin-react" || !validUIThemeID(m.ThemeID) || strings.TrimSpace(m.Version) == "" || len(m.Version) > 64 ||
		len(m.Surfaces) < 1 || len(m.Surfaces) > 2 {
		return false
	}
	for i, s := range m.Surfaces {
		if (s != "front" && s != "admin") || slices.Contains(m.Surfaces[:i], s) {
			return false
		}
	}
	labelOK := func(s string) bool { return strings.TrimSpace(s) != "" && len(s) <= 192 }
	var label string
	if json.Unmarshal(m.Name, &label) == nil {
		return labelOK(label)
	}
	var names map[string]string
	return json.Unmarshal(m.Name, &names) == nil && labelOK(names["zh-CN"]) && labelOK(names["zh-TW"]) && labelOK(names["en"])
}

// The archive is never extracted or executed by the server. Verify on every
// read too: removing a publisher key must disable previously installed code.
func verifyThemeZip(raw []byte, keys []ed25519.PublicKey) (themeInfo, []byte, error) {
	bad := func() (themeInfo, []byte, error) { return themeInfo{}, nil, errInvalidBundle }
	if len(keys) == 0 || len(raw) > maxThemeZip {
		return bad()
	}
	z, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil || len(z.File) != 3 {
		return bad()
	}
	limits := map[string]int64{"theme.json": 4096, "theme.mjs": maxThemeModule, "theme.sig": ed25519.SignatureSize}
	files := map[string][]byte{}
	for _, f := range z.File {
		limit, ok := limits[f.Name]
		if !ok || !f.Mode().IsRegular() || f.Flags&1 != 0 || f.UncompressedSize64 > uint64(limit) {
			return bad()
		}
		delete(limits, f.Name)
		r, err := f.Open()
		if err != nil {
			return bad()
		}
		data, err := io.ReadAll(io.LimitReader(r, limit+1))
		r.Close()
		if err != nil || len(data) == 0 || int64(len(data)) > limit {
			return bad()
		}
		files[f.Name] = data
	}
	manifest, mod := files["theme.json"], files["theme.mjs"]
	sum := sha256.Sum256(mod)
	message := []byte("lanqin-react-theme\n" + hex.EncodeToString(sum[:]) + "\n" + string(manifest))
	if !slices.ContainsFunc(keys, func(key ed25519.PublicKey) bool { return ed25519.Verify(key, message, files["theme.sig"]) }) {
		return bad()
	}
	var m themeManifest
	if !utf8.Valid(manifest) || !utf8.Valid(mod) || json.Unmarshal(manifest, &m) != nil || !validThemeManifest(m) {
		return bad()
	}
	id := sha256.Sum256(append(message, files["theme.sig"]...))
	return themeInfo{themeManifest: m, ID: "zip-" + hex.EncodeToString(id[:20])}, mod, nil
}

type themeReader interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func (a *App) readReactTheme(ctx context.Context, db themeReader, id string) (themeInfo, []byte, error) {
	if !installedThemeID.MatchString(id) {
		return themeInfo{}, nil, errInvalidBundle
	}
	var encoded string
	err := db.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+keyColumnSQL(a.cfg.DBDriver)+"=?", themeSettingPrefix+id).Scan(&encoded)
	if err != nil {
		return themeInfo{}, nil, err
	}
	return a.decodeInstalledTheme(ctx, db, encoded, id)
}

func decodeStoredTheme(encoded, id string, keys []ed25519.PublicKey) (themeInfo, []byte, error) {
	// Only the exact, signature-verified archive shipped with this build gets
	// official status. A third-party theme with a matching name is unrelated.
	if pkg, ok := marketPackageByID(id); ok {
		if encoded != pkg.encoded {
			return themeInfo{}, nil, errInvalidBundle
		}
		return pkg.info, pkg.module, nil
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return themeInfo{}, nil, errInvalidBundle
	}
	info, mod, err := verifyThemeZip(raw, keys)
	if err != nil || info.ID != id {
		return themeInfo{}, nil, errInvalidBundle
	}
	return info, mod, nil
}

func (a *App) handleListReactThemes(w http.ResponseWriter, r *http.Request) {
	a.listReactThemes(w, r, false)
}

func (a *App) handleListPersonalThemes(w http.ResponseWriter, r *http.Request) {
	a.listReactThemes(w, r, true)
}

func (a *App) listReactThemes(w http.ResponseWriter, r *http.Request, personal bool) {
	catalog, _ := a.loadThemeCatalog(r.Context(), a.db)
	key := keyColumnSQL(a.cfg.DBDriver)
	// Read the bundle and its opt-in in one snapshot. The personal catalog
	// never needs to load or decompress bundles that haven't been allowed.
	query := "SELECT b." + key + ",b.value,p.value FROM system_settings b LEFT JOIN system_settings p ON p." +
		key + "=REPLACE(b." + key + ",?,?) AND p.value='1' WHERE b." + key + " LIKE ?"
	if personal {
		query += " AND p.value IS NOT NULL"
	}
	rows, err := a.db.QueryContext(r.Context(), query+" ORDER BY b.updated_at DESC", themeSettingPrefix, themeAllowedPrefix, themeSettingPrefix+"%")
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	defer rows.Close()
	keys := a.themeKeys()
	items := []themeInfo{}
	disabled := []string{}
	allowedIDs := []string{}
	for rows.Next() {
		var name, encoded string
		var allowed sql.NullString
		if rows.Scan(&name, &encoded, &allowed) != nil {
			respondError(w, 500, "theme storage unavailable")
			return
		}
		id := strings.TrimPrefix(name, themeSettingPrefix)
		if !installedThemeID.MatchString(id) {
			continue
		}
		info, _, err := catalog.decode(encoded, id, keys)
		if err != nil {
			disabled = append(disabled, id)
			continue
		}
		if allowed.Valid && slices.Contains(info.Surfaces, "front") {
			allowedIDs = append(allowedIDs, id)
		} else if personal {
			continue
		}
		items = append(items, info)
	}
	if rows.Err() != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	if personal {
		respondJSON(w, 200, map[string]any{"items": items})
		return
	}
	remote, err := a.remoteThemeState(r.Context())
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	respondJSON(w, 200, map[string]any{
		"items": items, "disabled": disabled, "configured": len(keys) > 0, "allowedIds": allowedIDs,
		"remoteEnabled": remote.Enabled, "remoteLocked": remote.Locked,
	})
}

func (a *App) installReactTheme(w http.ResponseWriter, r *http.Request, raw []byte) {
	info, _, err := verifyThemeZip(raw, a.themeKeys())
	if err != nil {
		respondError(w, 422, "invalid or untrusted theme")
		return
	}
	a.saveVerifiedTheme(w, r, info, base64.StdEncoding.EncodeToString(raw))
}

func (a *App) saveVerifiedTheme(w http.ResponseWriter, r *http.Request, info themeInfo, encoded string) {
	key := keyColumnSQL(a.cfg.DBDriver)
	insert := insertIgnoreSQL(a.cfg.DBDriver, "INSERT INTO system_settings("+key+",value,updated_at) VALUES(?,?,?)", "("+key+")")
	_, err := a.db.ExecContext(r.Context(), insert, themeSettingPrefix+info.ID, encoded, a.now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	saved, _, err := a.readReactTheme(r.Context(), a.db, info.ID)
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	respondJSON(w, 200, saved)
}

func (a *App) handleUploadReactTheme(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Content-Type") != "application/zip" {
		respondError(w, 415, "expected application/zip")
		return
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxThemeZip))
	if err != nil {
		respondError(w, 413, "theme upload failed")
		return
	}
	a.installReactTheme(w, r, raw)
}

// Serialize activation, removal, availability and personal ZIP selections
// across replicas. Acquire the write lock before any snapshot reads.
func (a *App) lockThemeSelection(ctx context.Context, tx *sql.Tx) error {
	key := keyColumnSQL(a.cfg.DBDriver)
	query := upsertSQL(a.cfg.DBDriver, "INSERT INTO system_settings("+key+",value,updated_at) VALUES(?,?,?)", "("+key+")",
		"value=system_settings.value", "value=value")
	_, err := tx.ExecContext(ctx, query, uiLayoutSettingKey, "{}", a.now().UTC().Format(time.RFC3339Nano))
	return err
}

// Built-in-only changes continue to use the existing compare-and-swap.
func (a *App) changeThemeSelection(ctx context.Context, patch uiLayoutSettings, remove string) (uiLayoutSettings, error) {
	var next uiLayoutSettings
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return next, err
	}
	defer tx.Rollback()
	key := keyColumnSQL(a.cfg.DBDriver)
	now := a.now().UTC().Format(time.RFC3339Nano)
	if err = a.lockThemeSelection(ctx, tx); err != nil {
		return next, err
	}
	var raw string
	if err = tx.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+key+"=?", uiLayoutSettingKey).Scan(&raw); err != nil {
		return next, err
	}
	next = decodeStoredUILayouts(raw)
	if remove != "" {
		if next.FrontLayoutID == remove || next.AdminLayoutID == remove {
			return next, errUILayoutConflict
		}
		if err = a.revokePersonalTheme(ctx, tx, remove); err != nil {
			return next, err
		}
		_, err = tx.ExecContext(ctx, "DELETE FROM system_settings WHERE "+key+"=?", themeSettingPrefix+remove)
	} else {
		for surface, id := range map[string]string{"front": patch.FrontLayoutID, "admin": patch.AdminLayoutID} {
			if id == "" {
				continue
			}
			if installedThemeID.MatchString(id) {
				info, _, readErr := a.readReactTheme(ctx, tx, id)
				if readErr != nil || !slices.Contains(info.Surfaces, surface) {
					return next, errInvalidBundle
				}
			}
			if surface == "front" {
				next.FrontLayoutID = id
			} else {
				next.AdminLayoutID = id
			}
		}
		value, marshalErr := json.Marshal(next)
		if marshalErr != nil {
			return next, marshalErr
		}
		_, err = tx.ExecContext(ctx, "UPDATE system_settings SET value=?,updated_at=? WHERE "+key+"=?", string(value), now, uiLayoutSettingKey)
	}
	if err != nil {
		return next, err
	}
	return next, tx.Commit()
}

func (a *App) handleDeleteReactTheme(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !installedThemeID.MatchString(id) {
		respondError(w, 400, "invalid theme")
		return
	}
	_, err := a.changeThemeSelection(r.Context(), uiLayoutSettings{}, id)
	if errors.Is(err, errUILayoutConflict) {
		respondError(w, 409, "theme in use")
		return
	}
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	respondJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) handlePublicThemeModule(w http.ResponseWriter, r *http.Request) {
	a.serveReactTheme(w, r, "front")
}
func (a *App) handleAdminThemeModule(w http.ResponseWriter, r *http.Request) {
	a.serveReactTheme(w, r, "admin")
}
func (a *App) handlePreviewThemeModule(w http.ResponseWriter, r *http.Request) {
	a.serveReactTheme(w, r, "preview")
}
func (a *App) handlePersonalThemeModule(w http.ResponseWriter, r *http.Request) {
	a.serveReactTheme(w, r, "personal")
}

func (a *App) serveReactTheme(w http.ResponseWriter, r *http.Request, surface string) {
	id := chi.URLParam(r, "id")
	mod, err := a.themeModule(r.Context(), id, surface)
	serveThemeModule(w, r, mod, err)
}

func serveThemeModule(w http.ResponseWriter, r *http.Request, mod []byte, err error) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	_, _ = w.Write(mod)
}

func (a *App) themeModule(ctx context.Context, id, surface string) ([]byte, error) {
	if surface == "personal" {
		return a.readSelectableTheme(ctx, a.db, id)
	}
	if surface != "preview" {
		s, err := a.readUILayouts(ctx)
		if err != nil || (surface == "front" && s.FrontLayoutID != id) || (surface == "admin" && s.AdminLayoutID != id) {
			return nil, errInvalidBundle
		}
	}
	info, mod, err := a.readReactTheme(ctx, a.db, id)
	if err != nil || (surface != "preview" && !slices.Contains(info.Surfaces, surface)) {
		return nil, errInvalidBundle
	}
	return mod, nil
}
