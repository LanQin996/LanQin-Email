package app

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func assertSpamInventory(t *testing.T, a *App) {
	t.Helper()
	s, err := a.spamInventory(t.Context())
	if err != nil || s.UnreadSpam > s.Spam {
		t.Fatalf("spam inventory: %+v %v", s, err)
	}
}

func TestSpamSettings(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	assertSpamInventory(t, a)
	ts := httptest.NewServer(a.Router())
	defer ts.Close()
	const path = "/api/admin/settings/spam"
	admin := &testClient{t: t, server: ts}
	guest := &testClient{t: t, server: ts}
	if admin.do("POST", "/api/auth/login", map[string]any{"email": a.cfg.AdminEmail, "password": a.cfg.AdminPassword}, nil) != 200 {
		t.Fatal("login")
	}
	editor := themeTestUser(t, admin, "policy-editor", PermissionSettingsView, PermissionSettingsUpdate)
	for _, method := range []string{"GET", "POST"} {
		if guest.do(method, path, nil, nil) != 401 || editor.do(method, path, nil, nil) != 403 {
			t.Fatal("spam settings exposed")
		}
	}
	const learning = path + "/learning"
	disable := map[string]bool{"enabled": false}
	if guest.do("POST", learning, disable, nil) != 401 || editor.do("POST", learning, disable, nil) != 403 {
		t.Fatal("learning switch exposed")
	}
	var cfg spamSettings
	if admin.do("GET", path, nil, &cfg) != 200 || cfg.Policy.Threshold != 6 || cfg.PolicyEnabled || cfg.LearningEnabled || cfg.LearningAvailable {
		t.Fatal("bad defaults")
	}
	if admin.do("POST", learning, disable, nil) != 503 {
		t.Fatal("learning switch available without deployment support")
	}
	if admin.do("POST", path, cfg.Policy, nil) != 503 {
		t.Fatal("disabled policy accepted")
	}
	a.cfg.MaildirRoot = t.TempDir()
	a.cfg.SpamLearning = true
	if admin.do("GET", path, nil, &cfg) != 200 || !cfg.LearningAvailable || !cfg.LearningEnabled || cfg.PolicyEnabled {
		t.Fatal("learning should not require a policy directory")
	}
	var state map[string]bool
	if admin.do("POST", learning, disable, &state) != 200 || !state["learningAvailable"] || state["learningEnabled"] || len(state) != 2 {
		t.Fatal("could not disable learning")
	}
	if admin.do("GET", path, nil, &cfg) != 200 || !cfg.LearningAvailable || cfg.LearningEnabled {
		t.Fatal("GET did not reflect saved preference")
	}
	a.cfg.SpamPolicyDir = t.TempDir()
	policy := spamPolicy{Threshold: 7.25, Allow: []string{" Sender+news@Example.test ", "sender+news@example.test"}, Block: []string{"BLOCK.test"}}
	if admin.do("POST", path, policy, &cfg) != 200 || !cfg.PolicyEnabled || len(cfg.Policy.Allow) != 1 || cfg.Policy.Allow[0] != "sender+news@example.test" || cfg.Policy.Revision == "" {
		t.Fatal("policy not saved")
	}
	if !cfg.LearningAvailable || cfg.LearningEnabled {
		t.Fatal("policy update changed learning preference")
	}
	if admin.do("POST", path, policy, nil) != 409 {
		t.Fatal("stale write")
	}
	stored, err := readSpamPolicy(a.cfg.SpamPolicyDir)
	if err != nil || stored.Block[0] != "block.test" || stored.Threshold != 7.25 {
		t.Fatalf("policy not durable: %v", err)
	}
	if admin.do("POST", path, stored, &cfg) != 200 || cfg.Policy.Revision == stored.Revision {
		t.Fatal("revision did not advance")
	}
	conflict := cfg.Policy
	conflict.Allow = []string{"Block.test"}
	if admin.do("POST", path, conflict, nil) != 400 {
		t.Fatal("accepted conflicting lists")
	}
	if err := os.WriteFile(filepath.Join(a.cfg.SpamPolicyDir, "policy.json"), []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	if admin.do("POST", path, cfg.Policy, nil) != 503 {
		t.Fatal("overwrote corrupt policy")
	}
}

func TestSpamPolicyValidation(t *testing.T) {
	for _, v := range []string{"", "localhost", "127.0.0.1", "@example.org", "example.org:443", "*.org", "display <a@b.org>", "a@b.org\r\nHeader: x", "x..y@b.org", strings.Repeat("s", 64) + ".test"} {
		if validSpamEntry(v) {
			t.Errorf("accepted %q", v)
		}
	}
	for _, v := range []float64{-1, 0, 1.123, 100.01} {
		p := spamPolicy{Threshold: v, Allow: []string{}, Block: []string{}}
		if p.normalize() {
			t.Errorf("accepted %v", v)
		}
	}
	p := spamPolicy{Threshold: 4.55, Block: []string{}, Allow: make([]string, 201)}
	if p.normalize() {
		t.Fatal("unbounded list")
	}
	p.Allow = nil
	if p.normalize() {
		t.Fatal("omitted list must not clear stored rules")
	}
}

func TestSpamScoreUsesDeliveryVerdict(t *testing.T) {
	read := func(value string, inSpam bool) *float64 {
		return readSpamScore(strings.NewReader("X-LanQin-Spam-Status: "+value+"\r\n\r\n"), inSpam)
	}
	if read("Yes, score=1.25", false) != nil || read("Yes, score=1.25", true) == nil || read("No, score=7.25", false) == nil {
		t.Fatal("hardcoded threshold or false positive reappeared")
	}
}
