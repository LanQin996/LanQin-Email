package app

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestPostfixPostgresPort(t *testing.T) {
	sh, err := exec.LookPath("sh")
	if err != nil {
		t.Skip("requires a POSIX shell")
	}
	src, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "deploy", "postfix", "configure-db.sh"))
	if err != nil {
		t.Fatal(err)
	}
	// Run the actual script with local maps and no system Postfix access.
	const mocks = `
chown() { :; }
postconf() {
	case "$1 $2" in
	"-h import_environment") printf '%s\n' "$CURRENT_ENV" ;;
	"-e import_environment = "*) printf '%s' "${2#import_environment = }" ;;
	esac
}
`
	script := mocks + strings.ReplaceAll(string(src), "/etc/postfix/", "./")
	dir := t.TempDir()
	run := func(current, port string, valid bool) string {
		t.Helper()
		cmd := exec.Command(sh, "-s")
		cmd.Dir = dir
		cmd.Stdin = strings.NewReader(script)
		cmd.Env = []string{
			"PATH=" + os.Getenv("PATH"), "CURRENT_ENV=" + current,
			"LANQIN_DB_DRIVER=postgres", "LANQIN_DB_HOST=db.test", "LANQIN_DB_PORT=" + port,
			"LANQIN_DB_NAME=test", "LANQIN_DB_USER=test", "LANQIN_DB_PASSWORD=test",
		}
		out, err := cmd.CombinedOutput()
		if valid && err != nil || !valid && (err == nil || !strings.Contains(string(out), "invalid PostgreSQL port")) {
			t.Fatalf("port %q: %v: %s", port, err, out)
		}
		return string(out)
	}
	current := "LANG TZ"
	for _, port := range []string{"5432", "5432", "6543"} {
		current = run(current, port, true)
		if current != "LANG TZ PGPORT="+port {
			t.Fatalf("port %s: %q", port, current)
		}
	}
	if got := run("PGPORT,PGPORT=123 { PGPORT=456 } { NOTE=a, PGPORT=789 } TZ", "6543", true); got != "{ NOTE=a, PGPORT=789 } TZ PGPORT=6543" {
		t.Fatalf("unexpected import_environment: %q", got)
	}
	for _, port := range []string{"0", "65536", "5432 OTHER=value"} {
		run(current, port, false)
	}
	for _, name := range []string{"domains", "mailboxes", "aliases", "collection-bcc"} {
		data, err := os.ReadFile(filepath.Join(dir, "pgsql-"+name+".cf"))
		if err != nil || !strings.Contains(string(data), "\nhosts = db.test\n") {
			t.Fatalf("invalid hosts in %s map (read error: %v)", name, err)
		}
	}
}
