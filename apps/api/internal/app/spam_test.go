package app

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSpamScoreParsing(t *testing.T) {
	for _, v := range []string{
		"X-Spam: Yes\r\nX-Spam-Status: Yes, score=18.00",
		"X-LanQin-Spam-Status: Yes, score=NaN",
		"X-LanQin-Spam-Status: No, score=0.00\r\nX-LanQin-Spam-Status: Yes, score=18.00",
		"X-LanQin-Spam-Status: Yes, score=6.00\r\nX-Padding: " + strings.Repeat("a", 130<<10),
		"Subject: sample\r\n\r\nX-LanQin-Spam-Status: Yes, score=8.00",
	} {
		if readSpamScore(strings.NewReader(v+"\r\n\r\n"), true) != nil {
			t.Fatal("accepted invalid or unrelated spam header")
		}
	}
	for _, folder := range []string{"Spam", "Junk", "Junk Email", "[Gmail]/Spam", "垃圾邮件"} {
		if !isJunkFolder(folder) {
			t.Errorf("missed %s", folder)
		}
	}
}

func TestSpamDeliveryAndRestore(t *testing.T) {
	a := newTelegramTestApp(t)
	ctx := t.Context()
	a.cfg.MaildirRoot = t.TempDir()
	a.cfg.LocalSpamHeaders = true
	a.cfg.SMTPHost = "smtp.example.test" // Queues enabled, delivery workers stopped.
	user, mb := defaultAdminUserAndMailbox(t, a)
	clearMailboxMessagesForTest(t, a, mb.ID)
	_, client := loginTelegramTestAdmin(t, a)
	now := a.now().UTC().Format(time.RFC3339Nano)
	target := "archive@example.test"
	if err := a.saveForwardAddressState(ctx, user.ID, forwardAddressState{ID: forwardAddressID(target), Email: target, VerifiedAt: now, CreatedAt: now, UpdatedAt: now}); err != nil {
		t.Fatal(err)
	}
	if _, err := a.db.Exec(`INSERT INTO telegram_notification_settings(user_id,bot_token_ciphertext,chat_id,enabled,created_at,updated_at) VALUES(?,?,?,1,?,?)`, user.ID, "synthetic", "fixture", now, now); err != nil {
		t.Fatal(err)
	}
	for i, actions := range []string{
		`[{"type":"telegram"},{"type":"forward","value":"archive@example.test"}]`,
		`[{"type":"move","value":"Spam"}]`,
	} {
		conditions := `[{"field":"all","operator":"equals","value":"true"}]`
		if i == 1 {
			conditions = `[{"field":"subject","operator":"equals","value":"rule-spam"}]`
		}
		created := a.now().UTC().Add(time.Duration(i) * time.Second).Format(time.RFC3339Nano)
		if _, err := a.db.Exec(`INSERT INTO mail_rules(id,user_id,mailbox_id,name,conditions_json,actions_json,action,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`, newID("rule"), user.ID, mb.ID, "fixture", conditions, actions, "", created, now); err != nil {
			t.Fatal(err)
		}
	}
	local, domain, _ := strings.Cut(mb.Address, "@")
	base := filepath.Join(a.cfg.MaildirRoot, domain, local, "Maildir")
	write := func(dir, key, headers string) {
		t.Helper()
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
		raw := "From: sender@example.test\r\nTo: " + mb.Address + "\r\nSubject: " + key + "\r\nMessage-ID: <" + key + "@example.test>\r\n" + headers + "\r\n\r\nSynthetic body"
		if err := os.WriteFile(filepath.Join(dir, key), []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
	}
	// Simulate the files produced by LMTP; no SMTP or Sieve process is used here.
	write(filepath.Join(base, ".Spam", "new"), "flagged", "X-LanQin-Spam-Status: Yes, score=17.25")
	write(filepath.Join(base, "new"), "rule-spam", "X-LanQin-Spam-Status: No, score=0.25")
	write(filepath.Join(base, "new"), "ordinary", "X-Spam: Yes\r\nX-LanQin-Spam-Status: No, score=4.50")
	if _, err := a.syncMaildirOnce(ctx); err != nil {
		t.Fatal(err)
	}
	get := func(key string) MailMessage {
		t.Helper()
		var id string
		if err := a.db.QueryRow("SELECT id FROM messages WHERE mailbox_id=? AND subject=?", mb.ID, key).Scan(&id); err != nil {
			t.Fatal(err)
		}
		var message MailMessage
		if code := client.do("GET", "/api/mail/messages/"+id+"?markRead=0", nil, &message); code != 200 {
			t.Fatalf("detail %d", code)
		}
		return message
	}
	flagged := get("flagged")
	if s, err := a.spamInventory(ctx); err != nil || s.Inbox != 1 || s.Spam != 2 {
		t.Fatalf("unexpected inventory before restore: %+v %v", s, err)
	}
	if !flagged.SpamFolder || flagged.Folder != "Spam" || flagged.IsRead || flagged.SpamScore == nil || *flagged.SpamScore != 17.25 {
		t.Fatal("missing spam metadata")
	}
	if get("rule-spam").Folder != "Spam" {
		t.Fatal("spam rule did not move message")
	}
	var audit MailMessage
	if code := client.do("GET", "/api/admin/messages/"+flagged.ID, nil, &audit); code != 200 || !audit.SpamFolder || audit.SpamScore == nil || *audit.SpamScore != 17.25 {
		t.Fatal("admin and mailbox views disagree")
	}
	clean := get("ordinary")
	if clean.Folder != "Inbox" || clean.SpamScore == nil || *clean.SpamScore != 4.5 {
		t.Fatal("invalid ordinary delivery")
	}
	a.applyInboundControls(ctx, flagged.ID, mb.ID, flagged.From, flagged.Subject)
	// A naming collision must fail without overwriting an unrelated message.
	collision := filepath.Join(base, "new", "flagged")
	if err := os.WriteFile(collision, []byte("original"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := a.moveMessageMaildir(ctx, flagged.ID, clean.FolderID); err == nil {
		t.Fatal("overwrote an existing Inbox message")
	}
	if b, err := os.ReadFile(collision); err != nil || string(b) != "original" {
		t.Fatal("lost original Inbox file")
	}
	if err := os.Remove(collision); err != nil {
		t.Fatal(err)
	}
	if code := client.do("POST", "/api/mail/messages/"+flagged.ID+"/move", map[string]string{"folder": "Inbox"}, nil); code != 200 {
		t.Fatalf("restore %d", code)
	}
	a.maildirDirs = nil
	if _, err := a.syncMaildirOnce(ctx); err != nil {
		t.Fatal(err)
	}
	restored := get("flagged")
	if s, err := a.spamInventory(ctx); err != nil || s.Inbox != 2 || s.Spam != 1 {
		t.Fatalf("unexpected inventory after restore: %+v %v", s, err)
	}
	if restored.ID != flagged.ID || restored.SpamFolder || restored.Folder != "Inbox" || restored.SpamScore != nil {
		t.Fatal("restored mail was quarantined again")
	}
	if _, err := os.Stat(filepath.Join(base, "new", "flagged")); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{"SELECT message_id FROM telegram_notification_outbox", "SELECT message_id FROM send_queue WHERE source LIKE 'rule_forward:%'"} {
		var n int
		if err := a.db.QueryRow("SELECT COUNT(*) FROM (" + q + ") AS queued").Scan(&n); err != nil || n != 1 {
			t.Fatalf("wrong delivery count for %s: %d %v", q, n, err)
		}
		var id string
		if err := a.db.QueryRow(q).Scan(&id); err != nil || (id != clean.ID && id != clean.MessageID) {
			t.Fatal("spam triggered external delivery")
		}
	}
	a.cfg.LocalSpamHeaders = false
	if get("ordinary").SpamScore != nil {
		t.Fatal("disabled local metadata leaked")
	}
}

func TestSpamCatchAllRemainsAdminOnly(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	a.cfg.MaildirRoot = t.TempDir()
	a.cfg.CatchAllEnabled = true
	a.cfg.LocalSpamHeaders = true
	_, mb := defaultAdminUserAndMailbox(t, a)
	_, domain, _ := strings.Cut(mb.Address, "@")
	dir := filepath.Join(a.cfg.MaildirRoot, domain, "__unregistered__", "Maildir", ".Spam", "new")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	raw := "From: sender@example.test\r\nTo: missing@" + domain + "\r\nSubject: fixture-spam\r\nMessage-Id: <catchspam@example.test>\r\nX-LanQin-Spam-Status: Yes, score=9.75\r\n\r\nsample"
	if err := os.WriteFile(filepath.Join(dir, "fixture"), []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := a.syncMaildirOnce(t.Context()); err != nil {
		t.Fatal(err)
	}
	var id string
	if err := a.db.QueryRow("SELECT id FROM messages WHERE mailbox_id IS NULL AND subject='fixture-spam'").Scan(&id); err != nil {
		t.Fatal(err)
	}
	_, client := loginTelegramTestAdmin(t, a)
	var detail MailMessage
	if code := client.do("GET", "/api/admin/messages/"+id, nil, &detail); code != 200 || !detail.SpamFolder || detail.SpamScore == nil || *detail.SpamScore != 9.75 {
		t.Fatal("missing catch-all spam")
	}
	if code := client.do("GET", "/api/mail/messages/"+id, nil, nil); code != 404 {
		t.Fatal("unregistered mail exposed in ordinary mailbox")
	}
}
