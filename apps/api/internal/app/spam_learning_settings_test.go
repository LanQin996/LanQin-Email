package app

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func TestSpamLearningModes(t *testing.T) {
	t.Setenv("LANQIN_MAILDIR_ROOT", t.TempDir())
	t.Setenv("LANQIN_DATA_DIR", t.TempDir())
	for _, tc := range []struct {
		mode               string
		available, enabled bool
	}{
		{"", false, false}, {"false", false, false}, {"unknown", false, false},
		{"auto", true, false}, {"true", true, true}, {"1", true, true},
	} {
		t.Setenv("LANQIN_SPAM_LEARNING", tc.mode)
		a := &App{cfg: LoadConfig()}
		got := a.spamLearningState()
		if got.LearningAvailable != tc.available || got.LearningEnabled != tc.enabled {
			t.Fatalf("mode %q: %+v", tc.mode, got)
		}
	}
	t.Setenv("LANQIN_MAILDIR_ROOT", "")
	a := &App{cfg: LoadConfig()}
	if a.spamLearningAvailable() {
		t.Fatal("accepted missing Maildir")
	}
}

func TestSpamLearningSwitch(t *testing.T) {
	a := &App{cfg: Config{DataDir: t.TempDir(), MaildirRoot: t.TempDir(), SpamLearningAuto: true},
		log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	admin := &User{ID: "fixture", Role: "admin"}
	const enable = `{"enabled":true}`
	const disable = `{"enabled":false}`
	request := func(body string) *http.Request {
		r := spamLearnRequest(admin, "sample", body)
		r.URL.Path = "/api/admin/settings/spam/learning"
		return r
	}
	run := func(r *http.Request, tr http.RoundTripper, want int, enabled bool) {
		t.Helper()
		w := httptest.NewRecorder()
		a.serveSpamLearning(w, r, tr)
		if w.Code != want || !strings.Contains(w.Header().Get("Cache-Control"), "no-store") ||
			strings.Contains(w.Body.String(), "private-fixture") || strings.Contains(w.Body.String(), spamLearningFile) {
			t.Fatalf("unexpected response: %d %s", w.Code, w.Body.String())
		}
		afterRestart := &App{cfg: a.cfg}
		state := afterRestart.spamLearningState()
		if state.LearningEnabled != enabled {
			t.Fatalf("unexpected persisted state %+v", state)
		}
		if want == 200 {
			var got spamLearningState
			if json.Unmarshal(w.Body.Bytes(), &got) != nil || got != state || !got.LearningAvailable {
				t.Fatalf("inconsistent response: %s", w.Body.String())
			}
		}
	}
	for _, body := range []string{"", "null", "{}", `{"enabled":"true"}`, `{"enabled":1}`, `{"enabled":null}`,
		`{"enabled":false,"enabled":true}`, `{"enabled":true,"url":"elsewhere"}`, enable + disable, enable + strings.Repeat(" ", 1024)} {
		run(request(body), nil, 400, false)
	}
	r := request(enable)
	r.Header.Set("Content-Type", "text/plain")
	run(r, nil, 400, false)
	r = request(enable)
	r.Header.Set("Origin", "https://other.example.test")
	run(r, nil, 403, false)
	r = request(enable)
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	run(r, nil, 403, false)
	r = request(enable)
	r.Method = http.MethodGet
	run(r, nil, 405, false)

	if spamControllerTransport().Proxy != nil {
		t.Fatal("controller transport must ignore proxies")
	}
	ping := func(status int, body string) http.RoundTripper {
		return spamLearnTestTransport(func(req *http.Request) (*http.Response, error) {
			if req.Method != "GET" || req.URL.String() != "http://127.0.0.1:11334/ping" || req.Header.Get("Cookie") != "" {
				t.Fatal("unexpected readiness probe")
			}
			if d, ok := req.Context().Deadline(); !ok || time.Until(d) > 2*time.Second {
				t.Fatal("unbounded readiness probe")
			}
			if status == 0 {
				return nil, errors.New("private-fixture")
			}
			w := httptest.NewRecorder()
			w.Header().Set("Location", "https://other.example.test/")
			w.WriteHeader(status)
			_, _ = io.WriteString(w, body)
			return w.Result(), nil
		})
	}
	run(request(enable), ping(0, ""), 503, false)
	run(request(enable), ping(307, "pong"), 503, false)
	run(request(enable), ping(200, "private-fixture"), 503, false)
	run(request(enable), ping(200, "pong"+strings.Repeat(" ", 64)), 503, false)
	run(request(enable), ping(200, "pong\r\n"), 200, true)
	path := filepath.Join(a.cfg.DataDir, spamLearningFile)
	if info, err := os.Stat(path); err != nil || runtime.GOOS != "windows" && info.Mode().Perm() != 0600 {
		t.Fatal("missing or insecure preference file")
	}
	// A forced-off deployment ignores, but does not erase, the saved preference.
	a.cfg.SpamLearningAuto = false
	run(request(enable), nil, 503, false)
	a.cfg.SpamLearningAuto = true
	run(request(enable), ping(503, "private-fixture"), 503, true)
	run(request(disable), nil, 200, false)
	a.cfg.SpamLearningAuto, a.cfg.SpamLearning = false, true
	if a.spamLearningState().LearningEnabled {
		t.Fatal("true must not override an explicit disable")
	}
	// No database or controller is provided: a stale UI must be stopped
	// before looking up the sample, even with an initially-on deployment.
	w := httptest.NewRecorder()
	a.serveSpamLearn(w, spamLearnRequest(admin, "sample", `{"class":"spam"}`), nil)
	if w.Code != 503 {
		t.Fatal("disabled learning was not enforced")
	}
	for _, data := range []string{"{", `{"enabled":true,"enabled":true}`, enable + strings.Repeat(" ", 1024)} {
		if err := os.WriteFile(path, []byte(data), 0600); err != nil || a.spamLearningState().LearningEnabled {
			t.Fatal("corrupt setting must fail closed")
		}
	}
	run(request(disable), nil, 200, false)
	a.cfg.DataDir = t.TempDir()
	if err := os.Mkdir(filepath.Join(a.cfg.DataDir, spamLearningFile), 0700); err != nil {
		t.Fatal(err)
	}
	run(request(disable), nil, 503, false)
}
