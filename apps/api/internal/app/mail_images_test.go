package app

import (
	"bytes"
	"context"
	"encoding/base64"
	"io"
	"net/http"
	"testing"
	"time"
)

const imageTestSource = "http://img.example.test/logo?a=1&b=2"
const imageTestHTML = `<img src="http://img.example.test/logo?a=1&amp;b=2"><img src="https://img.example.test/secure"><img src="//img.example.test/banner">`
const imageTestPNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="

type imageRoundTrip func(*http.Request) (*http.Response, error)

func (f imageRoundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func imageResponse(data []byte) *http.Response {
	return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(data)), ContentLength: -1}
}

func mockMailImages(a *App) {
	a.mailImageTransport = imageRoundTrip(func(r *http.Request) (*http.Response, error) {
		data, _ := base64.StdEncoding.DecodeString(imageTestPNG)
		return imageResponse(data), nil
	})
}

func checkMailImage(t *testing.T, c *testClient, path, source string, want int) {
	t.Helper()
	var images []string
	var out any
	if want == 200 {
		out = &images
	}
	sources := []string{source, "https://img.example.test/secure", "//img.example.test/banner"}
	if code := c.do("POST", path+"/remote-images", map[string][]string{"sources": sources}, out); code != want {
		t.Fatalf("remote image: status %d, want %d", code, want)
	}
	if want == 200 && len(images) != len(sources) {
		t.Fatal("incomplete image response")
	}
	for _, data := range images {
		if data != "data:image/png;base64,"+imageTestPNG {
			t.Fatal("expected PNG response")
		}
	}
}

func TestMailImageLimits(t *testing.T) {
	var limit mailImageLimiter
	now := time.Now()
	for range 3 {
		if !limit.acquire("first", 20, now) {
			t.Fatal("early limit")
		}
		limit.release()
	}
	if limit.acquire("first", 1, now) || !limit.acquire("second", 1, now) || !limit.acquire("first", 1, now.Add(time.Minute)) {
		t.Fatal("incorrect per-user limits")
	}
}

func TestMailImagePolicy(t *testing.T) {
	const relative = "//img.example.test/picture"
	const secure = "https://img.example.test/picture"
	const body = `<picture><img src="//img.example.test/picture"></picture>`
	if !mailImageSources(body, []string{relative}) || mailImageURL(relative) != secure ||
		mailImageSources(body, []string{secure}) || !mailImageSources(`<img src="`+secure+`">`, []string{secure}) {
		t.Fatal("HTTPS selection must match an original image attribute")
	}
	for _, src := range []string{"file:///tmp/private", "data:image/svg+xml,invalid", "/api/mail", "https://user@img.test/logo", "//img.test:8080/logo"} {
		if mailImageSources(`<img src="`+src+`">`, []string{src}) {
			t.Fatal("unexpected protected image source")
		}
	}
	if !mailImageSources(imageTestHTML, []string{imageTestSource}) ||
		mailImageSources(`<a href="`+imageTestSource+`">link</a>`, []string{imageTestSource}) ||
		mailImageSources(imageTestHTML, []string{imageTestSource, imageTestSource}) {
		t.Fatal("incorrect source matching")
	}
	for _, addr := range []string{"127.0.0.1:80", "[::1]:80", "169.254.169.254:80", "100.64.1.1:80", "10.0.0.1:443"} {
		if conn, err := newMailImageTransport().DialContext(t.Context(), "tcp", addr); err == nil {
			conn.Close()
			t.Fatal("accepted non-public host")
		}
	}
	png, _ := base64.StdEncoding.DecodeString(imageTestPNG)
	calls := 0
	mock := imageRoundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		for _, h := range []string{"Cookie", "Authorization", "Referer"} {
			if r.Header.Get(h) != "" {
				t.Errorf("forwarded %s", h)
			}
		}
		if r.URL.Path == "/logo" {
			resp := imageResponse(nil)
			resp.StatusCode = 302
			resp.Header.Set("Location", "https://cdn.example.test/img")
			return resp, nil
		}
		return imageResponse(png), nil
	})
	for _, src := range []string{"file:///tmp/img", "http://img.test:8080/x", "http://a@img.test/x"} {
		fetchMailImage(t.Context(), mock, src, 1024)
	}
	if calls != 0 {
		t.Fatal("invalid target reached transport")
	}
	if _, kind := fetchMailImage(t.Context(), mock, imageTestSource, 1024); kind != "png" || calls != 2 {
		t.Fatal("expected safe redirect")
	}
	for _, data := range [][]byte{[]byte("<svg/>"), []byte("<html>"), png[:30], make([]byte, 1025)} {
		bad := imageRoundTrip(func(*http.Request) (*http.Response, error) { return imageResponse(data), nil })
		if _, kind := fetchMailImage(t.Context(), bad, imageTestSource, 1024); kind != "" {
			t.Fatal("accepted invalid image")
		}
	}
	if _, kind := fetchMailImage(t.Context(), mock, imageTestSource, len(png)-1); kind != "" {
		t.Fatal("size cap ignored")
	}
	for _, dest := range []string{"http://127.0.0.1/image", "http://img.test:25/image", "https://[::1]/image"} {
		redirect := imageRoundTrip(func(r *http.Request) (*http.Response, error) {
			if r.URL.Hostname() != "img.example.test" {
				return newMailImageTransport().RoundTrip(r)
			}
			resp := imageResponse(nil)
			resp.StatusCode = 302
			resp.Header.Set("Location", dest)
			return resp, nil
		})
		if _, kind := fetchMailImage(t.Context(), redirect, imageTestSource, 1024); kind != "" {
			t.Fatal("unsafe redirect")
		}
	}
}

type imageIMAP struct{ externalIMAPSyncTestClient }

func (c *imageIMAP) openExternalIMAPClient(context.Context, externalIMAPAccountRecord) (externalIMAPClient, error) {
	return c, nil
}
func (c *imageIMAP) FetchRaw(context.Context, string, uint32) ([]byte, externalIMAPRemoteMessage, error) {
	return []byte("Content-Type: text/html\r\n\r\n" + imageTestHTML), externalIMAPRemoteMessage{}, nil
}
