package app

import (
	"fmt"
	"net/http"
	"net/url"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"
)

func TestMailboxReadIndexUpgradeAndPerformance(t *testing.T) {
	a, client, mailbox := newAdminPaginationTest(t)
	user, _ := defaultAdminUserAndMailbox(t, a)
	folder, err := a.ensureFolder(t.Context(), mailbox.ID, "PerformanceFixture")
	if err != nil {
		t.Fatal(err)
	}
	// Seed representative rows in one transaction. No timing thresholds:
	// query plans and response equality are CI gates.
	stamp := "2026-01-01T00:00:00Z"
	tx, err := a.db.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`INSERT INTO external_imap_accounts(id,user_id,mailbox_id,name,host,port,tls_mode,username,password_ciphertext,enabled,created_at,updated_at)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, "fixture-account", user.ID, mailbox.ID, "fixture", "imap.example.test", 993, "tls", "user@example.test", "not-a-secret", 0, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	stmt, err := tx.Prepare(`INSERT INTO messages(id,mailbox_id,folder_id,recipient_addr,message_uid,message_id,thread_id,subject,from_addr,to_addrs,cc_addrs,bcc_addrs,sent_at,received_at,snippet,body_text,body_html,created_at,updated_at)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 10000; i++ {
		id := fmt.Sprintf("fixture-%05d", i)
		thread := fmt.Sprintf("thread-%05d", i/3)
		if _, err := stmt.Exec(id, mailbox.ID, folder, mailbox.Address, id, id, thread, "synthetic inbox", "sender@example.test", "[]", "[]", "[]", stamp, stamp, "synthetic", strings.Repeat("x", 500), "", stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	if err := stmt.Close(); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 1000; i++ {
		mapped := fmt.Sprintf("unrelated-%d", i)
		if i == 0 {
			mapped = "fixture-09999" // actual external item must stay hidden
		}
		if _, err := tx.Exec(`INSERT INTO external_imap_messages(account_id,remote_folder,uid_validity,uid,local_message_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`, "fixture-account", "INBOX", 1, i+1, mapped, stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	// Normalize the synthetic raw inserts as ordinary startup would (IMAP
	// metadata, etc.), then simulate a database missing only the new indexes.
	if err := a.migrate(t.Context()); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"idx_messages_mailbox_thread", "idx_external_imap_messages_local_all"} {
		if _, err := a.db.Exec("DROP INDEX " + name); err != nil {
			t.Fatal(err)
		}
	}
	path := "/api/mail/messages?folder=PerformanceFixture&mailboxId=" + url.QueryEscape(mailbox.ID)
	read := func() (mailMessagePage, time.Duration) {
		t.Helper()
		expected := getMailMessagePage(t, client, path)
		if expected.TotalCount != 9999 || len(expected.Items) != 30 || expected.Items[0].ID != "fixture-09998" {
			t.Fatalf("unexpected page %d, %d, %s", expected.TotalCount, len(expected.Items), expected.Items[0].ID)
		}
		times := make([]time.Duration, 3)
		for i := range times {
			start := time.Now()
			got := getMailMessagePage(t, client, path)
			times[i] = time.Since(start)
			if !reflect.DeepEqual(expected, got) {
				t.Fatal("same query returned different page")
			}
		}
		sort.Slice(times, func(i, j int) bool { return times[i] < times[j] })
		return expected, times[1]
	}
	plan := func() string {
		t.Helper()
		rows, err := a.db.Query(`EXPLAIN QUERY PLAN SELECT m.id,(SELECT COUNT(*) FROM messages mt WHERE mt.mailbox_id=m.mailbox_id AND mt.thread_id=m.thread_id) FROM messages m WHERE m.mailbox_id=? AND m.folder_id=? AND NOT EXISTS (SELECT 1 FROM external_imap_messages em WHERE em.local_message_id=m.id) ORDER BY m.received_at DESC,m.id DESC LIMIT 31`, mailbox.ID, folder)
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		var plans []string
		for rows.Next() {
			var id, parent, unused int
			var detail string
			if err := rows.Scan(&id, &parent, &unused, &detail); err != nil {
				t.Fatal(err)
			}
			plans = append(plans, detail)
		}
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
		return strings.Join(plans, "\n")
	}
	t.Logf("prior query plan:\n%s", plan())
	previous, slow := read()
	// Existing schema upgrade as well as repeat startup; no writes to message data.
	for i := 0; i < 2; i++ {
		if err := a.migrate(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	optimizedPlan := plan()
	for _, index := range []string{"idx_messages_mailbox_thread", "idx_external_imap_messages_local_all"} {
		if !strings.Contains(optimizedPlan, index) {
			t.Fatalf("optimized query plan doesn't use %s:\n%s", index, optimizedPlan)
		}
	}
	after, fast := read()
	if !reflect.DeepEqual(previous, after) {
		t.Fatal("optimized response changed")
	}
	t.Logf("optimized query plan:\n%s\nHTTP median (3 requests) before=%s after=%s", optimizedPlan, slow, fast)
	second := getMailMessagePage(t, client, path+"&cursor="+url.QueryEscape(after.NextCursor))
	if second.TotalCount != 9999 || len(second.Items) != 30 || second.Items[0].ID != "fixture-09968" {
		t.Fatalf("pagination changed: %+v", second)
	}
}

func TestMailboxQueueSummariesAreScopedAndDoNotReadPayload(t *testing.T) {
	a, client, mailbox := newAdminPaginationTest(t)
	user, _ := defaultAdminUserAndMailbox(t, a)
	now := a.now().UTC().Format(time.RFC3339Nano)
	draftFolder, err := a.ensureFolder(t.Context(), mailbox.ID, "Drafts")
	if err != nil {
		t.Fatal(err)
	}
	draftID := insertPaginationTestMessage(t, a, mailbox, draftFolder, a.now(), false)
	// Corrupt payload demonstrates the summary doesn't decode attachments or body.
	for i, status := range []string{"pending", "failed", "cancelled"} {
		var draft any
		if i == 0 {
			draft = draftID
		}
		_, err := a.db.Exec(`INSERT INTO scheduled_sends(id,user_id,mailbox_id,draft_id,payload_json,send_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`, fmt.Sprintf("schedule-%d", i), user.ID, mailbox.ID, draft, "not-json", now, status, now, now)
		if err != nil {
			t.Fatal(err)
		}
	}
	for i := range 35 {
		_, err := a.db.Exec(`INSERT INTO send_queue(id,user_id,mailbox_id,source,mail_from,header_from,recipients_json,mime_base64,status,next_attempt_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, fmt.Sprintf("queue-%d", i), user.ID, mailbox.ID, sendSourceWebmail, mailbox.Address, mailbox.Address, "[]", "", sendQueueStatusQueued, now, now, now)
		if err != nil {
			t.Fatal(err)
		}
	}
	var schedule struct {
		Count    int      `json:"count"`
		DraftIDs []string `json:"draftIds"`
	}
	if code := client.do("GET", "/api/mail/scheduled-sends?summary=1&mailboxId="+mailbox.ID, nil, &schedule); code != http.StatusOK || schedule.Count != 2 || !reflect.DeepEqual(schedule.DraftIDs, []string{draftID}) {
		t.Fatalf("scheduled summary status=%d data=%+v", code, schedule)
	}
	var queue struct {
		Count int `json:"count"`
	}
	if code := client.do("GET", "/api/mail/send-queue?summary=1&mailboxId="+mailbox.ID, nil, &queue); code != http.StatusOK || queue.Count != 35 {
		t.Fatalf("queue summary status=%d data=%+v", code, queue)
	}
	for _, endpoint := range []string{"scheduled-sends", "send-queue"} {
		if code := client.do("GET", "/api/mail/"+endpoint+"?summary=1&mailboxId=unknown", nil, nil); code != http.StatusNotFound {
			t.Fatalf("foreign mailbox summary status=%d", code)
		}
		anonymous := &testClient{t: t, server: client.server}
		if code := anonymous.do("GET", "/api/mail/"+endpoint+"?summary=1&mailboxId="+mailbox.ID, nil, nil); code != http.StatusUnauthorized {
			t.Fatalf("anonymous summary status=%d", code)
		}
	}
}
