package app

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

const remoteTestPath = marketTestPath + "/remote"

// Compare JSON fields explicitly: a missing boolean is not an opt-out.
func checkThemeRemoteFields(t *testing.T, c *testClient, path string, body any, want map[string]any) {
	t.Helper()
	method := "GET"
	if body != nil {
		method = "POST"
	}
	var got map[string]any
	if status := c.do(method, path, body, &got); status != 200 {
		t.Fatalf("%s %s: status=%d", method, path, status)
	}
	for field, value := range want {
		if got[field] != value {
			t.Fatalf("%s %s: %s=%v, want %v", method, path, field, got[field], value)
		}
	}
}

func checkThemeRemoteState(t *testing.T, c *testClient, enabled, locked bool) {
	t.Helper()
	for _, path := range []string{marketTestPath, themeAdminPath} {
		checkThemeRemoteFields(t, c, path, nil, map[string]any{"remoteEnabled": enabled, "remoteLocked": locked})
	}
}

func setThemeRemote(t *testing.T, admin *testClient, enabled bool) {
	t.Helper()
	checkThemeRemoteFields(t, admin, remoteTestPath, map[string]bool{"enabled": enabled},
		map[string]any{"remoteEnabled": enabled, "remoteLocked": false})
	checkThemeRemoteState(t, admin, enabled, false)
}

func TestReactThemeRemoteConfig(t *testing.T) {
	const flag = "LANQIN_THEME_MARKET_ENABLED"
	const catalog = "LANQIN_THEME_CATALOG_PUBLIC_KEY"
	const uploads = "LANQIN_THEME_PUBLIC_KEYS"
	for _, name := range []string{flag, catalog, uploads} {
		t.Setenv(name, "") // Arrange restoration even when the original variable was absent.
		if err := os.Unsetenv(name); err != nil {
			t.Fatal(err)
		}
	}
	if cfg := LoadConfig(); cfg.ThemeMarketDisabled || cfg.ThemeCatalogPublicKey != "" || cfg.ThemePublicKeys != "" {
		t.Fatal("unexpected default theme configuration")
	}
	for value, locked := range map[string]bool{"": false, "true": false, "false": true, "0": true, "typo": true} {
		t.Setenv(flag, value)
		if LoadConfig().ThemeMarketDisabled != locked {
			t.Fatalf("%s=%q: want locked=%t", flag, value, locked)
		}
	}

	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	keys := &App{}
	themeTestSigner(t, keys)
	custom := keys.cfg.ThemePublicKeys
	der, err := base64.StdEncoding.DecodeString(custom)
	if err != nil {
		t.Fatal(err)
	}
	const official = "41dc6bab8c5eda94d7324b9ad043613a10743da4c94c5ea1d424dd882da2d3f6"
	t.Setenv(flag, "true")
	for _, tc := range []struct{ key, source, fingerprint string }{
		{"", "official", official},
		{"   ", "official", official},
		{custom, "custom", fmt.Sprintf("%x", sha256.Sum256(der))},
		{"off", "disabled", ""},
		{"invalid!", "invalid", ""},
		{base64.StdEncoding.EncodeToString(make([]byte, 32)), "invalid", ""},
		{custom + "," + custom, "invalid", ""},
		{custom + ",invalid", "invalid", ""},
	} {
		t.Setenv(catalog, tc.key)
		a.cfg.ThemeCatalogPublicKey = LoadConfig().ThemeCatalogPublicKey
		checkThemeRemoteFields(t, admin, marketTestPath, nil, map[string]any{
			"catalogKeySource": tc.source, "catalogFingerprint": tc.fingerprint,
			"catalogConfigured": tc.fingerprint != "", "catalogSequence": float64(0),
			"remoteEnabled": true, "remoteLocked": false,
		})
		checkThemeRemoteFields(t, admin, themeAdminPath, nil, map[string]any{"configured": false})
	}
	t.Setenv(uploads, custom)
	a.cfg.ThemePublicKeys = LoadConfig().ThemePublicKeys
	checkThemeRemoteFields(t, admin, themeAdminPath, nil, map[string]any{"configured": true})
	checkThemeRemoteFields(t, admin, marketTestPath, nil, map[string]any{"catalogConfigured": false})
}

func TestReactThemeRemoteAccessAndInput(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	reader := themeTestUser(t, admin, "remote-reader", PermissionSettingsView)
	checkThemeRemoteState(t, reader, true, false)
	for _, tc := range []struct {
		client *testClient
		want   int
	}{
		{&testClient{t: t, server: admin.server}, 401},
		{themeTestUser(t, admin, "remote-user"), 403},
		{reader, 403},
		{themeTestUser(t, admin, "remote-editor", PermissionSettingsView, PermissionSettingsUpdate), 403},
	} {
		if got := tc.client.do("POST", remoteTestPath, map[string]bool{"enabled": false}, nil); got != tc.want {
			t.Fatalf("set remote without superadmin: got %d want %d", got, tc.want)
		}
	}
	for _, tc := range []struct {
		media, body string
		want        int
	}{
		{"", `{"enabled":false}`, 415},
		{"text/plain", `{"enabled":false}`, 415},
		{"application/json", "", 400},
		{"application/json", "null", 400},
		{"application/json", "{}", 400},
		{"application/json", "[]", 400},
		{"application/json", `{"enabled":null}`, 400},
		{"application/json", `{"enabled":"false"}`, 400},
		{"application/json", `{"enabled":0}`, 400},
		{"application/json", `{"Enabled":false}`, 400},
		{"application/json", `{"enabled":false,"extra":1}`, 400},
		{"application/json", `{"enabled":true,"enabled":false}`, 400},
		{"application/json", `{"enabled":false} {}`, 400},
		{"application/json", `{"enabled":false}` + strings.Repeat(" ", 1024), 400},
	} {
		req := httptest.NewRequest("POST", remoteTestPath, strings.NewReader(tc.body))
		req.AddCookie(admin.cookie)
		req.Header.Set("Content-Type", tc.media)
		w := httptest.NewRecorder()
		admin.server.Config.Handler.ServeHTTP(w, req)
		if w.Code != tc.want {
			t.Fatalf("type=%q body=%.60q: got %d want %d", tc.media, tc.body, w.Code, tc.want)
		}
	}
	checkThemeRemoteState(t, admin, true, false)
}

// Restore the exact row (including its absence) before the next database contract.
func assertThemeRemoteContract(t *testing.T, a *App) {
	t.Helper()
	admin := backupLoggedInAdmin(t, a)
	where := " FROM system_settings WHERE " + keyColumnSQL(a.cfg.DBDriver) + "=?"
	var value, updated string
	err := a.db.QueryRow("SELECT value,updated_at"+where, remoteThemeSetting).Scan(&value, &updated)
	missing := errors.Is(err, sql.ErrNoRows)
	if err != nil && !missing {
		t.Fatal(err)
	}
	defer func() {
		var err error
		if missing {
			_, err = a.db.Exec("DELETE"+where, remoteThemeSetting)
		} else {
			_, err = a.db.Exec(systemSettingUpsertSQL(a.cfg.DBDriver), remoteThemeSetting, value, updated)
		}
		if err != nil {
			t.Errorf("restore remote setting: %v", err)
		}
	}()
	checkThemeRemoteState(t, admin, missing || value == "true", false)
	for _, enabled := range []bool{false, false, true} {
		setThemeRemote(t, admin, enabled)
		var saved string
		if err := a.db.QueryRow("SELECT value"+where, remoteThemeSetting).Scan(&saved); err != nil || saved != fmt.Sprint(enabled) {
			t.Fatalf("persist remote=%t: got %q err=%v", enabled, saved, err)
		}
	}
}

func TestReactThemeRemotePersistence(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	assertThemeRemoteContract(t, a)
	admin := backupLoggedInAdmin(t, a)
	setThemeRemote(t, admin, false)
	assertThemeRemoteContract(t, a)
	admin.server.Close()
	if err := a.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := newTestAppWithConfig(t, a.cfg)
	stopTestWorkers(reopened)
	admin = backupLoggedInAdmin(t, reopened)
	checkThemeRemoteState(t, admin, false, false)
	setThemeRemote(t, admin, true)
	reopened.cfg.ThemeMarketDisabled = true
	checkThemeRemoteState(t, admin, false, true)
	if got := admin.do("POST", remoteTestPath, map[string]bool{"enabled": true}, nil); got != 403 {
		t.Fatalf("enable with deployment lock: %d", got)
	}
	checkThemeRemoteFields(t, admin, remoteTestPath, map[string]bool{"enabled": false},
		map[string]any{"remoteEnabled": false, "remoteLocked": true})
	reopened.cfg.ThemeMarketDisabled = false
	checkThemeRemoteState(t, admin, true, false)
}

func TestReactThemeRemoteStorageFailure(t *testing.T) {
	f := newCommunityFixture(t)
	setThemeRemote(t, f.admin, true)
	// A read error must not be mistaken for an absent (default-on) setting.
	// Call handlers directly: a closed DB would also prevent HTTP login.
	if err := f.app.Close(); err != nil {
		t.Fatal(err)
	}
	f.sync(t, communityResponses{}, 0)
	req := httptest.NewRequest("POST", themeAdminPath+"/releases", strings.NewReader(`{"repo":"example/desk"}`))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	f.app.githubTheme(w, req, communityResponses{}.client(t), false)
	if w.Code != 500 {
		t.Fatalf("remote policy read error: got %d want 500", w.Code)
	}
	req = httptest.NewRequest("POST", remoteTestPath, strings.NewReader(`{"enabled":false}`))
	req.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	f.app.handleSetThemeRemote(w, req)
	if w.Code != 500 {
		t.Fatalf("remote policy write error: got %d want 500", w.Code)
	}
}

func TestReactThemeRemoteOffline(t *testing.T) {
	f := newCommunityFixture(t)
	a, admin := f.app, f.admin
	user := themeTestUser(t, admin, "remote-personal")
	folio := checkMarketListing(t, admin)["folio"]
	old, raw := f.bundle(t, "1.0.0", 21)
	next, data := f.bundle(t, "1.1.0", 22)
	catalog := f.release(t, 7, []catalogEntry{old, next})
	f.sync(t, catalog, 7)
	info, err := a.installCommunityTheme(t.Context(), communityZIP(old, raw).client(t), old.ID)
	if err != nil {
		t.Fatal(err)
	}
	setThemeAvailability(t, admin, old.ID, true)
	checkPersonalTheme(t, user, "POST", old.ID)
	personal := themeCatalogPath + "/" + old.ID
	module := marketTestModule(t, user, personal)
	manual := signedThemeFixture(t, a, nil)
	setThemeRemote(t, admin, false)

	// Both kinds of opt-out must block valid requests before the transport.
	// An empty stub fails immediately on any attempted network operation.
	for _, locked := range []bool{false, true} {
		if locked {
			setThemeRemote(t, admin, true)
			a.cfg.ThemeMarketDisabled = true
		}
		checkThemeRemoteState(t, admin, false, locked)
		f.sync(t, communityResponses{}, 0)
		if _, err := a.installCommunityTheme(t.Context(), communityResponses{}.client(t), next.ID); err == nil {
			t.Fatal("offline installation of an uncached community ZIP succeeded")
		}
		for path, body := range map[string]any{
			marketTestPath + "/sync":                    struct{}{},
			marketTestPath + "/check":                   struct{}{},
			marketTestPath + "/" + next.ID + "/install": struct{}{},
			themeAdminPath + "/releases":                themeReleaseRequest{Repo: next.Repo},
			themeAdminPath + "/github":                  themeReleaseRequest{Repo: next.Repo, Tag: next.Tag, Asset: next.AssetID},
		} {
			if status := admin.do("POST", path, body, nil); status != 403 {
				t.Fatalf("offline (locked=%t) POST %s: got %d want 403", locked, path, status)
			}
		}
		items := f.listing(t, true, 7)
		if len(items) != 2 || !items[old.ID].Installed || items[next.ID].ID != next.ID || items[next.ID].Installed {
			t.Fatal("offline mode changed the verified cache or installed versions")
		}
		checkThemeCatalog(t, admin, user, info)
		checkPersonalTheme(t, user, "GET", old.ID)
		if !bytes.Equal(module, marketTestModule(t, user, personal)) {
			t.Fatal("offline mode changed the selected personal module")
		}
	}

	preview := marketTestModule(t, admin, marketTestPath+"/"+folio.ID+"/module")
	installMarketFixture(t, admin, folio)
	if !bytes.Equal(preview, marketTestModule(t, admin, themeAdminPath+"/"+folio.ID)) {
		t.Fatal("offline official installation differs from preview")
	}
	local := uploadThemeFixture(t, admin, manual)
	checkMarketInstalls(t, admin, map[string]bool{old.ID: false, folio.ID: true, local.ID: false})

	// Turning off catalog trust is distinct from blocking outbound requests.
	// Even explicitly trusting this publisher for uploads cannot reclassify
	// a catalog installation as a manually uploaded package.
	a.cfg.ThemePublicKeys += "," + f.publicKey
	custom := a.cfg.ThemeCatalogPublicKey
	for _, key := range []string{"off", "invalid!", ""} {
		a.cfg.ThemeCatalogPublicKey = key
		if got := f.listing(t, key == "", 0); len(got) != 0 {
			t.Fatal("untrusted cached catalog still listed")
		}
		if user.do("GET", personal, nil, nil) != 404 || admin.do("GET", themeAdminPath+"/"+old.ID, nil, nil) != 404 {
			t.Fatal("untrusted community module still served")
		}
		checkPersonalTheme(t, user, "GET", "")
		marketTestModule(t, admin, themeAdminPath+"/"+local.ID)
		marketTestModule(t, admin, themeAdminPath+"/"+folio.ID)
	}
	if got := admin.do("DELETE", themeAdminPath+"/"+local.ID, nil, nil); got != 200 {
		t.Fatalf("offline manual uninstall: %d", got)
	}
	a.cfg.ThemeCatalogPublicKey = custom
	a.cfg.ThemeMarketDisabled = false
	checkThemeRemoteState(t, admin, true, false)
	f.sync(t, catalog, 7)
	if got, err := a.installCommunityTheme(t.Context(), communityZIP(next, data).client(t), next.ID); err != nil || got.ID != next.ID {
		t.Fatalf("install after re-enable: id=%s err=%v", got.ID, err)
	}
}

func TestReactThemeRemoteIndependentUploadTrust(t *testing.T) {
	f := newCommunityFixture(t)
	// Neither the index signer nor a listed publisher is a direct upload key.
	entry, raw := f.bundle(t, "1.0.0", 21)
	f.sync(t, f.release(t, 1, []catalogEntry{entry}), 1)
	setThemeRemote(t, f.admin, false)
	for _, zip := range [][]byte{raw, signedThemeVersion(t, f.signer, "front", "1.0.0", nil)} {
		req := httptest.NewRequest("POST", themeAdminPath, bytes.NewReader(zip))
		req.Header.Set("Content-Type", "application/zip")
		req.AddCookie(f.admin.cookie)
		w := httptest.NewRecorder()
		f.admin.server.Config.Handler.ServeHTTP(w, req)
		if w.Code != 422 {
			t.Fatalf("upload without trusted publisher: %d", w.Code)
		}
	}
	checkMarketInstalls(t, f.admin, nil)
	f.app.cfg.ThemePublicKeys = entry.PublicKey
	f.app.cfg.ThemeCatalogPublicKey = "off"
	item := uploadThemeFixture(t, f.admin, raw)
	if item.ID != entry.ID || item.Official || item.Community {
		t.Fatal("direct upload must retain independent provenance")
	}
}

func TestReactThemeRemoteStopsBetweenRequests(t *testing.T) {
	f := newCommunityFixture(t)
	stub := f.release(t, 1, []catalogEntry{}).client(t)
	calls := 0
	client := &http.Client{Transport: themeTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		if calls != 1 || r.URL.Path != "/repos/"+catalogReleasePath+"latest" {
			t.Fatalf("unexpected request %d: %s", calls, r.URL.Path)
		}
		setThemeRemote(t, f.admin, false)
		return stub.Transport.RoundTrip(r)
	})}
	if _, err := f.app.syncThemeCatalog(t.Context(), client); err == nil || calls != 1 {
		t.Fatalf("sync must stop before fetching assets: calls=%d err=%v", calls, err)
	}
	f.listing(t, true, 0)
}
