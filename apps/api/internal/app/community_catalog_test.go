package app

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"net/http"
	"strings"
	"testing"
)

// Keep the catalog signer, package publisher and administrator upload keys
// independent. No production key or live GitHub release is needed.
type communityFixture struct {
	app       *App
	admin     *testClient
	signer    ed25519.PrivateKey
	publisher ed25519.PrivateKey
	publicKey string
}

func newCommunityFixture(t *testing.T) *communityFixture {
	t.Helper()
	a := newTestApp(t)
	stopTestWorkers(a)
	return communityFixtureFor(t, a)
}

func communityFixtureFor(t *testing.T, a *App) *communityFixture {
	t.Helper()
	catalogKey, uploadKeys := a.cfg.ThemeCatalogPublicKey, a.cfg.ThemePublicKeys
	t.Cleanup(func() { a.cfg.ThemeCatalogPublicKey, a.cfg.ThemePublicKeys = catalogKey, uploadKeys })
	keys := &App{}
	signer := themeTestSigner(t, keys)
	a.cfg.ThemeCatalogPublicKey = keys.cfg.ThemePublicKeys
	a.cfg.ThemePublicKeys = ""
	publisher := themeTestSigner(t, keys)
	return &communityFixture{a, backupLoggedInAdmin(t, a), signer, publisher, keys.cfg.ThemePublicKeys}
}

func (f *communityFixture) bundle(t *testing.T, version string, assetID int64) (catalogEntry, []byte) {
	t.Helper()
	e := catalogEntry{
		marketDetails: marketDetails{
			Source: "community", Author: "Example", Repo: "example/desk", Tag: "v" + version,
			SourceCommit: strings.Repeat("a", 40), License: "MIT", MinSDK: "1.0.0", Changelog: "Desk " + version,
		},
		ThemeID: "desk", Version: version, AssetID: assetID, PublicKey: f.publicKey,
		Name: map[string]string{"zh-CN": "书桌", "zh-TW": "書桌", "en": "Desk"}, Surfaces: []string{"front", "admin"},
	}
	raw := signedThemeVersion(t, f.publisher, "front", version, func(files map[string][]byte) {
		meta := fmt.Appendf(nil, `{"format":"lanqin-react","themeId":"desk","name":{"zh-CN":"书桌","zh-TW":"書桌","en":"Desk"},"version":%q,"surfaces":["front","admin"]}`, version)
		message := fmt.Appendf(nil, "lanqin-react-theme\n%x\n%s", sha256.Sum256(files["theme.mjs"]), meta)
		sig := ed25519.Sign(f.publisher, message)
		files["theme.json"], files["theme.sig"] = meta, sig
		content := sha256.Sum256(append(message, sig...))
		e.ID = fmt.Sprintf("zip-%x", content[:20])
	})
	e.SHA256 = fmt.Sprintf("%x", sha256.Sum256(raw))
	return e, raw
}

type communityResponses map[string][]byte

func (responses communityResponses) client(t *testing.T) *http.Client {
	t.Helper()
	return &http.Client{Transport: themeTransport(func(r *http.Request) (*http.Response, error) {
		path, ok := strings.CutPrefix(r.URL.String(), "https://api.github.com/repos/")
		body, found := responses[path]
		if !ok || !found || r.Method != "GET" {
			t.Fatalf("unexpected GitHub request: %s %s", r.Method, r.URL)
		}
		accept := "application/vnd.github+json"
		if strings.Contains(path, "/releases/assets/") {
			accept = "application/octet-stream"
		}
		if got := r.Header.Get("Accept"); got != accept {
			t.Fatalf("%s: Accept=%q, want %q", path, got, accept)
		}
		return &http.Response{StatusCode: 200, ContentLength: int64(len(body)), Body: io.NopCloser(bytes.NewReader(body))}, nil
	})}
}

const catalogReleasePath = communityRepo + "/releases/"

func (f *communityFixture) release(t *testing.T, seq int64, items []catalogEntry, revoked ...string) communityResponses {
	t.Helper()
	index, err := json.MarshalIndent(themeCatalog{
		Format: "lanqin-market", Sequence: seq, Items: items, Revoked: append([]string{}, revoked...),
	}, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	// Whitespace, UTF-8 labels and the final LF are part of the signed bytes.
	return f.signedRelease(seq, append(index, '\n'))
}

func (f *communityFixture) signedRelease(seq int64, index []byte) communityResponses {
	signature := []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(f.signer, index)) + "\r\n")
	return communityResponses{
		catalogReleasePath + "latest":    fmt.Appendf(nil, `{"tag_name":"market-%d","draft":false,"prerelease":false,"assets":[{"id":11,"name":"index.json","size":%d},{"id":12,"name":"index.sig","size":%d}]}`, seq, len(index), len(signature)),
		catalogReleasePath + "assets/11": index,
		catalogReleasePath + "assets/12": signature,
	}
}

func communityZIP(e catalogEntry, raw []byte) communityResponses {
	base := e.Repo + "/releases/"
	return communityResponses{
		base + "tags/" + e.Tag:                     fmt.Appendf(nil, `{"tag_name":%q,"draft":false,"prerelease":false,"assets":[{"name":"desk.zip","id":%d,"size":%d}]}`, e.Tag, e.AssetID, len(raw)),
		base + fmt.Sprintf("assets/%d", e.AssetID): raw,
	}
}

func (f *communityFixture) sync(t *testing.T, responses communityResponses, want int64) {
	t.Helper()
	got, err := f.app.syncThemeCatalog(t.Context(), responses.client(t))
	if want == 0 {
		if err == nil {
			t.Fatalf("accepted invalid catalog, sequence=%d", got)
		}
	} else if err != nil || got != want {
		t.Fatalf("sync: sequence=%d err=%v, want %d", got, err, want)
	}
}

func (f *communityFixture) listing(t *testing.T, configured bool, seq int64) map[string]marketItem {
	t.Helper()
	var list struct {
		CatalogConfigured *bool
		CatalogSequence   *int64
		Items             []marketItem
	}
	if status := f.admin.do("GET", marketTestPath, nil, &list); status != 200 ||
		list.CatalogConfigured == nil || *list.CatalogConfigured != configured ||
		list.CatalogSequence == nil || *list.CatalogSequence != seq {
		t.Fatalf("market status=%d, want catalogConfigured=%t catalogSequence=%d", status, configured, seq)
	}
	items := map[string]marketItem{}
	for _, item := range list.Items {
		if item.Source == "community" {
			if _, seen := items[item.ID]; seen || item.Official {
				t.Fatalf("duplicate or misclassified community theme: %+v", item)
			}
			items[item.ID] = item
		}
	}
	return items
}

func TestReactThemeCommunityAccess(t *testing.T) {
	f := newCommunityFixture(t)
	e, _ := f.bundle(t, "1.0.0", 21)
	f.app.cfg.ThemeCatalogPublicKey = "off"
	f.app.cfg.ThemePublicKeys = e.PublicKey
	f.listing(t, false, 0)
	const syncPath = marketTestPath + "/sync"
	if status := f.admin.do("POST", syncPath, struct{}{}, nil); status != 422 {
		t.Fatalf("upload key alone must not enable sync: %d", status)
	}
	f.sync(t, communityResponses{}, 0)
	for _, tc := range []struct {
		client *testClient
		want   int
	}{
		{&testClient{t: t, server: f.admin.server}, 401},
		{themeTestUser(t, f.admin, "catalog-user"), 403},
		{themeTestUser(t, f.admin, "catalog-editor", PermissionSettingsView, PermissionSettingsUpdate), 403},
	} {
		for _, path := range []string{syncPath, marketTestPath + "/" + e.ID + "/install"} {
			if got := tc.client.do("POST", path, struct{}{}, nil); got != tc.want {
				t.Fatalf("POST %s: got %d want %d", path, got, tc.want)
			}
		}
	}
	checkMarketListing(t, f.admin)
}

func TestReactThemeCommunityLifecycle(t *testing.T) {
	assertCommunityLifecycle(t, newCommunityFixture(t))
}

func assertCommunityLifecycle(t *testing.T, f *communityFixture) {
	t.Helper()
	user := themeTestUser(t, f.admin, "catalog-personal")
	guest := &testClient{t: t, server: f.admin.server}
	old, raw := f.bundle(t, "1.0.0", 21)
	next, _ := f.bundle(t, "1.1.0", 22)
	id := old.ID
	f.listing(t, true, 0)
	first := f.release(t, 10, []catalogEntry{old, next})
	f.sync(t, first, 10)
	f.sync(t, first, 10)
	items := f.listing(t, true, 10)
	if len(items) != 2 || items[id].marketDetails != old.marketDetails || items[id].Installed || items[next.ID].Version != next.Version {
		t.Fatalf("expected both reviewed versions before installation: %+v", items)
	}
	preview := themeAdminPath + "/" + id
	marketPreview := marketTestPath + "/" + id + "/module"
	for _, path := range []string{marketPreview, preview} {
		if got := f.admin.do("GET", path, nil, nil); got != 404 {
			t.Fatalf("uninstalled module %s: %d", path, got)
		}
	}
	info, err := f.app.installCommunityTheme(t.Context(), communityZIP(old, raw).client(t), id)
	if err != nil || info.ID != id || !info.Community || info.Official {
		t.Fatalf("install older version: %+v err=%v", info, err)
	}
	if _, err := f.app.installCommunityTheme(t.Context(), communityResponses{}.client(t), id); err != nil {
		t.Fatalf("cached install: %v", err)
	}
	items = f.listing(t, true, 10)
	if !items[id].Installed || items[id].UpdateAvailable || items[next.ID].Installed || !items[next.ID].UpdateAvailable {
		t.Fatalf("wrong per-version state: %+v", items)
	}
	var installed struct{ Items []themeInfo }
	if f.admin.do("GET", themeAdminPath, nil, &installed) != 200 || len(installed.Items) != 1 ||
		installed.Items[0].ID != id || !installed.Items[0].Community || installed.Items[0].Official {
		t.Fatalf("installed provenance: %+v", installed.Items)
	}
	mod := marketTestModule(t, f.admin, preview)
	checkThemeCatalog(t, f.admin, user)
	setThemeAvailability(t, f.admin, id, true)
	checkPersonalTheme(t, user, "POST", id)
	checkPersonalTheme(t, user, "GET", id)
	const layouts = "/api/admin/settings/layouts"
	if status := f.admin.do("POST", layouts, map[string]string{"frontLayoutId": id, "adminLayoutId": id}, nil); status != 200 {
		t.Fatalf("activate site theme: %d", status)
	}
	paths := map[string]*testClient{
		preview:                          f.admin,
		"/api/public/react-themes/" + id: guest,
		"/api/me/react-themes/" + id:     f.admin,
		themeCatalogPath + "/" + id:      user,
	}
	for path, client := range paths {
		if !bytes.Equal(mod, marketTestModule(t, client, path)) {
			t.Fatalf("wrong installed module at %s", path)
		}
	}

	// Revocation is explicit. Neither an idempotent retry nor a new release
	// may silently drop an existing entry or forget its revocation.
	remaining := []catalogEntry{next}
	f.sync(t, f.release(t, 10, remaining, id), 0)
	f.sync(t, f.release(t, 11, remaining), 0)
	f.sync(t, f.release(t, 11, remaining, id), 11)
	f.sync(t, first, 0)
	f.sync(t, f.release(t, 12, remaining), 0)
	f.sync(t, f.release(t, 12, []catalogEntry{old, next}, id), 0)
	if got := f.listing(t, true, 11); len(got) != 1 || got[next.ID].ID != next.ID {
		t.Fatalf("revocation changed unrelated versions: %+v", got)
	}
	if _, err := f.app.installCommunityTheme(t.Context(), communityResponses{}.client(t), id); err == nil {
		t.Fatal("revoked package could be reinstalled")
	}
	for path, client := range paths {
		if got := client.do("GET", path, nil, nil); got != 404 {
			t.Fatalf("revoked module %s: %d", path, got)
		}
	}
	checkThemeCatalog(t, f.admin, user)
	checkPersonalTheme(t, user, "GET", "")
	var site uiLayoutSettings
	if f.admin.do("GET", layouts, nil, &site) != 200 || site.FrontLayoutID != "classic" || site.AdminLayoutID != "classic" {
		t.Fatalf("site layouts did not fall back: %+v", site)
	}
}

func TestReactThemeCommunityRejectCatalog(t *testing.T) {
	f := newCommunityFixture(t)
	e, _ := f.bundle(t, "1.0.0", 21)
	f.sync(t, f.release(t, 1, []catalogEntry{}), 1)
	valid := f.release(t, 2, []catalogEntry{e})
	const index = catalogReleasePath + "assets/11"
	const latest = catalogReleasePath + "latest"
	for _, tc := range []struct{ name, path, old, replacement string }{
		{"changed bytes", index, "\n", " "},
		{"changed author", index, "Example", "Someone"},
		{"draft", latest, `"draft":false`, `"draft":true`},
		{"prerelease", latest, `"prerelease":false`, `"prerelease":true`},
		{"different sequence", latest, "market-2", "market-3"},
		{"missing signature", latest, "index.sig", "other.sig"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			bad := maps.Clone(valid)
			bad[tc.path] = bytes.Replace(bad[tc.path], []byte(tc.old), []byte(tc.replacement), 1)
			f.sync(t, bad, 0)
		})
	}
	// A publisher can sign a ZIP, not its own admission to the market.
	bad := maps.Clone(valid)
	bad[catalogReleasePath+"assets/12"] = []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(f.publisher, valid[index])) + "\r\n")
	f.sync(t, bad, 0)
	for _, reserved := range []string{"classic", "workbench", "minimal", "ink", "folio", "grove"} {
		t.Run(reserved, func(t *testing.T) {
			item := e
			item.ThemeID = reserved
			f.sync(t, f.release(t, 2, []catalogEntry{item}), 0)
		})
	}
	f.sync(t, f.release(t, 2, []catalogEntry{e, e}), 0)
	f.sync(t, f.release(t, 1<<53, []catalogEntry{e}), 0)
	for name, body := range map[string][]byte{
		"unknown field":      bytes.Replace(valid[index], []byte(`"format":`), []byte(`"extra":true,"format":`), 1),
		"unknown item field": bytes.Replace(valid[index], []byte(`"author":`), []byte(`"extra":true,"author":`), 1),
		"trailing object":    append(bytes.Clone(valid[index]), '{', '}'),
		"over 1 MiB":         append(bytes.Clone(valid[index]), bytes.Repeat([]byte(" "), (1<<20)+1-len(valid[index]))...),
	} {
		t.Run(name, func(t *testing.T) {
			f.sync(t, f.signedRelease(2, body), 0)
		})
	}
	f.listing(t, true, 1)
	f.sync(t, valid, 2)
	changed := e
	changed.Changelog = "Different review"
	f.sync(t, f.release(t, 2, []catalogEntry{changed}), 0)
	f.sync(t, f.release(t, 3, []catalogEntry{changed}), 0)
	if item := f.listing(t, true, 2)[e.ID]; item.Changelog != e.Changelog {
		t.Fatal("failed sync replaced previously verified metadata")
	}
	// Unique IDs and versions ensure that the count alone distinguishes
	// the oversized catalog from the accepted boundary case.
	items := []catalogEntry{e}
	for i := 1; i <= 256; i++ {
		entry := e
		entry.ID = fmt.Sprintf("zip-%040x", i)
		entry.Version = fmt.Sprintf("1.0.%d", i)
		entry.Tag = "v" + entry.Version
		entry.AssetID += int64(i)
		items = append(items, entry)
	}
	f.sync(t, f.release(t, 3, items), 0)
	f.sync(t, f.release(t, 3, items[:256]), 3)
}

func TestReactThemeCommunityRejectPackage(t *testing.T) {
	f := newCommunityFixture(t)
	e, raw := f.bundle(t, "1.0.0", 21)
	f.sync(t, f.release(t, 1, []catalogEntry{e}), 1)
	release := communityZIP(e, raw)
	meta := e.Repo + "/releases/tags/" + e.Tag
	for _, tc := range []struct{ name, old, replacement string }{
		{"wrong tag", "v1.0.0", "v1.0.1"},
		{"unreviewed asset", `"id":21`, `"id":22`},
		{"wrong size", fmt.Sprintf(`"size":%d`, len(raw)), `"size":1`},
		{"prerelease", `"prerelease":false`, `"prerelease":true`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			bad := maps.Clone(release)
			bad[meta] = bytes.Replace(bad[meta], []byte(tc.old), []byte(tc.replacement), 1)
			if _, err := f.app.installCommunityTheme(t.Context(), bad.client(t), e.ID); err == nil {
				t.Fatal("accepted mismatched release metadata")
			}
		})
	}
	checkMarketInstalls(t, f.admin, nil)

	// Each case is a valid, separately signed index pointing at a real signed
	// ZIP. Isolate the hash, publisher, content ID and manifest comparisons.
	entries := []catalogEntry{e}
	for i, field := range []string{"sha256", "name", "surfaces", "id", "publicKey", "minSdk"} {
		t.Run(field, func(t *testing.T) {
			packager := *f
			if field == "publicKey" {
				// Keep the reviewed key and all other fields correct, but sign
				// this ZIP with an unrelated key.
				packager.publisher = themeTestSigner(t, &App{})
			}
			item, data := packager.bundle(t, fmt.Sprintf("1.0.%d", i+1), int64(22+i))
			switch field {
			case "sha256":
				item.SHA256 = strings.Repeat("0", 64)
			case "name":
				item.Name["en"] = "Not Desk"
			case "surfaces":
				item.Surfaces = []string{"front"}
			case "id":
				item.ID = "zip-" + strings.Repeat("0", 40)
			case "minSdk":
				item.MinSDK = "1.0.1"
			}
			entries = append(entries, item)
			f.sync(t, f.release(t, int64(i+2), entries), int64(i+2))
			responses := communityZIP(item, data)
			if field == "minSdk" {
				responses = communityResponses{}
			}
			if _, err := f.app.installCommunityTheme(t.Context(), responses.client(t), item.ID); err == nil {
				t.Fatalf("accepted incompatible or mismatched %s", field)
			}
			checkMarketInstalls(t, f.admin, nil)
		})
	}
}

func TestReactThemeCommunityOfficialPins(t *testing.T) {
	// Even a signed index may only annotate the exact offline package.
	packages, err := officialPackages()
	if err != nil || len(packages) == 0 {
		t.Fatalf("read pinned packages: %v", err)
	}
	signer := themeTestSigner(t, &App{})
	verify := func(item catalogEntry) error {
		data, err := json.Marshal(themeCatalog{Format: "lanqin-market", Sequence: 1, Items: []catalogEntry{item}, Revoked: []string{}})
		if err != nil {
			t.Fatal(err)
		}
		signed := signedCatalog{Data: data, Signature: ed25519.Sign(signer, data)}
		_, err = signed.verify(signer.Public().(ed25519.PublicKey))
		return err
	}
	for _, pkg := range packages {
		info := pkg.info
		pub, err := marketFiles.ReadFile("market/" + info.ThemeID + "-" + info.Version + ".pub")
		if err != nil {
			t.Fatal(err)
		}
		raw, err := base64.StdEncoding.DecodeString(pkg.encoded)
		if err != nil {
			t.Fatal(err)
		}
		pin := catalogEntry{
			marketDetails: marketDetails{
				Source: "official", Author: "LanQin", Repo: marketRepository, Tag: "v1.6.0",
				SourceCommit: strings.Repeat("b", 40), License: "GPL-3.0-only", MinSDK: "1.0.0", Changelog: "Initial release",
			},
			ID: info.ID, ThemeID: info.ThemeID, Version: info.Version, Surfaces: info.Surfaces,
			PublicKey: strings.TrimSpace(string(pub)), SHA256: fmt.Sprintf("%x", sha256.Sum256(raw)),
		}
		if err := json.Unmarshal(info.Name, &pin.Name); err != nil {
			t.Fatal(err)
		}
		if err := verify(pin); err != nil {
			t.Fatalf("valid official entry %s: %v", info.ThemeID, err)
		}
		legacy := pin
		legacy.Repo = "LanQin996/LanQin-Email"
		if err := verify(legacy); err != nil {
			t.Fatalf("pre-transfer official entry %s: %v", info.ThemeID, err)
		}
		for field, change := range map[string]func(*catalogEntry){
			"id":      func(e *catalogEntry) { e.ID = "zip-" + strings.Repeat("0", 40) },
			"version": func(e *catalogEntry) { e.Version = "9.9.9" },
			"tag":     func(e *catalogEntry) { e.Tag = "v9.9.9" },
			"repo":    func(e *catalogEntry) { e.Repo = "example/other" },
			"assetId": func(e *catalogEntry) { e.AssetID = 7 },
		} {
			item := pin
			change(&item)
			if verify(item) == nil {
				t.Errorf("%s: accepted unpinned official %s", info.ThemeID, field)
			}
		}
	}
}
