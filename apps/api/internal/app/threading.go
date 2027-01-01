package app

import (
	"context"
	"database/sql"
	"regexp"
	"strings"
)

// Outbound reply headers accept exactly one printable, bounded RFC message
// identifier. Reject rather than sanitizing injected extra header values.
var outboundReplyID = regexp.MustCompile(`^[A-Za-z0-9.!#$%&'*+/=?^_` + "`" + `{|}~-]+@[A-Za-z0-9.-]+$`)

func safeReplyMessageID(value string) string {
	if strings.ContainsAny(value, "\r\n") {
		return ""
	}
	value = strings.TrimSpace(value)
	if strings.HasPrefix(value, "<") && strings.HasSuffix(value, ">") {
		value = value[1 : len(value)-1]
	}
	if len(value) > 500 || !outboundReplyID.MatchString(value) {
		return ""
	}
	return "<" + value + ">"
}

// normalizeMessageID accepts a single RFC 5322 msg-id and removes harmless
// formatting differences while rejecting malformed values.
func normalizeMessageID(value string) string {
	if strings.ContainsAny(value, "\r\n") {
		return ""
	}
	v := strings.TrimSpace(value)
	v = strings.Trim(v, "<>")
	v = strings.Join(strings.Fields(v), "")
	if v == "" || !strings.Contains(v, "@") || strings.ContainsAny(v, "<>\r\n,") {
		return ""
	}
	return strings.ToLower(v)
}

func messageIDList(value string) []string {
	seen := map[string]bool{}
	var out []string
	for _, token := range strings.Fields(value) {
		if id := normalizeMessageID(strings.Trim(token, ",;")); id != "" && !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

func (a *App) resolveThreadID(ctx context.Context, mailboxID, messageID, inReplyTo, references string) string {
	return a.resolveThreadIDWithDB(ctx, a.db, mailboxID, messageID, inReplyTo, references)
}

func (a *App) resolveThreadIDWithDB(ctx context.Context, db dbExecutor, mailboxID, messageID, inReplyTo, references string) string {
	mailboxID = strings.TrimSpace(mailboxID)
	if mailboxID == "" {
		return ""
	}
	ids := append(messageIDList(references), messageIDList(inReplyTo)...)
	if q, ok := db.(interface {
		QueryRowContext(context.Context, string, ...any) *sql.Row
	}); ok {
		for _, ref := range ids {
			var existing string
			normalizedID := "lower(trim(message_id,'<>'))"
			if a.cfg.DBDriver == databaseDriverMySQL {
				// MySQL's TRIM uses SQL-standard direction syntax rather than
				// SQLite/PostgreSQL's two-argument character-set form.
				normalizedID = "lower(trim(trailing '>' from trim(leading '<' from trim(message_id))))"
			}
			if err := q.QueryRowContext(ctx, `SELECT COALESCE(thread_id,'') FROM messages WHERE mailbox_id=? AND `+normalizedID+`=? LIMIT 1`, mailboxID, ref).Scan(&existing); err == nil && strings.TrimSpace(existing) != "" {
				return existing
			}
		}
	}
	if len(ids) > 0 {
		return ids[0]
	}
	return normalizeMessageID(messageID)
}
