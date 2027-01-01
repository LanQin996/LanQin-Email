package app

import (
	"context"
	"errors"
	"fmt"

	"github.com/go-sql-driver/mysql"
)

// ensureMailboxReadIndexes is additive and idempotent for both existing and
// fresh databases. It runs after the thread_id migration on SQLite, and under
// the existing schema lock on external databases.
func ensureMailboxReadIndexes(ctx context.Context, db externalSchemaExecutor, driver string) error {
	threadIndex := `CREATE INDEX IF NOT EXISTS idx_messages_mailbox_thread ON messages(mailbox_id,thread_id)`
	if driver == databaseDriverMySQL {
		// MySQL lacks CREATE INDEX IF NOT EXISTS. Repeated startup is safe
		// under the schema lock; only the named-index-exists error is benign.
		threadIndex = `CREATE INDEX idx_messages_mailbox_thread ON messages(mailbox_id,thread_id)`
	}
	if _, err := db.ExecContext(ctx, threadIndex); err != nil {
		var mysqlErr *mysql.MySQLError
		if driver != databaseDriverMySQL || !errors.As(err, &mysqlErr) || mysqlErr.Number != 1061 {
			return fmt.Errorf("mailbox thread lookup index: %w", err)
		}
	}
	// SQLite and PostgreSQL have a legacy partial index excluding empty
	// local_message_id. Equality against another table's ID doesn't always
	// imply its predicate to the planner. Keep the original index for older
	// deployments but add the full lookup index without changing filtering
	// semantics. MySQL already has a full index.
	if driver != databaseDriverMySQL {
		if _, err := db.ExecContext(ctx, `CREATE INDEX IF NOT EXISTS idx_external_imap_messages_local_all ON external_imap_messages(local_message_id)`); err != nil {
			return fmt.Errorf("external message lookup index: %w", err)
		}
	}
	return nil
}
