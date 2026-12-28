"""Build the standalone development ZIP and a disposable signed Ink example."""
from pathlib import Path
import json
import re
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def build_market(root, project, pnpm, output, prepare):
    """Never silently re-sign an existing version. Rebuild its code for comparison."""
    market = root / "apps/api/internal/app/market"
    script = "scripts/release-theme.mjs"
    for theme in ("folio", "grove"):
        source = root / "themes" / theme
        example = project / "src/themes/ink"
        # All changes are confined to the unpacked temporary starter.
        example.rename(project.parent / ("previous-" + theme))
        shutil.copytree(source, example)
        key = project.parent / (theme + ".pem")
        result = subprocess.check_output(["node", script, "keygen", key], cwd=project, text=True)
        public = result.strip().removeprefix("LANQIN_THEME_PUBLIC_KEYS=")
        subprocess.run([pnpm, "run", "theme:zip", key], cwd=project, check=True)
        generated = project / "dist" / (theme + ".zip")
        with ZipFile(generated) as rebuilt:
            meta = json.loads(rebuilt.read("theme.json"))
            if meta["themeId"] != theme or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", meta["version"]):
                raise ValueError(f"Invalid theme metadata for {theme}")
            name = f"{theme}-{meta['version']}"
            archive = market / (name + ".zip")
            publisher = market / (name + ".pub")
            if prepare and not archive.exists() and not publisher.exists():
                market.mkdir(parents=True, exist_ok=True)
                with archive.open("xb") as f:
                    f.write(generated.read_bytes())
                with publisher.open("x", encoding="ascii", newline="\n") as f:
                    f.write(public + "\n")
            # Per-build signatures and ZIP timestamps differ. Go verifies the
            # checked-in signature; CI compares both signed inputs to source.
            with ZipFile(archive) as pinned:
                for member in ("theme.json", "theme.mjs"):
                    if rebuilt.read(member) != pinned.read(member):
                        raise ValueError(f"{name}: {member} differs from source; bump the version")
            shutil.copyfile(archive, output / ("LanQin-Market-" + archive.name))


def build(tag, output, prepare=False):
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
        build_market(root, project, pnpm, output, prepare)


if __name__ == "__main__":
    build(sys.argv[1], Path(sys.argv[2]), sys.argv[3:] == ["--prepare-market"])
