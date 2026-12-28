package app

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

const marketTestPath = "/api/admin/theme-market"

func marketTestAdmin(t *testing.T) *testClient {
	t.Helper()
	a := newTestApp(t)
	stopTestWorkers(a)
	a.cfg.ThemePublicKeys = ""
	return backupLoggedInAdmin(t, a)
}

// Require explicit booleans: omitted fields must not pass as false.
func checkMarketListing(t *testing.T, c *testClient, installed ...string) map[string]themeInfo {
	t.Helper()
	var list struct {
		Items []struct {
			themeInfo
			Installed       *bool
			UpdateAvailable *bool
		}
	}
	if code := c.do("GET", marketTestPath, nil, &list); code != 200 || len(list.Items) != 2 {
		t.Fatalf("market: status=%d items=%d", code, len(list.Items))
	}
	result := make(map[string]themeInfo)
	names := map[string]string{"folio": "纸序", "grove": "青屿"}
	for _, item := range list.Items {
		want, ok := names[item.ThemeID]
		if !ok || result[item.ThemeID].ID != "" || !installedThemeID.MatchString(item.ID) || item.Version != "1.0.0" {
			t.Fatalf("unexpected market entry: %+v", item.themeInfo)
		}
		var label string
		if json.Unmarshal(item.Name, &label) != nil {
			var labels map[string]string
			if err := json.Unmarshal(item.Name, &labels); err != nil {
				t.Fatal(err)
			}
			label = labels["zh-CN"]
		}
		surfaces := slices.Clone(item.Surfaces)
		slices.Sort(surfaces)
		expected := []string{"front"}
		if item.ThemeID == "folio" {
			expected = []string{"admin", "front"}
		}
		if label != want || !slices.Equal(surfaces, expected) {
			t.Fatalf("%s: name=%q surfaces=%v", item.ThemeID, label, surfaces)
		}
		if item.Installed == nil || *item.Installed != slices.Contains(installed, item.ID) ||
			item.UpdateAvailable == nil || *item.UpdateAvailable {
			t.Fatalf("%s: unexpected installed/update state, expected installed IDs %v and no updates", item.ID, installed)
		}
		result[item.ThemeID] = item.themeInfo
	}
	if result["folio"].ID == result["grove"].ID {
		t.Fatal("market themes share a package ID")
	}
	return result
}

func checkMarketInstalls(t *testing.T, admin *testClient, want map[string]bool) {
	t.Helper()
	var list struct {
		Items    []themeInfo
		Disabled []string
	}
	if code := admin.do("GET", themeAdminPath, nil, &list); code != 200 || list.Items == nil ||
		len(list.Items) != len(want) || len(list.Disabled) != 0 {
		t.Fatalf("installed themes: status=%d list=%+v want=%v", code, list, want)
	}
	seen := map[string]bool{}
	for _, item := range list.Items {
		if official, ok := want[item.ID]; !ok || seen[item.ID] || item.Official != official {
			t.Fatalf("unexpected installed theme: %+v, want official flags %v", item, want)
		}
		seen[item.ID] = true
	}
}

func marketTestModule(t *testing.T, c *testClient, path string) []byte {
	t.Helper()
	req := httptest.NewRequest("GET", path, nil)
	if c.cookie != nil {
		req.AddCookie(c.cookie)
	}
	w := httptest.NewRecorder()
	c.server.Config.Handler.ServeHTTP(w, req)
	if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "javascript") || !bytes.Contains(w.Body.Bytes(), []byte("export")) {
		t.Fatalf("GET %s: expected ES module, status=%d type=%q size=%d", path, w.Code, w.Header().Get("Content-Type"), w.Body.Len())
	}
	return w.Body.Bytes()
}

func TestReactThemeMarketAccess(t *testing.T) {
	admin := marketTestAdmin(t)
	reader := themeTestUser(t, admin, "market-reader", PermissionSettingsView)
	folio := checkMarketListing(t, reader)["folio"]
	module := marketTestPath + "/" + folio.ID + "/module"
	install := marketTestPath + "/" + folio.ID + "/install"
	for _, tc := range []struct {
		name        string
		client      *testClient
		read, write int
	}{
		{"guest", &testClient{t: t, server: admin.server}, 401, 401},
		{"user", themeTestUser(t, admin, "market-user"), 403, 403},
		{"operator", themeTestUser(t, admin, "market-operator", PermissionAdminOverview), 403, 403},
		{"reader", reader, 200, 403},
		{"editor", themeTestUser(t, admin, "market-editor", PermissionSettingsView, PermissionSettingsUpdate), 200, 403},
	} {
		for _, path := range []string{marketTestPath, module} {
			if got := tc.client.do("GET", path, nil, nil); got != tc.read {
				t.Fatalf("%s GET %s: got %d want %d", tc.name, path, got, tc.read)
			}
		}
		for _, path := range []string{install, marketTestPath + "/check"} {
			if got := tc.client.do("POST", path, struct{}{}, nil); got != tc.write {
				t.Fatalf("%s POST %s: got %d want %d", tc.name, path, got, tc.write)
			}
		}
	}
	marketTestModule(t, reader, module)
	checkMarketInstalls(t, admin, nil)
}

func TestReactThemeMarketRejectInvalidRequests(t *testing.T) {
	admin := marketTestAdmin(t)
	id := checkMarketListing(t, admin)["grove"].ID
	for _, unknown := range []string{"grove", "zip-" + strings.Repeat("0", 40)} {
		base := marketTestPath + "/" + unknown
		if admin.do("GET", base+"/module", nil, nil) != 404 || admin.do("POST", base+"/install", struct{}{}, nil) != 404 {
			t.Fatalf("unknown market ID %q must return 404", unknown)
		}
	}
	// Only rejected requests reach /check here. A successful check would contact GitHub.
	for _, path := range []string{marketTestPath + "/" + id + "/install", marketTestPath + "/check"} {
		for _, tc := range []struct {
			media, body string
			want        int
		}{
			{"", "{}", 415},
			{"text/plain", "{}", 415},
			{"application/json", "", 400},
			{"application/json", "null", 400},
			{"application/json", "[]", 400},
			{"application/json", `{"repo":"other/repo"}`, 400},
			{"application/json", "{} {}", 400},
		} {
			req := httptest.NewRequest("POST", path, strings.NewReader(tc.body))
			req.AddCookie(admin.cookie)
			if tc.media != "" {
				req.Header.Set("Content-Type", tc.media)
			}
			w := httptest.NewRecorder()
			admin.server.Config.Handler.ServeHTTP(w, req)
			if w.Code != tc.want {
				t.Fatalf("POST %s type=%q body=%q: got %d want %d", path, tc.media, tc.body, w.Code, tc.want)
			}
		}
	}
	checkMarketInstalls(t, admin, nil)
}

func installMarketFixture(t *testing.T, admin *testClient, item themeInfo) {
	t.Helper()
	var saved themeInfo
	path := marketTestPath + "/" + item.ID + "/install"
	if code := admin.do("POST", path, struct{}{}, &saved); code != 200 || saved.ID != item.ID ||
		saved.ThemeID != item.ThemeID || saved.Version != item.Version || !saved.Official || !slices.Equal(saved.Surfaces, item.Surfaces) {
		t.Fatalf("install %s: status=%d saved=%+v", item.ID, code, saved)
	}
}

func TestReactThemeMarketLifecycle(t *testing.T) {
	admin := marketTestAdmin(t)
	guest := &testClient{t: t, server: admin.server}
	user := themeTestUser(t, admin, "market-personal")
	const layouts = "/api/admin/settings/layouts"
	items := checkMarketListing(t, admin)
	for _, name := range []string{"folio", "grove"} {
		item := items[name]
		id := item.ID
		preview := marketTestPath + "/" + id + "/module"
		saved := themeAdminPath + "/" + id
		public := "/api/public/react-themes/" + id
		back := "/api/me/react-themes/" + id
		personal := themeCatalogPath + "/" + id
		module := marketTestModule(t, admin, preview)
		checkMarketInstalls(t, admin, nil)
		if admin.do("GET", saved, nil, nil) != 404 || guest.do("GET", public, nil, nil) != 404 {
			t.Fatalf("%s: preview published an uninstalled module", name)
		}
		installMarketFixture(t, admin, item)
		installMarketFixture(t, admin, item)
		checkMarketInstalls(t, admin, map[string]bool{id: true})
		checkMarketListing(t, admin, id)
		checkThemeCatalog(t, admin, user)
		var site uiLayoutSettings
		if admin.do("GET", layouts, nil, &site) != 200 || site.FrontLayoutID != "classic" || site.AdminLayoutID != "classic" ||
			guest.do("GET", public, nil, nil) != 404 || admin.do("GET", back, nil, nil) != 404 ||
			user.do("GET", personal, nil, nil) != 404 || user.do("POST", personalThemePath, map[string]string{"themeId": id}, nil) != 400 {
			t.Fatalf("%s: installation must not activate or grant access: %+v", name, site)
		}
		setThemeAvailability(t, admin, id, true)
		checkThemeCatalog(t, admin, user, item)
		checkPersonalTheme(t, user, "POST", id)
		checkPersonalTheme(t, user, "GET", id)
		if !bytes.Equal(marketTestModule(t, user, personal), module) || guest.do("GET", public, nil, nil) != 404 {
			t.Fatalf("%s: personal module differs from preview or became public", name)
		}
		if admin.do("POST", layouts, map[string]string{"frontLayoutId": id}, nil) != 200 ||
			!bytes.Equal(marketTestModule(t, guest, public), module) || admin.do("DELETE", saved, nil, nil) != 409 {
			t.Fatalf("%s: front activation or active uninstall guard failed", name)
		}
		adminStatus := admin.do("POST", layouts, map[string]string{"adminLayoutId": id}, nil)
		if name == "folio" {
			if adminStatus != 200 || !bytes.Equal(marketTestModule(t, admin, back), module) {
				t.Fatal("folio should support admin activation")
			}
		} else if adminStatus != 400 || admin.do("GET", back, nil, nil) != 404 {
			t.Fatal("grove must not be usable as an admin theme")
		}
		if admin.do("POST", layouts, map[string]string{"frontLayoutId": "classic"}, nil) != 200 || guest.do("GET", public, nil, nil) != 404 {
			t.Fatalf("%s: front rollback failed", name)
		}
		if name == "folio" && (admin.do("DELETE", saved, nil, nil) != 409 ||
			admin.do("POST", layouts, map[string]string{"adminLayoutId": "classic"}, nil) != 200 || admin.do("GET", back, nil, nil) != 404) {
			t.Fatal("folio: admin uninstall guard or rollback failed")
		}
		if admin.do("DELETE", saved, nil, nil) != 200 || admin.do("GET", saved, nil, nil) != 404 || user.do("GET", personal, nil, nil) != 404 {
			t.Fatalf("%s: uninstall failed", name)
		}
		checkPersonalTheme(t, user, "GET", "")
		checkThemeCatalog(t, admin, user)
		checkMarketInstalls(t, admin, nil)
		checkMarketListing(t, admin)
	}
}

func TestReactThemeMarketThirdPartyIdentity(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	grove := checkMarketListing(t, admin)["grove"]
	signer := themeTestSigner(t, a)
	want := map[string]bool{}
	// A trusted third party can sign the same manifest, but cannot establish
	// official provenance or trigger an update with a lower version.
	for _, version := range []string{"0.9.0", grove.Version} {
		raw := signedThemeVersion(t, signer, "front", version, func(files map[string][]byte) {
			meta := fmt.Appendf(nil, `{"format":"lanqin-react","themeId":"grove","name":%s,"version":%q,"surfaces":["front"],"official":true}`, grove.Name, version)
			files["theme.json"] = meta
			msg := fmt.Sprintf("lanqin-react-theme\n%x\n%s", sha256.Sum256(files["theme.mjs"]), meta)
			files["theme.sig"] = ed25519.Sign(signer, []byte(msg))
		})
		other := uploadThemeFixture(t, admin, raw)
		if other.Official || other.ID == grove.ID || other.ThemeID != grove.ThemeID || other.Version != version {
			t.Fatalf("unexpected third-party identity: %+v", other)
		}
		want[other.ID] = false
		checkMarketInstalls(t, admin, want)
		checkMarketListing(t, admin)
		base := marketTestPath + "/" + other.ID
		if admin.do("GET", base+"/module", nil, nil) != 404 || admin.do("POST", base+"/install", struct{}{}, nil) != 404 {
			t.Fatal("third-party package accepted by official market endpoints")
		}
	}
	installMarketFixture(t, admin, grove)
	want[grove.ID] = true
	checkMarketInstalls(t, admin, want)
	checkMarketListing(t, admin, grove.ID)
}
