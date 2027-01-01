package app

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

const sampleSenderSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#008558" d="M0 0H24V24H0Z"/></svg>`

func TestSenderIconConversion(t *testing.T) {
	pic, _ := base64.StdEncoding.DecodeString(imageTestPNG)
	ico := make([]byte, 22)
	ico[2], ico[4], ico[6], ico[7], ico[10], ico[14], ico[18] = 1, 1, 1, 1, 1, byte(len(pic)), 22
	binary.LittleEndian.PutUint16(ico[12:], 32)
	var jpg bytes.Buffer
	if err := jpeg.Encode(&jpg, image.NewGray(image.Rect(0, 0, 32, 32)), nil); err != nil {
		t.Fatal(err)
	}
	webp, _ := base64.StdEncoding.DecodeString("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA")
	for name, data := range map[string][]byte{"png": pic, "ico": append(ico, pic...), "svg": []byte(sampleSenderSVG), "jpeg": jpg.Bytes(), "webp": webp} {
		out, err := normalizeSenderIcon(data)
		cfg, decodeErr := png.DecodeConfig(bytes.NewReader(out))
		if err != nil || decodeErr != nil || cfg.Width != 64 || cfg.Height != 64 {
			t.Errorf("%s: %v %v", name, err, decodeErr)
		}
	}
	for _, bad := range []string{"", "<html></html>", `<svg onload="x"><rect width="8" height="8"/></svg>`, `<svg><script/></svg>`, `<svg><image href="https://example.com/"/></svg>`, `<svg viewBox="0 0 60000 60000"><circle r="100"/></svg>`, strings.Repeat("x", maxFaviconSize+1)} {
		if _, err := normalizeSenderIcon([]byte(bad)); err == nil {
			t.Fatal("accepted unsafe image")
		}
	}
}

func TestSenderIconFetchPolicy(t *testing.T) {
	for _, domain := range []string{"gmail.com", "qq.com", "localhost", "co.uk", "example.local", "example.com:9090", "127.0.0.1", "example.com/x", "user@example.org", "[::1]", "example.com.attacker.invalid"} {
		if autoIconDomain(domain) {
			t.Errorf("allowed %s", domain)
		}
	}
	for _, location := range []string{"https://127.0.0.1/favicon.ico", "https://other.com/favicon.png", "http://example.org/favicon.ico", "https://example.org/favicon.ico?track=1", "https://example.org/private"} {
		calls := 0
		tr := imageRoundTrip(func(r *http.Request) (*http.Response, error) {
			calls++
			resp := imageResponse(nil)
			resp.StatusCode = 302
			resp.Header.Set("Location", location)
			return resp, nil
		})
		if fetchSenderIcon(t.Context(), tr, "example.org") != nil || calls != 1 {
			t.Fatal("followed prohibited redirect")
		}
	}
}

func TestSenderIconAccess(t *testing.T) {
	a := newTestApp(t)
	ts := httptest.NewServer(a.Router())
	defer ts.Close()
	const path = "/api/admin/settings/sender-icons"
	guest := &testClient{t: t, server: ts}
	admin := &testClient{t: t, server: ts}
	if admin.do("POST", "/api/auth/login", map[string]any{"email": a.cfg.AdminEmail, "password": a.cfg.AdminPassword}, nil) != 200 {
		t.Fatal("login")
	}
	editor := themeTestUser(t, admin, "avatar-editor", PermissionSettingsView, PermissionSettingsUpdate)
	for _, method := range []string{"GET", "POST"} {
		if guest.do(method, path, nil, nil) != 401 || editor.do(method, path, nil, nil) != 403 {
			t.Fatal("avatar management not restricted")
		}
	}
	var cfg senderIconSettings
	if admin.do("GET", path, nil, &cfg) != 200 || cfg.Policy.Auto || cfg.Policy.Days != 30 || cfg.Policy.RetryHours != 24 || !cfg.Policy.Enabled || !cfg.Policy.Builtin || !cfg.Policy.Colors {
		t.Fatal("bad defaults")
	}
	req := senderIconChange{Action: "save", Domain: "example.org", Name: "Example", Image: []byte(sampleSenderSVG)}
	if admin.do("POST", path, req, &cfg) != 200 || len(cfg.Custom["example.org"].PNG) == 0 {
		t.Fatal("upload")
	}
	if admin.do("POST", path, req, nil) != 409 {
		t.Fatal("stale write")
	}
	req.Revision = cfg.Revision
	req.Image = []byte("<svg><script/></svg>")
	if admin.do("POST", path, req, nil) != 415 {
		t.Fatal("active content")
	}
	req.Image = nil
	req.Name = "Edited"
	if admin.do("POST", path, req, &cfg) != 200 || cfg.Custom["example.org"].Name != "Edited" {
		t.Fatal("edit")
	}
	var public map[string]any
	if guest.do("GET", "/api/public/settings", nil, &public) != 200 {
		t.Fatal("public settings")
	}
	raw, _ := json.Marshal(public)
	if bytes.Contains(raw, []byte("example.org")) {
		t.Fatal("leaked domain")
	}
	if admin.do("POST", path, senderIconChange{Action: "delete", Domain: req.Domain, Revision: cfg.Revision}, nil) != 200 {
		t.Fatal("delete")
	}
	cfg, _ = a.readSenderIcons(t.Context())
	if len(cfg.Custom) > 0 {
		t.Fatal("delete did not persist")
	}
}

func assertSenderIconContract(t *testing.T, a *App) {
	t.Helper()
	ctx := t.Context()
	cfg, err := a.readSenderIcons(ctx)
	if err != nil {
		t.Fatal(err)
	}
	original := cfg.Policy
	cfg.Policy.Auto = true
	if err = a.saveSenderIcons(ctx, &cfg); err != nil {
		t.Fatal(err)
	}
	loaded, err := a.readSenderIcons(ctx)
	if err != nil || !loaded.Policy.Auto || loaded.Revision != cfg.Revision {
		t.Fatal("settings roundtrip")
	}
	loaded.Policy = original
	if err = a.saveSenderIcons(ctx, &loaded); err != nil {
		t.Fatal(err)
	}
	if err = a.saveSenderIcons(ctx, &cfg); err != errIconConflict {
		t.Fatal("stale settings overwritten")
	}
}

func TestSenderIconCache(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	assertSenderIconContract(t, a)
	ctx := t.Context()
	const domain = "example.org"
	from := "sample@" + domain
	raw, dns := signedBrandFixture(t, domain, from)
	key := verifySenderBrandWithLookup(ctx, raw, from, dns)
	if len(verifiedBrandPrefix+key) > 32 || key == "" || verifiedSenderBrand("other@example.com", verifiedBrandPrefix+key) != "" {
		t.Fatal("unbound key")
	}
	msg := MailMessage{From: from}
	msg.setVerifiedSender(verifiedSenderBrand(from, verifiedBrandPrefix+key))
	a.decorateSender(ctx, &msg)
	if len(a.senderIcons.queue) > 0 {
		t.Fatal("queued while disabled")
	}
	cfg, _ := a.readSenderIcons(ctx)
	cfg.Policy.Auto = true
	if err := a.saveSenderIcons(ctx, &cfg); err != nil {
		t.Fatal(err)
	}
	var calls int
	a.senderIcons.transport = imageRoundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.String() != "https://example.org/favicon.ico" || r.Header.Get("Cookie") != "" || r.Header.Get("Authorization") != "" || r.Referer() != "" {
			t.Fatal("unsafe request")
		}
		return imageResponse([]byte(sampleSenderSVG)), nil
	})
	junk := msg
	junk.Folder = "Spam"
	a.decorateSender(ctx, &junk)
	junk.Folder, junk.SpamFolder = "External", true
	a.decorateSender(ctx, &junk)
	if len(a.senderIcons.queue) != 0 {
		t.Fatal("spam queued a remote sender icon request")
	}
	a.decorateSender(ctx, &msg)
	a.decorateSender(ctx, &msg)
	if len(a.senderIcons.queue) != 1 {
		t.Fatal("not deduplicated")
	}
	a.runSenderIconJob(ctx, <-a.senderIcons.queue)
	a.decorateSender(ctx, &msg)
	if !msg.SenderIconRemote || len(msg.SenderIcon) == 0 || calls != 1 {
		t.Fatal("cache miss")
	}
	var restarted senderIconService
	restarted.init(a.cfg.DataDir)
	if !bytes.Equal(restarted.icon(domain, cfg, a.now()), msg.SenderIcon) {
		t.Fatal("disk cache unavailable")
	}
	unsigned := MailMessage{From: from, Authentication: MailAuthentication{DKIM: "pass"}}
	a.decorateSender(ctx, &unsigned)
	if unsigned.SenderIcon != nil {
		t.Fatal("unauthenticated icon")
	}
	cfg.Custom[domain] = customSenderIcon{Name: "Sample", PNG: msg.SenderIcon}
	if err := a.saveSenderIcons(ctx, &cfg); err != nil {
		t.Fatal(err)
	}
	a.decorateSender(ctx, &msg)
	if msg.SenderIconRemote || msg.SenderIcon == nil {
		t.Fatal("custom icon precedence")
	}
	builtin := MailMessage{From: "sample@github.com"}
	builtin.setVerifiedSender("github")
	cfg.Custom["github.com"] = cfg.Custom[domain]
	if err := a.saveSenderIcons(ctx, &cfg); err != nil {
		t.Fatal(err)
	}
	a.decorateSender(ctx, &builtin)
	if builtin.SenderBrand != "" || builtin.SenderIcon == nil || builtin.SenderIconRemote {
		t.Fatal("custom icon did not override built-in icon")
	}
	delete(cfg.Custom, "github.com")
	if err := a.saveSenderIcons(ctx, &cfg); err != nil {
		t.Fatal(err)
	}
	a.decorateSender(ctx, &builtin)
	if builtin.SenderBrand != "github" || builtin.SenderIcon != nil {
		t.Fatal("deleting a custom icon did not restore the built-in")
	}
	if err := a.senderIcons.clear(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(a.senderIcons.path); !os.IsNotExist(err) {
		t.Fatal("disk cache retained")
	}
	a.decorateSender(ctx, &msg)
	if msg.SenderIcon == nil {
		t.Fatal("clear removed custom icon")
	}
	now := a.now()
	restarted.cache[domain] = senderCacheEntry{Checked: now}
	restarted.icon(domain, cfg, now.Add(23*time.Hour))
	if len(restarted.queue) != 0 {
		t.Fatal("negative cache missed")
	}
	restarted.icon(domain, cfg, now.Add(25*time.Hour))
	if len(restarted.queue) != 1 {
		t.Fatal("retry not scheduled")
	}
	stale := <-restarted.queue
	restarted.cancelPending()
	if restarted.epoch == stale.epoch {
		t.Fatal("old job still valid")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if fetchSenderIcon(cancelled, a.senderIcons.transport, domain) != nil || calls != 1 {
		t.Fatal("fetch after cancellation")
	}
}
