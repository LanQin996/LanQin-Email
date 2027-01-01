package app

import (
	"database/sql"
	"errors"
	"testing"
)

func TestStaticSystemSettingSQL(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	assertStaticSystemSettingSQL(t, a)
}

func assertStaticSystemSettingSQL(t *testing.T, a *App) {
	t.Helper()
	ctx := t.Context()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	// A key and value containing SQL syntax must be treated literally, even
	// when a caller uses a transaction and tests compare-and-swap semantics.
	key, value := "fixture_' OR 1=1 --", "initial_' value"
	now := "2026-01-01T00:00:00Z"
	driver := a.cfg.DBDriver
	expectRows := func(result sql.Result, err error, expected int64) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		rows, err := result.RowsAffected()
		if err != nil || rows != expected {
			t.Fatalf("rows=%d err=%v, want %d", rows, err, expected)
		}
	}
	expectValue := func(wanted string) {
		t.Helper()
		var got string
		if err := readSystemSetting(ctx, tx, driver, key).Scan(&got); err != nil || got != wanted {
			t.Fatalf("value=%q err=%v, want %q", got, err, wanted)
		}
	}
	var unused string
	if err := readSystemSetting(ctx, tx, driver, key).Scan(&unused); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("new key: %v", err)
	}
	result, err := insertSystemSettingIfAbsent(ctx, tx, driver, key, value, now)
	expectRows(result, err, 1)
	result, err = insertSystemSettingIfAbsent(ctx, tx, driver, key, "duplicate", now)
	expectRows(result, err, 0)
	expectValue(value)
	result, err = updateSystemSettingCAS(ctx, tx, driver, key, "wrong", now, "stale")
	expectRows(result, err, 0)
	expectValue(value)
	result, err = updateSystemSettingCAS(ctx, tx, driver, key, "changed", now, value)
	expectRows(result, err, 1)
	expectValue("changed")
	if _, err = upsertSystemSetting(ctx, tx, driver, key, "upserted", now); err != nil {
		t.Fatal(err)
	}
	expectValue("upserted")
}
