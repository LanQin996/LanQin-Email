package app

import (
	"context"
	"io"
	"net/mail"
	"net/textproto"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// Postfix removes the private header before the local milter runs. Dovecot
// makes the delivery decision; never use a message header to move existing
// mail (e.g. IMAP APPEND, an external copy or a restored false positive).
var localSpamStatus = regexp.MustCompile(`^(Yes|No), score=(-?[0-9]{1,6}\.[0-9]{2})$`)

func isJunkFolder(name string) bool {
	return normalizeExternalIMAPFolderName(name) == "Spam"
}

func readSpamScore(r io.Reader, inSpam bool) *float64 {
	limited := &io.LimitedReader{R: r, N: 128 << 10}
	msg, err := mail.ReadMessage(limited)
	if err != nil || limited.N == 0 {
		return nil
	}
	header := textproto.MIMEHeader(msg.Header)
	values := header.Values("X-LanQin-Spam-Status")
	if len(values) != 1 {
		return nil
	}
	match := localSpamStatus.FindStringSubmatch(values[0])
	// The original verdict, not today's threshold, indicates a restored
	// message. A policy can quarantine low scores or leave high ones in Inbox.
	if match == nil || (!inSpam && match[1] == "Yes") {
		return nil
	}
	score, err := strconv.ParseFloat(match[2], 64)
	if err != nil {
		return nil
	}
	return &score
}

// Only expose display metadata after authorization, never the raw path or
// scanner diagnostics. Folder protection stays active even without a score.
func (a *App) setSpamInfo(ctx context.Context, msg *MailMessage) {
	msg.SpamFolder = strings.EqualFold(msg.Folder, "Spam")
	var path, remote string
	err := a.db.QueryRowContext(ctx, `SELECT m.raw_path,COALESCE(em.remote_folder,'')
		FROM messages m LEFT JOIN external_imap_messages em ON em.local_message_id=m.id
		WHERE m.id=?`, msg.ID).Scan(&path, &remote)
	if err != nil {
		return
	}
	if remote != "" {
		msg.SpamFolder = msg.SpamFolder || isJunkFolder(remote)
		return
	}
	if path == "" || a.cfg.MaildirRoot == "" {
		return
	}
	base, err := filepath.Abs(a.cfg.MaildirRoot)
	if err != nil {
		return
	}
	absolute, err := filepath.Abs(path)
	if err != nil {
		return
	}
	rel, err := filepath.Rel(base, absolute)
	if err != nil || !filepath.IsLocal(rel) {
		return
	}
	if msg.MailboxID == "" && filepath.Base(filepath.Dir(filepath.Dir(path))) == ".Spam" {
		msg.SpamFolder = true
	}
	if !a.cfg.LocalSpamHeaders || (!msg.SpamFolder && msg.Folder != "Inbox" && msg.MailboxID != "") {
		return
	}
	root, err := os.OpenRoot(base)
	if err != nil {
		return
	}
	defer root.Close()
	info, err := root.Lstat(rel)
	if err != nil || !info.Mode().IsRegular() {
		return
	}
	file, err := root.Open(rel)
	if err != nil {
		return
	}
	defer file.Close()
	msg.SpamScore = readSpamScore(file, msg.SpamFolder)
}
