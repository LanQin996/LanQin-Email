package app

import (
	"context"
	"database/sql"
)

// Keep SQL statements static; select the database dialect without interpolating
// identifiers or values. Both *sql.DB and *sql.Tx implement these interfaces.
type systemSettingQueryer interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

type systemSettingExecer interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

func readSystemSetting(ctx context.Context, db systemSettingQueryer, driver, key string) *sql.Row {
	if sqlDialect(driver) == databaseDriverMySQL {
		return db.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE `key`=?", key)
	}
	return db.QueryRowContext(ctx, "SELECT value FROM system_settings WHERE key=?", key)
}

func insertSystemSettingIfAbsent(ctx context.Context, db systemSettingExecer, driver, key, value, now string) (sql.Result, error) {
	switch sqlDialect(driver) {
	case databaseDriverMySQL:
		return db.ExecContext(ctx, "INSERT IGNORE INTO system_settings(`key`,value,updated_at) VALUES(?,?,?)", key, value, now)
	case databaseDriverPostgres:
		return db.ExecContext(ctx, "INSERT INTO system_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT (key) DO NOTHING", key, value, now)
	default:
		return db.ExecContext(ctx, "INSERT OR IGNORE INTO system_settings(key,value,updated_at) VALUES(?,?,?)", key, value, now)
	}
}

func upsertSystemSetting(ctx context.Context, db systemSettingExecer, driver, key, value, now string) (sql.Result, error) {
	if sqlDialect(driver) == databaseDriverMySQL {
		return db.ExecContext(ctx, "INSERT INTO system_settings(`key`,value,updated_at) VALUES(?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value),updated_at=VALUES(updated_at)", key, value, now)
	}
	return db.ExecContext(ctx, "INSERT INTO system_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at", key, value, now)
}

func updateSystemSettingCAS(ctx context.Context, db systemSettingExecer, driver, key, value, now, expected string) (sql.Result, error) {
	if sqlDialect(driver) == databaseDriverMySQL {
		return db.ExecContext(ctx, "UPDATE system_settings SET value=?,updated_at=? WHERE `key`=? AND value=?", value, now, key, expected)
	}
	return db.ExecContext(ctx, "UPDATE system_settings SET value=?,updated_at=? WHERE key=? AND value=?", value, now, key, expected)
}
