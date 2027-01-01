package app

import (
	"strings"
	"testing"
)

func TestAnnouncements(t *testing.T) {
	a := newTestApp(t)
	stopTestWorkers(a)
	assertAnnouncementContract(t, a)
}

func assertAnnouncementContract(t *testing.T, a *App) {
	t.Helper()
	const adminPath = "/api/admin/announcements"
	const memberPath = "/api/me/announcements"
	const publicPath = "/api/public/announcements"
	admin := backupLoggedInAdmin(t, a)
	guest := &testClient{t: t, server: admin.server}
	member := themeTestUser(t, admin, "announcement-reader", PermissionSettingsView)
	var board announcementBoard
	if guest.do("GET", memberPath, nil, nil) != 401 || guest.do("GET", adminPath, nil, nil) != 401 ||
		member.do("GET", adminPath, nil, nil) != 403 || member.do("POST", adminPath, announcementChange{}, nil) != 403 {
		t.Fatal("announcement permissions not enforced")
	}
	if admin.do("GET", adminPath, nil, &board) != 200 {
		t.Fatal("cannot load board")
	}
	post := func(c announcementChange) {
		t.Helper()
		c.Revision = board.Revision
		var next announcementBoard
		if code := admin.do("POST", adminPath, c, &next); code != 200 || next.Revision == board.Revision {
			t.Fatalf("change %s: status %d", c.Action, code)
		}
		board = next
	}
	check := func(client *testClient, path string, count int) {
		t.Helper()
		var got announcementBoard
		if client.do("GET", path, nil, &got) != 200 || len(got.Items) != count || got.Revision != "" {
			t.Fatalf("%s: got %d items, want %d", path, len(got.Items), count)
		}
		for _, item := range got.Items {
			if !item.Published || (path == publicPath && !item.Public) {
				t.Fatal("private content leaked")
			}
		}
	}
	change := announcementChange{Action: "draft", Title: "Test", Body: "<b>plain text</b>", Public: true}
	if admin.doWithHeaders("POST", adminPath, change, map[string]string{"Sec-Fetch-Site": "cross-site"}, nil) != 400 {
		t.Fatal("accepted cross-site mutation")
	}
	post(change)
	check(guest, publicPath, 0)
	check(member, memberPath, 0)
	if admin.do("POST", adminPath, change, nil) != 409 {
		t.Fatal("stale edit was accepted")
	}
	change.ID, change.Public, change.Action = board.Items[0].ID, false, "publish"
	change.Revision, change.LoginPopup = board.Revision, true
	if admin.do("POST", adminPath, change, nil) != 400 {
		t.Fatal("accepted login popup for a private announcement")
	}
	change.LoginPopup = false
	post(change)
	check(member, memberPath, 1)
	check(admin, publicPath, 0)
	old := board.Items[0]
	change.Public, change.Pinned, change.LoginPopup = true, true, true
	post(change)
	check(guest, publicPath, 1)
	var visible announcementBoard
	if guest.do("GET", publicPath, nil, &visible) != 200 || len(visible.Items) != 1 || !visible.Items[0].LoginPopup {
		t.Fatal("public popup flag missing")
	}
	if board.Items[0].ID != old.ID || board.Items[0].Version == old.Version || board.Items[0].Body != change.Body || !board.Items[0].Pinned {
		t.Fatal("edit did not preserve identity, plain text or refresh version")
	}
	change.Revision = board.Revision
	change.Body = strings.Repeat("文", 2001)
	if admin.do("POST", adminPath, change, nil) != 400 {
		t.Fatal("accepted oversized announcement")
	}
	change.Action = "delete"
	if admin.do("POST", adminPath, change, nil) != 400 {
		t.Fatal("deleted a live announcement")
	}
	post(announcementChange{Action: "withdraw", ID: old.ID})
	check(member, memberPath, 0)
	check(guest, publicPath, 0)
	post(announcementChange{Action: "delete", ID: old.ID})
	if len(board.Items) != 0 {
		t.Fatal("withdrawn announcement was not deleted")
	}
}
