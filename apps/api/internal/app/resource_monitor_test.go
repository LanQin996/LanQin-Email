package app

import (
	"bytes"
	"context"
	"database/sql/driver"
	"encoding/json"
	"log"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5/middleware"
)

func TestResourceMonitorAdminAccess(t *testing.T) {
	dir := t.TempDir()
	a := newTestAppWithConfig(t, Config{
		MonitoringEnabled: true, DataDir: filepath.Join(dir, "data"), DBPath: filepath.Join(dir, "monitor.db"),
		CookieName: "lanqin_test", SessionTTLHours: 24, AdminEmail: "admin@monitor.test", AdminPassword: "MonitorPassword123!",
		AllowInsecureHTTP: true, PublicHostname: "mail.example.test", PublicBaseURL: "http://localhost:5173",
	})
	stopTestWorkers(a)
	server := httptest.NewServer(a.Router())
	defer server.Close()
	client := &testClient{t: t, server: server}
	if code := client.do("GET", "/api/admin/monitoring", nil, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated status %d", code)
	}
	if code := client.do("POST", "/api/auth/login", map[string]string{"email": a.cfg.AdminEmail, "password": a.cfg.AdminPassword}, nil); code != http.StatusOK {
		t.Fatalf("login status %d", code)
	}
	// Synthetic private data in the path and query must not enter metrics.
	const marker = "synthetic-secret-marker"
	_ = client.do("GET", "/api/mail/messages/"+marker+"?private="+marker, nil, nil)
	a.sampleResourceMonitor(context.Background(), time.Now())
	var out monitorResponse
	if code := client.do("GET", "/api/admin/monitoring", nil, &out); code != http.StatusOK || !out.Enabled || out.Latest == nil {
		t.Fatalf("monitor status %d, enabled=%v", code, out.Enabled)
	}
	found := false
	for _, route := range out.Routes {
		if route.Route == "GET /api/mail/messages/{id}" {
			found = true
		}
	}
	if !found {
		t.Fatalf("missing registered route in %#v", out.Routes)
	}
	serialized, err := json.Marshal(out)
	if err != nil || strings.Contains(string(serialized), marker) || strings.Contains(string(serialized), dir) || strings.Contains(string(serialized), a.cfg.AdminEmail) {
		t.Fatalf("private information appeared in monitoring response")
	}
	req, _ := http.NewRequest(http.MethodGet, server.URL+"/api/admin/monitoring", nil)
	req.AddCookie(client.cookie)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatal("monitoring data must not be cached")
	}
	// Same session must be rejected immediately after revoking the admin role.
	if _, err := a.db.Exec("UPDATE users SET role='user' WHERE email=?", a.cfg.AdminEmail); err != nil {
		t.Fatal(err)
	}
	if code := client.do("GET", "/api/admin/monitoring", nil, nil); code != http.StatusForbidden {
		t.Fatalf("revoked administrator status %d", code)
	}
}

func TestResourceMonitorDisabled(t *testing.T) {
	a, client, _ := newAdminPaginationTest(t)
	var out monitorResponse
	if a.monitor != nil {
		t.Fatal("unexpected monitor")
	}
	if code := client.do("GET", "/api/admin/monitoring", nil, &out); code != http.StatusOK || out.Enabled || out.Latest != nil || len(out.History) != 0 {
		t.Fatalf("disabled monitor %+v, status %d", out, code)
	}
}

func TestResourceMonitorBoundedHistoryAndQueue(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	a.monitor = newResourceMonitor()
	a.monitor.dataDir = a.cfg.DataDir
	a.cfg.SMTPHost = "synthetic.invalid" // no send worker or network actions
	a.monitor.configure(a.cfg)
	admin, mailbox := defaultAdminUserAndMailbox(t, a)
	now := time.Now().UTC()
	for i, status := range []string{sendQueueStatusQueued, sendQueueStatusSending, sendQueueStatusFailed, sendQueueStatusDelivered, sendQueueStatusCanceled} {
		created := now.Add(-time.Duration(i+1) * time.Minute).Format(time.RFC3339Nano)
		_, err := a.db.Exec(`INSERT INTO send_queue(id,user_id,mailbox_id,source,mail_from,header_from,recipients_json,mime_base64,status,attempt_count,max_attempts,next_attempt_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, newID("queue"), admin.ID, mailbox.ID, "synthetic", "sender@example.test", "sender@example.test", "[]", "", status, 0, 5, created, created, created)
		if err != nil {
			t.Fatal(err)
		}
	}
	m := a.monitor
	for i := 0; i < 30; i++ {
		m.recordRequest("GET /api/mail/messages/{id}", 40*time.Millisecond, 200)
	}
	m.recordRequest("GET /api/mail/messages/{id}", 250*time.Millisecond, 500)
	done := m.startTask("maildirFull")
	done(false, 3)
	done = m.startTask("externalIMAP")
	done(true, 0)
	a.sampleResourceMonitor(context.Background(), now)
	first := m.history[0]
	if first.Requests.Count != 31 || first.Requests.Errors != 1 || first.Requests.P50Ms == nil || *first.Requests.P50Ms != 50 || first.Requests.P95Ms == nil || *first.Requests.P95Ms != 50 {
		t.Fatalf("unexpected request stats %+v", first.Requests)
	}
	if first.Queue == nil || first.Queue.Pending != 3 || first.Queue.OldestAgeSeconds == nil || *first.Queue.OldestAgeSeconds < 179 {
		t.Fatalf("queue sample %+v", first.Queue)
	}
	if first.WindowSeconds != nil || first.Runtime.AllocationBytesPerSecond != nil {
		t.Fatal("first sample has no complete prior interval")
	}
	if first.Tasks["maildirFull"].Processed != 3 || first.Tasks["maildirFull"].LastSuccess == nil || first.Tasks["externalIMAP"].Failures != 1 {
		t.Fatalf("unexpected task stats %+v", first.Tasks)
	}
	// More route keys than the cap: mass requests never expand the map.
	for i := 0; i < 200; i++ {
		m.recordRequest(newID("route"), time.Millisecond, 200)
	}
	if len(m.window) > monitorRouteLimit {
		t.Fatalf("unbounded route map %d", len(m.window))
	}
	for i := 1; i <= monitorHistoryLimit+3; i++ {
		a.sampleResourceMonitor(context.Background(), now.Add(time.Duration(i)*monitorInterval))
	}
	if len(m.history) != monitorHistoryLimit || m.history[len(m.history)-1].Requests.Count != 0 {
		t.Fatalf("unexpected history length %d", len(m.history))
	}
	if m.history[0].At.Before(now.Add(3 * monitorInterval)) {
		t.Fatal("old samples retained")
	}
}

func TestResourceMonitorSQLDriverTransparent(t *testing.T) {
	ctx := context.Background()
	m := newResourceMonitor()
	db, err := openDatabaseMonitored(ctx, Config{DBPath: filepath.Join(t.TempDir(), "monitor.db")}, m)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec("CREATE TABLE synthetic(v TEXT)"); err != nil {
		t.Fatal(err)
	}
	stmt, err := db.Prepare("INSERT INTO synthetic(v) VALUES(?)")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stmt.Exec("value"); err != nil {
		t.Fatal(err)
	}
	stmt.Close()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	var val string
	if err = tx.QueryRow("SELECT v FROM synthetic").Scan(&val); err != nil || val != "value" {
		t.Fatalf("query val=%q err=%v", val, err)
	}
	if err = tx.Rollback(); err != nil {
		t.Fatal(err)
	}
	stmt, err = db.Prepare("SELECT v FROM synthetic WHERE v=?")
	if err != nil {
		t.Fatal(err)
	}
	defer stmt.Close()
	if err = stmt.QueryRow("value").Scan(&val); err != nil || val != "value" {
		t.Fatalf("prepared query val=%q err=%v", val, err)
	}
	// Count duration only; skip database/sql fallback and invalid connection retries.
	c := monitoredConn{monitor: m}
	before := m.slowCalls.Load()
	then := time.Now().Add(-monitorSlowSQL)
	c.record(then, nil)
	c.record(then, driver.ErrSkip)
	c.record(then, driver.ErrBadConn)
	if got := m.slowCalls.Load() - before; got != 1 {
		t.Fatalf("counted %d slow calls, want 1", got)
	}
}

func BenchmarkResourceMonitorSQL(b *testing.B) {
	for _, enabled := range []bool{false, true} {
		name := "disabled"
		if enabled {
			name = "enabled"
		}
		b.Run(name, func(b *testing.B) {
			var monitor *resourceMonitor
			if enabled {
				monitor = newResourceMonitor()
			}
			db, err := openDatabaseMonitored(context.Background(), Config{DBPath: filepath.Join(b.TempDir(), "bench.db")}, monitor)
			if err != nil {
				b.Fatal(err)
			}
			defer db.Close()
			b.ResetTimer()
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				var value int
				if err := db.QueryRow("SELECT ?", 42).Scan(&value); err != nil || value != 42 {
					b.Fatalf("got %d err %v", value, err)
				}
			}
		})
	}
}
func BenchmarkResourceMonitorReadSnapshot(b *testing.B) {
	m := newResourceMonitor()
	// A full retention window, without sampling or database operations.
	for i := 0; i < monitorHistoryLimit; i++ {
		m.history = append(m.history, monitorSample{At: time.Now(), Tasks: map[string]monitorTask{"externalIMAP": {Runs: 1}}})
	}
	a := &App{monitor: m}
	req := httptest.NewRequest("GET", "/api/admin/monitoring", nil)
	b.ResetTimer()
	b.ReportAllocs()
	b.RunParallel(func(pb *testing.PB) {
		for pb.Next() {
			w := httptest.NewRecorder()
			a.handleResourceMonitor(w, req)
			if w.Code != 200 {
				b.Fatal(w.Code)
			}
		}
	})
}

func TestResourceMonitorQueryLogRedaction(t *testing.T) {
	// This global logger hook is also used by the repository's sequential OAuth log tests.
	var output bytes.Buffer
	previous := middleware.DefaultLogger
	middleware.DefaultLogger = middleware.RequestLogger(&middleware.DefaultLogFormatter{Logger: log.New(&output, "", 0), NoColor: true})
	defer func() { middleware.DefaultLogger = previous }()
	a := newTestApp(t)
	stopTestWorkers(a)
	r := httptest.NewRequest("GET", "/api/admin/monitoring?secret=private-sample", nil)
	w := httptest.NewRecorder()
	a.Router().ServeHTTP(w, r)
	if w.Code != http.StatusUnauthorized || strings.Contains(w.Body.String(), "private-sample") || strings.Contains(output.String(), "private-sample") {
		t.Fatal("monitoring query leaked")
	}
}
