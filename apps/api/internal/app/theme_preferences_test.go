package app

import (
	"bytes"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
)

const (
	personalThemePath = "/api/me/theme"
	themeCatalogPath  = "/api/me/themes"
	themeAdminPath    = "/api/admin/react-themes"
)

func themeTestUser(t *testing.T, admin *testClient, name string, permissions ...string) *testClient {
	t.Helper()
	body := map[string]any{
		"email": name + "@example.test", "displayName": name, "role": "user", "password": newID("Test!2"),
	}
	if len(permissions) > 0 {
		group := createAssignableGroup(t, admin, "Theme "+name, permissions)
		body["permissionGroupIds"] = []string{group.ID}
	}
	if code := admin.do("POST", "/api/admin/users", body, nil); code != 201 {
		t.Fatalf("create %s: %d", name, code)
	}
	c := &testClient{t: t, server: admin.server}
	if code := c.do("POST", "/api/auth/login", map[string]any{"email": body["email"], "password": body["password"]}, nil); code != 200 {
		t.Fatalf("login %s: %d", name, code)
	}
	return c
}

func checkPersonalTheme(t *testing.T, c *testClient, method, want string) {
	t.Helper()
	var body any
	if method == "POST" {
		body = map[string]string{"themeId": want}
	}
	// A missing or null themeId must not pass as "follow site".
	var result struct {
		ThemeID *string `json:"themeId"`
	}
	if code := c.do(method, personalThemePath, body, &result); code != 200 || result.ThemeID == nil {
		t.Fatalf("%s personal theme: status=%d, expected a string themeId", method, code)
	}
	if *result.ThemeID != want {
		t.Fatalf("%s personal theme: got %q, want %q", method, *result.ThemeID, want)
	}
}

func setThemeAvailability(t *testing.T, admin *testClient, id string, allowed bool) {
	t.Helper()
	var result struct{ OK bool }
	path := themeAdminPath + "/" + id + "/availability"
	if code := admin.do("POST", path, map[string]bool{"allowed": allowed}, &result); code != 200 || !result.OK {
		t.Fatalf("set availability %s=%t: status=%d ok=%t", id, allowed, code, result.OK)
	}
}

func checkThemeCatalog(t *testing.T, admin, user *testClient, want ...themeInfo) {
	t.Helper()
	var installed struct{ AllowedIDs []string }
	var catalog struct{ Items []themeInfo }
	if code := admin.do("GET", themeAdminPath, nil, &installed); code != 200 || installed.AllowedIDs == nil {
		t.Fatalf("admin themes: status=%d, expected an allowedIds array", code)
	}
	if code := user.do("GET", themeCatalogPath, nil, &catalog); code != 200 || catalog.Items == nil {
		t.Fatalf("personal themes: status=%d, expected an items array", code)
	}
	if len(installed.AllowedIDs) != len(want) || len(catalog.Items) != len(want) {
		t.Fatalf("want %d available themes, got allowedIds=%v items=%+v", len(want), installed.AllowedIDs, catalog.Items)
	}
	for _, item := range want {
		if !slices.Contains(installed.AllowedIDs, item.ID) || !slices.ContainsFunc(catalog.Items, func(got themeInfo) bool {
			return got.ID == item.ID && got.ThemeID == item.ThemeID && got.Version == item.Version && slices.Contains(got.Surfaces, "front")
		}) {
			t.Fatalf("missing allowed front theme %s: allowedIds=%v items=%+v", item.ID, installed.AllowedIDs, catalog.Items)
		}
	}
}

func TestReactThemePreferenceAccess(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	guest := &testClient{t: t, server: admin.server}
	user := themeTestUser(t, admin, "theme-user")
	editor := themeTestUser(t, admin, "theme-editor", PermissionSettingsView, PermissionSettingsUpdate)
	signer := themeTestSigner(t, a)
	front := uploadThemeFixture(t, admin, signedThemeVersion(t, signer, "front", "1.0.0", nil))
	back := uploadThemeFixture(t, admin, signedThemeVersion(t, signer, "admin", "2.0.0", nil))
	allow := map[string]bool{"allowed": true}
	path := themeAdminPath + "/" + front.ID + "/availability"
	for _, url := range []string{personalThemePath, themeCatalogPath, themeCatalogPath + "/" + front.ID} {
		if code := guest.do("GET", url, nil, nil); code != 401 {
			t.Fatalf("guest GET %s: %d", url, code)
		}
	}
	if guest.do("POST", personalThemePath, map[string]string{"themeId": "ink"}, nil) != 401 ||
		guest.do("POST", path, allow, nil) != 401 {
		t.Fatal("guest must authenticate to change theme or availability")
	}
	if editor.do("GET", themeAdminPath, nil, nil) != 200 {
		t.Fatal("settings editor must be able to see installed themes")
	}
	for _, c := range []*testClient{user, editor} {
		if code := c.do("POST", path, allow, nil); code != 403 {
			t.Fatalf("non-super-admin changed availability: %d", code)
		}
	}
	if code := admin.do("POST", themeAdminPath+"/"+back.ID+"/availability", allow, nil); code != 400 {
		t.Fatalf("admin-only theme availability: %d", code)
	}
	// Publishing a site default is independent of allowing a personal override.
	const layouts = "/api/admin/settings/layouts"
	if admin.do("POST", layouts, map[string]string{"frontLayoutId": front.ID, "adminLayoutId": back.ID}, nil) != 200 ||
		guest.do("GET", "/api/public/react-themes/"+front.ID, nil, nil) != 200 ||
		editor.do("GET", "/api/me/react-themes/"+back.ID, nil, nil) != 200 {
		t.Fatal("expected active site and admin modules")
	}
	checkThemeCatalog(t, admin, user)
	checkPersonalTheme(t, user, "GET", "")
	checkPersonalTheme(t, user, "POST", "ink")
	for _, id := range []string{front.ID, back.ID, "zip-" + strings.Repeat("0", 40)} {
		if code := user.do("POST", personalThemePath, map[string]string{"themeId": id}, nil); code != 400 {
			t.Fatalf("select unavailable theme %s: %d", id, code)
		}
		if code := user.do("GET", themeCatalogPath+"/"+id, nil, nil); code != 404 {
			t.Fatalf("read unavailable module %s: %d", id, code)
		}
		checkPersonalTheme(t, user, "GET", "ink")
	}
	if admin.do("POST", layouts, map[string]string{"frontLayoutId": "classic"}, nil) != 200 {
		t.Fatal("restore classic site layout")
	}
	setThemeAvailability(t, admin, front.ID, true)
	checkThemeCatalog(t, admin, user, front)
	if guest.do("GET", themeCatalogPath+"/"+front.ID, nil, nil) != 401 ||
		guest.do("GET", "/api/public/react-themes/"+front.ID, nil, nil) != 404 ||
		user.do("GET", "/api/me/react-themes/"+front.ID, nil, nil) != 403 {
		t.Fatal("personal availability must not grant public or admin module access")
	}
	checkPersonalTheme(t, user, "POST", front.ID)
	for _, body := range []map[string]any{{}, {"themeId": nil}, {"themeId": "unknown"}, {"themeId": "", "userId": "other"}} {
		if code := user.do("POST", personalThemePath, body, nil); code != 400 {
			t.Fatalf("invalid personal theme payload %v: %d", body, code)
		}
	}
	for _, body := range []map[string]any{{}, {"allowed": nil}, {"allowed": "false"}} {
		if code := admin.do("POST", path, body, nil); code != 400 {
			t.Fatalf("invalid availability payload %v: %d", body, code)
		}
	}
	checkPersonalTheme(t, user, "GET", front.ID)
	a.cfg.ThemePublicKeys = ""
	var catalog struct{ Items []themeInfo }
	if user.do("GET", themeCatalogPath, nil, &catalog) != 200 || catalog.Items == nil || len(catalog.Items) != 0 ||
		user.do("GET", themeCatalogPath+"/"+front.ID, nil, nil) != 404 ||
		user.do("POST", personalThemePath, map[string]string{"themeId": front.ID}, nil) != 400 {
		t.Fatal("untrusted theme still listed, served or selectable")
	}
	checkPersonalTheme(t, user, "GET", "")
}

func TestReactThemePreferenceLifecycle(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	assertThemePreferenceContract(t, a)
}

func assertThemePreferenceContract(t *testing.T, a *App) {
	t.Helper()
	previous := a.cfg.ThemePublicKeys
	t.Cleanup(func() { a.cfg.ThemePublicKeys = previous })
	admin := backupLoggedInAdmin(t, a)
	alice := themeTestUser(t, admin, "theme-alice")
	bob := themeTestUser(t, admin, "theme-bob")
	var users struct{ Items []AdminUser }
	if status := admin.do("GET", "/api/admin/users", nil, &users); status != http.StatusOK ||
		!slices.ContainsFunc(users.Items, func(u AdminUser) bool { return u.Email == "theme-alice@example.test" && u.MailboxCount == 0 }) {
		t.Fatalf("list newly created users without mailboxes: status %d", status)
	}
	signer := themeTestSigner(t, a)
	var module []byte
	raw := signedThemeVersion(t, signer, "front", "1.0.0", func(files map[string][]byte) { module = files["theme.mjs"] })
	first := uploadThemeFixture(t, admin, raw)
	secondRaw := signedThemeVersion(t, signer, "front", "2.0.0", nil)
	second := uploadThemeFixture(t, admin, secondRaw)
	modulePath := themeCatalogPath + "/" + first.ID
	remove := func(id string) {
		t.Helper()
		if code := admin.do("DELETE", themeAdminPath+"/"+id, nil, nil); code != 200 {
			t.Fatalf("uninstall %s: %d", id, code)
		}
	}
	checkThemeCatalog(t, admin, alice)
	checkPersonalTheme(t, alice, "GET", "")
	for _, id := range []string{"classic", "workbench", "minimal", "ink"} {
		checkPersonalTheme(t, bob, "POST", id)
		checkPersonalTheme(t, bob, "GET", id)
	}
	checkPersonalTheme(t, alice, "GET", "")
	setThemeAvailability(t, admin, first.ID, true)
	checkThemeCatalog(t, admin, alice, first)
	checkPersonalTheme(t, alice, "POST", first.ID)
	checkPersonalTheme(t, alice, "GET", first.ID)
	checkPersonalTheme(t, bob, "GET", "ink")
	checkPersonalTheme(t, admin, "GET", "")
	var site uiLayoutSettings
	if alice.do("GET", "/api/public/settings", nil, &site) != 200 || site.FrontLayoutID != "classic" {
		t.Fatalf("personal selection changed public site layout: %+v", site)
	}
	req, err := http.NewRequest("GET", alice.server.URL+modulePath, nil)
	if err != nil {
		t.Fatal(err)
	}
	req.AddCookie(alice.cookie)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(res.Body)
	res.Body.Close()
	if err != nil || res.StatusCode != 200 || !bytes.Equal(got, module) || !strings.Contains(res.Header.Get("Content-Type"), "javascript") {
		t.Fatalf("personal module: status=%d type=%q matches=%t err=%v", res.StatusCode, res.Header.Get("Content-Type"), bytes.Equal(got, module), err)
	}
	checkPersonalTheme(t, alice, "POST", "")
	checkPersonalTheme(t, alice, "GET", "")
	checkPersonalTheme(t, alice, "POST", first.ID)
	setThemeAvailability(t, admin, second.ID, true)
	checkThemeCatalog(t, admin, bob, first, second)
	setThemeAvailability(t, admin, first.ID, false)
	checkThemeCatalog(t, admin, alice, second)
	checkPersonalTheme(t, alice, "GET", "")
	if alice.do("GET", modulePath, nil, nil) != 404 || alice.do("POST", personalThemePath, map[string]string{"themeId": first.ID}, nil) != 400 {
		t.Fatal("revoked version remains available")
	}
	setThemeAvailability(t, admin, first.ID, true)
	checkPersonalTheme(t, alice, "GET", "")
	remove(first.ID)
	checkThemeCatalog(t, admin, alice, second)
	checkPersonalTheme(t, alice, "POST", second.ID)
	remove(second.ID)
	checkPersonalTheme(t, alice, "GET", "")
	checkPersonalTheme(t, bob, "GET", "ink")
	checkThemeCatalog(t, admin, alice)
	if alice.do("GET", themeCatalogPath+"/"+second.ID, nil, nil) != 404 {
		t.Fatal("uninstalled module remains available")
	}
	// A filtered listing alone cannot prove deletion of the availability grant.
	if again := uploadThemeFixture(t, admin, secondRaw); again.ID != second.ID {
		t.Fatal("reinstall changed immutable theme ID")
	}
	checkThemeCatalog(t, admin, alice)
	setThemeAvailability(t, admin, second.ID, true)
	checkPersonalTheme(t, alice, "GET", "")
	remove(second.ID)
}
