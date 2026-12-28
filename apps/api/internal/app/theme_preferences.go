package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"time"

	"github.com/go-chi/chi/v5"
)

const (
	themeAllowedPrefix = "appearance.allowed."
	userThemePrefix    = "appearance.user."
)

// Personal choices are a closed set, unlike site layouts which may also
// reference IDs compiled into a customized deployment.
func builtInPersonalTheme(id string) bool {
	switch id {
	case "classic", "workbench", "minimal", "ink":
		return true
	}
	return false
}

// Require exactly one non-null field. An omitted field must not reset a
// preference or revoke availability.
func decodeThemeField[T string | bool](r *http.Request, name string) (T, bool) {
	defer r.Body.Close()
	var zero T
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1024))
	if token, err := dec.Token(); err != nil || token != json.Delim('{') {
		return zero, false
	}
	if field, err := dec.Token(); err != nil || field != name {
		return zero, false
	}
	var value *T
	if err := dec.Decode(&value); err != nil || value == nil || dec.More() {
		return zero, false
	}
	if token, err := dec.Token(); err != nil || token != json.Delim('}') {
		return zero, false
	}
	_, err := dec.Token()
	return *value, err == io.EOF
}

// Never rely on a previously returned catalog or preference for access.
// Check the exact content ID and opt-in together, then reverify the archive.
func (a *App) readSelectableTheme(ctx context.Context, db themeReader, id string) ([]byte, error) {
	if !installedThemeID.MatchString(id) {
		return nil, errInvalidBundle
	}
	key := keyColumnSQL(a.cfg.DBDriver)
	query := "SELECT value FROM system_settings WHERE " + key + "=? AND EXISTS (SELECT 1 FROM system_settings WHERE " + key + "=? AND value='1')"
	var encoded string
	err := db.QueryRowContext(ctx, query, themeSettingPrefix+id, themeAllowedPrefix+id).Scan(&encoded)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errInvalidBundle
	}
	if err != nil {
		return nil, err
	}
	info, mod, err := decodeStoredTheme(encoded, id, a.themeKeys())
	if err != nil || !slices.Contains(info.Surfaces, "front") {
		return nil, errInvalidBundle
	}
	return mod, nil
}

func (a *App) handleGetPersonalTheme(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	ctx := r.Context()
	var id string
	query := "SELECT value FROM system_settings WHERE " + keyColumnSQL(a.cfg.DBDriver) + "=?"
	err := a.db.QueryRowContext(ctx, query, userThemePrefix+currentUser(r).ID).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		id, err = "", nil
	}
	if err == nil && id != "" && !builtInPersonalTheme(id) {
		_, err = a.readSelectableTheme(ctx, a.db, id)
		if errors.Is(err, errInvalidBundle) {
			id, err = "", nil
		}
	}
	if err != nil {
		respondError(w, 500, "theme storage unavailable")
		return
	}
	respondJSON(w, 200, map[string]string{"themeId": id})
}

func (a *App) handleSetPersonalTheme(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	id, ok := decodeThemeField[string](r, "themeId")
	if !ok || (id != "" && !builtInPersonalTheme(id) && !installedThemeID.MatchString(id)) {
		respondError(w, 400, "invalid theme")
		return
	}
	err := a.savePersonalTheme(r.Context(), currentUser(r).ID, id)
	switch {
	case errors.Is(err, errInvalidBundle):
		respondError(w, 400, "unavailable theme")
	case errors.Is(err, sql.ErrNoRows):
		respondError(w, 401, "authentication required")
	case err != nil:
		respondError(w, 500, "theme storage unavailable")
	default:
		respondJSON(w, 200, map[string]string{"themeId": id})
	}
}

func (a *App) clearPersonalTheme(ctx context.Context, tx *sql.Tx, userID string) error {
	_, err := tx.ExecContext(ctx, "DELETE FROM system_settings WHERE "+keyColumnSQL(a.cfg.DBDriver)+"=?", userThemePrefix+userID)
	return err
}

func (a *App) savePersonalTheme(ctx context.Context, userID, id string) error {
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	isBundle := id != "" && !builtInPersonalTheme(id)
	if isBundle {
		if err := a.lockThemeSelection(ctx, tx); err != nil {
			return err
		}
	}
	// Share the user-row lock with account deletion, so a request that
	// authenticated before deletion cannot recreate an orphan preference.
	if err := a.lockUserQuotaRowTx(ctx, tx, userID); err != nil {
		return err
	}
	var exists int
	if err := tx.QueryRowContext(ctx, "SELECT 1 FROM users WHERE id=? AND disabled=0", userID).Scan(&exists); err != nil {
		return err
	}
	if isBundle {
		if _, err := a.readSelectableTheme(ctx, tx, id); err != nil {
			return err
		}
	}
	if id == "" {
		err = a.clearPersonalTheme(ctx, tx, userID)
	} else {
		_, err = tx.ExecContext(ctx, systemSettingUpsertSQL(a.cfg.DBDriver), userThemePrefix+userID, id, a.now().UTC().Format(time.RFC3339Nano))
	}
	if err != nil {
		return err
	}
	return tx.Commit()
}

func (a *App) handleSetThemeAvailability(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	allowed, ok := decodeThemeField[bool](r, "allowed")
	if !ok || !installedThemeID.MatchString(id) {
		respondError(w, 400, "invalid theme availability")
		return
	}
	err := a.updateThemeAvailability(r.Context(), id, allowed)
	switch {
	case errors.Is(err, errInvalidBundle), errors.Is(err, sql.ErrNoRows):
		respondError(w, 400, "unavailable theme")
	case err != nil:
		respondError(w, 500, "theme storage unavailable")
	default:
		respondJSON(w, 200, map[string]bool{"ok": true})
	}
}

func (a *App) updateThemeAvailability(ctx context.Context, id string, allowed bool) error {
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := a.lockThemeSelection(ctx, tx); err != nil {
		return err
	}
	info, _, err := a.readReactTheme(ctx, tx, id)
	// Allow revoking an installed bundle even after its key is removed.
	if err != nil && (allowed || !errors.Is(err, errInvalidBundle)) {
		return err
	}
	if err == nil && !slices.Contains(info.Surfaces, "front") {
		return errInvalidBundle
	}
	if allowed {
		if _, err := tx.ExecContext(ctx, systemSettingUpsertSQL(a.cfg.DBDriver), themeAllowedPrefix+id, "1", a.now().UTC().Format(time.RFC3339Nano)); err != nil {
			return err
		}
	} else if err := a.revokePersonalTheme(ctx, tx, id); err != nil {
		return err
	}
	return tx.Commit()
}

// Clear matching preferences so re-enabling/reinstalling cannot revive them.
func (a *App) revokePersonalTheme(ctx context.Context, tx *sql.Tx, id string) error {
	key := keyColumnSQL(a.cfg.DBDriver)
	if _, err := tx.ExecContext(ctx, "DELETE FROM system_settings WHERE "+key+"=?", themeAllowedPrefix+id); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, "DELETE FROM system_settings WHERE "+key+" LIKE ? AND value=?", userThemePrefix+"%", id)
	return err
}
