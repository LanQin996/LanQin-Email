package app

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/emersion/go-msgauth/dkim"
)

// A synthetic signing key and in-memory DNS keep this test independent of the network.
func signedBrandFixture(t *testing.T, domain, addr string) ([]byte, func(context.Context, string) ([]string, error)) {
	t.Helper()
	pub, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	message := "From: Sample <" + addr + ">\r\nSubject: Fixture\r\nMessage-ID: <test@example.test>\r\n\r\nExample message\r\n"
	err = dkim.Sign(&buf, strings.NewReader(message), &dkim.SignOptions{Domain: domain, Selector: "fixture", Signer: key})
	if err != nil {
		t.Fatal(err)
	}
	return buf.Bytes(), func(ctx context.Context, name string) ([]string, error) {
		if name != "fixture._domainkey."+domain+"." {
			return nil, errors.New("unexpected DNS name")
		}
		return []string{"v=DKIM1; k=ed25519; p=" + base64.StdEncoding.EncodeToString(pub)}, nil
	}
}

func TestSenderBrandIdentity(t *testing.T) {
	const from = "notice@accounts.google.com"
	raw, dns := signedBrandFixture(t, "google.com", from)
	check := func(raw []byte, address, want string) {
		t.Helper()
		if got := verifySenderBrandWithLookup(t.Context(), raw, address, dns); got != want {
			t.Fatalf("brand = %q, want %q", got, want)
		}
	}
	check(raw, from, "google")
	check(bytes.Replace(raw, []byte("Example message"), []byte("Altered message"), 1), from, "")
	check(append([]byte("From: notice@accounts.google.com\r\n"), raw...), from, "")
	check(append([]byte("Subject: unsigned\r\n"), raw...), from, "")
	check(raw, "notice@github.com", "")
	check([]byte("From: notice@accounts.google.com\r\nAuthentication-Results: mx; dkim=pass; dmarc=pass\r\n\r\n"), from, "")
	for _, addr := range []string{"any@gmail.com", "any@qq.com", "any@outlook.com", "any@github.com.example.test", "any@unlisted.github.com", "any@notgithub.com", "a@b@github.com", "GitHub <a@example.test>"} {
		if senderBrandForAddress(addr) != "" {
			t.Errorf("unexpected brand for %q", addr)
		}
	}
	foreign, foreignDNS := signedBrandFixture(t, "example.test", from)
	if verifySenderBrandWithLookup(t.Context(), foreign, from, foreignDNS) != "" {
		t.Fatal("accepted unrelated signing domain")
	}
	if verifiedSenderBrand(from, "pass") != "" || verifiedSenderBrand(from, verifiedBrandPrefix+"apple") != "" || normalizeAuthStatus(verifiedBrandPrefix+"google") != "unknown" {
		t.Fatal("accepted untrusted status")
	}
}

func TestSenderBrandReadPaths(t *testing.T) {
	a := newTestApp(t)
	_, mb := defaultAdminUserAndMailbox(t, a)
	folder, err := a.ensureFolder(t.Context(), mb.ID, "Inbox")
	if err != nil {
		t.Fatal(err)
	}
	from := "notifications@github.com"
	raw, dns := signedBrandFixture(t, "github.com", from)
	msg, _, err := a.parseMaildirMessage(raw, mb.Address)
	if err != nil {
		t.Fatal(err)
	}
	msg.MailboxID, msg.FolderID = mb.ID, folder
	msg.senderBrand = verifySenderBrandWithLookup(t.Context(), raw, msg.From, dns)
	id, err := a.insertMessage(t.Context(), msg, nil)
	if err != nil {
		t.Fatal(err)
	}
	detail, err := a.messageByID(t.Context(), id, true)
	if err != nil || detail.SenderBrand != "github" || detail.Authentication.DKIM != "pass" {
		t.Fatalf("unexpected detail or error: %v", err)
	}
	ts := httptest.NewServer(a.Router())
	defer ts.Close()
	c := &testClient{t: t, server: ts}
	if c.do("POST", "/api/auth/login", map[string]string{"email": a.cfg.AdminEmail, "password": a.cfg.AdminPassword}, nil) != 200 {
		t.Fatal("sign in")
	}
	for _, path := range []string{"/api/mail/messages?folder=Inbox", "/api/mail/threads", "/api/mail/messages/" + id + "/thread", "/api/admin/messages"} {
		var result struct {
			Items []MailMessage `json:"items"`
		}
		if c.do("GET", path, nil, &result) != 200 {
			t.Fatalf("list %s failed", path)
		}
		found := false
		for _, row := range result.Items {
			if row.ID == id {
				found = row.SenderBrand == "github"
			}
		}
		if !found {
			t.Errorf("missing brand in %s", path)
		}
	}
}
