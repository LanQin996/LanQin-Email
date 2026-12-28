package app

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func signedThemeFixture(t *testing.T, a *App, change func(map[string][]byte)) []byte {
	t.Helper()
	return signedThemeVersion(t, themeTestSigner(t, a), "front", "1.0.0", change)
}

func themeTestSigner(t *testing.T, a *App) ed25519.PrivateKey {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(pub)
	if err != nil {
		t.Fatal(err)
	}
	a.cfg.ThemePublicKeys = base64.StdEncoding.EncodeToString(der)
	return priv
}

func signedThemeVersion(t *testing.T, priv ed25519.PrivateKey, surface, version string, change func(map[string][]byte)) []byte {
	t.Helper()
	meta := fmt.Appendf(nil, `{"format":"lanqin-react","themeId":"demo","version":%q,"name":"Demo","surfaces":[%q]}`, version, surface)
	code := []byte("export const css='';export default function(){return {}}")
	msg := fmt.Sprintf("lanqin-react-theme\n%x\n%s", sha256.Sum256(code), meta)
	files := map[string][]byte{"theme.json": meta, "theme.mjs": code, "theme.sig": ed25519.Sign(priv, []byte(msg))}
	if change != nil {
		change(files)
	}
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	for name, content := range files {
		w, err := z.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = w.Write(content); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestReactThemeRejectInvalid(t *testing.T) {
	a := &App{}
	for _, modify := range []func(map[string][]byte){
		func(m map[string][]byte) { m["theme.mjs"] = []byte("changed") },
		func(m map[string][]byte) { m["theme.json"] = append(m["theme.json"], ' ') },
		func(m map[string][]byte) { m["../theme.mjs"] = m["theme.mjs"]; delete(m, "theme.mjs") },
		func(m map[string][]byte) { m["theme.mjs"] = bytes.Repeat([]byte{'a'}, maxThemeModule+1) },
		func(m map[string][]byte) { delete(m, "theme.sig") },
	} {
		if _, _, err := verifyThemeZip(signedThemeFixture(t, a, modify), a.themeKeys()); err == nil {
			t.Fatal("accepted invalid bundle")
		}
	}
	if _, _, err := verifyThemeZip(signedThemeFixture(t, a, nil), nil); err == nil {
		t.Fatal("accepted without trust anchor")
	}
}

func TestReactThemeLifecycle(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	assertThemeLifecycle(t, a)
}

func assertThemeLifecycle(t *testing.T, a *App) {
	previous := a.cfg.ThemePublicKeys
	t.Cleanup(func() { a.cfg.ThemePublicKeys = previous })
	raw := signedThemeFixture(t, a, nil)
	c := backupLoggedInAdmin(t, a)
	const path = "/api/admin/react-themes"
	guest := &testClient{t: t, server: c.server}
	if guest.do("GET", path, nil, nil) != 401 || guest.do("POST", path, nil, nil) != 401 {
		t.Fatal("guest permissions")
	}
	item := uploadThemeFixture(t, c, raw)
	var list struct{ Items []themeInfo }
	if c.do("GET", path, nil, &list) != 200 || len(list.Items) != 1 || list.Items[0].ID != item.ID {
		t.Fatal("list installed")
	}
	public := "/api/public/react-themes/" + item.ID
	preview := path + "/" + item.ID
	if guest.do("GET", public, nil, nil) != 404 || guest.do("GET", preview, nil, nil) != 401 || c.do("GET", preview, nil, nil) != 200 {
		t.Fatal("inactive visibility")
	}
	layout := "/api/admin/settings/layouts"
	if c.do("POST", layout, map[string]string{"adminLayoutId": item.ID}, nil) != 400 {
		t.Fatal("wrong surface accepted")
	}
	if c.do("POST", layout, map[string]string{"frontLayoutId": item.ID}, nil) != 200 || guest.do("GET", public, nil, nil) != 200 {
		t.Fatal("activate")
	}
	if c.do("DELETE", preview, nil, nil) != 409 {
		t.Fatal("removed active theme")
	}
	a.cfg.ThemePublicKeys = ""
	if guest.do("GET", public, nil, nil) != 404 {
		t.Fatal("revoked module served")
	}
	if c.do("POST", layout, map[string]string{"frontLayoutId": "classic"}, nil) != 200 || c.do("DELETE", preview, nil, nil) != 200 {
		t.Fatal("uninstall")
	}
	if c.do("GET", path, nil, &list) != 200 || len(list.Items) != 0 {
		t.Fatal("not removed")
	}
}

func uploadThemeFixture(t *testing.T, c *testClient, raw []byte) themeInfo {
	t.Helper()
	req, err := http.NewRequest("POST", c.server.URL+"/api/admin/react-themes", bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	if c.cookie == nil {
		t.Fatal("missing admin session cookie for theme upload")
	}
	req.AddCookie(c.cookie)
	req.Header.Set("Content-Type", "application/zip")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var item themeInfo
	if res.StatusCode != 200 || json.NewDecoder(res.Body).Decode(&item) != nil || !installedThemeID.MatchString(item.ID) {
		t.Fatalf("upload: %d", res.StatusCode)
	}
	return item
}

func TestReactThemeAdminOnlyAccess(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	guest := &testClient{t: t, server: admin.server}
	item := uploadThemeFixture(t, admin, signedThemeVersion(t, themeTestSigner(t, a), "admin", "1.0.0", nil))
	const path = "/api/admin/react-themes"
	const layout = "/api/admin/settings/layouts"
	module := "/api/me/react-themes/" + item.ID
	preview := path + "/" + item.ID
	if admin.do("GET", module, nil, nil) != 404 || admin.do("GET", preview, nil, nil) != 200 {
		t.Fatal("inactive admin theme must be preview-only")
	}
	if admin.do("POST", layout, map[string]string{"frontLayoutId": item.ID}, nil) != 400 ||
		admin.do("POST", layout, map[string]string{"adminLayoutId": item.ID}, nil) != 200 {
		t.Fatal("unexpected admin-only surface validation")
	}
	var public map[string]any
	if guest.do("GET", "/api/public/settings", nil, &public) != 200 || public["frontLayoutId"] != "classic" {
		t.Fatal("unexpected public layout")
	}
	if _, leaked := public["adminLayoutId"]; leaked || guest.do("GET", "/api/public/react-themes/"+item.ID, nil, nil) != 404 {
		t.Fatal("admin theme exposed publicly")
	}
	if guest.do("GET", module, nil, nil) != 401 || admin.do("GET", module, nil, nil) != 200 || admin.do("DELETE", preview, nil, nil) != 409 {
		t.Fatal("active admin theme access or deletion")
	}
	for _, tc := range []struct {
		name       string
		permission string
		module     int
		settings   int
	}{
		{"regular", "", 403, 403},
		{"operator", PermissionAdminOverview, 200, 403},
		{"reader", PermissionSettingsView, 200, 200},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := map[string]any{"email": tc.name + "@example.test", "displayName": tc.name, "role": "user", "password": "ThemeTest-2026!"}
			if tc.permission != "" {
				group := createAssignableGroup(t, admin, "Theme "+tc.name, []string{tc.permission})
				body["permissionGroupIds"] = []string{group.ID}
			}
			c := &testClient{t: t, server: admin.server}
			if admin.do("POST", "/api/admin/users", body, nil) != 201 ||
				c.do("POST", "/api/auth/login", map[string]any{"email": body["email"], "password": body["password"]}, nil) != 200 {
				t.Fatal("create or login theme user")
			}
			var shell uiLayoutSettings
			if got := c.do("GET", "/api/me/site-layout", nil, &shell); got != tc.module || (got == 200 && shell.AdminLayoutID != item.ID) {
				t.Fatalf("admin layout: status=%d layout=%+v", got, shell)
			}
			for url, want := range map[string]int{module: tc.module, path: tc.settings, preview: tc.settings} {
				if got := c.do("GET", url, nil, nil); got != want {
					t.Fatalf("GET %s: got %d want %d", url, got, want)
				}
			}
			if got := c.do("DELETE", preview, nil, nil); got != 403 {
				t.Fatalf("DELETE without super admin: %d", got)
			}
		})
	}
}

func TestReactThemeReinstallAndRollback(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	guest := &testClient{t: t, server: admin.server}
	signer := themeTestSigner(t, a)
	raw := signedThemeVersion(t, signer, "front", "1.0.0", nil)
	first := uploadThemeFixture(t, admin, raw)
	const path = "/api/admin/react-themes"
	const public = "/api/public/react-themes/"
	activate := func(id string) {
		t.Helper()
		if got := admin.do("POST", "/api/admin/settings/layouts", map[string]string{"frontLayoutId": id}, nil); got != 200 {
			t.Fatalf("activate %s: %d", id, got)
		}
	}
	activate(first.ID)
	if again := uploadThemeFixture(t, admin, raw); again.ID != first.ID {
		t.Fatal("duplicate upload changed ID")
	}
	second := uploadThemeFixture(t, admin, signedThemeVersion(t, signer, "front", "2.0.0", nil))
	var list struct{ Items []themeInfo }
	if first.ID == second.ID || first.ThemeID != second.ThemeID || first.Version != "1.0.0" || second.Version != "2.0.0" ||
		admin.do("GET", path, nil, &list) != 200 || len(list.Items) != 2 {
		t.Fatalf("expected two versions: %+v", list.Items)
	}
	check := func(active, inactive string) {
		t.Helper()
		var settings uiLayoutSettings
		if guest.do("GET", "/api/public/settings", nil, &settings) != 200 || settings.FrontLayoutID != active ||
			guest.do("GET", public+active, nil, nil) != 200 || guest.do("GET", public+inactive, nil, nil) != 404 {
			t.Fatalf("expected only %s active, settings=%+v", active, settings)
		}
	}
	check(first.ID, second.ID)
	activate(second.ID)
	check(second.ID, first.ID)
	activate(first.ID)
	check(first.ID, second.ID)
	if admin.do("DELETE", path+"/"+second.ID, nil, nil) != 200 || admin.do("GET", path+"/"+second.ID, nil, nil) != 404 {
		t.Fatal("failed to remove inactive version")
	}
	check(first.ID, second.ID)
}

type themeTransport func(*http.Request) (*http.Response, error)

func (f themeTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestReactThemeRateLimitPreservesVerifiedCatalog(t *testing.T) {
	f := newCommunityFixture(t)
	f.sync(t, f.release(t, 8, []catalogEntry{}), 8)
	for _, tc := range []struct {
		status int
		header string
		want   int
	}{
		{429, "", 429},
		{403, "X-RateLimit-Remaining", 429},
		{403, "Retry-After", 429},
		{403, "", 502},
	} {
		client := &http.Client{Transport: themeTransport(func(r *http.Request) (*http.Response, error) {
			h := make(http.Header)
			if tc.header != "" {
				h.Set(tc.header, "0")
			}
			return &http.Response{StatusCode: tc.status, Header: h, Body: http.NoBody}, nil
		})}
		_, err := f.app.syncThemeCatalog(t.Context(), client)
		if err == nil {
			t.Fatal("unexpected sync success")
		}
		w := httptest.NewRecorder()
		respondThemeRemoteError(w, err, 502, "sync failed")
		if w.Code != tc.want {
			t.Fatalf("%d %s: got %d, want %d", tc.status, tc.header, w.Code, tc.want)
		}
		f.listing(t, true, 8)
	}
}

func TestReactThemeGitHub(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	raw := signedThemeFixture(t, a, nil)
	c := themeGitHubClient()
	for _, u := range []string{"https://example.test/path", "http://release-assets.githubusercontent.com/file", "https://objects.githubusercontent.com:444/file"} {
		req, _ := http.NewRequest("GET", u, nil)
		if c.CheckRedirect(req, nil) == nil {
			t.Fatal("unsafe redirect")
		}
	}
	calls := 0
	c.Transport = themeTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		var body []byte
		switch r.URL.String() {
		case "https://api.github.com/repos/demo/theme/releases/latest", "https://api.github.com/repos/demo/theme/releases/tags/v1":
			body = []byte(fmt.Sprintf(`{"tag_name":"v1","assets":[{"name":"demo.zip","id":23,"size":%d},{"name":"code.tgz","id":7,"size":100}]}`, len(raw)))
		case "https://api.github.com/repos/demo/theme/releases/assets/23":
			if r.Header.Get("Accept") != "application/octet-stream" {
				t.Fatal("incorrect asset request")
			}
			body = raw
		default:
			t.Fatal("unexpected request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(body))}, nil
	})
	call := func(input string, install bool, want int) string {
		w := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/", strings.NewReader(input))
		req.Header.Set("Content-Type", "application/json")
		a.githubTheme(w, req, c, install)
		if w.Code != want {
			t.Fatalf("status %d want %d", w.Code, want)
		}
		return w.Body.String()
	}
	call(`{"repo":"https://example.test"}`, false, 400)
	call(`{"repo":"demo/theme","tag":"../x"}`, false, 400)
	if calls != 0 {
		t.Fatal("unexpected outbound request")
	}
	got := call(`{"repo":"demo/theme"}`, false, 200)
	if !strings.Contains(got, "demo.zip") || strings.Contains(got, "code.tgz") {
		t.Fatal("asset filter")
	}
	call(`{"repo":"demo/theme","tag":"v1","asset":99}`, true, 404)
	call(`{"repo":"demo/theme","tag":"v1","asset":23}`, true, 200)
	if calls != 4 {
		t.Fatal("unexpected request count")
	}
}
