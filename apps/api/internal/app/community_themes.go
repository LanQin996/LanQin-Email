package app

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
)

func (e catalogEntry) verifyPackage(raw []byte) (themeInfo, []byte, error) {
	digest := sha256.Sum256(raw)
	if hex.EncodeToString(digest[:]) != e.SHA256 {
		return themeInfo{}, nil, errInvalidBundle
	}
	info, mod, err := verifyThemeZip(raw, []ed25519.PublicKey{singleThemeKey(e.PublicKey)})
	if err != nil || !e.matches(info) {
		return themeInfo{}, nil, errInvalidBundle
	}
	info.Community = true
	return info, mod, nil
}

// Keep trust domains separate: neither an upload key nor an official key
// can revive a community installation after removal of its catalog grant.
func (c themeCatalog) decode(encoded, id string, keys []ed25519.PublicKey) (themeInfo, []byte, error) {
	data, ok := strings.CutPrefix(encoded, communityPrefix)
	if !ok {
		return decodeStoredTheme(encoded, id, keys)
	}
	e, ok := c.entry(id)
	if !ok {
		return themeInfo{}, nil, errInvalidBundle
	}
	raw, err := base64.StdEncoding.DecodeString(data)
	if err != nil {
		return themeInfo{}, nil, errInvalidBundle
	}
	return e.verifyPackage(raw)
}

func (a *App) decodeInstalledTheme(ctx context.Context, db themeReader, encoded, id string) (themeInfo, []byte, error) {
	if !strings.HasPrefix(encoded, communityPrefix) {
		return decodeStoredTheme(encoded, id, a.themeKeys())
	}
	c, err := a.loadThemeCatalog(ctx, db)
	if err != nil {
		return themeInfo{}, nil, err
	}
	return c.decode(encoded, id, nil)
}

func (a *App) appendCommunityItems(ctx context.Context, items []marketItem, c themeCatalog) ([]marketItem, error) {
	if len(c.Items) == 0 {
		return items, nil
	}
	installed := map[string]bool{}
	key := keyColumnSQL(a.cfg.DBDriver)
	rows, err := a.db.QueryContext(ctx, "SELECT "+key+" FROM system_settings WHERE "+key+" LIKE ? AND value LIKE ?", themeSettingPrefix+"%", communityPrefix+"%")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		if err = rows.Scan(&k); err != nil {
			return nil, err
		}
		installed[strings.TrimPrefix(k, themeSettingPrefix)] = true
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	versions := map[string]string{}
	for _, e := range c.Items {
		if !installed[e.ID] {
			continue
		}
		if prev := versions[e.ThemeID]; prev == "" || newerMarketVersion(e.Version, prev) {
			versions[e.ThemeID] = e.Version
		}
	}
	for _, e := range c.Items {
		if e.Source == "official" {
			for i := range items {
				if items[i].ID == e.ID && items[i].ThemeID == e.ThemeID && items[i].Version == e.Version {
					items[i].marketDetails = e.marketDetails
				}
			}
			continue
		}
		if newerMarketVersion(e.MinSDK, "1.0.0") {
			continue
		}
		name, _ := json.Marshal(e.Name)
		info := themeInfo{ID: e.ID, Community: true, themeManifest: themeManifest{Format: "lanqin-react", ThemeID: e.ThemeID, Version: e.Version, Name: name, Surfaces: e.Surfaces}}
		items = append(items, marketItem{themeInfo: info, marketDetails: e.marketDetails, Installed: installed[e.ID], UpdateAvailable: newerMarketVersion(e.Version, versions[e.ThemeID])})
	}
	return items, nil
}

func (a *App) installCommunityTheme(ctx context.Context, client *http.Client, id string) (themeInfo, error) {
	if !installedThemeID.MatchString(id) {
		return themeInfo{}, sql.ErrNoRows
	}
	catalog, err := a.loadThemeCatalog(ctx, a.db)
	if err != nil {
		return themeInfo{}, err
	}
	e, ok := catalog.entry(id)
	if !ok {
		return themeInfo{}, sql.ErrNoRows
	}
	if info, _, readErr := a.readReactTheme(ctx, a.db, id); readErr == nil && info.Community {
		return info, nil
	}
	client = a.guardedThemeClient(client)
	meta, err := fetchThemeResource(ctx, client, e.Repo+"/releases/tags/"+e.Tag, "application/vnd.github+json", 2<<20)
	var release themeRelease
	if err != nil {
		return themeInfo{}, err
	}
	if json.Unmarshal(meta, &release) != nil || release.Tag != e.Tag || release.Draft || release.Prerelease {
		return themeInfo{}, errInvalidBundle
	}
	var asset themeReleaseAsset
	for _, file := range release.Assets {
		if file.ID == e.AssetID && strings.HasSuffix(file.Name, ".zip") {
			asset = file
			break
		}
	}
	raw, err := fetchCatalogAsset(ctx, client, e.Repo, asset, maxThemeZip)
	if err != nil {
		return themeInfo{}, err
	}
	info, _, err := e.verifyPackage(raw)
	if err != nil {
		return themeInfo{}, err
	}
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return themeInfo{}, err
	}
	defer tx.Rollback()
	if err = a.lockThemeSelection(ctx, tx); err != nil {
		return themeInfo{}, err
	}
	// A revocation may arrive while GitHub is serving the ZIP.
	current, err := a.loadThemeCatalog(ctx, tx)
	if err != nil || current.Sequence != catalog.Sequence || slices.Contains(current.Revoked, id) {
		return themeInfo{}, errInvalidBundle
	}
	key := keyColumnSQL(a.cfg.DBDriver)
	insert := insertIgnoreSQL(a.cfg.DBDriver, "INSERT INTO system_settings("+key+",value,updated_at) VALUES(?,?,?)", "("+key+")")
	encoded := communityPrefix + base64.StdEncoding.EncodeToString(raw)
	if _, err = tx.ExecContext(ctx, insert, themeSettingPrefix+id, encoded, a.now().UTC().Format(time.RFC3339Nano)); err != nil {
		return themeInfo{}, err
	}
	var stored string
	if err = tx.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE "+key+"=?", themeSettingPrefix+id).Scan(&stored); err != nil {
		return themeInfo{}, err
	}
	if stored != encoded {
		return themeInfo{}, errors.New("existing package has a different origin")
	}
	return info, tx.Commit()
}
