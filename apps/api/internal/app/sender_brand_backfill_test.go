package app

import (
	"bytes"
	"context"
	"errors"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSenderBrandBackfillHistorical(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	a.cfg.MaildirRoot = t.TempDir()
	ctx := t.Context()
	_, mb := defaultAdminUserAndMailbox(t, a)
	var baseline int64
	if err := a.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM messages").Scan(&baseline); err != nil {
		t.Fatal(err)
	}
	folder, err := a.ensureFolder(ctx, mb.ID, "Inbox")
	if err != nil {
		t.Fatal(err)
	}
	raw, dns := signedBrandFixture(t, "github.com", "notice@github.com")
	otherRaw, _ := signedBrandFixture(t, "github.com", "notice@github.com")
	insert := func(name string, original, storedRaw []byte, exists bool) string {
		t.Helper()
		msg, _, err := a.parseMaildirMessage(original, mb.Address)
		if err != nil {
			t.Fatal(err)
		}
		msg.MailboxID, msg.FolderID = mb.ID, folder
		msg.RawPath = filepath.Join(a.cfg.MaildirRoot, name)
		msg.Authentication.DKIM = "pass" // historical value is not proof.
		msg.IsRead, msg.IsStarred = true, true
		if exists {
			if err := os.WriteFile(msg.RawPath, storedRaw, 0600); err != nil {
				t.Fatal(err)
			}
		}
		id, err := a.insertMessage(ctx, msg, nil)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	good := insert("good", raw, raw, true)
	forgedRaw := []byte("From: Sample <notice@github.com>\r\nSubject: Fixture\r\nMessage-ID: <test@example.test>\r\nAuthentication-Results: mx; dkim=pass\r\n\r\nExample message\r\n")
	forged := insert("forged", forgedRaw, forgedRaw, true)
	missing := insert("missing", raw, nil, false)
	tampered := insert("tampered", raw, bytes.Replace(raw, []byte("Example message"), []byte("Altered message"), 1), true)
	rotated := insert("rotated", otherRaw, otherRaw, true)
	rebuiltRaw, err := BuildMIME(MIMEMessage{From: "notice@github.com", FromName: "Sample", To: []string{mb.Address}, Subject: "Fixture", MessageID: "<test@example.test>", Text: "Example message"})
	if err != nil {
		t.Fatal(err)
	}
	rebuilt := insert("rebuilt", raw, rebuiltRaw, true)
	for _, id := range []string{good, forged, missing, tampered, rotated, rebuilt} {
		detail, err := a.messageByID(ctx, id, true)
		if err != nil || detail.SenderBrand != "" {
			t.Fatal("unverified historical row acquired brand", err)
		}
	}
	// Start from the actual superadmin endpoint. Ordinary users, including
	// delegated settings editors, must not see progress or control the job.
	ts := httptest.NewServer(a.Router())
	defer ts.Close()
	admin := &testClient{t: t, server: ts}
	guest := &testClient{t: t, server: ts}
	if admin.do("POST", "/api/auth/login", map[string]string{"email": a.cfg.AdminEmail, "password": a.cfg.AdminPassword}, nil) != 200 {
		t.Fatal("login")
	}
	editor := themeTestUser(t, admin, "brand-backfill-editor", PermissionSettingsView, PermissionSettingsUpdate)
	const path = "/api/admin/settings/sender-icons/backfill"
	for _, method := range []string{"GET", "POST"} {
		if guest.do(method, path, nil, nil) != 401 || editor.do(method, path, nil, nil) != 403 {
			t.Fatal("backfill authorization")
		}
	}
	var status senderBrandBackfillStatus
	if admin.do("POST", path, map[string]string{"action": "start"}, &status) != 200 || status.State != "queued" {
		t.Fatal("start", status)
	}
	if code := editor.do("GET", "/api/mail/messages/"+good, nil, nil); code != 403 && code != 404 {
		t.Fatalf("unauthorized detail status %d", code)
	}
	if len(a.senderBrandBackfillPriority) != 0 {
		t.Fatal("unauthorized read queued a message")
	}
	// Authorized detail request prioritizes its ID, not the whole mailbox.
	if admin.do("GET", "/api/mail/messages/"+good, nil, nil) != 200 {
		t.Fatal("mail detail")
	}
	calls := 0
	lookup := func(ctx context.Context, name string) ([]string, error) {
		calls++
		if calls == 1 {
			return nil, context.DeadlineExceeded
		}
		return dns(ctx, name)
	}
	step := func() {
		t.Helper()
		if err := a.senderBrandBackfillStep(ctx, lookup); err != nil {
			t.Fatal(err)
		}
	}
	step() // count snapshot
	step() // priority message, regardless of primary-key order
	retry, _, err := a.loadSenderBrandBackfill(ctx)
	if err != nil || retry.RetryID != good || retry.Scanned != 0 || calls != 1 {
		t.Fatalf("retry not checkpointed: %+v %v", retry, err)
	}
	step() // one later retry
	if calls != 2 {
		t.Fatalf("prioritized signature DNS calls: %d", calls)
	}
	if detail, err := a.messageByID(ctx, good, true); err != nil || detail.SenderBrand != "github" || detail.Authentication.DKIM != "pass" || !detail.IsRead || !detail.IsStarred || detail.FolderID != folder {
		t.Fatalf("bad priority result: %+v %v", detail, err)
	}
	if admin.do("POST", path, map[string]string{"action": "pause"}, &status) != 200 || status.State != "paused" {
		t.Fatal("pause", status)
	}
	state, encoded, err := a.loadSenderBrandBackfill(ctx)
	if err != nil || state.Scanned != 1 || state.Verified != 1 || state.Pending != 5+baseline || len(state.PriorityDone) != 1 {
		t.Fatalf("checkpoint %+v %v", state, err)
	}
	step()
	_, still, err := a.loadSenderBrandBackfill(ctx)
	if err != nil || encoded != still {
		t.Fatal("paused checkpoint advanced")
	}
	// Recreate the in-memory priority queue and resume from the durable
	// checkpoint; the previously prioritized message must not count twice.
	a.senderBrandBackfillPriority = make(chan string, senderBrandBackfillPriorityLimit)
	if admin.do("POST", path, map[string]string{"action": "start"}, &status) != 200 || status.State != "running" {
		t.Fatal("resume", status)
	}
	for i := 0; i < 10; i++ {
		step()
	}
	if admin.do("GET", path, nil, &status) != 200 || status.State != "done" || status.Pending != 0 || status.Scanned != 6+baseline || status.Verified != 1 || status.Skipped != 3+baseline || status.Failed != 2 {
		t.Fatalf("unexpected progress %+v", status)
	}
	if calls != 3 {
		t.Fatalf("bounded verify calls %d", calls)
	}
	for _, id := range []string{forged, missing, tampered, rotated, rebuilt} {
		detail, err := a.messageByID(ctx, id, true)
		if err != nil || detail.SenderBrand != "" || !detail.IsRead || !detail.IsStarred || detail.FolderID != folder {
			t.Fatalf("unexpected failed/skip result %+v %v", detail, err)
		}
	}
	if got, err := os.ReadFile(filepath.Join(a.cfg.MaildirRoot, "good")); err != nil || !bytes.Equal(got, raw) {
		t.Fatal("raw changed", err)
	}
	for _, endpoint := range []string{"/api/mail/messages?folder=Inbox", "/api/admin/messages"} {
		var out struct {
			Items []MailMessage `json:"items"`
		}
		if admin.do("GET", endpoint, nil, &out) != 200 {
			t.Fatal(endpoint)
		}
		found := false
		for _, row := range out.Items {
			if row.ID == good {
				found = row.SenderBrand == "github"
			}
		}
		if !found {
			t.Fatal("missing list brand", endpoint)
		}
	}
	// A manual rescan does not re-verify the established local proof.
	if admin.do("POST", path, map[string]string{"action": "start"}, &status) != 200 {
		t.Fatal("restart")
	}
	for i := 0; i < 10; i++ {
		step()
	}
	if calls != 4 {
		t.Fatalf("rescan verified already proven row or missed retry: %d", calls)
	}

	// Turning off the saved policy prevents outbound DNS and keeps the
	// stored proof; enabling it again includes mail added while disabled.
	cfg, err := a.readSenderIcons(ctx)
	if err != nil {
		t.Fatal(err)
	}
	cfg.Policy.Enabled = false
	if err = a.saveSenderIcons(ctx, &cfg); err != nil {
		t.Fatal(err)
	}
	later := insert("later", raw, raw, true)
	step()
	if calls != 4 {
		t.Fatal("disabled policy performed DNS")
	}
	if admin.do("GET", path, nil, &status) != 200 || status.State != "disabled" {
		t.Fatal("disabled status", status)
	}
	if admin.do("POST", path, map[string]string{"action": "start"}, nil) != 409 {
		t.Fatal("disabled policy allowed start")
	}
	cfg.Policy.Enabled = true
	if err = a.saveSenderIcons(ctx, &cfg); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 14; i++ {
		step()
	}
	if detail, err := a.messageByID(ctx, later, true); err != nil || detail.SenderBrand != "github" {
		t.Fatal("enable did not backfill new historical row", err)
	}
}

func TestSenderBrandBackfillSafeRaw(t *testing.T) {
	root := t.TempDir()
	outside := filepath.Join(t.TempDir(), "outside")
	if err := os.WriteFile(outside, []byte("redacted fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := readSenderBrandRaw(root, outside); !errors.Is(err, os.ErrInvalid) {
		t.Fatal("outside path accepted", err)
	}
	if err := os.Symlink(outside, filepath.Join(root, "link")); err == nil {
		if _, err := readSenderBrandRaw(root, filepath.Join(root, "link")); !errors.Is(err, os.ErrInvalid) {
			t.Fatal("symlink accepted", err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "large"), []byte(strings.Repeat("x", senderBrandRawLimit+1)), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := readSenderBrandRaw(root, filepath.Join(root, "large")); !errors.Is(err, os.ErrInvalid) {
		t.Fatal("large raw accepted", err)
	}
}
