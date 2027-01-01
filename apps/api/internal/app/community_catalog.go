package app

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	// The signed catalog is published separately and did not move with the app.
	communityRepo   = "LanQin996/LanQin-Email-Themes"
	communityPrefix = "catalog:"
	catalogSetting  = "appearance.theme-catalog."
	maxCatalogSize  = 1 << 20
)

type marketDetails struct {
	Source       string `json:"source,omitempty"`
	Author       string `json:"author,omitempty"`
	Repo         string `json:"repo,omitempty"`
	Tag          string `json:"tag,omitempty"`
	SourceCommit string `json:"sourceCommit,omitempty"`
	License      string `json:"license,omitempty"`
	MinSDK       string `json:"minSdk,omitempty"`
	Changelog    string `json:"changelog,omitempty"`
}

type catalogEntry struct {
	marketDetails
	ID        string            `json:"id"`
	ThemeID   string            `json:"themeId"`
	Version   string            `json:"version"`
	Name      map[string]string `json:"name"`
	Surfaces  []string          `json:"surfaces"`
	AssetID   int64             `json:"assetId"`
	SHA256    string            `json:"sha256"`
	PublicKey string            `json:"publicKey"`
}

type themeCatalog struct {
	Format   string         `json:"format"`
	Sequence int64          `json:"sequence"`
	Items    []catalogEntry `json:"items"`
	Revoked  []string       `json:"revoked"`
}

// Cache the original signed bytes, not a re-encoded representation.
type signedCatalog struct {
	Data      []byte `json:"data"`
	Signature []byte `json:"signature"`
}

func singleThemeKey(s string) ed25519.PublicKey {
	keys := parseThemeKeys(s)
	if len(keys) != 1 || strings.Contains(s, ",") {
		return nil
	}
	return keys[0]
}

func catalogCacheKey(key ed25519.PublicKey) string {
	return fmt.Sprintf("%s%x", catalogSetting, sha256.Sum256(key))
}

var catalogLicense = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9.+-]{0,63}$`)

func validDigest(s string, n int) bool {
	if len(s) != n || strings.ToLower(s) != s {
		return false
	}
	_, err := hex.DecodeString(s)
	return err == nil
}

func (entry catalogEntry) matches(info themeInfo) bool {
	var labels map[string]string
	if json.Unmarshal(info.Name, &labels) != nil || len(labels) != 3 {
		return false
	}
	for k, v := range entry.Name {
		if labels[k] != v {
			return false
		}
	}
	return info.ID == entry.ID && info.ThemeID == entry.ThemeID && info.Version == entry.Version && slices.Equal(info.Surfaces, entry.Surfaces)
}

func (entry catalogEntry) valid() bool {
	if !installedThemeID.MatchString(entry.ID) || !validUIThemeID(entry.ThemeID) || installedThemeID.MatchString(entry.ThemeID) ||
		!themeRepoPattern.MatchString(entry.Repo) || !themeTagPattern.MatchString(entry.Tag) || !validDigest(entry.SourceCommit, 40) ||
		!validDigest(entry.SHA256, 64) || singleThemeKey(entry.PublicKey) == nil || !catalogLicense.MatchString(entry.License) ||
		len(entry.Name) != 3 || len(entry.Surfaces) == 0 || len(entry.Surfaces) > 2 {
		return false
	}
	for _, locale := range []string{"zh-CN", "zh-TW", "en"} {
		label := entry.Name[locale]
		if strings.TrimSpace(label) == "" || len(label) > 192 {
			return false
		}
	}
	for i, s := range entry.Surfaces {
		if (s != "front" && s != "admin") || slices.Contains(entry.Surfaces[:i], s) {
			return false
		}
	}
	if _, ok := marketVersion(entry.Version); !ok {
		return false
	}
	if _, ok := marketVersion(entry.MinSDK); !ok {
		return false
	}
	if strings.TrimSpace(entry.Author) == "" || len(entry.Author) > 96 || strings.TrimSpace(entry.Changelog) == "" || len(entry.Changelog) > 1024 {
		return false
	}
	if entry.Source == "official" {
		// The remote index cannot mint an official package or a new trust root.
		pkg, ok := marketPackageByID(entry.ID)
		// Pre-transfer signed indexes pin the original v1.6.0 repository name.
		pinnedRepo := entry.Repo == marketRepository || entry.Repo == legacyMarketRepository
		if !ok || !entry.matches(pkg.info) || !pinnedRepo || entry.AssetID != 0 || entry.Tag != "v1.6.0" {
			return false
		}
		pub, err := marketFiles.ReadFile("market/" + pkg.info.ThemeID + "-" + pkg.info.Version + ".pub")
		raw, decodeErr := base64.StdEncoding.DecodeString(pkg.encoded)
		return err == nil && decodeErr == nil && entry.PublicKey == strings.TrimSpace(string(pub)) &&
			entry.SHA256 == fmt.Sprintf("%x", sha256.Sum256(raw))
	}
	if _, official := marketPackageByID(entry.ID); official {
		return false
	}
	return entry.Source == "community" && !builtInPersonalTheme(entry.ThemeID) && entry.ThemeID != "folio" && entry.ThemeID != "grove" &&
		entry.Tag == "v"+entry.Version && entry.AssetID > 0 && entry.AssetID <= 1<<53-1
}

func (s signedCatalog) verify(key ed25519.PublicKey) (themeCatalog, error) {
	var cat themeCatalog
	if len(key) != ed25519.PublicKeySize || len(s.Data) > maxCatalogSize || !utf8.Valid(s.Data) || !ed25519.Verify(key, s.Data, s.Signature) {
		return cat, errInvalidBundle
	}
	dec := json.NewDecoder(bytes.NewReader(s.Data))
	dec.DisallowUnknownFields()
	if dec.Decode(&cat) != nil || dec.Decode(new(any)) != io.EOF || cat.Format != "lanqin-market" || cat.Sequence < 1 || cat.Sequence > 1<<53-1 ||
		cat.Items == nil || cat.Revoked == nil || len(cat.Items) > 256 || len(cat.Revoked) > 256 {
		return themeCatalog{}, errInvalidBundle
	}
	ids := map[string]bool{}
	for _, id := range cat.Revoked {
		if !installedThemeID.MatchString(id) || ids[id] {
			return themeCatalog{}, errInvalidBundle
		}
		ids[id] = true
	}
	publishers := map[string]string{}
	for _, item := range cat.Items {
		version := item.ThemeID + "@" + item.Version
		if !item.valid() || ids[item.ID] || ids[version] || key.Equal(singleThemeKey(item.PublicKey)) {
			return themeCatalog{}, errInvalidBundle
		}
		ids[item.ID], ids[version] = true, true
		if item.Source == "community" {
			owner := item.Repo + ":" + item.PublicKey
			if prev, ok := publishers[item.ThemeID]; ok && prev != owner {
				return themeCatalog{}, errInvalidBundle
			}
			publishers[item.ThemeID] = owner
		}
	}
	return cat, nil
}

func (c themeCatalog) entry(id string) (catalogEntry, bool) {
	for _, item := range c.Items {
		if item.ID == id && item.Source == "community" && !newerMarketVersion(item.MinSDK, "1.0.0") {
			return item, true
		}
	}
	return catalogEntry{}, false
}

// A key is provisioned out of band. Disabling it also disables the previously
// downloaded code, without changing the administrator's direct-upload keys.
func (a *App) loadThemeCatalog(ctx context.Context, db themeReader) (themeCatalog, error) {
	key := a.catalogKey()
	if key == nil {
		return themeCatalog{}, nil
	}
	var encoded string
	err := db.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+keyColumnSQL(a.cfg.DBDriver)+"=?", catalogCacheKey(key)).Scan(&encoded)
	if errors.Is(err, sql.ErrNoRows) {
		return themeCatalog{}, nil
	}
	if err != nil {
		return themeCatalog{}, err
	}
	var signed signedCatalog
	if json.Unmarshal([]byte(encoded), &signed) != nil {
		return themeCatalog{}, errInvalidBundle
	}
	return signed.verify(key)
}

func (a *App) handleCatalogSync(w http.ResponseWriter, r *http.Request) {
	if !marketAction(w, r) || !a.allowRemoteTheme(w, r) {
		return
	}
	if a.catalogKey() == nil {
		respondError(w, 422, "catalog key not configured")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 24*time.Second)
	defer cancel()
	sequence, err := a.syncThemeCatalog(ctx, themeGitHubClient())
	if err != nil {
		respondThemeRemoteError(w, err, 502, "catalog synchronization failed")
		return
	}
	respondJSON(w, 200, map[string]int64{"sequence": sequence})
}

func fetchCatalogAsset(ctx context.Context, client *http.Client, repo string, asset themeReleaseAsset, limit int64) ([]byte, error) {
	if asset.ID <= 0 || asset.Size <= 0 || asset.Size > limit {
		return nil, errInvalidBundle
	}
	path := repo + "/releases/assets/" + strconv.FormatInt(asset.ID, 10)
	raw, err := fetchThemeResource(ctx, client, path, "application/octet-stream", limit)
	if err != nil {
		return nil, err
	}
	if int64(len(raw)) != asset.Size {
		return nil, errInvalidBundle
	}
	return raw, nil
}

func (a *App) syncThemeCatalog(ctx context.Context, client *http.Client) (int64, error) {
	client = a.guardedThemeClient(client)
	key := a.catalogKey()
	if key == nil {
		return 0, errInvalidBundle
	}
	raw, err := fetchThemeResource(ctx, client, communityRepo+"/releases/latest", "application/vnd.github+json", 2<<20)
	var release themeRelease
	if err != nil {
		return 0, err
	}
	if json.Unmarshal(raw, &release) != nil || release.Draft || release.Prerelease {
		return 0, errInvalidBundle
	}
	assets := map[string]themeReleaseAsset{}
	for _, item := range release.Assets {
		if _, ok := assets[item.Name]; ok {
			return 0, errInvalidBundle
		}
		assets[item.Name] = item
	}
	data, err := fetchCatalogAsset(ctx, client, communityRepo, assets["index.json"], maxCatalogSize)
	if err != nil {
		return 0, err
	}
	signature, err := fetchCatalogAsset(ctx, client, communityRepo, assets["index.sig"], 256)
	if err != nil {
		return 0, err
	}
	sig, err := base64.StdEncoding.Strict().DecodeString(strings.TrimSpace(string(signature)))
	if err != nil {
		return 0, err
	}
	signed := signedCatalog{data, sig}
	cat, err := signed.verify(key)
	if err != nil || release.Tag != "market-"+strconv.FormatInt(cat.Sequence, 10) {
		return 0, errInvalidBundle
	}
	return a.storeCatalog(ctx, signed)
}

// Serialize synchronization with installation, site selection and user grants.
// No outbound request is made while a transaction holds the layout lock.
func (a *App) storeCatalog(ctx context.Context, signed signedCatalog) (int64, error) {
	key := a.catalogKey()
	cat, err := signed.verify(key)
	if err != nil {
		return 0, err
	}
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if err = a.lockThemeSelection(ctx, tx); err != nil {
		return 0, err
	}
	previous, err := a.loadThemeCatalog(ctx, tx)
	if err != nil {
		return 0, err
	}
	if cat.Sequence < previous.Sequence || !catalogTransition(previous, cat) {
		return 0, errInvalidBundle
	}
	if previous.Sequence == cat.Sequence {
		var existing string
		if err = tx.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+keyColumnSQL(a.cfg.DBDriver)+"=?", catalogCacheKey(key)).Scan(&existing); err != nil {
			return 0, err
		}
		var last signedCatalog
		if json.Unmarshal([]byte(existing), &last) != nil || !bytes.Equal(last.Data, signed.Data) {
			return 0, errInvalidBundle
		}
		return cat.Sequence, nil
	}
	column := keyColumnSQL(a.cfg.DBDriver)
	var layoutsJSON string
	if err = tx.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+column+"=?", uiLayoutSettingKey).Scan(&layoutsJSON); err != nil {
		return 0, err
	}
	layouts := decodeStoredUILayouts(layoutsJSON)
	original := layouts
	for _, id := range cat.Revoked {
		if slices.Contains(previous.Revoked, id) {
			continue
		}
		var encoded string
		err = tx.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+column+"=?", themeSettingPrefix+id).Scan(&encoded)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return 0, err
		}
		if !strings.HasPrefix(encoded, communityPrefix) {
			continue
		}
		if err = a.revokePersonalTheme(ctx, tx, id); err != nil {
			return 0, err
		}
		if layouts.FrontLayoutID == id {
			layouts.FrontLayoutID = defaultUILayoutID
		}
		if layouts.AdminLayoutID == id {
			layouts.AdminLayoutID = defaultUILayoutID
		}
	}
	now := a.now().UTC().Format(time.RFC3339Nano)
	if original != layouts {
		b, err := json.Marshal(layouts)
		if err != nil {
			return 0, err
		}
		if _, err = tx.ExecContext(ctx, systemSettingUpsertSQL(a.cfg.DBDriver), uiLayoutSettingKey, string(b), now); err != nil {
			return 0, err
		}
	}
	packed, err := json.Marshal(signed)
	if err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, systemSettingUpsertSQL(a.cfg.DBDriver), catalogCacheKey(key), string(packed), now); err != nil {
		return 0, err
	}
	return cat.Sequence, tx.Commit()
}

func catalogTransition(old, next themeCatalog) bool {
	if old.Sequence == next.Sequence {
		a, _ := json.Marshal(old)
		b, _ := json.Marshal(next)
		return bytes.Equal(a, b)
	}
	for _, id := range old.Revoked {
		if !slices.Contains(next.Revoked, id) {
			return false
		}
	}
	for _, item := range old.Items {
		if slices.Contains(next.Revoked, item.ID) {
			continue
		}
		equal := false
		for _, updated := range next.Items {
			if item.ID == updated.ID {
				a, _ := json.Marshal(item)
				b, _ := json.Marshal(updated)
				equal = bytes.Equal(a, b)
				break
			}
		}
		if !equal {
			return false
		}
	}
	return true
}
