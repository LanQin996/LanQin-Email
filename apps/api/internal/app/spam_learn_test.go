package app

import (
	"bytes"
	"context"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

type spamLearnTestTransport func(*http.Request) (*http.Response, error)

func (f spamLearnTestTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	defer r.Body.Close()
	return f(r)
}

func spamLearnRequest(user *User, id, body string) *http.Request {
	r := httptest.NewRequest(http.MethodPost, "https://mail.example.test/api/admin/messages/"+id+"/spam-learn", strings.NewReader(body))
	route := chi.NewRouteContext()
	route.URLParams.Add("id", id)
	ctx := context.WithValue(r.Context(), chi.RouteCtxKey, route)
	r.Header.Set("Content-Type", "application/json; charset=utf-8")
	r.Header.Set("Origin", "https://mail.example.test")
	r.Header.Set("Cookie", "session=synthetic")
	return r.WithContext(context.WithValue(ctx, userContextKey, user))
}

func TestSpamLearnGuards(t *testing.T) {
	a := &App{log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	a.cfg.DataDir = t.TempDir()
	a.cfg.MaildirRoot = t.TempDir()
	admin := &User{ID: "fixture", Role: "admin"}
	const valid = `{"class":"spam"}`
	run := func(r *http.Request, want int) {
		t.Helper()
		w := httptest.NewRecorder()
		a.handleSpamLearn(w, r)
		if w.Code != want {
			t.Fatalf("status = %d, want %d", w.Code, want)
		}
	}
	run(spamLearnRequest(admin, "test", valid), 503)
	a.cfg.SpamLearning = true
	run(spamLearnRequest(nil, "test", valid), 403)
	run(spamLearnRequest(&User{Role: "user", Permissions: []string{PermissionMessagesRead}}, "test", valid), 403)
	for _, body := range []string{"", "null", `{"class":"other"}`, `{"class":"ham","class":"spam"}`,
		`{"class":"spam","url":"elsewhere"}`, valid + valid, valid + strings.Repeat(" ", 1024)} {
		run(spamLearnRequest(admin, "test", body), 400)
	}
	r := spamLearnRequest(admin, "test", valid)
	r.Header.Set("Content-Type", "text/plain")
	run(r, 400)
	r = spamLearnRequest(admin, "test", valid)
	r.Header.Set("Origin", "https://other.example.test")
	run(r, 403)
	r = spamLearnRequest(admin, "test", valid)
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	run(r, 403)
}

func TestSpamLearnLocalOnly(t *testing.T) {
	a := newTelegramTestApp(t)
	a.cfg.SpamLearningAuto = true
	a.cfg.MaildirRoot = t.TempDir()
	user, mb := defaultAdminUserAndMailbox(t, a)
	toggle := httptest.NewRecorder()
	a.serveSpamLearning(toggle, spamLearnRequest(user, "sample", `{"enabled":true}`), spamLearnTestTransport(func(*http.Request) (*http.Response, error) {
		resp := httptest.NewRecorder()
		_, _ = io.WriteString(resp, "pong\r\n")
		return resp.Result(), nil
	}))
	if toggle.Code != 200 {
		t.Fatal("could not enable manual learning")
	}
	var audit bytes.Buffer
	a.log = slog.New(slog.NewTextHandler(&audit, nil))
	local, domain, _ := strings.Cut(mb.Address, "@")
	const raw = "From: sample@example.test\r\nSubject: private-fixture\r\n\r\nSynthetic raw body\r\n"
	const spam = `{"class":"spam"}`
	original := func(folder, sub string) string {
		t.Helper()
		fid, err := a.ensureFolder(t.Context(), mb.ID, folder)
		if err != nil {
			t.Fatal(err)
		}
		base := filepath.Join(a.cfg.MaildirRoot, domain, local, "Maildir")
		dir := filepath.Join(maildirFolderPath(base, folder), sub)
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(dir, "sample")
		if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		id, err := a.insertMessage(t.Context(), storedMessage{
			MailboxID: mb.ID, FolderID: fid, MessageUID: newID("uid"), MessageID: newID("msg"),
			RawPath: path, BodyText: "not the original", ReceivedAt: a.now(), SentAt: a.now(),
		}, nil)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	inbox, junk := original("Inbox", "new"), original("Spam", "cur")
	for _, tc := range []struct{ id, class string }{{inbox, "spam"}, {junk, "ham"}} {
		before, err := a.maildirMessageState(t.Context(), tc.id)
		if err != nil {
			t.Fatal(err)
		}
		w := httptest.NewRecorder()
		r := spamLearnRequest(user, tc.id, `{"class":"`+tc.class+`"}`)
		a.serveSpamLearn(w, r, spamLearnTestTransport(func(req *http.Request) (*http.Response, error) {
			if req.Method != "POST" || req.URL.String() != "http://127.0.0.1:11334/learn"+tc.class || req.Header.Get("Cookie") != "" {
				t.Fatal("unexpected controller request")
			}
			if deadline, ok := req.Context().Deadline(); !ok || time.Until(deadline) > 10*time.Second {
				t.Fatal("missing controller timeout")
			}
			if body, err := io.ReadAll(req.Body); err != nil || string(body) != raw {
				t.Fatal("controller did not receive the exact original")
			}
			// A second admin request must fail fast, not wait or submit twice.
			busy := httptest.NewRecorder()
			a.serveSpamLearn(busy, spamLearnRequest(user, tc.id, spam), nil)
			if busy.Code != 503 {
				t.Fatal("training was not serialized")
			}
			resp := httptest.NewRecorder()
			_, _ = io.WriteString(resp, `{"success": true}`)
			return resp.Result(), nil
		}))
		if w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"ok":true}` {
			t.Fatalf("learning failed: %d", w.Code)
		}
		after, err := a.maildirMessageState(t.Context(), tc.id)
		if err != nil || before != after {
			t.Fatal("learning changed the message state")
		}
		if data, err := os.ReadFile(before.RawPath); err != nil || string(data) != raw {
			t.Fatal("learning moved or changed the original")
		}
		replay := httptest.NewRecorder()
		a.serveSpamLearn(replay, spamLearnRequest(user, tc.id, `{"class":"`+tc.class+`"}`), spamLearnTestTransport(func(*http.Request) (*http.Response, error) {
			t.Fatal("identical training repeated")
			return nil, nil
		}))
		if replay.Code != 422 {
			t.Fatal("repeated learning not rejected")
		}
	}
	w := httptest.NewRecorder()
	a.serveSpamLearn(w, spamLearnRequest(user, inbox, spam), spamLearnTestTransport(func(*http.Request) (*http.Response, error) {
		return nil, errors.New("private-fixture")
	}))
	if w.Code != 503 || strings.Contains(w.Body.String(), "private-fixture") {
		t.Fatal("unsafe transport failure")
	}
	now := a.now().UTC().Format(time.RFC3339Nano)
	if _, err := a.db.Exec(`INSERT INTO external_imap_accounts(id,user_id,mailbox_id,name,host,port,tls_mode,username,password_ciphertext,created_at,updated_at)
		VALUES('ext',?,?,'fixture','imap.example.test',993,'tls','fixture','fixture',?,?)`, user.ID, mb.ID, now, now); err != nil {
		t.Fatal(err)
	}
	if _, err := a.db.Exec(`INSERT INTO external_imap_messages(account_id,remote_folder,uid_validity,uid,local_message_id,created_at,updated_at)
		VALUES('ext','INBOX',1,1,?,?,?)`, inbox, now, now); err != nil {
		t.Fatal(err)
	}
	if _, err := a.db.Exec("UPDATE messages SET mailbox_id=NULL,folder_id=NULL WHERE id=?", junk); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{inbox, junk, original("Sent", "cur"), "missing"} {
		w := httptest.NewRecorder()
		a.serveSpamLearn(w, spamLearnRequest(user, id, spam), spamLearnTestTransport(func(*http.Request) (*http.Response, error) {
			t.Fatal("ineligible sample reached controller")
			return nil, nil
		}))
		if w.Code != 422 {
			t.Fatalf("ineligible message returned %d", w.Code)
		}
	}
	for _, want := range []string{"actor_ref=", "message_ref=", "class=ham", "outcome=learned", "outcome=unavailable", "outcome=skipped"} {
		if !strings.Contains(audit.String(), want) {
			t.Errorf("audit missing %s", want)
		}
	}
	for _, private := range []string{"private-fixture", user.ID, inbox, mb.Address, a.cfg.MaildirRoot} {
		if strings.Contains(audit.String(), private) {
			t.Fatal("audit contains private data")
		}
	}
}

func TestSpamLearnControllerReplies(t *testing.T) {
	for _, tc := range []struct {
		code int
		body string
		want int
	}{
		{200, `{"success":true}`, 200},
		{200, `{"success":false}`, 503},
		{200, `{"success":"true"}`, 503},
		{200, `{"success":true,"error":"fixture"}`, 503},
		{200, `{"success":false,"success":true}`, 503},
		{200, `{"success":true}{}`, 503},
		{200, `{"success":true}` + strings.Repeat(" ", 4096), 503},
		{200, "<html>OK</html>", 503},
		{204, "", 422}, {208, "", 422}, {409, "", 422}, {422, "", 422},
		{404, `{"error":"<fixture> has been already learned as spam, ignore it"}`, 422},
		{404, `{"error":"no classifiers defined"}`, 503},
		{307, `{"success":true}`, 503}, {500, `{"success":true}`, 503},
	} {
		calls := 0
		got := rspamdLearn(t.Context(), spamLearnTestTransport(func(*http.Request) (*http.Response, error) {
			calls++
			w := httptest.NewRecorder()
			w.Header().Set("Location", "https://other.example.test/")
			w.WriteHeader(tc.code)
			_, _ = io.WriteString(w, tc.body)
			return w.Result(), nil
		}), "spam", []byte("sample"))
		if got != tc.want || calls != 1 {
			t.Errorf("controller code %d: got %d, want %d, calls %d", tc.code, got, tc.want, calls)
		}
	}
}

func TestSpamLearnControllerHTTP(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/ping" {
			http.Redirect(w, r, "/unexpected", http.StatusTemporaryRedirect)
			return
		}
		body, err := io.ReadAll(r.Body)
		if err != nil || string(body) != "sample" || r.Host != "127.0.0.1:11334" {
			t.Error("wrong controller request")
		}
		switch r.URL.Path {
		case "/learnspam":
			http.Redirect(w, r, "/unexpected", http.StatusTemporaryRedirect)
		case "/learnham":
			w.WriteHeader(http.StatusOK)
			w.(http.Flusher).Flush()
			cancel()
			<-r.Context().Done()
		default:
			t.Error("followed controller redirect")
		}
	}))
	defer srv.Close()
	// Only reroute the test socket. The actual URL, headers, cancellation
	// and HTTP wire behavior are those of the production request.
	tr := spamControllerTransport()
	tr.DialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		if addr != "127.0.0.1:11334" {
			t.Error("unexpected dial address")
		}
		return (&net.Dialer{}).DialContext(ctx, network, srv.Listener.Addr().String())
	}
	if spamControllerReady(ctx, tr) {
		t.Fatal("accepted redirected controller probe")
	}
	if got := rspamdLearn(ctx, tr, "spam", []byte("sample")); got != 503 || ctx.Err() != nil {
		t.Fatalf("redirect returned %d", got)
	}
	if got := rspamdLearn(ctx, tr, "ham", []byte("sample")); got != 503 || ctx.Err() != context.Canceled {
		t.Fatalf("cancellation returned %d: %v", got, ctx.Err())
	}
}

func TestSpamLearnFileBoundary(t *testing.T) {
	base := t.TempDir()
	dir := filepath.Join(base, "example.test", "user", "Maildir", "new")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "sample")
	reject := func(local, folder, file string) {
		t.Helper()
		if raw, err := readSpamLearnFile(base, "example.test", local, folder, file); !errors.Is(err, errSpamLearnSample) || raw != nil {
			t.Errorf("unsafe sample not rejected: %v", err)
		}
	}
	if err := os.WriteFile(path, []byte("fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	reject("other", "Inbox", path)
	reject("user", "Spam", path)
	reject("user", "Sent", path)
	reject("user", "Inbox", filepath.Join(base, "sample"))
	reject("user", "Inbox", dir+string(filepath.Separator)+filepath.FromSlash("../new/sample"))
	reject("user", "Inbox", "")
	if err := os.Truncate(path, maxSpamLearnBytes+1); err != nil {
		t.Fatal(err)
	}
	reject("user", "Inbox", path)
	if err := os.Truncate(path, 0); err != nil {
		t.Fatal(err)
	}
	reject("user", "Inbox", path)
	t.Run("symlinks", func(t *testing.T) {
		if err := os.WriteFile(path, []byte("fixture"), 0600); err != nil {
			t.Fatal(err)
		}
		link := filepath.Join(dir, "alias")
		if err := os.Symlink("sample", link); err != nil {
			t.Skipf("symlink creation unavailable: %v", err)
		}
		reject("user", "Inbox", link)
		if err := os.Symlink(dir, filepath.Join(filepath.Dir(dir), "cur")); err != nil {
			t.Fatal(err)
		}
		reject("user", "Inbox", filepath.Join(filepath.Dir(dir), "cur", "sample"))
	})
}
