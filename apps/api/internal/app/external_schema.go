package app

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"strings"
	"time"
)

const externalSchemaVersion = 12

var externalSchemaTables = []string{
	"domain_collections",
	"domain_collection_audit",
	"local_delivery_jobs",
	"aliases",
	"api_tokens",
	"attachments",
	"blocked_senders",
	"contacts",
	"delivery_events",
	"domains",
	"external_imap_accounts",
	"external_imap_folder_states",
	"external_imap_messages",
	"external_imap_sync_runs",
	"folders",
	"imap_events",
	"login_challenges",
	"login_rate_limits",
	"oauth_identities",
	"oauth_login_states",
	"oauth_registration_challenges",
	"registration_invites",
	"mail_labels",
	"mail_rules",
	"mail_signatures",
	"mail_templates",
	"mailbox_share_audit_events",
	"mailbox_share_folders",
	"mailbox_share_labels",
	"mailbox_shares",
	"mailboxes",
	"mailbox_creation_events",
	"message_labels",
	"messages",
	"permission_groups",
	"pop3_events",
	"scheduled_sends",
	"schema_migrations",
	"send_as_grants",
	"send_audit_events",
	"send_idempotency_keys",
	"send_queue",
	"sent_message_dedupe_keys",
	"sessions",
	"smtp_send_events",
	"status_webhook_outbox",
	"system_settings",
	"telegram_notification_outbox",
	"telegram_notification_settings",
	"user_permission_groups",
	"users",
	"user_notifications",
	"mailbox_push_requests",
}

// initializeExternalSchema initializes an empty PostgreSQL or MySQL database.
// Existing unversioned databases are intentionally rejected: importing SQLite
// data requires an explicit data migration and must never happen at startup.
func initializeExternalSchema(ctx context.Context, db *sql.DB, driver string) error {
	conn, err := db.Conn(ctx)
	if err != nil {
		return fmt.Errorf("external schema: reserve connection: %w", err)
	}
	defer conn.Close()
	return initializeExternalSchemaOnConn(ctx, conn, driver, false)
}

// A native restore holds this same connection's schema lock until row import
// commits, and requires an empty database rather than migrating existing data.
func initializeExternalSchemaOnConn(ctx context.Context, conn *sql.Conn, driver string, requireEmpty bool) error {
	driver = strings.ToLower(strings.TrimSpace(driver))
	var statements []string
	var migrationName string
	switch driver {
	case databaseDriverPostgres:
		statements = postgresFreshSchema()
		migrationName = "external_schema_v1_postgres"
	case databaseDriverMySQL:
		statements = mysqlFreshSchema()
		migrationName = "external_schema_v1_mysql"
	default:
		return fmt.Errorf("external schema: unsupported database driver %q", driver)
	}

	unlock, err := lockExternalSchema(ctx, conn, driver)
	if err != nil {
		return err
	}
	defer unlock()

	tables, err := listExternalSchemaTables(ctx, conn, driver)
	if err != nil {
		return err
	}
	if requireEmpty && len(tables) != 0 {
		return errNativeDatabaseBackup
	}
	if len(tables) != 0 {
		if err := migrateExternalSchemaV2(ctx, conn, driver, tables, migrationName); err != nil {
			return err
		}
		tables, err = listExternalSchemaTables(ctx, conn, driver)
		if err != nil {
			return err
		}
		if err := migrateExternalSchemaV3(ctx, conn, driver, tables); err != nil {
			return err
		}
		tables, err = listExternalSchemaTables(ctx, conn, driver)
		if err != nil {
			return err
		}
		if err := migrateExternalSchemaV4(ctx, conn, driver, tables); err != nil {
			return err
		}
		tables, err = listExternalSchemaTables(ctx, conn, driver)
		if err != nil {
			return err
		}
		if err := migrateExternalSchemaV5(ctx, conn, driver, tables); err != nil {
			return err
		}
		tables, err = listExternalSchemaTables(ctx, conn, driver)
		if err != nil {
			return err
		}
		if err := migrateExternalSchemaV6(ctx, conn, driver); err != nil {
			return err
		}
		if err := migrateExternalSchemaV7(ctx, conn, driver); err != nil {
			return err
		}
		if err := migrateExternalSchemaV8(ctx, conn, driver); err != nil {
			return err
		}
		tables, err = listExternalSchemaTables(ctx, conn, driver)
		if err != nil {
			return err
		}
		if err := migrateExternalSchemaV9(ctx, conn, driver, tables); err != nil {
			return err
		}
		if err := migrateExternalSchemaV10(ctx, conn, driver); err != nil {
			return err
		}
		if err := migrateExternalSchemaV11(ctx, conn, driver); err != nil {
			return err
		}
		if err := migrateExternalSchemaV12(ctx, conn, driver); err != nil {
			return err
		}
		pushTable := strings.Replace(mailboxPushExternalTable(driver), "CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1)
		if _, err := conn.ExecContext(ctx, pushTable); err != nil {
			return err
		}
		idx := `CREATE INDEX IF NOT EXISTS idx_mailbox_push_recipient ON mailbox_push_requests(to_user_id,status,created_at DESC)`
		if driver == databaseDriverMySQL {
			idx = `CREATE INDEX idx_mailbox_push_recipient ON mailbox_push_requests(to_user_id,status,created_at)`
		}
		if _, err := conn.ExecContext(ctx, idx); err != nil && !(driver == databaseDriverMySQL && strings.Contains(strings.ToLower(err.Error()), "duplicate key name")) {
			return err
		}
		if driver == databaseDriverPostgres {
			if _, err := conn.ExecContext(ctx, `CREATE UNIQUE INDEX IF NOT EXISTS idx_mailbox_push_one_pending ON mailbox_push_requests(mailbox_id) WHERE status='pending'`); err != nil {
				return err
			}
		} else {
			if _, err := conn.ExecContext(ctx, `ALTER TABLE mailbox_push_requests ADD COLUMN pending_mailbox_id VARCHAR(64) GENERATED ALWAYS AS (CASE WHEN status='pending' THEN mailbox_id ELSE NULL END) VIRTUAL`); err != nil && !strings.Contains(strings.ToLower(err.Error()), "duplicate column") {
				return err
			}
			if _, err := conn.ExecContext(ctx, `CREATE UNIQUE INDEX idx_mailbox_push_one_pending ON mailbox_push_requests(pending_mailbox_id)`); err != nil && !strings.Contains(strings.ToLower(err.Error()), "duplicate key name") {
				return err
			}
		}
		if err := ensureMailboxReadIndexes(ctx, conn, driver); err != nil {
			return err
		}
		tables, err = listExternalSchemaTables(ctx, conn, driver)
		if err != nil {
			return err
		}
		return validateExternalSchema(ctx, conn, tables, migrationName)
	}

	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v%d statement %d: %w", externalSchemaVersion, i+1, err)
		}
	}
	if err := ensureMailboxReadIndexes(ctx, executor, driver); err != nil {
		return err
	}
	for _, migration := range []struct {
		version int
		name    string
	}{{1, migrationName}, {2, "external_schema_v2_linuxdo_sso"}, {3, "external_schema_v3_registration_invites"}, {4, "external_schema_v4_telegram_notifications"}, {5, "external_schema_v5_login_rate_limits"}, {6, "external_schema_v6_queue_leases"}, {7, "external_schema_v7_message_threads"}, {8, "external_schema_v8_mailbox_quota"}, {9, "external_schema_v9_invite_groups_mailbox_rate"}, {10, "external_schema_v10_session_indexes_totp_replay"}, {11, "external_schema_v11_smtp_rate_recipients"}, {12, "external_schema_v12_domain_collection"}} {
		marker := fmt.Sprintf("INSERT INTO schema_migrations(version,name,applied_at) VALUES(%d,'%s',CURRENT_TIMESTAMP)", migration.version, migration.name)
		if _, err := executor.ExecContext(ctx, marker); err != nil {
			return fmt.Errorf("external schema: record v%d: %w", migration.version, err)
		}
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit PostgreSQL migration: %w", err)
		}
	}
	return nil
}

type externalSchemaExecutor interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

// Keep one column per line and the closing parenthesis on its own line:
// postgresTableToMySQL extracts inline references into table-level foreign keys.
func mailboxPushExternalTable(driver string) string {
	statement := `CREATE TABLE mailbox_push_requests (
			id VARCHAR(64) PRIMARY KEY,
			mailbox_id VARCHAR(64) NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
			from_user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			to_user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			status VARCHAR(16) NOT NULL,
			expires_at VARCHAR(35) NOT NULL,
			version INTEGER NOT NULL DEFAULT 1,
			created_at VARCHAR(35) NOT NULL,
			updated_at VARCHAR(35) NOT NULL,
			resolved_at VARCHAR(35),
			resolved_by VARCHAR(64),
			pending_mailbox_id VARCHAR(64) GENERATED ALWAYS AS (CASE WHEN status='pending' THEN mailbox_id ELSE NULL END) STORED
		)`
	if driver == databaseDriverMySQL {
		// The generated key depends on a column with an ON DELETE CASCADE FK.
		statement = strings.Replace(statement, "END) STORED", "END) VIRTUAL", 1)
		return postgresTableToMySQL(statement)
	}
	return statement
}

func lockExternalSchema(ctx context.Context, conn *sql.Conn, driver string) (func(), error) {
	switch driver {
	case databaseDriverPostgres:
		if _, err := conn.ExecContext(ctx, `SELECT pg_advisory_lock(4810941213515201)`); err != nil {
			return nil, fmt.Errorf("external schema: acquire PostgreSQL lock: %w", err)
		}
		return func() {
			unlockCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_, _ = conn.ExecContext(unlockCtx, `SELECT pg_advisory_unlock(4810941213515201)`)
		}, nil
	case databaseDriverMySQL:
		var acquired sql.NullInt64
		if err := conn.QueryRowContext(ctx, `SELECT GET_LOCK('lanqin_email_external_schema_v1', 30)`).Scan(&acquired); err != nil {
			return nil, fmt.Errorf("external schema: acquire MySQL lock: %w", err)
		}
		if !acquired.Valid || acquired.Int64 != 1 {
			return nil, fmt.Errorf("external schema: timed out acquiring MySQL initialization lock")
		}
		return func() {
			unlockCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_, _ = conn.ExecContext(unlockCtx, `SELECT RELEASE_LOCK('lanqin_email_external_schema_v1')`)
		}, nil
	default:
		return nil, fmt.Errorf("external schema: unsupported database driver %q", driver)
	}
}

func listExternalSchemaTables(ctx context.Context, conn *sql.Conn, driver string) ([]string, error) {
	var query string
	switch driver {
	case databaseDriverPostgres:
		query = `SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE' ORDER BY table_name`
	case databaseDriverMySQL:
		query = `SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE' ORDER BY table_name`
	default:
		return nil, fmt.Errorf("external schema: unsupported database driver %q", driver)
	}
	rows, err := conn.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("external schema: inspect database: %w", err)
	}
	defer rows.Close()
	tables := make([]string, 0, len(externalSchemaTables))
	for rows.Next() {
		var table string
		if err := rows.Scan(&table); err != nil {
			return nil, fmt.Errorf("external schema: inspect table name: %w", err)
		}
		tables = append(tables, table)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("external schema: inspect database: %w", err)
	}
	return tables, nil
}

func validateExternalSchema(ctx context.Context, conn dbQueryer, actual []string, migrationName string) error {
	expected := append([]string(nil), externalSchemaTables...)
	sort.Strings(expected)
	actual = append([]string(nil), actual...)
	sort.Strings(actual)
	if strings.Join(actual, "\x00") != strings.Join(expected, "\x00") {
		return fmt.Errorf(
			"external schema: database is not empty and does not match LanQin schema v%d; use a new empty database or run an explicit import (found tables: %s)",
			externalSchemaVersion,
			strings.Join(actual, ", "),
		)
	}

	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return fmt.Errorf("external schema: read migration version: %w", err)
	}
	if count != externalSchemaVersion || version != externalSchemaVersion {
		return fmt.Errorf("external schema: unsupported migration history (count=%d, version=%d); automatic external database upgrades are disabled", count, version)
	}
	var name string
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=1`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read migration marker: %w", err)
	}
	if name != migrationName {
		return fmt.Errorf("external schema: database belongs to %q, expected %q", name, migrationName)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=2`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v2 migration marker: %w", err)
	}
	if name != "external_schema_v2_linuxdo_sso" {
		return fmt.Errorf("external schema: unexpected v2 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=3`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v3 migration marker: %w", err)
	}
	if name != "external_schema_v3_registration_invites" {
		return fmt.Errorf("external schema: unexpected v3 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=4`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v4 migration marker: %w", err)
	}
	if name != "external_schema_v4_telegram_notifications" {
		return fmt.Errorf("external schema: unexpected v4 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=5`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v5 migration marker: %w", err)
	}
	if name != "external_schema_v5_login_rate_limits" {
		return fmt.Errorf("external schema: unexpected v5 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=6`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v6 migration marker: %w", err)
	}
	if name != "external_schema_v6_queue_leases" {
		return fmt.Errorf("external schema: unexpected v6 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=7`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v7 migration marker: %w", err)
	}
	if name != "external_schema_v7_message_threads" {
		return fmt.Errorf("external schema: unexpected v7 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=8`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v8 migration marker: %w", err)
	}
	if name != "external_schema_v8_mailbox_quota" {
		return fmt.Errorf("external schema: unexpected v8 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=9`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v9 migration marker: %w", err)
	}
	if name != "external_schema_v9_invite_groups_mailbox_rate" {
		return fmt.Errorf("external schema: unexpected v9 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=10`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v10 migration marker: %w", err)
	}
	if name != "external_schema_v10_session_indexes_totp_replay" {
		return fmt.Errorf("external schema: unexpected v10 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=11`).Scan(&name); err != nil {
		return fmt.Errorf("external schema: read v11 migration marker: %w", err)
	}
	if name != "external_schema_v11_smtp_rate_recipients" {
		return fmt.Errorf("external schema: unexpected v11 migration %q", name)
	}
	if err := conn.QueryRowContext(ctx, "SELECT name FROM schema_migrations WHERE version=12").Scan(&name); err != nil || name != "external_schema_v12_domain_collection" {
		return fmt.Errorf("external schema: invalid v12 migration marker")
	}
	return nil
}

func migrateExternalSchemaV2(ctx context.Context, conn *sql.Conn, driver string, actual []string, migrationName string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return fmt.Errorf("external schema: read migration version: %w", err)
	}
	if count >= 2 && version >= 2 {
		return nil
	}
	if count != 1 || version != 1 {
		return fmt.Errorf("external schema: unsupported migration history (count=%d, version=%d)", count, version)
	}
	legacy := make([]string, 0, len(externalSchemaTables)-7)
	for _, table := range externalSchemaTables {
		if table == "domain_collections" || table == "domain_collection_audit" || table == "local_delivery_jobs" {
			continue
		}
		if table != "oauth_identities" && table != "oauth_login_states" && table != "oauth_registration_challenges" && table != "registration_invites" && table != "telegram_notification_settings" && table != "telegram_notification_outbox" && table != "login_rate_limits" {
			legacy = append(legacy, table)
		}
	}
	sort.Strings(legacy)
	got := append([]string(nil), actual...)
	sort.Strings(got)
	if strings.Join(got, "\x00") != strings.Join(legacy, "\x00") {
		return fmt.Errorf("external schema: database does not match LanQin schema v1 (found tables: %s)", strings.Join(got, ", "))
	}
	var name string
	if err := conn.QueryRowContext(ctx, `SELECT name FROM schema_migrations WHERE version=1`).Scan(&name); err != nil || name != migrationName {
		return fmt.Errorf("external schema: invalid v1 migration marker")
	}
	statements := linuxDoExternalSchemaStatements()
	if driver == databaseDriverMySQL {
		for i := range statements {
			if strings.HasPrefix(strings.TrimSpace(statements[i]), "CREATE TABLE ") {
				statements[i] = postgresTableToMySQL(statements[i])
			}
		}
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var beginErr error
		tx, beginErr = conn.BeginTx(ctx, nil)
		if beginErr != nil {
			return fmt.Errorf("external schema: begin v2 PostgreSQL migration: %w", beginErr)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v2 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(2,'external_schema_v2_linuxdo_sso',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v2: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v2 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

func migrateExternalSchemaV3(ctx context.Context, conn *sql.Conn, driver string, actual []string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return fmt.Errorf("external schema: read migration version: %w", err)
	}
	if count >= 3 && version >= 3 {
		return nil
	}
	if count != 2 || version != 2 {
		return fmt.Errorf("external schema: unsupported migration history before v3 (count=%d, version=%d)", count, version)
	}
	legacy := make([]string, 0, len(externalSchemaTables)-4)
	for _, table := range externalSchemaTables {
		if table == "domain_collections" || table == "domain_collection_audit" || table == "local_delivery_jobs" {
			continue
		}
		if table != "registration_invites" && table != "telegram_notification_settings" && table != "telegram_notification_outbox" && table != "login_rate_limits" {
			legacy = append(legacy, table)
		}
	}
	sort.Strings(legacy)
	got := append([]string(nil), actual...)
	sort.Strings(got)
	if strings.Join(got, "\x00") != strings.Join(legacy, "\x00") {
		return fmt.Errorf("external schema: database does not match LanQin schema v2 (found tables: %s)", strings.Join(got, ", "))
	}
	statements := registrationInviteExternalSchemaStatements()
	if driver == databaseDriverMySQL {
		for i := range statements {
			if strings.HasPrefix(strings.TrimSpace(statements[i]), "CREATE TABLE ") {
				statements[i] = postgresTableToMySQL(statements[i])
			}
		}
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin v3 PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v3 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(3,'external_schema_v3_registration_invites',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v3: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v3 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

func linuxDoExternalSchemaStatements() []string {
	all := postgresFreshSchema()
	out := make([]string, 0, 5)
	wanted := map[string]bool{"oauth_identities": true, "oauth_login_states": true, "oauth_registration_challenges": true}
	for _, statement := range all {
		fields := strings.Fields(statement)
		if len(fields) >= 3 && strings.EqualFold(fields[0], "CREATE") && strings.EqualFold(fields[1], "TABLE") && wanted[strings.Trim(fields[2], "`\"")] {
			out = append(out, statement)
			continue
		}
		if strings.Contains(statement, "idx_oauth_") {
			out = append(out, statement)
		}
	}
	return out
}

func registrationInviteExternalSchemaStatements() []string {
	all := postgresFreshSchema()
	out := make([]string, 0, 2)
	for _, statement := range all {
		fields := strings.Fields(statement)
		if len(fields) >= 3 && strings.EqualFold(fields[0], "CREATE") && strings.EqualFold(fields[1], "TABLE") && strings.Trim(fields[2], "`\"") == "registration_invites" {
			out = append(out, statement)
			continue
		}
		if strings.Contains(statement, "idx_registration_invites_") {
			out = append(out, statement)
		}
	}
	return out
}

func migrateExternalSchemaV4(ctx context.Context, conn *sql.Conn, driver string, actual []string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return fmt.Errorf("external schema: read migration version: %w", err)
	}
	if count >= 4 && version >= 4 {
		return nil
	}
	if count != 3 || version != 3 {
		return fmt.Errorf("external schema: unsupported migration history before v4 (count=%d, version=%d)", count, version)
	}
	legacy := make([]string, 0, len(externalSchemaTables)-3)
	for _, table := range externalSchemaTables {
		if table == "domain_collections" || table == "domain_collection_audit" || table == "local_delivery_jobs" {
			continue
		}
		if table != "telegram_notification_settings" && table != "telegram_notification_outbox" && table != "login_rate_limits" {
			legacy = append(legacy, table)
		}
	}
	sort.Strings(legacy)
	got := append([]string(nil), actual...)
	sort.Strings(got)
	if strings.Join(got, "\x00") != strings.Join(legacy, "\x00") {
		return fmt.Errorf("external schema: database does not match LanQin schema v3 (found tables: %s)", strings.Join(got, ", "))
	}
	statements := telegramNotificationExternalSchemaStatements()
	if driver == databaseDriverMySQL {
		for i := range statements {
			if strings.HasPrefix(strings.TrimSpace(statements[i]), "CREATE TABLE ") {
				statements[i] = postgresTableToMySQL(statements[i])
			}
		}
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin v4 PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v4 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(4,'external_schema_v4_telegram_notifications',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v4: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v4 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

func telegramNotificationExternalSchemaStatements() []string {
	all := postgresFreshSchema()
	out := make([]string, 0, 4)
	wanted := map[string]bool{"telegram_notification_settings": true, "telegram_notification_outbox": true}
	for _, statement := range all {
		fields := strings.Fields(statement)
		if len(fields) >= 3 && strings.EqualFold(fields[0], "CREATE") && strings.EqualFold(fields[1], "TABLE") && wanted[strings.Trim(fields[2], "`\"")] {
			out = append(out, statement)
			continue
		}
		if strings.Contains(statement, "idx_telegram_notification_") {
			out = append(out, statement)
		}
	}
	return out
}

func migrateExternalSchemaV5(ctx context.Context, conn *sql.Conn, driver string, actual []string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return fmt.Errorf("external schema: read migration version: %w", err)
	}
	if count >= 5 && version >= 5 {
		return nil
	}
	if count != 4 || version != 4 {
		return fmt.Errorf("external schema: unsupported migration history before v5 (count=%d, version=%d)", count, version)
	}
	legacy := make([]string, 0, len(externalSchemaTables)-1)
	for _, table := range externalSchemaTables {
		if table == "domain_collections" || table == "domain_collection_audit" || table == "local_delivery_jobs" {
			continue
		}
		if table != "login_rate_limits" {
			legacy = append(legacy, table)
		}
	}
	sort.Strings(legacy)
	got := append([]string(nil), actual...)
	sort.Strings(got)
	if strings.Join(got, "\x00") != strings.Join(legacy, "\x00") {
		return fmt.Errorf("external schema: database does not match LanQin schema v4 (found tables: %s)", strings.Join(got, ", "))
	}
	statements := loginRateLimitExternalSchemaStatements()
	if driver == databaseDriverMySQL {
		for i := range statements {
			if strings.HasPrefix(strings.TrimSpace(statements[i]), "CREATE TABLE ") {
				statements[i] = postgresTableToMySQL(statements[i])
			}
		}
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin v5 PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v5 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(5,'external_schema_v5_login_rate_limits',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v5: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v5 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

func loginRateLimitExternalSchemaStatements() []string {
	all := postgresFreshSchema()
	out := make([]string, 0, 2)
	for _, statement := range all {
		fields := strings.Fields(statement)
		if len(fields) >= 3 && strings.EqualFold(fields[0], "CREATE") && strings.EqualFold(fields[1], "TABLE") && strings.Trim(fields[2], "`\"") == "login_rate_limits" {
			out = append(out, statement)
			continue
		}
		if strings.Contains(statement, "idx_login_rate_limits_") {
			out = append(out, statement)
		}
	}
	return out
}

func migrateExternalSchemaV6(ctx context.Context, conn *sql.Conn, driver string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return fmt.Errorf("external schema: read migration version: %w", err)
	}
	if count >= 6 && version >= 6 {
		return nil
	}
	if count != 5 || version != 5 {
		return fmt.Errorf("external schema: unsupported migration history before v6 (count=%d, version=%d)", count, version)
	}
	statements := queueLeaseExternalSchemaStatements()
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin v6 PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v6 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(6,'external_schema_v6_queue_leases',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v6: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v6 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

// migrateExternalSchemaV8 adds the per-user mailbox counters.
//
// Existing rows are backfilled from the current mailbox count. Mailboxes deleted
// before this migration ran leave no trace, so the backfilled total is a lower
// bound for pre-existing accounts. That is an accepted one-time imprecision.
func migrateExternalSchemaV8(ctx context.Context, conn *sql.Conn, driver string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return err
	}
	if count >= 8 && version >= 8 {
		return nil
	}
	if count != 7 || version != 7 {
		return fmt.Errorf("external schema: unsupported migration history before v8 (count=%d, version=%d)", count, version)
	}
	statements := []string{
		`ALTER TABLE users ADD COLUMN mailboxes_created_total INTEGER NOT NULL DEFAULT 0`,
		`ALTER TABLE users ADD COLUMN mailbox_quota_bonus INTEGER NOT NULL DEFAULT 0`,
		`UPDATE users SET mailboxes_created_total =
			(SELECT COUNT(*) FROM mailboxes WHERE mailboxes.user_id = users.id)`,
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin v8 PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v8 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(8,'external_schema_v8_mailbox_quota',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v8: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v8 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

// migrateExternalSchemaV9 adds the invite-to-permission-group binding and the
// mailbox creation event log used by the per-day creation limit.
//
// mailbox_creation_events needs no backfill: an empty log means nobody has used
// today's allowance yet, which is the correct post-upgrade state.
func migrateExternalSchemaV9(ctx context.Context, conn *sql.Conn, driver string, actual []string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return err
	}
	if count >= 9 && version >= 9 {
		return nil
	}
	if count != 8 || version != 8 {
		return fmt.Errorf("external schema: unsupported migration history before v9 (count=%d, version=%d)", count, version)
	}
	statements := []string{
		// MySQL requires expression defaults for TEXT; parentheses also work in PostgreSQL.
		`ALTER TABLE registration_invites ADD COLUMN permission_group_ids_json TEXT NOT NULL DEFAULT ('[]')`,
		`CREATE TABLE mailbox_creation_events (
			id VARCHAR(64) PRIMARY KEY,
			user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			mailbox_id VARCHAR(64) NOT NULL,
			created_at VARCHAR(35) NOT NULL
		)`,
		`CREATE INDEX idx_mailbox_creation_events_user ON mailbox_creation_events(user_id,created_at)`,
	}
	if driver == databaseDriverMySQL {
		for i := range statements {
			if strings.HasPrefix(strings.TrimSpace(statements[i]), "CREATE TABLE ") {
				statements[i] = postgresTableToMySQL(statements[i])
			}
		}
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin v9 PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v9 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(9,'external_schema_v9_invite_groups_mailbox_rate',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v9: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v9 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

// migrateExternalSchemaV10 indexes sessions and adds the TOTP replay guard.
//
// Only token_hash was indexed, so revoking a user's sessions and pruning expired
// rows both had to scan the whole table — and the new cleanup worker does the latter
// on a timer. two_factor_last_counter records the last accepted TOTP step so a code
// cannot be presented twice inside its acceptance window.
func migrateExternalSchemaV10(ctx context.Context, conn *sql.Conn, driver string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return err
	}
	if count >= 10 && version >= 10 {
		return nil
	}
	if count != 9 || version != 9 {
		return fmt.Errorf("external schema: unsupported migration history before v10 (count=%d, version=%d)", count, version)
	}
	statements := []string{
		`CREATE INDEX idx_sessions_user ON sessions(user_id)`,
		`CREATE INDEX idx_sessions_expires ON sessions(expires_at)`,
		`ALTER TABLE users ADD COLUMN two_factor_last_counter BIGINT NOT NULL DEFAULT 0`,
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin v10 PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v10 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(10,'external_schema_v10_session_indexes_totp_replay',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v10: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v10 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

// migrateExternalSchemaV11 charges the SMTP daily allowance per recipient.
//
// Existing rows default to 1, which is what they always meant: the allowance used to
// be charged once per message no matter how many addresses it carried.
func migrateExternalSchemaV11(ctx context.Context, conn *sql.Conn, driver string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return err
	}
	if count >= 11 && version >= 11 {
		return nil
	}
	if count != 10 || version != 10 {
		return fmt.Errorf("external schema: unsupported migration history before v11 (count=%d, version=%d)", count, version)
	}
	statements := []string{
		`ALTER TABLE smtp_send_events ADD COLUMN recipients INTEGER NOT NULL DEFAULT 1`,
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("external schema: begin v11 PostgreSQL migration: %w", err)
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v11 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(11,'external_schema_v11_smtp_rate_recipients',CURRENT_TIMESTAMP)`); err != nil {
		return fmt.Errorf("external schema: record v11: %w", err)
	}
	if tx != nil {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("external schema: commit v11 PostgreSQL migration: %w", err)
		}
	}
	return nil
}

func queueLeaseExternalSchemaStatements() []string {
	return []string{
		`ALTER TABLE send_queue ADD COLUMN lease_owner VARCHAR(128) NOT NULL DEFAULT ''`,
		`ALTER TABLE send_queue ADD COLUMN lease_token VARCHAR(128) NOT NULL DEFAULT ''`,
		`ALTER TABLE send_queue ADD COLUMN lease_until VARCHAR(35)`,
		`ALTER TABLE status_webhook_outbox ADD COLUMN lease_owner VARCHAR(128) NOT NULL DEFAULT ''`,
		`ALTER TABLE status_webhook_outbox ADD COLUMN lease_token VARCHAR(128) NOT NULL DEFAULT ''`,
		`ALTER TABLE status_webhook_outbox ADD COLUMN lease_until VARCHAR(35)`,
		`ALTER TABLE telegram_notification_outbox ADD COLUMN lease_owner VARCHAR(128) NOT NULL DEFAULT ''`,
		`ALTER TABLE telegram_notification_outbox ADD COLUMN lease_token VARCHAR(128) NOT NULL DEFAULT ''`,
		`ALTER TABLE telegram_notification_outbox ADD COLUMN lease_until VARCHAR(35)`,
	}
}

func migrateExternalSchemaV7(ctx context.Context, conn *sql.Conn, driver string) error {
	var count, version int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*),COALESCE(MAX(version),0) FROM schema_migrations`).Scan(&count, &version); err != nil {
		return err
	}
	if count >= 7 && version >= 7 {
		return nil
	}
	if count != 6 || version != 6 {
		return fmt.Errorf("external schema: unsupported migration history before v7 (count=%d, version=%d)", count, version)
	}
	statements := []string{
		`ALTER TABLE messages ADD COLUMN thread_id VARCHAR(512) NOT NULL DEFAULT ''`,
	}
	var executor externalSchemaExecutor = conn
	var tx *sql.Tx
	if driver == databaseDriverPostgres {
		var err error
		tx, err = conn.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		executor = tx
		defer func() { _ = tx.Rollback() }()
	}
	for i, statement := range statements {
		if _, err := executor.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("external schema: apply v7 statement %d: %w", i+1, err)
		}
	}
	if _, err := executor.ExecContext(ctx, `INSERT INTO schema_migrations(version,name,applied_at) VALUES(7,'external_schema_v7_message_threads',CURRENT_TIMESTAMP)`); err != nil {
		return err
	}
	if tx != nil {
		return tx.Commit()
	}
	return nil
}
