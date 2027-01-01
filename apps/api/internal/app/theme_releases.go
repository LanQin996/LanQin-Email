package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strings"
	"time"
)

type themeReleaseRequest struct {
	Repo  string `json:"repo"`
	Tag   string `json:"tag"`
	Asset int64  `json:"asset"`
}
type themeReleaseAsset struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Size int64  `json:"size"`
}
type themeRelease struct {
	Prerelease bool                `json:"prerelease"`
	Tag        string              `json:"tag_name"`
	Assets     []themeReleaseAsset `json:"assets"`
	Draft      bool                `json:"draft"`
}

var themeRepoPattern = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$")
var themeTagPattern = regexp.MustCompile("^[a-zA-Z0-9_][a-zA-Z0-9_.+-]{0,127}$")
var errThemeRateLimit = errors.New("GitHub request limit reached")

func respondThemeRemoteError(w http.ResponseWriter, err error, status int, message string) {
	switch {
	case errors.Is(err, errThemeRateLimit):
		respondError(w, http.StatusTooManyRequests, errThemeRateLimit.Error())
	case errors.Is(err, errMarketOffline):
		respondError(w, http.StatusForbidden, errMarketOffline.Error())
	default:
		respondError(w, status, message)
	}
}

func themeGitHubClient() *http.Client {
	return &http.Client{
		Transport: &http.Transport{DialContext: dialPublicHost, DisableKeepAlives: true, TLSHandshakeTimeout: 5 * time.Second, MaxResponseHeaderBytes: 32 << 10},
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) > 2 || req.URL.User != nil || req.URL.Scheme != "https" ||
				(req.URL.Host != "release-assets.githubusercontent.com" && req.URL.Host != "objects.githubusercontent.com") {
				return errors.New("invalid release asset redirect")
			}
			return nil
		},
	}
}

func fetchThemeResource(ctx context.Context, client *http.Client, path, accept string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.github.com/repos/"+path, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("User-Agent", "LanQin-Theme-Installer")
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusTooManyRequests || (res.StatusCode == http.StatusForbidden &&
		(res.Header.Get("X-RateLimit-Remaining") == "0" || res.Header.Get("Retry-After") != "")) {
		return nil, errThemeRateLimit
	}
	if res.StatusCode != 200 || res.ContentLength > limit {
		return nil, errors.New("release unavailable")
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || int64(len(raw)) > limit {
		return nil, errors.New("invalid release response")
	}
	return raw, nil
}

func (a *App) handleThemeRelease(w http.ResponseWriter, r *http.Request) {
	a.githubTheme(w, r, themeGitHubClient(), false)
}
func (a *App) handleInstallGitHubTheme(w http.ResponseWriter, r *http.Request) {
	a.githubTheme(w, r, themeGitHubClient(), true)
}

func (a *App) githubTheme(w http.ResponseWriter, r *http.Request, client *http.Client, install bool) {
	if !a.allowRemoteTheme(w, r) {
		return
	}
	client = a.guardedThemeClient(client)
	if media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || media != "application/json" {
		respondError(w, http.StatusUnsupportedMediaType, "expected application/json")
		return
	}
	var input themeReleaseRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil || dec.Decode(new(any)) != io.EOF || !themeRepoPattern.MatchString(input.Repo) ||
		(input.Tag != "" && !themeTagPattern.MatchString(input.Tag)) || (install && input.Asset <= 0) {
		respondError(w, 400, "invalid release request")
		return
	}
	if len(a.themeKeys()) == 0 {
		respondError(w, 422, "no trusted publishers")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	base := input.Repo + "/releases/"
	path := base + "latest"
	if input.Tag != "" {
		path = base + "tags/" + input.Tag
	}
	raw, err := fetchThemeResource(ctx, client, path, "application/vnd.github+json", 2<<20)
	var release themeRelease
	if err != nil || json.Unmarshal(raw, &release) != nil || release.Draft || !themeTagPattern.MatchString(release.Tag) || (input.Tag != "" && input.Tag != release.Tag) {
		respondThemeRemoteError(w, err, 502, "release unavailable")
		return
	}
	items := []themeReleaseAsset{}
	official := strings.EqualFold(input.Repo, marketRepository) || strings.EqualFold(input.Repo, legacyMarketRepository)
	for _, asset := range release.Assets {
		// The SDK is source, and official packages have a separate pinned catalog.
		if strings.HasPrefix(strings.ToLower(asset.Name), "lanqin-react-theme-starter-") ||
			(official && strings.HasPrefix(asset.Name, marketAssetPrefix)) {
			continue
		}
		if asset.ID <= 0 || asset.Size <= 0 || asset.Size > maxThemeZip || !strings.HasSuffix(strings.ToLower(asset.Name), ".zip") {
			continue
		}
		if install && asset.ID == input.Asset {
			zip, err := fetchThemeResource(ctx, client, fmt.Sprintf("%sassets/%d", base, asset.ID), "application/octet-stream", maxThemeZip)
			if err != nil || int64(len(zip)) != asset.Size {
				respondThemeRemoteError(w, err, 502, "asset unavailable")
				return
			}
			a.installReactTheme(w, r, zip)
			return
		}
		items = append(items, asset)
	}
	if install {
		respondError(w, 404, "asset not found")
		return
	}
	respondJSON(w, 200, map[string]any{"tag": release.Tag, "items": items})
}
