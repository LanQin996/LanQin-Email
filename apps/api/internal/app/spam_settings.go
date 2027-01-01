package app

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"mime"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const maxSpamPolicySize = 160 << 10

type spamPolicy struct {
	Threshold float64  `json:"threshold"`
	Allow     []string `json:"allow"`
	Block     []string `json:"block"`
	Revision  string   `json:"revision"`
}

type spamStats struct {
	Inbox      int64 `json:"inbox"`
	Spam       int64 `json:"spam"`
	UnreadSpam int64 `json:"unreadSpam"`
}

type spamSettings struct {
	Policy        spamPolicy `json:"policy"`
	Stats         spamStats  `json:"stats"`
	PolicyEnabled bool       `json:"policyEnabled"`
	spamLearningState
}

// The lists match the single MIME From address or its exact domain. Never
// translate a wildcard, display name or malformed address into a broader rule.
func validSpamEntry(value string) bool {
	domain := value
	if local, host, ok := strings.Cut(value, "@"); ok {
		if len(local) > 64 || localPartRe.MatchString(local) || !validRecipientAddress(value) {
			return false
		}
		domain = host
	}
	if len(domain) > 253 || !strings.Contains(domain, ".") || !domainRe.MatchString(domain) || net.ParseIP(domain) != nil {
		return false
	}
	for _, label := range strings.Split(domain, ".") {
		if len(label) > 63 {
			return false
		}
	}
	return true
}

func (p *spamPolicy) normalize() bool {
	if p.Threshold < 1 || p.Threshold > 100 || math.Round(p.Threshold*100)/100 != p.Threshold {
		return false
	}
	seen := make(map[string]int)
	for i, list := range []*[]string{&p.Allow, &p.Block} {
		if *list == nil || len(*list) > 200 {
			return false
		}
		out := make([]string, 0, len(*list))
		for _, raw := range *list {
			value := strings.ToLower(strings.TrimSpace(raw))
			if !validSpamEntry(value) {
				return false
			}
			if prev, ok := seen[value]; ok {
				if prev != i {
					return false
				}
				continue
			}
			seen[value] = i
			out = append(out, value)
		}
		*list = out
	}
	return true
}

// The file is the single source of truth for the API and Rspamd. No SQL
// mirror or daemon reload is required. The directory is operator-owned.
func readSpamPolicy(dir string) (spamPolicy, error) {
	def := spamPolicy{Threshold: 6, Allow: []string{}, Block: []string{}}
	if dir == "" {
		return def, nil
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return spamPolicy{}, err
	}
	defer root.Close()
	info, err := root.Lstat("policy.json")
	if errors.Is(err, os.ErrNotExist) {
		return def, nil
	}
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxSpamPolicySize {
		return spamPolicy{}, errors.New("invalid spam policy file")
	}
	data, err := root.ReadFile("policy.json")
	var policy spamPolicy
	if err != nil || json.Unmarshal(data, &policy) != nil || policy.Revision == "" || !policy.normalize() {
		return spamPolicy{}, errors.New("invalid spam policy")
	}
	return policy, nil
}

func writeSpamJSON(dir, name string, mode os.FileMode, value any) error {
	tmp, err := os.CreateTemp(dir, ".spam-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if err = tmp.Chmod(mode); err == nil {
		err = json.NewEncoder(tmp).Encode(value)
	}
	if err == nil {
		err = tmp.Sync()
	}
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(tmp.Name(), filepath.Join(dir, name))
}

// Current inventory, not historical detections. Exclude imported IMAP
// messages even if their local copy was moved to a standard folder.
func (a *App) spamInventory(ctx context.Context) (spamStats, error) {
	var s spamStats
	err := a.db.QueryRowContext(ctx, `SELECT
		COUNT(CASE WHEN f.name='Inbox' THEN 1 END),
		COUNT(CASE WHEN f.name='Spam' THEN 1 END),
		COUNT(CASE WHEN f.name='Spam' AND m.is_read=0 THEN 1 END)
		FROM folders f JOIN messages m ON m.folder_id=f.id AND m.mailbox_id=f.mailbox_id
		WHERE f.name IN ('Inbox','Spam') AND NOT EXISTS
		(SELECT 1 FROM external_imap_messages em WHERE em.local_message_id<>'' AND em.local_message_id=m.id)`).Scan(&s.Inbox, &s.Spam, &s.UnreadSpam)
	return s, err
}

func (a *App) spamRequestAllowed(r *http.Request) bool {
	csrf := http.NewCrossOriginProtection()
	if origin := strings.TrimSuffix(a.cfg.PublicBaseURL, "/"); origin != "" {
		_ = csrf.AddTrustedOrigin(origin)
	}
	return r.Header.Get("Sec-Fetch-Site") != "cross-site" && csrf.Check(r) == nil
}

func (a *App) handleSpamSettings(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	dir := a.cfg.SpamPolicyDir
	var next spamPolicy
	if r.Method == http.MethodPost {
		if dir == "" {
			respondError(w, 503, "spam policy disabled")
			return
		}
		if !a.spamRequestAllowed(r) {
			respondError(w, 403, "cross-origin request denied")
			return
		}
		media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxSpamPolicySize))
		decoder.DisallowUnknownFields()
		if media != "application/json" || decoder.Decode(&next) != nil || decoder.Decode(new(any)) != io.EOF || !next.normalize() {
			respondError(w, 400, "invalid spam policy")
			return
		}
	}
	stats, err := a.spamInventory(r.Context())
	if err != nil {
		respondError(w, 500, "spam statistics unavailable")
		return
	}
	if r.Method == http.MethodPost {
		a.spamPolicyMu.Lock()
		defer a.spamPolicyMu.Unlock()
	}
	policy, err := readSpamPolicy(dir)
	if err != nil {
		respondError(w, 503, "spam policy unavailable")
		return
	}
	if r.Method == http.MethodPost {
		if next.Revision != policy.Revision {
			respondError(w, 409, "spam policy changed")
			return
		}
		next.Revision = newID("spam")
		// The setgid policy directory gives the scanner group read-only access.
		if err := writeSpamJSON(dir, "policy.json", 0640, next); err != nil {
			respondError(w, 503, "spam policy write failed")
			return
		}
		policy = next
		a.log.Info("spam policy updated", "actor_ref", hashToken(currentUser(r).ID)[:16], "threshold", policy.Threshold, "allowed", len(policy.Allow), "blocked", len(policy.Block))
	}
	respondJSON(w, 200, spamSettings{Policy: policy, Stats: stats, PolicyEnabled: dir != "", spamLearningState: a.spamLearningState()})
}
