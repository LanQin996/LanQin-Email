package app

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Opt-in release check, never use a real mailbox database. CI first checks
// the local artifact, then the same package through the real GitHub installer.
func TestReleaseThemeInstall(t *testing.T) {
	dir := os.Getenv("LANQIN_TEST_THEME_ASSETS")
	if dir == "" {
		t.Skip("release theme assets not provided")
	}
	tag := os.Getenv("LANQIN_TEST_THEME_TAG")
	if !themeTagPattern.MatchString(tag) {
		t.Fatal("invalid test release tag")
	}
	name := "LanQin-Theme-Ink-" + tag
	read := func(ext string) []byte {
		t.Helper()
		b, err := os.ReadFile(filepath.Join(dir, name+ext))
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	a := newTestApp(t)
	stopTestWorkers(a)
	a.cfg.ThemePublicKeys = strings.TrimSpace(string(read(".pub")))
	raw := read(".zip")
	expected, _, err := verifyThemeZip(raw, a.themeKeys())
	if err != nil || expected.ThemeID != "ink" {
		t.Fatalf("invalid release example: %v", err)
	}
	admin := backupLoggedInAdmin(t, a)
	const path = "/api/admin/react-themes"
	var result themeInfo
	if repo := os.Getenv("LANQIN_TEST_THEME_REPO"); repo != "" {
		// Exercise the default catalog key, independent of the one-time Ink
		// publisher key. Do not publish images if the live catalog fails verification.
		if repo == marketRepository {
			var synced struct{ Sequence int64 }
			if status := admin.do("POST", "/api/admin/theme-market/sync", struct{}{}, &synced); status != 200 || synced.Sequence < 1798461019 {
				t.Fatalf("official catalog sync failed: status=%d sequence=%d", status, synced.Sequence)
			}
			t.Logf("verified official catalog sequence %d", synced.Sequence)
		}
		query := themeReleaseRequest{Repo: repo, Tag: tag}
		var catalog struct {
			Tag   string              `json:"tag"`
			Items []themeReleaseAsset `json:"items"`
		}
		if status := admin.do(http.MethodPost, path+"/releases", query, &catalog); status != 200 || catalog.Tag != tag {
			t.Fatalf("GitHub release lookup failed: status %d", status)
		}
		for _, item := range catalog.Items {
			if strings.HasPrefix(item.Name, "LanQin-React-Theme-Starter-") {
				t.Fatal("starter was offered as a runtime theme")
			}
			if item.Name == name+".zip" {
				query.Asset = item.ID
			}
		}
		if query.Asset == 0 {
			t.Fatal("signed theme missing from release")
		}
		if status := admin.do(http.MethodPost, path+"/github", query, &result); status != 200 {
			t.Fatalf("GitHub installation failed: status %d", status)
		}
	} else {
		result = uploadThemeFixture(t, admin, raw)
	}
	if expected.ID != result.ID {
		t.Fatal("installed content differs from release example")
	}
	guest := &testClient{server: admin.server, t: t}
	module := "/api/public/react-themes/" + result.ID
	if guest.do(http.MethodGet, module, nil, nil) != 404 {
		t.Fatal("installation should not automatically activate a theme")
	}
	if admin.do(http.MethodPost, "/api/admin/settings/layouts", uiLayoutSettings{result.ID, result.ID}, nil) != 200 ||
		guest.do(http.MethodGet, module, nil, nil) != 200 ||
		admin.do(http.MethodGet, "/api/me/react-themes/"+result.ID, nil, nil) != 200 {
		t.Fatal("could not activate and serve both surfaces of the signed theme")
	}
}
