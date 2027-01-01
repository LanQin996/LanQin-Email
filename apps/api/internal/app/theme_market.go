package app

import (
	"context"
	"database/sql"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
)

const (
	marketRepository       = "LanQinTech/LanQin-Email"
	legacyMarketRepository = "LanQin996/LanQin-Email"
	marketAssetPrefix      = "LanQin-Market-"
)

// The compiled API is the trust boundary. Never grant these per-package
// keys to uploads, arbitrary GitHub assets, or another version of the theme.
//
//go:embed market/*.zip market/*.pub
var marketFiles embed.FS

type marketPackage struct {
	info    themeInfo
	encoded string
	module  []byte
}

type marketItem struct {
	themeInfo
	marketDetails
	Installed       bool `json:"installed"`
	UpdateAvailable bool `json:"updateAvailable"`
}

// Only stable, numeric major.minor.patch releases are eligible.
func marketVersion(version string) ([3]int, bool) {
	var parts [3]int
	fields := strings.Split(version, ".")
	if len(fields) != 3 {
		return parts, false
	}
	for i, s := range fields {
		n, err := strconv.ParseUint(s, 10, 31)
		if err != nil || strconv.FormatUint(n, 10) != s {
			return parts, false
		}
		parts[i] = int(n)
	}
	return parts, true
}

func newerMarketVersion(candidate, current string) bool {
	next, ok := marketVersion(candidate)
	prev, valid := marketVersion(current)
	return ok && valid && slices.Compare(next[:], prev[:]) > 0
}

var officialPackages = sync.OnceValues(func() ([]marketPackage, error) {
	entries, err := marketFiles.ReadDir("market")
	if err != nil {
		return nil, err
	}
	var packages []marketPackage
	for _, entry := range entries {
		stem, ok := strings.CutSuffix(entry.Name(), ".zip")
		if !ok {
			continue
		}
		pub, err := marketFiles.ReadFile("market/" + stem + ".pub")
		if err != nil {
			return nil, err
		}
		raw, err := marketFiles.ReadFile("market/" + entry.Name())
		if err != nil {
			return nil, err
		}
		keys := parseThemeKeys(string(pub))
		info, mod, err := verifyThemeZip(raw, keys)
		_, stable := marketVersion(info.Version)
		if err != nil || len(keys) != 1 || !stable || stem != info.ThemeID+"-"+info.Version {
			return nil, errInvalidBundle
		}
		info.Official = true
		packages = append(packages, marketPackage{info, base64.StdEncoding.EncodeToString(raw), mod})
	}
	if len(packages) == 0 {
		return nil, errInvalidBundle
	}
	return packages, nil
})

func marketPackageByID(id string) (marketPackage, bool) {
	packages, _ := officialPackages()
	for _, pkg := range packages {
		if pkg.info.ID == id {
			return pkg, true
		}
	}
	return marketPackage{}, false
}

// Retain older signed versions for installed clients and rollback, but offer
// only the latest for each theme. Never classify by a third-party manifest ID.
func currentMarket(packages []marketPackage, installed map[string]bool) []marketItem {
	items := []marketItem{}
	index := map[string]int{}
	hasVersion := map[string]bool{}
	for _, pkg := range packages {
		info := pkg.info
		key := info.ThemeID
		hasVersion[key] = hasVersion[key] || installed[info.ID]
		i, exists := index[key]
		if !exists {
			index[key] = len(items)
			items = append(items, marketItem{themeInfo: info})
		} else if newerMarketVersion(info.Version, items[i].Version) {
			items[i].themeInfo = info
		}
	}
	for i := range items {
		items[i].Installed = installed[items[i].ID]
		items[i].UpdateAvailable = !items[i].Installed && hasVersion[items[i].ThemeID]
	}
	return items
}

func (a *App) handleThemeMarket(w http.ResponseWriter, r *http.Request) {
	packages, err := officialPackages()
	if err != nil {
		respondError(w, 500, "theme catalog unavailable")
		return
	}
	query := "SELECT value FROM system_settings WHERE " + keyColumnSQL(a.cfg.DBDriver) + "=?"
	installed := map[string]bool{}
	for _, pkg := range packages {
		var encoded string
		err := a.db.QueryRowContext(r.Context(), query, themeSettingPrefix+pkg.info.ID).Scan(&encoded)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			respondError(w, 500, "theme storage unavailable")
			return
		}
		installed[pkg.info.ID] = encoded == pkg.encoded
	}
	w.Header().Set("Cache-Control", "private, no-store")
	items := currentMarket(packages, installed)
	catalog, err := a.loadThemeCatalog(r.Context(), a.db)
	if err != nil {
		// A missing/rotated catalog key must not take the offline store down.
		catalog = themeCatalog{}
	}
	items, err = a.appendCommunityItems(r.Context(), items, catalog)
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	remote, err := a.remoteThemeState(r.Context())
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	key, source := a.catalogTrust()
	respondJSON(w, 200, map[string]any{
		"items": items, "catalogConfigured": key != nil, "catalogSequence": catalog.Sequence,
		"catalogKeySource": source, "catalogFingerprint": catalogFingerprint(key),
		"remoteEnabled": remote.Enabled, "remoteLocked": remote.Locked,
	})
}

func (a *App) handleMarketPreview(w http.ResponseWriter, r *http.Request) {
	pkg, ok := marketPackageByID(chi.URLParam(r, "id"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	serveThemeModule(w, r, pkg.module, nil)
}

func marketAction(w http.ResponseWriter, r *http.Request) bool {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		respondError(w, 415, "expected application/json")
		return false
	}
	var empty *struct{}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	dec.DisallowUnknownFields()
	if dec.Decode(&empty) != nil || empty == nil || dec.Decode(new(any)) != io.EOF {
		respondError(w, 400, "expected empty object")
		return false
	}
	return true
}

func (a *App) handleMarketInstall(w http.ResponseWriter, r *http.Request) {
	if !marketAction(w, r) {
		return
	}
	id := chi.URLParam(r, "id")
	if pkg, ok := marketPackageByID(id); ok {
		a.saveVerifiedTheme(w, r, pkg.info, pkg.encoded)
		return
	}
	if !a.allowRemoteTheme(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 24*time.Second)
	defer cancel()
	info, err := a.installCommunityTheme(ctx, themeGitHubClient(), id)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, r)
	} else if err != nil {
		respondThemeRemoteError(w, err, 422, "community theme unavailable or verification failed")
	} else {
		respondJSON(w, 200, info)
	}
}

type marketUpdate struct {
	ThemeID string `json:"themeId"`
	Version string `json:"version"`
}

// Release metadata is a notification only. No remote code, key, or URL is
// accepted by the market endpoints, even when a newer version is advertised.
func marketUpdates(current []marketItem, assets []themeReleaseAsset) ([]marketUpdate, bool) {
	updates := []marketUpdate{}
	complete := len(current) > 0
	for _, item := range current {
		latest := item.Version
		found := false
		for _, asset := range assets {
			if asset.Size <= 0 || asset.Size > maxThemeZip {
				continue
			}
			s, ok := strings.CutPrefix(asset.Name, marketAssetPrefix+item.ThemeID+"-")
			v, zip := strings.CutSuffix(s, ".zip")
			if !ok || !zip {
				continue
			}
			if _, valid := marketVersion(v); !valid {
				continue
			}
			found = true
			if newerMarketVersion(v, latest) {
				latest = v
			}
		}
		complete = complete && found
		if latest != item.Version {
			updates = append(updates, marketUpdate{item.ThemeID, latest})
		}
	}
	return updates, complete
}

func (a *App) handleMarketUpdates(w http.ResponseWriter, r *http.Request) {
	if !marketAction(w, r) || !a.allowRemoteTheme(w, r) {
		return
	}
	packages, err := officialPackages()
	if err != nil {
		respondError(w, 500, "theme catalog unavailable")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	raw, err := fetchThemeResource(ctx, a.guardedThemeClient(themeGitHubClient()), marketRepository+"/releases/latest", "application/vnd.github+json", 2<<20)
	var release themeRelease
	if err != nil || json.Unmarshal(raw, &release) != nil || release.Draft || !themeTagPattern.MatchString(release.Tag) {
		respondThemeRemoteError(w, err, 502, "release unavailable")
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	updates, complete := marketUpdates(currentMarket(packages, nil), release.Assets)
	respondJSON(w, 200, map[string]any{"tag": release.Tag, "updates": updates, "catalogAvailable": complete})
}
