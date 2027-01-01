package app

import (
	"bytes"
	"context"
	"encoding/json"
	"image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// Only a fixed path beneath the data directory is used. No user-controlled
// filenames, message identifiers or addresses are written to this cache.
const senderCacheLimit = 128

type senderCacheEntry struct {
	PNG     []byte
	Checked time.Time
}
type senderCacheItem struct {
	Domain  string    `json:"domain"`
	Found   bool      `json:"found"`
	Expires time.Time `json:"expires"`
}

func (e senderCacheEntry) expiry(p senderIconPolicy) time.Time {
	if len(e.PNG) == 0 {
		return e.Checked.Add(time.Duration(p.RetryHours) * time.Hour)
	}
	return e.Checked.Add(time.Duration(p.Days) * 24 * time.Hour)
}

type senderIconJob struct {
	domain, revision string
	epoch            uint64
}
type senderIconService struct {
	mu        sync.Mutex
	path      string
	cache     map[string]senderCacheEntry
	pending   map[string]bool
	queue     chan senderIconJob
	epoch     uint64
	cancel    context.CancelFunc
	transport http.RoundTripper
}

func (s *senderIconService) init(dir string) {
	s.path = filepath.Join(dir, "sender-icon-cache.json")
	s.transport = newMailImageTransport()
	s.cache = make(map[string]senderCacheEntry)
	s.pending = make(map[string]bool)
	s.queue = make(chan senderIconJob, 32)
	file, err := os.Open(s.path)
	if err != nil {
		return
	}
	defer file.Close()
	var entries map[string]senderCacheEntry
	if json.NewDecoder(io.LimitReader(file, 4<<20)).Decode(&entries) != nil || len(entries) > senderCacheLimit {
		return
	}
	for domain, e := range entries {
		if !autoIconDomain(domain) || e.Checked.After(time.Now()) || len(e.PNG) > 20<<10 {
			continue
		}
		if len(e.PNG) != 0 {
			cfg, err := png.DecodeConfig(bytes.NewReader(e.PNG))
			if err != nil || cfg.Width != 64 || cfg.Height != 64 {
				continue
			}
		}
		s.cache[domain] = e
	}
}

func (cfg senderIconSettings) canFetch(domain string) bool {
	return cfg.Policy.Enabled && cfg.Policy.Auto && cfg.Custom[domain].Name == "" &&
		!(cfg.Policy.Builtin && senderBrandForDomain(domain) != "") && autoIconDomain(domain)
}

func (s *senderIconService) icon(domain string, cfg senderIconSettings, now time.Time) []byte {
	s.mu.Lock()
	defer s.mu.Unlock()
	if e, ok := s.cache[domain]; ok && e.expiry(cfg.Policy).After(now) {
		return e.PNG
	}
	if !s.pending[domain] {
		select {
		case s.queue <- senderIconJob{domain, cfg.Revision, s.epoch}:
			s.pending[domain] = true
		default:
		}
	}
	return nil
}

func (s *senderIconService) list(policy senderIconPolicy, now time.Time) []senderCacheItem {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []senderCacheItem{}
	for domain, e := range s.cache {
		if expires := e.expiry(policy); expires.After(now) {
			out = append(out, senderCacheItem{domain, len(e.PNG) > 0, expires})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Domain < out[j].Domain })
	return out
}

func (s *senderIconService) cancelLocked() {
	s.epoch++
	if s.cancel != nil {
		s.cancel()
	}
	for len(s.queue) > 0 {
		select {
		case <-s.queue:
		default:
		}
	}
	clear(s.pending)
}

func (s *senderIconService) cancelPending() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cancelLocked()
}

func (s *senderIconService) clear() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cancelLocked()
	if err := os.Remove(s.path); err != nil && !os.IsNotExist(err) {
		return err
	}
	clear(s.cache)
	return nil
}

func (a *App) senderIconWorker(ctx context.Context) {
	// Serial fetches with a fixed start rate keep a burst of mail from becoming
	// a burst of outbound requests. Never block delivery on a website.
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case job := <-a.senderIcons.queue:
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
			}
			a.runSenderIconJob(ctx, job)
		}
	}
}

func (a *App) runSenderIconJob(parent context.Context, job senderIconJob) {
	s := &a.senderIcons
	s.mu.Lock()
	if job.epoch != s.epoch {
		s.mu.Unlock()
		return
	}
	ctx, cancel := context.WithCancel(parent)
	s.cancel = cancel
	s.mu.Unlock()
	defer func() {
		cancel()
		s.mu.Lock()
		if job.epoch == s.epoch {
			delete(s.pending, job.domain)
			s.cancel = nil
		}
		s.mu.Unlock()
	}()
	cfg, err := a.readSenderIcons(ctx)
	if err != nil || cfg.Revision != job.revision || !cfg.canFetch(job.domain) {
		return
	}
	data := fetchSenderIcon(ctx, s.transport, job.domain)
	if ctx.Err() != nil {
		return
	}
	cfg, err = a.readSenderIcons(ctx)
	if err != nil || cfg.Revision != job.revision || !cfg.canFetch(job.domain) {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.epoch != job.epoch || ctx.Err() != nil {
		return
	}
	if _, exists := s.cache[job.domain]; !exists && len(s.cache) >= senderCacheLimit {
		oldest := ""
		for d, e := range s.cache {
			if oldest == "" || e.Checked.Before(s.cache[oldest].Checked) {
				oldest = d
			}
		}
		delete(s.cache, oldest)
	}
	s.cache[job.domain] = senderCacheEntry{data, a.now().UTC()}
	if err := s.saveLocked(); err != nil {
		a.log.Warn("failed to persist sender icon cache")
	}
}

func (s *senderIconService) saveLocked() error {
	f, err := os.CreateTemp(filepath.Dir(s.path), ".sender-icons-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(s.cache)
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), s.path)
}
