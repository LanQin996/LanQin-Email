package app

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"strings"
	"time"
)

type adminAnnouncementBoard struct {
	announcementBoard
	Audience announcementAudience `json:"audience"`
}

type announcementAudience struct {
	Users     int    `json:"users"`
	Mailboxes int    `json:"mailboxes"`
	Revision  string `json:"revision"`
}

type announcementRecipient struct {
	UserID, MailboxID, Address string
}

// External accounts only sync into local mailboxes. Never resolve external
// logins, alias destinations, domain copies or another user's shared inbox.
// Exclude inboxes actively shared out as well: their readers can see new mail.
const announcementMailboxSQL = ` FROM users u
	LEFT JOIN mailboxes m ON m.user_id=u.id AND m.status='active'
	AND EXISTS (SELECT 1 FROM domains d WHERE d.id=m.domain_id AND d.status='active')
	AND NOT EXISTS (SELECT 1 FROM mailbox_shares s WHERE s.mailbox_id=m.id
		AND s.owner_user_id=m.user_id AND s.revoked_at IS NULL AND s.left_at IS NULL
		AND (s.expires_at IS NULL OR s.expires_at>?))
	WHERE u.disabled=0`

type announcementQueryer interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func loadAnnouncementAudience(ctx context.Context, db announcementQueryer, now string) (announcementAudience, []announcementRecipient, error) {
	var audience announcementAudience
	rows, err := db.QueryContext(ctx, `SELECT u.id,COALESCE(m.id,''),COALESCE(m.address,'')`+announcementMailboxSQL+`
		ORDER BY u.id, CASE WHEN LOWER(m.address)=LOWER(u.email) THEN 0 ELSE 1 END, m.created_at, m.id`, now)
	if err != nil {
		return audience, nil, err
	}
	defer rows.Close()
	var recipients []announcementRecipient
	var previousUser string
	digest := sha256.New()
	enc := json.NewEncoder(digest)
	for rows.Next() {
		var r announcementRecipient
		if err := rows.Scan(&r.UserID, &r.MailboxID, &r.Address); err != nil {
			return audience, nil, err
		}
		if r.UserID != previousUser {
			audience.Users++ // Includes active users with only in-app delivery.
			previousUser = r.UserID
		}
		// Bind confirmation to identities and order, not just the two counts.
		if err := enc.Encode(r); err != nil {
			return audience, nil, err
		}
		if r.UserID != "" && r.MailboxID != "" && validRecipientAddress(r.Address) &&
			(len(recipients) == 0 || recipients[len(recipients)-1].UserID != r.UserID) {
			recipients = append(recipients, r)
		}
	}
	if err := rows.Err(); err != nil {
		return audience, nil, err
	}
	audience.Mailboxes = len(recipients)
	audience.Revision = hex.EncodeToString(digest.Sum(nil))
	return audience, recipients, nil
}

func enqueueAnnouncement(ctx context.Context, tx *sql.Tx, item announcement, recipients []announcementRecipient, now time.Time) error {
	stmt, err := tx.PrepareContext(ctx, `INSERT INTO local_delivery_jobs
		(id,source_id,target_mailbox_id,payload,status,next_attempt_at,created_at,updated_at)
		VALUES(?,?,?,?,'queued',?,?,?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	msg := storedMessage{
		From: "system@lanqin.local", FromName: "LanQin Email", Subject: item.Title,
		BodyText: item.Body, Snippet: snippetFrom(item.Body, ""), SentAt: now, ReceivedAt: now,
	}
	for _, r := range recipients {
		msg.MessageID = "<" + newID("msg") + "@lanqin.local>"
		msg.To = []string{r.Address}
		payload, err := json.Marshal(localDeliveryPayload{Message: msg, AnnouncementOwnerID: r.UserID})
		if err != nil {
			return err
		}
		result, err := stmt.ExecContext(ctx, newID("ldj"), item.ID, r.MailboxID, string(payload), item.UpdatedAt, item.UpdatedAt, item.UpdatedAt)
		if err != nil {
			return err
		}
		if n, err := result.RowsAffected(); err != nil || n != 1 {
			return errors.New("announcement job not inserted")
		}
	}
	return nil
}

var errAnnouncementRecipientChanged = errors.New("announcement recipient changed")

// Check before touching folders, then again under the worker's mailbox row lock
// so a transfer racing the initial lookup cannot redirect the saved snapshot.
func (p localDeliveryPayload) checkAnnouncementRecipient(ctx context.Context, db dbQueryer, target, now string) error {
	var owner, address string
	err := db.QueryRowContext(ctx, `SELECT m.user_id,m.address`+announcementMailboxSQL+` AND m.id=?`, now, target).Scan(&owner, &address)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if owner != p.AnnouncementOwnerID || !validRecipientAddress(address) || len(p.Message.To) != 1 || address != p.Message.To[0] {
		return errAnnouncementRecipientChanged
	}
	return nil
}

// BuildMIME always includes an HTML alternative, even if empty. A plain-only
// Maildir copy avoids a blank preferred part in IMAP clients.
func (a *App) writeAnnouncementMaildir(ctx context.Context, id string, msg storedMessage) error {
	if strings.TrimSpace(a.cfg.MaildirRoot) == "" {
		return nil
	}
	var raw bytes.Buffer
	fmt.Fprintf(&raw, "From: %s\r\nTo: %s\r\nSubject: %s\r\nMessage-ID: %s\r\nDate: %s\r\n",
		formatAddressHeader(msg.FromName, msg.From), msg.To[0], mime.QEncoding.Encode("utf-8", msg.Subject), msg.MessageID, msg.SentAt.Format(time.RFC1123Z))
	raw.WriteString("MIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n")
	if err := writeBase64(&raw, strings.NewReader(msg.BodyText)); err != nil {
		return err
	}
	return a.writeRawMessageToMaildirFolder(ctx, id, "", raw.Bytes(), false, false, "local-"+id)
}
