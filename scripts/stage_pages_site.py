#!/usr/bin/env python3
"""Stage the Pages site so the two release channels can coexist.

Owner decision 2026-12-14 (DP-36): ``v1.1.0-beta1`` is a real version a learner can see and switch
to, published on Pages WITHOUT a git tag or a GitHub Release. The site therefore has two slots,
and which build fills which slot is decided by ``scripts/app_release_gate.py``, never here:

    ``--mode app``      this build IS the site: the four runtime files at the site root, exactly the
                        behaviour every deploy before DP-36 had.
    ``--mode preview``  the root is re-staged byte for byte from the newest published STABLE tag and
                        this build is written to ``preview/`` — learners keep ``v1.0.0`` at the URL
                        they have always used, the beta is reachable, and neither build's service
                        worker runs in the other's scope.

Why the root is re-fetched instead of "already correct in the checkout": ``main`` is ahead of the
released stable, so the checkout's ``index.html`` IS the beta. Deploying the checkout root would
publish the beta as the site, which is the one thing this decision exists to prevent.

Every fetched byte is verified against the git object id the tagged tree names, and every staged
page must declare the version its slot is supposed to serve. Anything unexpected fails closed: this
step runs on the only path that can publish, so a silently partial staging would ship a site whose
worker cannot install, or a prerelease wearing the stable URL.

Tests: ``tests/test_stage_pages_site.py`` (offline; the network reads are injected at the seam).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import app_release_gate as arg  # noqa: E402  (same repo, same interpreter; the gate owns the grammar)

# The four files a Pages deploy is allowed to contain. `assets/pwa-icon.svg` is one of them because
# the manifest names it; `deploy.yml` counts the staged files independently as a tripwire, so a new
# runtime asset cannot reach Pages unannounced by way of this list growing silently.
PAGES_FILES = ("index.html", "manifest.webmanifest", "service-worker.js", "assets/pwa-icon.svg")
# Only these two declare a release; the icon and the manifest do not.
VERSION_BEARING = ("index.html", "service-worker.js")

PREVIEW_DIRECTORY = "preview"
SITE_ENCODING = "utf-8"

# The same grammars scripts/app_release_gate.py refuses anything outside of: a tag or repository
# name reaches `gh api`, so a value shaped like a command line is rejected before it is built.
REPO_RE = re.compile(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")
# What the shipped service worker must still declare. The offline cache name is what retires an
# installed learner's copy of the page, and DP-36 gave it a channel segment so that a preview
# activation cannot delete the stable channel's cache (CacheStorage is keyed by origin, not by
# directory). Staging checks the declarations that build that name.
WORKER_CACHE_PREFIX = "chuyen-anh-offline-"
WORKER_CHANNEL_SEGMENT = "${channelToken}"
# The worker is a classic script, not a module: it declares `const APP_VERSION`, and reading it with
# the page's `export const` grammar returns None — which a "refuse on mismatch" check would then
# report as a version disagreement rather than as the parse bug it is.
WORKER_DECLARATION = re.compile(r"^\s*const\s+APP_VERSION\s*=\s*'([^']+)'\s*;", re.MULTILINE)


class StagingError(RuntimeError):
    """A staging refusal. Always a complete sentence: it is printed as the CI annotation."""


def git_blob_sha(data: bytes) -> str:
    """The object id git would give these bytes: ``sha1("blob <len>\\0" + data)``."""
    header = f"blob {len(data)}\0".encode("ascii")
    return hashlib.sha1(header + data).hexdigest()  # noqa: S324  git's object id, not a digest of trust


def declared_version(name: str, text: str) -> str | None:
    """The version a staged file declares, or None when it does not declare exactly one.

    The page is an ES module (`export const APP_VERSION`); the service worker is a classic script
    (`const APP_VERSION`). Reading both with one pattern is how a verifier ends up reporting `None`
    for a file that declares the version perfectly well — which then fails *open* in a check written
    as "if it does not say the version, refuse", because the mismatch is a parse failure, not a
    finding. So the grammar follows the file.
    """
    pattern = arg.DECLARATION if name.endswith(".html") else WORKER_DECLARATION
    found = pattern.findall(text)
    return found[0] if len(found) == 1 else None


def fetch_stable_file(repo: str, path: str, tag: str) -> bytes:
    """Fetch one file as published at `tag`, through the credentials the runner already has."""
    proc = subprocess.run(
        ["gh", "api", f"repos/{repo}/contents/{path}", "-f", f"ref={tag}",
         "-H", "Accept: application/vnd.github.raw+json"],
        capture_output=True, text=False, timeout=600,
    )
    if proc.returncode != 0:
        raise StagingError(
            f"the published stable build could not be fetched ({repo}/contents/{path}@{tag}): "
            f"{proc.stderr.decode(SITE_ENCODING, 'replace').strip()[:400]}"
        )
    return proc.stdout


def fetch_tree_ids(repo: str, tag: str) -> dict[str, str]:
    """Path -> blob id for the tagged tree: the authority the fetched bytes are verified against."""
    proc = subprocess.run(["gh", "api", f"repos/{repo}/git/trees/{tag}"],
                          capture_output=True, text=True, timeout=300)
    if proc.returncode != 0:
        raise StagingError(f"the tagged tree could not be read ({repo}/git/trees/{tag}): "
                           f"{proc.stderr.strip()[:400]}")
    try:
        tree = json.loads(proc.stdout)
    except json.JSONDecodeError as error:
        raise StagingError(f"the tagged tree is not JSON: {error}") from error
    if tree.get("truncated") is True:
        # A truncated tree proves nothing about the files that are not in it.
        raise StagingError(f"the tagged tree {repo}/git/trees/{tag} is truncated")
    return {item["path"]: item["sha"] for item in tree.get("tree", []) if item.get("type") == "blob"}


def copy_build(site_dir: Path, target: Path, version: str) -> None:
    """Copy this build's four runtime files into `target`, verifying what they declare."""
    for name in PAGES_FILES:
        source = ROOT / name
        if not source.is_file():
            raise StagingError(f"this build is missing {name}: a Pages deploy stages exactly these files")
        data = source.read_bytes()
        if name in VERSION_BEARING:
            text = data.decode(SITE_ENCODING)
            served = declared_version(name, text)
            if served != version:
                raise StagingError(
                    f"{name} declares {served!r} but the application-release gate said this build is "
                    f"{version}; staging refuses a page that disagrees with its own gate"
                )
            if name == "service-worker.js" and (WORKER_CACHE_PREFIX not in text
                                                or WORKER_CHANNEL_SEGMENT not in text):
                raise StagingError(
                    "service-worker.js no longer builds its cache name from a channel segment, so a "
                    "preview activation could delete the stable channel's offline cache"
                )
        destination = target / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
        if destination.read_bytes() != data:
            raise StagingError(f"{name} did not survive being written into the staging directory")


def write_stable(site_dir: Path, stable_tag: str, repo: str, fetch=None, tree=None) -> None:
    """Rebuild the site root from the published stable tag, byte for byte."""
    fetch = fetch or fetch_stable_file
    tree = tree or fetch_tree_ids
    if not arg.VERSION.fullmatch(stable_tag or "") or not arg.STABLE_RE.fullmatch(stable_tag or ""):
        raise StagingError(f"the stable tag {stable_tag!r} is not a plain published stable version")
    if not REPO_RE.fullmatch(repo or ""):
        raise StagingError(f"the repository name {repo!r} is not an owner/repo pair")
    tree_ids = tree(repo, stable_tag)
    missing = [name for name in PAGES_FILES if name not in tree_ids]
    if missing:
        raise StagingError(
            f"the published stable build {stable_tag} has no " + ", ".join(missing)
            + " at its root, so it cannot be re-staged"
        )
    for name in PAGES_FILES:
        data = fetch(repo, name, stable_tag)
        blob = git_blob_sha(data)
        if blob != tree_ids[name]:
            raise StagingError(
                f"{name} fetched from {stable_tag} is not the bytes that tag names "
                f"(object id {blob} != {tree_ids[name]})"
            )
        if name in VERSION_BEARING:
            served = declared_version(name, data.decode(SITE_ENCODING))
            if served != stable_tag:
                raise StagingError(
                    f"{name} at tag {stable_tag} declares {served!r}: the root of the site must serve "
                    "the published stable version, never this build"
                )
        destination = site_dir / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
        if destination.read_bytes() != data:
            raise StagingError(f"{name} did not survive being written into the staging directory")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--site", required=True, type=Path, help="the directory upload-pages-artifact publishes")
    parser.add_argument("--mode", required=True, choices=("app", "preview"))
    parser.add_argument("--stable", default="", help="the tag to serve at the root (preview mode)")
    parser.add_argument("--repo", default="", help="owner/name to read that tag from")
    args = parser.parse_args(argv)

    version = arg.app_version(ROOT / "index.html")
    if version is None:
        print("::error::Pages staging refused: index.html does not declare exactly one release the "
              "gate can name; run scripts/build_app.py", file=sys.stderr)
        return 1

    site = args.site
    if site.exists():
        # A leftover _site from a previous attempt would be published alongside whatever is staged
        # now, and the upload step does not care where a file came from.
        shutil.rmtree(site)
    site.mkdir(parents=True, exist_ok=True)

    try:
        if args.mode == "app":
            copy_build(site, site, version)
            expected = len(PAGES_FILES)
        else:
            if version == args.stable:
                raise StagingError(
                    f"this build IS {version}, the tag it asks to serve at the root: a stable release "
                    "is published at the site root, never under /preview/"
                )
            if not args.stable or not args.repo:
                raise StagingError(
                    "preview staging needs --stable and --repo; without them the root would be staged "
                    "from a guess, and a preview build must never be published as the site root"
                )
            write_stable(site, args.stable, args.repo)
            copy_build(site, site / PREVIEW_DIRECTORY, version)
            expected = 2 * len(PAGES_FILES)
    except StagingError as error:
        print(f"::error::Pages staging refused: {error}", file=sys.stderr)
        return 1

    written = sorted(p.relative_to(site).as_posix() for p in site.rglob("*") if p.is_file())
    if len(written) != expected:
        print(f"::error::Pages staging wrote {len(written)} files, expected {expected}: "
              f"{', '.join(written)}", file=sys.stderr)
        return 1
    print(f"staged {', '.join(written)} (APP_VERSION {version}, mode {args.mode})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
