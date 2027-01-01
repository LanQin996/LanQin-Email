package app

import (
	"bytes"
	"context"
	"database/sql"
	"net/http"
	netmail "net/mail"
	"strings"
	"testing"
	"time"
)

func TestDirectShareQueryMatchesThreadVisibility(t *testing.T) {
	if !strings.HasSuffix(readMessageCustom, " AND "+sqlSharePredicate("m")) {
		t.Fatal("individual and thread shared message visibility predicates differ")
	}
}

func TestMigrateMessageThreadsWithUnregisteredMail(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	ctx := context.Background()
	// Reproduce the pre-threading schema, including valid unregistered mail.
	if _, err := db.ExecContext(ctx, `CREATE TABLE messages (
		id TEXT PRIMARY KEY, mailbox_id TEXT, message_id TEXT NOT NULL, received_at TEXT NOT NULL
	)`); err != nil {
		t.Fatal(err)
	}
	for _, item := range []struct {
		id, messageID string
		mailboxID     any
	}{
		{"unregistered", "<Orphan@example.test>", nil},
		{"missing-message-id", "", nil},
		{"registered", "<Registered@example.test>", "mailbox-1"},
	} {
		if _, err := db.ExecContext(ctx, `INSERT INTO messages (id,mailbox_id,message_id,received_at) VALUES (?,?,?,?)`,
			item.id, item.mailboxID, item.messageID, "2026-09-19T00:00:00Z"); err != nil {
			t.Fatal(err)
		}
	}
	a := &App{db: db}
	for run := 0; run < 2; run++ {
		if err := a.migrateMessageThreads(ctx); err != nil {
			t.Fatalf("migration run %d: %v", run, err)
		}
		for id, want := range map[string]string{
			"unregistered":       "orphan@example.test",
			"missing-message-id": "missing-message-id",
			"registered":         "registered@example.test",
		} {
			var got string
			if err := db.QueryRowContext(ctx, `SELECT thread_id FROM messages WHERE id=?`, id).Scan(&got); err != nil {
				t.Fatal(err)
			}
			if got != want {
				t.Fatalf("%s: thread_id=%q, want %q", id, got, want)
			}
		}
		var count int
		if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM messages WHERE mailbox_id IS NULL`).Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != 2 {
			t.Fatalf("unregistered mail ownership changed: got %d NULL mailboxes", count)
		}
	}
}

func TestNormalizeMessageID(t *testing.T) {
	for _, tc := range []struct{ in, want string }{
		{" <ABC@example.test> ", "abc@example.test"},
		{"bad", ""},
		{"<bad\n@example.test>", ""},
	} {
		if got := normalizeMessageID(tc.in); got != tc.want {
			t.Errorf("normalizeMessageID(%q)=%q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestMessageIDList(t *testing.T) {
	got := messageIDList("<Root@example.test>  <Parent@example.test> <root@example.test>")
	if len(got) != 2 || got[0] != "root@example.test" || got[1] != "parent@example.test" {
		t.Fatalf("unexpected ids: %#v", got)
	}
}

func TestReplySnippetRecognition(t *testing.T) {
	const header = "---原始邮件---\n发件人：甲\n发送时间：2026/01/02 12:00\n收件人：乙\n主题：时间确认\n"
	const english = "From: sender@example.test\nSent: Friday\nSubject: sample\nTo: reader@example.test\n"
	for _, tc := range []struct{ name, text, html, want string }{
		{"qq and netease", "明天下午可以。\n\n" + header + "\n历史内容", "", "明天下午可以。"},
		{"outlook", "Sounds good.\n" + english + "\nHistory", "", "Sounds good."},
		{"gmail plain", "Yes.\nOn Monday at 3 pm Sender wrote:\n> History", "", "Yes."},
		{"html", "", "<p>新回复</p><div>---原始邮件---<br>发件人：甲<br>发送时间：2026/01/02 12:00<br>收件人：乙<br>主题：时间确认</div><p>历史内容</p>", "新回复"},
		{"html-only flattened", "新回复 ---原始邮件--- 发件人：甲", "<p>新回复</p><div>---原始邮件---<br>发件人：甲<br>发送时间：2026/01/02 12:00<br>收件人：乙<br>主题：时间确认</div><p>历史内容</p>", "新回复"},
		{"ordinary divider", "Keep\n---\nOther content", "", "Keep --- Other content"},
		{"incomplete header", "Reply\n---原始邮件---\n发件人：甲\nOther content", "", "Reply ---原始邮件--- 发件人：甲 Other content"},
		{"quote only", header + "历史", "", "---原始邮件--- 发件人：甲 发送时间：2026/01/02 12:00 收件人：乙 主题：时间确认 历史"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := snippetFrom(tc.text, tc.html); got != tc.want {
				t.Fatalf("got %q want %q", got, tc.want)
			}
		})
	}
	if got := shortenLegacyReplySnippet("新回复 ---原始邮件--- 发件人：甲 后续截断"); got != "新回复" {
		t.Fatalf("legacy snippet=%q", got)
	}
	if got := shortenLegacyReplySnippet("---原始邮件--- 发件人：甲"); got != "---原始邮件--- 发件人：甲" {
		t.Fatalf("quote-only legacy snippet=%q", got)
	}
}

func TestReplyMessageIDHeaderSafety(t *testing.T) {
	for _, tc := range []struct{ input, want string }{
		{"<CaseSensitive@example.test>", "<CaseSensitive@example.test>"},
		{" bare@example.test ", "<bare@example.test>"},
		{"<first@example.test> <other@example.test>", ""},
		{"bad@example.test\r\nBcc: hidden@example.test", ""},
		{"\r\n<bad@example.test>", ""},
		{strings.Repeat("x", 501) + "@example.test", ""},
	} {
		if got := safeReplyMessageID(tc.input); got != tc.want {
			t.Fatalf("invalid or changed reply header %q: got %q want %q", tc.input, got, tc.want)
		}
		raw, err := BuildMIME(MIMEMessage{From: "from@example.test", To: []string{"to@example.test"}, Subject: "test", Text: "test", MessageID: "<new@example.test>", Date: time.Now(), InReplyTo: tc.input})
		if err != nil {
			t.Fatal(err)
		}
		msg, err := netmail.ReadMessage(bytes.NewReader(raw))
		if err != nil || msg.Header.Get("In-Reply-To") != tc.want || msg.Header.Get("References") != tc.want || msg.Header.Get("Bcc") != "" {
			t.Fatalf("bad MIME headers: %v err=%v", msg.Header, err)
		}
	}
}

func TestWebmailReplyIdentityAndConversation(t *testing.T) {
	a, client, mb := newAdminPaginationTest(t)
	a.cfg.MaildirRoot = t.TempDir()
	folderID, err := a.ensureFolder(t.Context(), mb.ID, "Inbox")
	if err != nil {
		t.Fatal(err)
	}
	now := a.now().UTC()
	insert := func(messageID, inReplyTo string) string {
		t.Helper()
		id, err := a.insertMessage(t.Context(), storedMessage{
			MailboxID: mb.ID, FolderID: folderID, MessageUID: newID("uid"),
			MessageID: messageID, InReplyTo: inReplyTo, Subject: "same subject",
			From: "sender@example.test", To: []string{mb.Address},
			SentAt: now, ReceivedAt: now, Snippet: "text", BodyText: "text",
		}, nil)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	const parent = "<OriginalCase@example.test>"
	anchor := insert(parent, "")
	unrelated := insert("<unrelated@example.test>", "")
	external := insert("<external@example.test>", parent)
	stamp := now.Format(time.RFC3339Nano)
	if _, err := a.db.Exec(`INSERT INTO external_imap_accounts(id,user_id,mailbox_id,name,host,port,tls_mode,username,password_ciphertext,enabled,created_at,updated_at)
		VALUES('thread-external',?,?,'fixture','imap.example.test',993,'tls','fixture','fixture',0,?,?)`, mb.UserID, mb.ID, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	if _, err := a.db.Exec(`INSERT INTO external_imap_messages(account_id,remote_folder,uid_validity,uid,local_message_id,created_at,updated_at)
		VALUES('thread-external','INBOX',1,1,?,?,?)`, external, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	req := map[string]any{"mailboxId": mb.ID, "to": []string{"sender@example.test"}, "subject": "Re: same subject", "text": "reply", "replyToMessageId": parent}
	var draft MailMessage
	if code := client.do("POST", "/api/mail/drafts", req, &draft); code != http.StatusCreated {
		t.Fatalf("draft create code=%d", code)
	}
	var detail MailMessage
	if code := client.do("GET", "/api/mail/messages/"+draft.ID+"?markRead=0", nil, &detail); code != http.StatusOK || detail.ReplyToMessageID != parent {
		t.Fatalf("draft reply metadata lost code=%d reply=%q", code, detail.ReplyToMessageID)
	}
	// Older clients omit reply metadata when saving; keep the stored header.
	delete(req, "replyToMessageId")
	req["text"] = "edited reply"
	if code := client.do("POST", "/api/mail/drafts/"+draft.ID, req, &detail); code != http.StatusOK || detail.ReplyToMessageID != parent {
		t.Fatalf("draft update reply metadata lost code=%d reply=%q", code, detail.ReplyToMessageID)
	}
	req["replyToMessageId"] = detail.ReplyToMessageID
	// Workers are stopped; this only creates a synthetic queued message.
	var sent MailMessage
	if code := client.do("POST", "/api/mail/send", req, &sent); code != http.StatusCreated {
		t.Fatalf("reply send code=%d", code)
	}
	if sent.ThreadID != normalizeMessageID(parent) {
		t.Fatalf("not associated with original: sent thread=%q", sent.ThreadID)
	}
	var thread struct {
		Items []MailMessage `json:"items"`
	}
	if code := client.do("GET", "/api/mail/messages/"+anchor+"/thread", nil, &thread); code != http.StatusOK || len(thread.Items) != 2 {
		t.Fatalf("thread code=%d items=%+v", code, thread.Items)
	}
	for _, item := range thread.Items {
		if item.ID != anchor && item.ID != sent.ID || item.ThreadCount != 2 {
			t.Fatalf("wrong member or leaked count: %+v", item)
		}
	}
	if code := client.do("GET", "/api/mail/messages/"+unrelated+"/thread", nil, &thread); code != http.StatusOK || len(thread.Items) != 1 || thread.Items[0].ID != unrelated {
		t.Fatalf("same subject merged: code=%d items=%+v", code, thread.Items)
	}
	if code := client.do("GET", "/api/mail/messages/"+external+"/thread", nil, nil); code != http.StatusNotFound {
		t.Fatalf("external anchor exposed: code=%d", code)
	}
	// Explicitly blank IDs in legacy rows must remain individual messages.
	if _, err := a.db.Exec(`UPDATE messages SET thread_id='' WHERE id IN (?,?)`, anchor, unrelated); err != nil {
		t.Fatal(err)
	}
	if code := client.do("GET", "/api/mail/messages/"+anchor+"/thread", nil, &thread); code != http.StatusOK || len(thread.Items) != 1 || thread.Items[0].ID != anchor || thread.Items[0].ThreadCount != 1 {
		t.Fatalf("empty thread merged: code=%d items=%+v", code, thread.Items)
	}
}
