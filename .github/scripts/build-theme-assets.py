"""Build the standalone development ZIP and a disposable signed Ink example."""
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def build(tag, output):
    if not re.fullmatch(r"v[0-9][a-zA-Z0-9._+-]{0,126}", tag):
        raise ValueError("Invalid release tag")
    root = Path(__file__).resolve().parents[2]
    output = output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    pnpm = shutil.which("pnpm")
    if not pnpm:
        raise RuntimeError("pnpm is required")

    with tempfile.TemporaryDirectory() as scratch:
        project = Path(scratch) / "lanqin-theme-starter"
        subprocess.run(["node", root / "apps/web/scripts/create-lanqin-theme.mjs", project], check=True)
        # Archive only the generator's allowlisted files, before installing any
        # dependencies or creating a signing key. Verify the extracted deliverable.
        starter = output / f"LanQin-React-Theme-Starter-{tag}.zip"
        with ZipFile(starter, "x") as archive:
            for path in sorted(project.rglob("*")):
                if path.is_symlink() or path.name.startswith(".") or path.suffix in (".pem", ".key"):
                    raise ValueError(f"Unexpected file: {path.name}")
                if path.is_file():
                    entry = ZipInfo(path.relative_to(scratch).as_posix())
                    entry.external_attr = 0o100644 << 16
                    archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED)
        with ZipFile(starter) as archive:
            archive.extractall(Path(scratch) / "check")
        project = Path(scratch) / "check" / project.name
        subprocess.run([pnpm, "install", "--frozen-lockfile", "--ignore-scripts"], cwd=project, check=True)
        subprocess.run([pnpm, "run", "build"], cwd=project, check=True)

        # The demo signer is scoped to this run. It is not a site trust anchor.
        key = Path(scratch) / "example.pem"
        script = "scripts/release-theme.mjs"
        result = subprocess.check_output(["node", script, "keygen", key], cwd=project, text=True)
        public = result.strip().removeprefix("LANQIN_THEME_PUBLIC_KEYS=")
        if not re.fullmatch(r"[A-Za-z0-9+/]{59}=", public):
            raise ValueError("Expected an Ed25519 SPKI public key")
        subprocess.run(["node", script, "pack", key], cwd=project, check=True)
        (output / f"LanQin-Theme-Ink-{tag}.pub").write_text(public + "\n", encoding="ascii")
        shutil.copyfile(project / "dist/ink.zip", output / f"LanQin-Theme-Ink-{tag}.zip")


if __name__ == "__main__":
    build(sys.argv[1], Path(sys.argv[2]))
