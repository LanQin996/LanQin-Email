package app

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"
)

const announcementAdminPath = "/api/admin/announcements"

func announcementExec(t *testing.T, a *App, query string, args ...any) {
	t.Helper()
	if _, err := a.db.Exec(query, args...); err != nil {
		t.Fatal(err)
	}
}

func announcementAdminView(t *testing.T, admin *testClient, users, mailboxes int) adminAnnouncementBoard {
	t.Helper()
	var raw json.RawMessage
	var view adminAnnouncementBoard
	if admin.do("GET", announcementAdminPath, nil, &raw) != 200 || json.Unmarshal(raw, &view) != nil ||
		bytes.Contains(raw, []byte("@")) || view.Audience.Users != users || view.Audience.Mailboxes != mailboxes || view.Audience.Revision == "" {
		t.Fatalf("expected %d enabled users, %d recipients, opaque revision and no addresses; got counts %d/%d", users, mailboxes, view.Audience.Users, view.Audience.Mailboxes)
	}
	return view
}

func TestAnnouncementsEmailQueue(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	owner, main := defaultAdminUserAndMailbox(t, a)
	// Four enabled accounts: the admin, a fallback recipient, a shared-only
	// reader and the reader's sharer (no private, active mailbox).
	member := themeTestUser(t, admin, "reader", PermissionSettingsView)
	exec := func(query string, args ...any) { t.Helper(); announcementExec(t, a, query, args...) }
	exec(`INSERT INTO users(id,email,display_name,role,password_hash,disabled,created_at,updated_at) VALUES
		('fallback','login@outside.test','Test','user','',0,'',''),
		('sharer','shared@example.test','Test','user','',0,'',''),
		('inactive','off@example.test','Test','user','',1,'','')`)
	exec(`INSERT INTO domains(id,name,status,dkim_selector,dkim_public_key,dkim_private_key,created_at,updated_at)
		VALUES('off','disabled.test','disabled','','','','','')`)
	add := func(user, domain, local, status, created string) {
		t.Helper()
		exec(`INSERT INTO mailboxes(id,user_id,domain_id,local_part,address,display_name,password_hash,status,created_at,updated_at)
			SELECT ?,?,id,?,? || '@' || name,'','',?,?,'' FROM domains WHERE id=?`, local, user, local, local, status, created, domain)
	}
	add(owner.ID, main.DomainID, "older", "active", "2000")
	add("fallback", main.DomainID, "first", "active", "2001")
	add("fallback", main.DomainID, "second", "active", "2002")
	add("sharer", main.DomainID, "shared", "active", "2001")
	add("sharer", main.DomainID, "disabled", "disabled", "2001")
	add("sharer", "off", "hidden", "active", "2001")
	add("inactive", main.DomainID, "off", "active", "2001")
	exec(`INSERT INTO mailbox_shares(id,mailbox_id,owner_user_id,shared_with_user_id,scope,created_at,updated_at)
		SELECT 'share','shared','sharer',id,'all','','' FROM users WHERE email='reader@example.test'`)
	exec(`INSERT INTO external_imap_accounts(id,user_id,mailbox_id,name,host,port,tls_mode,username,password_ciphertext,storage_mode,created_at,updated_at)
		VALUES('ext','fallback','first','test','example.test',993,'tls','login@outside.test','','remote','','')`)
	exec(`INSERT INTO aliases(id,domain_id,source,destination,created_at,updated_at) SELECT 'alias',?,?,address,'','' FROM mailboxes WHERE id='older'`, main.DomainID, main.Address)
	exec(`INSERT INTO domain_collections(domain_id,target_mailbox_id,updated_at) VALUES(?,'older','')`, main.DomainID)
	// An inbound-controls call would move the announcement to Spam.
	exec(`INSERT INTO blocked_senders(id,user_id,email,created_at,updated_at) VALUES('block',?,'system@lanqin.local','','')`, owner.ID)
	view := announcementAdminView(t, admin, 4, 2)
	change := announcementChange{Action: "publish", Title: "访问地址更新", Body: "<b>plain text</b>", Public: true, NotifyByEmail: true, AudienceRevision: view.Audience.Revision}
	post := func(c announcementChange, want int) {
		t.Helper()
		var updated adminAnnouncementBoard
		if code := admin.do("POST", announcementAdminPath, c, &updated); code != want {
			t.Fatalf("%s: got %d, want %d", c.Action, code, want)
		}
		if want == 200 {
			view = updated
		}
	}
	// Switching the preferred address leaves both counts unchanged.
	exec(`UPDATE users SET email=(SELECT address FROM mailboxes WHERE id='second') WHERE id='fallback'`)
	post(change, 409)
	view = announcementAdminView(t, admin, 4, 2)
	change.AudienceRevision = view.Audience.Revision
	if member.do("POST", announcementAdminPath, change, nil) != 403 {
		t.Fatal("member was able to request delivery")
	}
	// A failure on job two must roll back job one AND the initial board CAS.
	exec(`CREATE TRIGGER reject_job BEFORE INSERT ON local_delivery_jobs WHEN (SELECT COUNT(*) FROM local_delivery_jobs)>0
		BEGIN SELECT RAISE(ABORT,'synthetic queue failure'); END`)
	post(change, 500)
	var jobs int
	if err := a.db.QueryRow("SELECT COUNT(*) FROM local_delivery_jobs").Scan(&jobs); err != nil || jobs != 0 || announcementAdminView(t, admin, 4, 2).Revision != "" {
		t.Fatal("partial publication after failed insert")
	}
	exec("DROP TRIGGER reject_job")
	exec(`UPDATE users SET email='login@outside.test' WHERE id='fallback'`)
	change.AudienceRevision = announcementAdminView(t, admin, 4, 2).Audience.Revision
	post(change, 200)
	post(change, 409)
	if view.Audience.Mailboxes != 2 || len(view.Items) != 1 || view.Items[0].EmailCount != 2 {
		t.Fatal("wrong queue receipt")
	}
	for _, path := range []string{"/api/public/announcements", "/api/me/announcements"} {
		var raw json.RawMessage
		if member.do("GET", path, nil, &raw) != 200 || !bytes.Contains(raw, []byte(change.Title)) ||
			bytes.Contains(raw, []byte("emailCount")) || bytes.Contains(raw, []byte("audience")) || bytes.Contains(raw, []byte("revision")) {
			t.Fatalf("unexpected visibility for %s", path)
		}
	}
	change.ID, change.Revision = view.Items[0].ID, view.Revision
	post(change, 409)
	edit := announcementChange{Action: "publish", ID: change.ID, Revision: view.Revision, Title: "Edited", Body: "updated"}
	post(edit, 200)
	post(announcementChange{Action: "withdraw", ID: change.ID, Revision: view.Revision}, 200)
	change.Revision = view.Revision
	post(change, 409)
	if announcementAdminView(t, admin, 4, 2).Items[0].EmailCount != 2 {
		t.Fatal("lost queue receipt after editing and withdrawing")
	}
	if err := a.db.QueryRow("SELECT COUNT(*) FROM local_delivery_jobs").Scan(&jobs); err != nil || jobs != 2 {
		t.Fatal("duplicate or indirect delivery")
	}
	job := func(target string) string {
		t.Helper()
		var id string
		if err := a.db.QueryRow("SELECT id FROM local_delivery_jobs WHERE source_id=? AND target_mailbox_id=? AND status='queued'", change.ID, target).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	transferred := job("first")
	exec("UPDATE mailboxes SET user_id='sharer' WHERE id='first'")
	a.processLocalDelivery(t.Context(), transferred)
	var status, payload, messageID string
	if err := a.db.QueryRow("SELECT status,payload,message_id FROM local_delivery_jobs WHERE id=?", transferred).Scan(&status, &payload, &messageID); err != nil || status != "failed" || payload != "" || messageID != "" {
		t.Fatal("transferred mailbox received or retained a snapshot")
	}
	id := job(main.ID)
	// Force a Maildir failure after committing the message, then recover the
	// lease. The database copy and the successful retry must share one ID.
	a.cfg.MaildirRoot = t.TempDir() + "/blocked"
	if err := os.WriteFile(a.cfg.MaildirRoot, []byte("blocked"), 0600); err != nil {
		t.Fatal(err)
	}
	a.processLocalDelivery(t.Context(), id)
	var initialID string
	if err := a.db.QueryRow("SELECT message_id FROM local_delivery_jobs WHERE id=? AND status='queued'", id).Scan(&initialID); err != nil || initialID == "" {
		t.Fatal("missing durable message ID after Maildir failure")
	}
	exec("UPDATE local_delivery_jobs SET status='sending',lease_until='',lease_token='expired' WHERE id=?", id)
	a.cfg.MaildirRoot = t.TempDir()
	a.processLocalDelivery(t.Context(), id)
	a.processLocalDelivery(t.Context(), id)
	if err := a.db.QueryRow("SELECT status,payload,message_id FROM local_delivery_jobs WHERE id=?", id).Scan(&status, &payload, &messageID); err != nil || status != "delivered" || payload != "" || messageID != initialID {
		t.Fatal("delivery did not finish")
	}
	msg, err := a.storedMessageByID(t.Context(), messageID)
	if err != nil || msg.Subject != change.Title || msg.BodyText != change.Body || msg.BodyHTML != "" || msg.From != "system@lanqin.local" ||
		msg.MailboxID != main.ID || len(msg.To) != 1 || msg.To[0] != main.Address || len(msg.CC)+len(msg.BCC) != 0 || msg.IsRead {
		t.Fatal("incorrect announcement snapshot or recipients")
	}
	if name, err := a.folderNameByID(t.Context(), msg.FolderID); err != nil || name != "Inbox" {
		t.Fatal("inbound controls affected system delivery")
	}
	raw, err := os.ReadFile(msg.RawPath)
	if err != nil || !bytes.Contains(raw, []byte("Content-Type: text/plain")) || bytes.Contains(raw, []byte("text/html")) {
		t.Fatal("expected plain-text Maildir copy")
	}
	parsed, _, err := a.parseMaildirMessage(raw, "")
	if err != nil || parsed.Subject != change.Title || parsed.BodyText != change.Body || len(parsed.To) != 1 || parsed.To[0] != main.Address {
		t.Fatal("Maildir copy did not round-trip")
	}
	var count int
	if err := a.db.QueryRow("SELECT COUNT(*) FROM messages WHERE subject=?", change.Title).Scan(&count); err != nil || count != 1 {
		t.Fatal("duplicate delivery or snapshot leaked to new owner")
	}
}

func TestAnnouncementsEmailConsent(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	view := announcementAdminView(t, admin, 1, 1)
	c := announcementChange{Action: "publish", Title: "Test", Body: "body", NotifyByEmail: true}
	if admin.do("POST", announcementAdminPath, c, nil) != 409 {
		t.Fatal("accepted missing audience confirmation")
	}
	c.AudienceRevision = view.Audience.Revision
	for _, action := range []string{"draft", "delete", "withdraw"} {
		c.Action = action
		if admin.do("POST", announcementAdminPath, c, nil) != 409 {
			t.Fatalf("accepted notification for %s", action)
		}
	}
	announcementExec(t, a, "UPDATE mailboxes SET status='disabled'")
	c.Action = "publish"
	c.AudienceRevision = announcementAdminView(t, admin, 1, 0).Audience.Revision
	if admin.do("POST", announcementAdminPath, c, nil) != 409 {
		t.Fatal("accepted empty audience")
	}
	c.NotifyByEmail, c.AudienceRevision = false, ""
	if admin.do("POST", announcementAdminPath, c, &view) != 200 || view.Items[0].EmailCount != 0 {
		t.Fatal("in-app publication should not require a mailbox")
	}
}

func TestAnnouncementsTransferDuringDelivery(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	admin := backupLoggedInAdmin(t, a)
	announcementExec(t, a, `INSERT INTO users(id,email,display_name,role,password_hash,created_at,updated_at)
		VALUES('new-owner','new@example.test','Test','user','','','')`)
	var view adminAnnouncementBoard
	c := announcementChange{Action: "draft", Title: "Race check", Body: "Private"}
	if admin.do("POST", announcementAdminPath, c, &view) != 200 || view.Audience.Mailboxes != 1 || view.Audience.Users != 2 {
		t.Fatal("unexpected draft audience")
	}
	c.ID, c.Revision = view.Items[0].ID, view.Revision
	c.Action, c.NotifyByEmail, c.AudienceRevision = "publish", true, view.Audience.Revision
	if admin.do("POST", announcementAdminPath, c, nil) != 200 {
		t.Fatal("failed to publish draft")
	}
	var id string
	if err := a.db.QueryRow("SELECT id FROM local_delivery_jobs WHERE source_id=?", c.ID).Scan(&id); err != nil {
		t.Fatal(err)
	}
	// Deterministically model a change between the initial lookup and the
	// transaction's locked read; the synthetic change is itself rolled back.
	announcementExec(t, a, `CREATE TRIGGER simulate_transfer AFTER UPDATE OF quota_mb ON mailboxes
		BEGIN UPDATE mailboxes SET user_id='new-owner' WHERE id=NEW.id; END`)
	a.processLocalDelivery(t.Context(), id)
	var count int
	if err := a.db.QueryRow(`SELECT COUNT(*) FROM local_delivery_jobs WHERE id=? AND status='failed' AND payload=''
		AND last_error='announcement_recipient_changed' AND NOT EXISTS (SELECT 1 FROM messages WHERE subject=?)`, id, c.Title).Scan(&count); err != nil || count != 1 {
		t.Fatal("ownership was not checked under the mailbox lock")
	}
}
