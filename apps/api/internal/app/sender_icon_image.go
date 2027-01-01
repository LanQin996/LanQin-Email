package app

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/go-gfx/gfx/codec"
	"github.com/go-gfx/gfx/svg"
	"golang.org/x/image/draw"
)

var errSenderImage = errors.New("invalid sender icon")

// Only static vector geometry goes to the rasterizer. Never serve the original
// bytes, follow external references, or process an embedded image or stylesheet.
func staticSenderSVG(data []byte) bool {
	dec := xml.NewDecoder(bytes.NewReader(data))
	depth, count := 0, 0
	for {
		t, err := dec.Token()
		if err == io.EOF {
			return depth == 0 && count > 0
		}
		if err != nil {
			return false
		}
		switch el := t.(type) {
		case xml.Directive:
			return false
		case xml.ProcInst:
			if el.Target != "xml" || count > 0 {
				return false
			}
		case xml.StartElement:
			if depth == 0 && (count != 0 || el.Name.Local != "svg") || depth >= 24 || count >= 512 {
				return false
			}
			switch el.Name.Local {
			case "svg", "g", "path", "circle", "ellipse", "rect", "polygon", "polyline", "line", "title", "desc", "defs", "linearGradient", "radialGradient", "stop":
			default:
				return false
			}
			for _, att := range el.Attr {
				key := strings.ToLower(att.Name.Local)
				if strings.HasPrefix(key, "on") || key == "href" || key == "src" || key == "style" || key == "base" || strings.Contains(strings.ToLower(att.Value), "url(") && !strings.HasPrefix(att.Value, "url(#") {
					return false
				}
			}
			depth++
			count++
		case xml.EndElement:
			depth--
		case xml.CharData:
			if depth == 0 && len(bytes.TrimSpace(el)) > 0 {
				return false
			}
		}
	}
}

func normalizeSenderIcon(data []byte) (out []byte, err error) {
	// A corrupt file must not take down the background worker.
	defer func() {
		if recover() != nil {
			out, err = nil, errSenderImage
		}
	}()
	if len(data) == 0 || len(data) > maxFaviconSize {
		return nil, errSenderImage
	}
	var src image.Image
	switch codec.Sniff(data) {
	case codec.PNG, codec.JPEG, codec.WEBP, codec.ICO:
		decoded, err := codec.DecodeWith(data, codec.Options{TargetSize: 64, MaxPixels: 1024 * 1024})
		if err != nil {
			return nil, errSenderImage
		}
		src = decoded.ToNRGBA()
	default:
		if !staticSenderSVG(data) {
			return nil, errSenderImage
		}
		rendered, err := svg.Rasterize(string(data), svg.Options{
			Ink: color.RGBA{A: 255}, Scale: 1, MaxBytes: maxFaviconSize, MaxPixels: 1024 * 1024,
			MaxDepth: 24, MaxElements: 512, MaxSegments: 8192, MaxWork: 8 << 20,
		})
		if err != nil {
			return nil, errSenderImage
		}
		src = rendered.Image.ToNRGBA()
	}
	w, h := src.Bounds().Dx(), src.Bounds().Dy()
	if w < 1 || h < 1 || w > 4*h || h > 4*w {
		return nil, errSenderImage
	}
	dst := image.NewNRGBA(image.Rect(0, 0, 64, 64))
	side := max(w, h)
	x, y := (64-64*w/side)/2, (64-64*h/side)/2
	draw.ApproxBiLinear.Scale(dst, image.Rect(x, y, 64-x, 64-y), src, src.Bounds(), draw.Src, nil)
	for i := 3; i < len(dst.Pix); i += 4 {
		if dst.Pix[i] != 0 {
			var buf bytes.Buffer
			if err := png.Encode(&buf, dst); err != nil {
				return nil, errSenderImage
			}
			return buf.Bytes(), nil
		}
	}
	return nil, errSenderImage
}

// Never accept user-supplied URLs or scrape pages. Only the authenticated
// sender domain, standard HTTPS port and fixed icon paths are eligible.
func fetchSenderIcon(ctx context.Context, transport http.RoundTripper, domain string) []byte {
	if !autoIconDomain(domain) || transport == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	client := http.Client{Transport: transport, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		u := req.URL
		if len(via) > 2 || u.Scheme != "https" || u.User != nil || u.Host != domain || u.RawQuery != "" || u.RawPath != "" || !slices.Contains(iconPaths, u.Path) {
			return http.ErrUseLastResponse
		}
		req.Header.Del("Referer")
		return nil
	}}
	for _, path := range iconPaths {
		target := url.URL{Scheme: "https", Host: domain, Path: path}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
		if err != nil || ctx.Err() != nil {
			return nil
		}
		resp, err := client.Do(req)
		if err != nil {
			return nil
		}
		if resp.StatusCode != 200 || resp.ContentLength > maxFaviconSize {
			resp.Body.Close()
			if resp.StatusCode == 404 || resp.StatusCode == 410 {
				continue
			}
			return nil
		}
		data, err := io.ReadAll(io.LimitReader(resp.Body, maxFaviconSize+1))
		resp.Body.Close()
		if err != nil || len(data) > maxFaviconSize {
			return nil
		}
		if result, err := normalizeSenderIcon(data); err == nil {
			return result
		}
	}
	return nil
}

var iconPaths = []string{"/favicon.ico", "/favicon.png", "/favicon.svg", "/apple-touch-icon.png"}
