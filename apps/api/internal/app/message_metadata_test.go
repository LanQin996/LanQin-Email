package app

import (
	"context"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestMessageMetadataReadPreservesSummaryWithoutBody(t *testing.T) {
	a, _, mailbox := newAdminPaginationTest(t)
	ctx := context.Background()
	folderID, err := a.ensureFolder(ctx, mailbox.ID, "Inbox")
	if err != nil {
		t.Fatal(err)
	}
	id := insertAdminPaginationMessages(t, a, mailbox.ID, folderID, time.Now().UTC(), 1, "metadata-regression")[0]
	bodyText := strings.Repeat("synthetic message body ", 100000)
	bodyHTML := "<p>" + bodyText + "</p>"
	if _, err := a.db.ExecContext(ctx, "UPDATE messages SET body_text=?, body_html=? WHERE id=?", bodyText, bodyHTML, id); err != nil {
		t.Fatal(err)
	}
	full, err := a.messageByID(ctx, id, true)
	if err != nil {
		t.Fatal(err)
	}
	if full.BodyText != bodyText || full.BodyHTML != bodyHTML {
		t.Fatal("full message lost content")
	}
	metadata, err := a.messageByID(ctx, id, false)
	if err != nil {
		t.Fatal(err)
	}
	if metadata.BodyText != "" || metadata.BodyHTML != "" {
		t.Fatal("metadata read included body")
	}
	full.BodyText, full.BodyHTML = "", ""
	full.Attachments = nil
	full.SendQueueID, full.SendQueueStatus = "", ""
	if !reflect.DeepEqual(full, metadata) {
		t.Fatal("metadata fields changed")
	}
	for _, includeBody := range []bool{false, true} {
		if _, err := a.messageByID(ctx, "missing-message", includeBody); err == nil {
			t.Fatal("missing message became readable")
		}
	}
	var fullAllocs, metaAllocs float64
	// Not a hard CI threshold: log representative cumulative allocations. The
	// semantic regression remains asserted above, independent of machine speed.
	fullAllocs = testing.AllocsPerRun(5, func() {
		if _, err := a.messageByID(ctx, id, true); err != nil {
			t.Fatal(err)
		}
	})
	metaAllocs = testing.AllocsPerRun(5, func() {
		if _, err := a.messageByID(ctx, id, false); err != nil {
			t.Fatal(err)
		}
	})
	t.Logf("allocation counts per read: full %.0f; metadata %.0f", fullAllocs, metaAllocs)
}
