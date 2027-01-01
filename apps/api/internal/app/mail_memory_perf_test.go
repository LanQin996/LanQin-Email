package app

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/emersion/go-imap/v2"
)

func TestMaildirScopedKnownAndCleanup(t *testing.T) {
	a, _, mb := newAdminPaginationTest(t)
	a.cfg.MaildirRoot = t.TempDir()
	ctx := t.Context()
	folderID, err := a.ensureFolder(ctx, mb.ID, "Inbox")
	if err != nil {
		t.Fatal(err)
	}
	// Prefix wildcards, separator boundaries, and unrelated/outside directories.
	dir := filepath.Join(a.cfg.MaildirRoot, "literal_%!", "cur")
	other := filepath.Join(a.cfg.MaildirRoot, "literal_AX!", "cur")
	outside := filepath.Join(t.TempDir(), "literal_%!", "cur")
	ids := insertAdminPaginationMessages(t, a, mb.ID, folderID, a.now().UTC().Add(-10*time.Minute), 5, "scope")
	paths := []string{
		filepath.Join(dir, "gone"),
		filepath.Join(dir, "seen"),
		filepath.Join(other, "untouched"),
		filepath.Join(dir+"-suffix", "untouched"),
		filepath.Join(outside, "outside"),
	}
	for i, path := range paths {
		if _, err := a.db.ExecContext(ctx, `UPDATE messages SET raw_path=? WHERE id=?`, path, ids[i]); err != nil {
			t.Fatal(err)
		}
	}
	scanned := map[string]struct{}{dir: {}, outside: {}}
	seen := map[string]struct{}{paths[1]: {}}
	known, err := a.knownMaildirFiles(ctx, scanned, false)
	if err != nil {
		t.Fatal(err)
	}
	if len(known) != 3 || known[paths[0]].MailboxID != mb.ID || known[paths[1]].MailboxID != mb.ID || known[paths[4]].MailboxID != mb.ID {
		t.Fatalf("unexpected scoped known file count %d", len(known))
	}
	// Exercise multiple parameter counts and the largest bounded plan before fallback.
	scanned[filepath.Join(dir, "unused")] = struct{}{}
	for _, size := range []int{3, 5, 9, 17, 33, 64, 65} {
		for i := len(scanned); i < size; i++ {
			scanned[filepath.Join(dir, fmt.Sprint(i))] = struct{}{}
		}
		got, err := a.knownMaildirFiles(ctx, scanned, false)
		if err != nil || len(got) != len(known) {
			t.Fatalf("scope size %d: known files=%d err=%v", size, len(got), err)
		}
	}
	fallback, err := a.knownMaildirFiles(ctx, scanned, false)
	if err != nil || len(fallback) != len(known) {
		t.Fatalf("large scope fallback count=%d, err=%v", len(fallback), err)
	}
	// Use ordinary scope for cleanup; outside-root paths must never be deleted.
	scanned = map[string]struct{}{dir: {}, outside: {}, filepath.Join(dir, "unused"): {}}
	cleaned, mailboxes, err := a.cleanupMissingMaildirMessages(ctx, seen, scanned, false)
	if err != nil || cleaned != 1 || !slices.Equal(mailboxes, []string{mb.ID}) {
		t.Fatalf("cleanup=%d mailbox count=%d err=%v", cleaned, len(mailboxes), err)
	}
	for i, id := range ids {
		var count int
		if err := a.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM messages WHERE id=?`, id).Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != boolInt(i != 0) {
			t.Fatalf("row %d count=%d", i, count)
		}
	}
	// Periodic reconciliation still cleans unrelated missing paths under the root.
	cleaned, _, err = a.cleanupMissingMaildirMessages(ctx, seen, nil, true)
	if err != nil || cleaned != 2 {
		t.Fatalf("full scan cleanup=%d err=%v", cleaned, err)
	}
	var count int
	if err := a.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM messages WHERE id=?`, ids[4]).Scan(&count); err != nil || count != 1 {
		t.Fatalf("outside path was changed: %d %v", count, err)
	}
}

// The external contracts execute every static parameter shape on both
// database dialects, using a fresh nonexistent directory to avoid fixture
// mutations and external filesystem access.
func assertMaildirScopePlans(t *testing.T, a *App) {
	t.Helper()
	ctx := t.Context()
	root := t.TempDir()
	for _, size := range []int{1, 2, 3, 5, 9, 17, 33, 64} {
		scanned := make(map[string]struct{}, size)
		for i := range size {
			scanned[filepath.Join(root, fmt.Sprint(i)+"_%!")] = struct{}{}
		}
		got, err := a.knownMaildirFiles(ctx, scanned, false)
		if err != nil || len(got) != 0 {
			t.Fatalf("scope plan %d known: %d, %v", size, len(got), err)
		}
		plan, args := maildirScopeQuery(scanned, false)
		rows, err := a.db.QueryContext(ctx, plan.cleanup, append([]any{a.now().UTC().Format(time.RFC3339Nano)}, args...)...)
		if err != nil {
			t.Fatalf("scope plan %d cleanup: %v", size, err)
		}
		if rows.Next() {
			rows.Close()
			t.Fatalf("scope plan %d matched unrelated rows", size)
		}
		if err := rows.Close(); err != nil {
			t.Fatalf("scope plan %d close: %v", size, err)
		}
		if err := rows.Err(); err != nil {
			t.Fatalf("scope plan %d iteration: %v", size, err)
		}
	}
}

// Keep exactly one predicate and bound value per changed directory, including
// escaped paths and the 64-directory limit. This guards against accidental
// extra scans or a performance regression from padding predicates.
func TestMaildirQueryPlanExactShapes(t *testing.T) {
	for size := 1; size <= maildirDirectoryQueryLimit; size++ {
		dirs := make(map[string]struct{}, size)
		for i := range size {
			dirs[filepath.Join("scope_%!", fmt.Sprint(i))] = struct{}{}
		}
		plan, args := maildirScopeQuery(dirs, false)
		if len(args) != size || strings.Count(plan.known, maildirLike) != size || strings.Count(plan.cleanup, maildirLike) != size {
			t.Fatalf("scope plan %d has incorrect predicate/binding count", size)
		}
	}
}

func TestMaildirStaticScopePlans(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	assertMaildirScopePlans(t, a)
}

func TestDraftBodyUpdatePreservesAttachmentAndExplicitReplacement(t *testing.T) {
	a, client, mb := newAdminPaginationTest(t)
	a.cfg.MaildirRoot = t.TempDir()
	data := bytes.Repeat([]byte{0, 1, 255, 17}, 1<<18)
	payload := map[string]any{"mailboxId": mb.ID, "to": []string{"recipient@example.test"}, "subject": "synthetic draft", "text": "initial", "html": "<p>initial</p>", "attachments": []map[string]string{{"filename": "sample.bin", "contentType": "application/octet-stream", "contentBase64": base64.StdEncoding.EncodeToString(data)}}}
	var draft MailMessage
	if code := client.do("POST", "/api/mail/drafts", payload, &draft); code != http.StatusCreated || len(draft.Attachments) != 1 {
		t.Fatalf("create status=%d attachments=%d", code, len(draft.Attachments))
	}
	initialID := draft.Attachments[0].ID
	delete(payload, "attachments")
	payload["text"] = "changed body"
	payload["html"] = "<p>changed body</p>"
	if code := client.do("POST", "/api/mail/drafts/"+draft.ID, payload, &draft); code != http.StatusOK || len(draft.Attachments) != 1 || draft.Attachments[0].ID != initialID {
		t.Fatalf("body update status=%d; attachments changed", code)
	}
	var path string
	if err := a.db.QueryRow(`SELECT storage_path FROM attachments WHERE id=?`, initialID).Scan(&path); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(got, data) {
		t.Fatalf("attachment round trip failed, err=%v", err)
	}
	replacement := []byte("replacement synthetic")
	payload["attachments"] = []map[string]string{{"filename": "sample.bin", "contentType": "application/octet-stream", "contentBase64": base64.StdEncoding.EncodeToString(replacement)}}
	if code := client.do("POST", "/api/mail/drafts/"+draft.ID, payload, &draft); code != http.StatusOK || len(draft.Attachments) != 1 || draft.Attachments[0].ID == initialID {
		t.Fatalf("replace status=%d; attachments=%d", code, len(draft.Attachments))
	}
	payload["attachments"] = []map[string]string{}
	draft.Attachments = nil
	if code := client.do("POST", "/api/mail/drafts/"+draft.ID, payload, &draft); code != http.StatusOK || len(draft.Attachments) != 0 {
		t.Fatalf("remove status=%d; attachments=%d", code, len(draft.Attachments))
	}
}

func TestIMAPByteBudgetPrefix(t *testing.T) {
	uids := []imap.UID{1, 3, 7, 11}
	budget := int64(16 << 20)
	for _, tc := range []struct {
		name  string
		sizes map[imap.UID]int64
		want  []imap.UID
	}{
		{"fits", map[imap.UID]int64{1: 1, 3: 2, 7: 3, 11: 4}, uids},
		{"large in middle", map[imap.UID]int64{1: 10 << 20, 3: 10 << 20, 7: 1, 11: 1}, uids[:1]},
		{"exact budget", map[imap.UID]int64{1: 8 << 20, 3: 8 << 20, 7: 1, 11: 1}, uids[:2]},
		{"oversized first", map[imap.UID]int64{1: 1 << 30, 3: 1, 7: 1, 11: 1}, uids[:1]},
		{"unknown first", map[imap.UID]int64{3: 1, 7: 1, 11: 1}, uids[:1]},
		{"unknown after prefix", map[imap.UID]int64{1: 1, 3: 1, 11: 1}, uids[:2]},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := imapByteBudgetPrefix(uids, tc.sizes, budget); !slices.Equal(got, tc.want) {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}

type byteBudgetTestIMAP struct{ externalIMAPSyncTestClient }

func (c *byteBudgetTestIMAP) FetchNew(ctx context.Context, folder string, afterUID uint32, limit int) ([]externalIMAPRemoteMessage, error) {
	remote, err := c.externalIMAPSyncTestClient.FetchNew(ctx, folder, afterUID, limit)
	if err != nil {
		return nil, err
	}
	uids := make([]imap.UID, 0, len(remote))
	sizes := map[imap.UID]int64{}
	for _, m := range remote {
		uid := imap.UID(m.UID)
		uids = append(uids, uid)
		sizes[uid] = m.SizeBytes
	}
	return remote[:len(imapByteBudgetPrefix(uids, sizes, externalIMAPSyncBatchBytes))], nil
}

func TestExternalIMAPByteBudgetRestartsAtCheckpoint(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	_, mb := defaultAdminUserAndMailbox(t, a)
	id := "ximap_byte_budget_test"
	now := a.now().UTC().Format(time.RFC3339Nano)
	if _, err := a.db.Exec(`INSERT INTO external_imap_accounts(id,user_id,mailbox_id,name,host,port,tls_mode,username,password_ciphertext,storage_mode,sync_read_state,enabled,last_status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, mb.UserID, mb.ID, "synthetic", "imap.example.test", 993, externalIMAPTLS, "remote@example.test", "ciphertext", externalIMAPStorageLocal, 1, 1, "idle", now, now); err != nil {
		t.Fatal(err)
	}
	account := externalIMAPAccountRecord{ExternalIMAPAccount: ExternalIMAPAccount{ID: id, UserID: mb.UserID, MailboxID: mb.ID, Username: "remote@example.test", StorageMode: externalIMAPStorageLocal}}
	client := &byteBudgetTestIMAP{}
	for i, size := range []int64{8 << 20, 20 << 20, 1, 1} {
		uid := uint32(i + 1)
		raw := fmt.Sprintf("From: sender@example.test\r\nTo: remote@example.test\r\nSubject: synthetic %d\r\nMessage-ID: <budget-%d@example.test>\r\n\r\nbody", uid, uid)
		client.items = append(client.items, externalIMAPRemoteMessage{UID: uid, UIDValidity: 7, Folder: "INBOX", SizeBytes: size, Raw: []byte(raw)})
	}
	for i, want := range []int{1, 1, 2, 0} {
		imported, skipped, failed, err := a.syncExternalIMAPFolder(t.Context(), account, client, externalIMAPRemoteFolder{Name: "INBOX", UIDValidity: 7})
		if err != nil || imported != want || skipped != 0 || failed != 0 {
			t.Fatalf("run %d imported=%d skipped=%d failed=%d err=%v", i, imported, skipped, failed, err)
		}
	}
	state := a.loadExternalIMAPFolderState(t.Context(), id, "INBOX")
	if state.LastUID != 4 {
		t.Fatalf("checkpoint=%d", state.LastUID)
	}
}
