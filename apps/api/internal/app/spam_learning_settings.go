package app

import (
	"context"
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const spamLearningFile = "spam-learning.json"

type spamLearningState struct {
	LearningAvailable bool `json:"learningAvailable"`
	LearningEnabled   bool `json:"learningEnabled"`
}

type spamLearningPreference struct {
	Enabled bool `json:"enabled"`
}

func (a *App) spamLearningAvailable() bool {
	return (a.cfg.SpamLearning || a.cfg.SpamLearningAuto) &&
		strings.TrimSpace(a.cfg.MaildirRoot) != "" && strings.TrimSpace(a.cfg.DataDir) != ""
}

// Only a missing preference inherits the deployment default. Never enable
// training on a corrupt file, an inaccessible data directory or a symlink.
func (a *App) spamLearningState() spamLearningState {
	state := spamLearningState{LearningAvailable: a.spamLearningAvailable()}
	if !state.LearningAvailable {
		return state
	}
	root, err := os.OpenRoot(a.cfg.DataDir)
	if err != nil {
		return state
	}
	defer root.Close()
	info, err := root.Lstat(spamLearningFile)
	if errors.Is(err, os.ErrNotExist) {
		state.LearningEnabled = a.cfg.SpamLearning
		return state
	}
	if err != nil || !info.Mode().IsRegular() || info.Size() > 1024 {
		return state
	}
	file, err := root.Open(spamLearningFile)
	if err != nil {
		return state
	}
	defer file.Close()
	if opened, err := file.Stat(); err == nil && os.SameFile(info, opened) {
		state.LearningEnabled = spamLearnField(http.MaxBytesReader(nil, file, 1024), "enabled") == true
	}
	return state
}

func spamControllerReady(ctx context.Context, transport http.RoundTripper) bool {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://127.0.0.1:11334/ping", http.NoBody)
	if err != nil {
		return false
	}
	resp, err := transport.RoundTrip(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false
	}
	body, err := io.ReadAll(http.MaxBytesReader(nil, resp.Body, 32))
	return err == nil && strings.TrimSpace(string(body)) == "pong"
}

func (a *App) handleSpamLearning(w http.ResponseWriter, r *http.Request) {
	a.serveSpamLearning(w, r, spamControllerTransport())
}

func (a *App) serveSpamLearning(w http.ResponseWriter, r *http.Request, transport http.RoundTripper) {
	w.Header().Set("Cache-Control", "private, no-store")
	user := currentUser(r)
	if user == nil || user.Role != "admin" {
		respondError(w, http.StatusForbidden, "super administrator required")
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		respondError(w, http.StatusMethodNotAllowed, "POST required")
		return
	}
	if !a.spamRequestAllowed(r) {
		respondError(w, http.StatusForbidden, "cross-origin request denied")
		return
	}
	const unavailable = "spam learning unavailable"
	if !a.spamLearningAvailable() {
		respondError(w, http.StatusServiceUnavailable, unavailable)
		return
	}
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		respondError(w, http.StatusBadRequest, "JSON required")
		return
	}
	enabled, ok := spamLearnField(http.MaxBytesReader(w, r.Body, 1024), "enabled").(bool)
	if !ok {
		respondError(w, http.StatusBadRequest, "invalid learning setting")
		return
	}

	// A successful disable must also fence off in-flight training. Never
	// require the controller to be online to stop accepting new samples.
	spamLearnMu.Lock()
	defer spamLearnMu.Unlock()
	if (enabled && !spamControllerReady(r.Context(), transport)) || r.Context().Err() != nil {
		respondError(w, http.StatusServiceUnavailable, unavailable)
		return
	}
	info, err := os.Lstat(filepath.Join(a.cfg.DataDir, spamLearningFile))
	if (err == nil && !info.Mode().IsRegular()) || (err != nil && !errors.Is(err, os.ErrNotExist)) {
		respondError(w, http.StatusServiceUnavailable, unavailable)
		return
	}
	if err := writeSpamJSON(a.cfg.DataDir, spamLearningFile, 0600, spamLearningPreference{Enabled: enabled}); err != nil {
		respondError(w, http.StatusServiceUnavailable, unavailable)
		return
	}
	a.log.Info("manual spam learning updated", "actor_ref", hashToken(user.ID)[:16], "enabled", enabled)
	respondJSON(w, http.StatusOK, spamLearningState{LearningAvailable: true, LearningEnabled: enabled})
}
