package app

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"strings"
	"testing"
)

func TestMarketVersionSelection(t *testing.T) {
	old := marketPackage{info: themeInfo{themeManifest: themeManifest{ThemeID: "book", Version: "1.2.9"}, ID: "old", Official: true}}
	next := old
	next.info.ID = "next"
	next.info.Version = "1.2.10"
	for _, pkgs := range [][]marketPackage{{old, next}, {next, old}} {
		for _, test := range []struct {
			installed                 map[string]bool
			wantInstalled, wantUpdate bool
		}{
			{nil, false, false},
			{map[string]bool{"other": true}, false, false},
			{map[string]bool{"old": true}, false, true},
			{map[string]bool{"old": true, "next": true}, true, false},
		} {
			got := currentMarket(pkgs, test.installed)
			if len(got) != 1 || got[0].ID != "next" || got[0].Installed != test.wantInstalled || got[0].UpdateAvailable != test.wantUpdate {
				t.Fatalf("unexpected catalog: %+v", got)
			}
		}
	}
	current := currentMarket([]marketPackage{next}, nil)
	var assets []themeReleaseAsset
	for _, s := range []string{"book-1.2.9", "book-1.2.10", "book-2.0.0-beta", "book-02.0.0", "book-2.0", "book-2.0.0.1", "book-2.0.0/extra", "other-2.0.0", "book-99999999999999999999.0.0"} {
		assets = append(assets, themeReleaseAsset{Name: marketAssetPrefix + s + ".zip", Size: 4096})
	}
	if _, available := marketUpdates(current, nil); available {
		t.Fatal("release without market assets incorrectly reported as current")
	}
	if got, available := marketUpdates(current, assets); !available || len(got) != 0 {
		t.Fatalf("unexpected updates: %+v", got)
	}
	for _, v := range []string{"1.3.0", "1.11.0", "1.9.5"} {
		assets = append(assets, themeReleaseAsset{Name: marketAssetPrefix + "book-" + v + ".zip", Size: 4096})
	}
	got, available := marketUpdates(current, assets)
	if !available || len(got) != 1 || got[0].ThemeID != "book" || got[0].Version != "1.11.0" {
		t.Fatalf("incorrect update: %+v", got)
	}
}

func TestPinnedMarketPackages(t *testing.T) {
	packages, err := officialPackages()
	if err != nil {
		t.Fatal(err)
	}
	if len(currentMarket(packages, nil)) < 2 {
		t.Fatal("missing official themes")
	}
	for _, pkg := range packages {
		info, mod, err := decodeStoredTheme(pkg.encoded, pkg.info.ID, nil)
		if err != nil || !info.Official || !bytes.Equal(mod, pkg.module) {
			t.Fatal("pinned package unavailable")
		}
		if _, _, err := decodeStoredTheme(pkg.encoded+"AAAA", pkg.info.ID, nil); err == nil {
			t.Fatal("altered package accepted")
		}
		raw, err := base64.StdEncoding.DecodeString(pkg.encoded)
		if err != nil {
			t.Fatal(err)
		}
		if _, _, err := verifyThemeZip(raw, nil); err == nil {
			t.Fatal("market keys leaked into arbitrary uploads")
		}
		z, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
		if err != nil || len(z.File) != 3 || !strings.Contains(string(mod), "export default function") {
			t.Fatal("incorrect module archive")
		}
	}
}
