package app

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestPerformanceIndexesCoverHotMailboxQueries(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)

	tests := []struct {
		name      string
		indexName string
		query     string
		args      []any
	}{
		{
			name:      "message attachments",
			indexName: "idx_attachments_message_filename",
			query:     `SELECT filename FROM attachments WHERE message_id=? ORDER BY filename`,
			args:      []any{"msg_test"},
		},
		{
			name:      "folder unread counts",
			indexName: "idx_messages_folder_read",
			query:     `SELECT id FROM messages WHERE folder_id=? AND is_read=?`,
			args:      []any{"fld_test", 0},
		},
		{
			name:      "folder message list",
			indexName: "idx_messages_mailbox_folder_received_id",
			query:     `SELECT id FROM messages WHERE mailbox_id=? AND folder_id=? AND (received_at,id)<(?,?) ORDER BY received_at DESC,id DESC LIMIT 31`,
			args:      []any{"mb_test", "fld_test", "2026-01-01T00:00:00Z", "mail_test"},
		},
		{
			name:      "admin global message list",
			indexName: "idx_messages_received_id",
			query:     `SELECT m.id,COALESCE(f.name,''),COALESCE(mb.address,''),COALESCE(u.email,'') FROM messages m LEFT JOIN folders f ON f.id=m.folder_id LEFT JOIN mailboxes mb ON mb.id=m.mailbox_id LEFT JOIN users u ON u.id=mb.user_id WHERE (m.received_at,m.id)<(?,?) ORDER BY m.received_at DESC,m.id DESC LIMIT 51`,
			args:      []any{"2026-01-01T00:00:00Z", "mail_test"},
		},
		{
			name:      "admin mailbox message list",
			indexName: "idx_messages_mailbox_received_id",
			query:     `SELECT m.id,COALESCE(f.name,''),COALESCE(mb.address,''),COALESCE(u.email,'') FROM messages m LEFT JOIN folders f ON f.id=m.folder_id LEFT JOIN mailboxes mb ON mb.id=m.mailbox_id LEFT JOIN users u ON u.id=mb.user_id WHERE m.mailbox_id=? AND (m.received_at,m.id)<(?,?) ORDER BY m.received_at DESC,m.id DESC LIMIT 51`,
			args:      []any{"mb_test", "2026-01-01T00:00:00Z", "mail_test"},
		},
		{
			name:      "admin unregistered message list",
			indexName: "idx_messages_mailbox_received_id",
			query:     `SELECT m.id,COALESCE(f.name,''),COALESCE(mb.address,''),COALESCE(u.email,'') FROM messages m LEFT JOIN folders f ON f.id=m.folder_id LEFT JOIN mailboxes mb ON mb.id=m.mailbox_id LEFT JOIN users u ON u.id=mb.user_id WHERE m.mailbox_id IS NULL AND (m.received_at,m.id)<(?,?) ORDER BY m.received_at DESC,m.id DESC LIMIT 51`,
			args:      []any{"2026-01-01T00:00:00Z", "mail_test"},
		},
		{
			name:      "starred message list",
			indexName: "idx_messages_mailbox_starred_received_id",
			query:     `SELECT id FROM messages WHERE mailbox_id=? AND is_starred=1 AND (received_at,id)<(?,?) ORDER BY received_at DESC,id DESC LIMIT 31`,
			args:      []any{"mb_test", "2026-01-01T00:00:00Z", "mail_test"},
		},
		{
			name:      "send audit global list",
			indexName: "idx_send_audit_events_created_id",
			query:     `SELECT sae.id,COALESCE(mb.address,''),COALESCE(sq.message_id,m.message_id,'') FROM send_audit_events sae LEFT JOIN mailboxes mb ON mb.id=sae.mailbox_id LEFT JOIN send_queue sq ON sq.id=sae.queue_id LEFT JOIN messages m ON m.id=sae.sent_message_id WHERE (sae.created_at,sae.id)<(?,?) ORDER BY sae.created_at DESC,sae.id DESC LIMIT 51`,
			args:      []any{"2026-01-01T00:00:00Z", "audit_test"},
		},
		{
			name:      "send audit mailbox list",
			indexName: "idx_send_audit_events_mailbox_created_id",
			query:     `SELECT sae.id,COALESCE(mb.address,''),COALESCE(sq.message_id,m.message_id,'') FROM send_audit_events sae LEFT JOIN mailboxes mb ON mb.id=sae.mailbox_id LEFT JOIN send_queue sq ON sq.id=sae.queue_id LEFT JOIN messages m ON m.id=sae.sent_message_id WHERE sae.mailbox_id=? AND (sae.created_at,sae.id)<(?,?) ORDER BY sae.created_at DESC,sae.id DESC LIMIT 51`,
			args:      []any{"mb_test", "2026-01-01T00:00:00Z", "audit_test"},
		},
		{
			name:      "send audit event list",
			indexName: "idx_send_audit_events_event_created_id",
			query:     `SELECT sae.id,COALESCE(mb.address,''),COALESCE(sq.message_id,m.message_id,'') FROM send_audit_events sae LEFT JOIN mailboxes mb ON mb.id=sae.mailbox_id LEFT JOIN send_queue sq ON sq.id=sae.queue_id LEFT JOIN messages m ON m.id=sae.sent_message_id WHERE sae.event=? AND (sae.created_at,sae.id)<(?,?) ORDER BY sae.created_at DESC,sae.id DESC LIMIT 51`,
			args:      []any{sendAuditFailed, "2026-01-01T00:00:00Z", "audit_test"},
		},
		{
			name:      "send audit queue timeline",
			indexName: "idx_send_audit_events_queue_created_id",
			query:     `SELECT id FROM send_audit_events WHERE queue_id=? ORDER BY created_at,id`,
			args:      []any{"queue_test"},
		},
		{
			name:      "maildir message id lookup",
			indexName: "idx_messages_mailbox_message_id",
			query:     `SELECT id FROM messages WHERE mailbox_id=? AND message_id=? AND message_id<>''`,
			args:      []any{"mb_test", "<message@example.test>"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plan := sqliteQueryPlan(t, a, tt.query, tt.args...)
			if !strings.Contains(plan, tt.indexName) {
				t.Fatalf("query plan does not use %s: %s", tt.indexName, plan)
			}
		})
	}
}

func TestAPITokenLastUsedWriteIsThrottled(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	ts := httptest.NewServer(a.Router())
	defer ts.Close()
	admin := &testClient{t: t, server: ts}

	if code := admin.do("POST", "/api/auth/login", map[string]string{"email": "admin@lanqin.local", "password": "ChangeMe123!"}, nil); code != http.StatusOK {
		t.Fatalf("login code=%d", code)
	}
	token := createTestAPIToken(t, admin, "last-used-throttle")
	var tokenID string
	if err := a.db.QueryRow(`SELECT id FROM api_tokens WHERE token_hash=?`, hashToken(token)).Scan(&tokenID); err != nil {
		t.Fatal(err)
	}

	current := time.Now().UTC().Truncate(time.Millisecond)
	a.now = func() time.Time { return current }
	openAdmin := &testClient{t: t, server: ts, bearer: token}
	if code := openAdmin.do("GET", "/api/open/domains", nil, &map[string]any{}); code != http.StatusOK {
		t.Fatalf("first bearer request code=%d", code)
	}
	first := apiTokenLastUsedAt(t, a, tokenID)

	current = current.Add(30 * time.Second)
	if code := openAdmin.do("GET", "/api/open/domains", nil, &map[string]any{}); code != http.StatusOK {
		t.Fatalf("second bearer request code=%d", code)
	}
	if got := apiTokenLastUsedAt(t, a, tokenID); got != first {
		t.Fatalf("last_used_at changed inside throttle window: first=%q got=%q", first, got)
	}

	current = current.Add(31 * time.Second)
	if code := openAdmin.do("GET", "/api/open/domains", nil, &map[string]any{}); code != http.StatusOK {
		t.Fatalf("third bearer request code=%d", code)
	}
	if got, want := apiTokenLastUsedAt(t, a, tokenID), current.Format(time.RFC3339Nano); got != want {
		t.Fatalf("last_used_at was not refreshed after throttle window: got=%q want=%q", got, want)
	}
}

func apiTokenLastUsedAt(t *testing.T, a *App, tokenID string) string {
	t.Helper()
	var value string
	if err := a.db.QueryRow(`SELECT last_used_at FROM api_tokens WHERE id=?`, tokenID).Scan(&value); err != nil {
		t.Fatal(err)
	}
	return value
}

func sqliteQueryPlan(t *testing.T, a *App, query string, args ...any) string {
	t.Helper()
	rows, err := a.db.Query("EXPLAIN QUERY PLAN "+query, args...)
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
