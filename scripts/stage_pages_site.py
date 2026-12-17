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
                        worker runs in the other's scope. "Byte for byte from the tag" governs the
                        root's file set as well as its contents: ``v1.0.0`` predates ``manifest.webmanifest``,
                        ``service-worker.js`` and ``assets/pwa-icon.svg``, so that root is the application
                        alone. Refusing to stage it because it is not four files would be demanding this
                        build's shape of a release that never had it.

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

# The four files THIS build publishes. `assets/pwa-icon.svg` is one of them because the manifest names
# it; `deploy.yml` counts the staged files independently as a tripwire, so a new runtime asset cannot
# reach Pages unannounced by way of this list growing silently. This is not the set a published stable
# tag contains — see `stable_pages_files`, whose whole purpose is that the site root mirrors the stable
# release rather than the build being previewed.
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


def fetch_stable_blob(repo: str, sha: str) -> bytes:
    """Fetch a git blob by object id: the only transport here that returns the tagged bytes unchanged.

    Three transports were measured against this repository's published stable, for `index.html` at
    `v1.0.0` (blob `8e0b2a97088341ca47179bfdc329eb12c9a063c2`, 28,279,108 bytes):

      * `repos/{repo}/contents/{path}` with `Accept: application/vnd.github.raw+json` returned
        **28,279,060 bytes** — 48 short, hashing to `e2ede0129c8d…`. The raw contents response is not
        the blob; it normalises line endings, so it cannot stage a byte-exact site.
      * `repos/{repo}/contents/{path}` as JSON with `.content` base64-decoded returned **nothing**:
        GitHub omits the base64 body for files over its inline limit, so `.content` is null.
      * `repos/{repo}/git/blobs/{sha}` with `Accept: application/vnd.github.raw` returned
        **28,279,108 bytes hashing to exactly the blob id the tagged tree named.**

    The read therefore asks for the object the tree named, and the comparison in `write_stable` verifies
    the transport rather than the tag — the tag binding is the tree's job. `--method GET` is still
    explicit because gh switches any request with added parameters to POST, which for a repository
    path is a write endpoint.
    """
    if not re.fullmatch(r"[0-9a-f]{40}", sha or ""):
        raise StagingError(f"the tagged tree named {sha!r} for a Pages file, which is not a git object id")
    proc = subprocess.run(
        ["gh", "api", "--method", "GET", f"repos/{repo}/git/blobs/{sha}",
         "-H", "Accept: application/vnd.github.raw"],
        capture_output=True, text=False, timeout=600,
    )
    if proc.returncode != 0:
        raise StagingError(
            f"the published stable build could not be fetched ({repo}/git/blobs/{sha}): "
            f"{proc.stderr.decode(SITE_ENCODING, 'replace').strip()[:400]}"
        )
    return proc.stdout


def fetch_tree_ids(repo: str, tag: str) -> dict[str, str]:
    """Path -> blob id for the tagged tree: the authority the fetched bytes are verified against.

    `?recursive=1` is required because the Pages set is nested: without it GitHub returns only the
    top-level entries, so `assets/pwa-icon.svg` is absent from the map, and a caller that reads that
    absence as "the tag has no icon" refuses a perfectly good release. Reproduced live:
    `gh api repos/…/git/trees/v1.0.0` returns 35 entries with **zero** paths containing a slash.
    The parameter goes in the URL rather than as `-f recursive=1` for the reason documented in
    `fetch_stable_file`: a field argument turns this read into a write request. A truncated response
    still fails closed, because a partial tree proves nothing about the paths missing from it.
    """
    proc = subprocess.run(["gh", "api", f"repos/{repo}/git/trees/{tag}?recursive=1"],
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


# What every published stable must contain, and what a PWA-era stable adds. The distinction is the
# whole reason `PAGES_FILES` cannot be reused here: `PAGES_FILES` describes *this build*, while the
# site root has to be what the stable release actually published. `v1.0.0` was tagged on 2026-11-30,
# before the manifest, the worker and the icon existed — measured against the API:
# `GET repos/coderunknow/Chuyen-Anh/git/trees/v1.0.0?recursive=1` returns 712 entries (559 blobs) and
# exactly one of the four Pages paths, `index.html`. That query is also the reason this is not written
# as a `git cat-file` check: the working clone here is shallow, so every path under the tag reports
# "absent" and the command proves nothing about the release. Demanding the four-file set from that tag
# made every preview staging attempt fail before it could publish — the same class of bug as a
# numerator copied from a declaration: a constant describing one thing applied to another.
STABLE_REQUIRED = ("index.html",)
STABLE_PWA_FILES = ("manifest.webmanifest", "service-worker.js", "assets/pwa-icon.svg")


def stable_pages_files(tree_ids: dict[str, str]) -> tuple[str, ...]:
    """The Pages files the tagged stable release ships, taken from the tag rather than from this build.

    An all-or-nothing rule on the PWA trio, deliberately: a tag that publishes a manifest but no
    worker (or an icon with no manifest naming it) is a release that was staged by a broken build, and
    re-staging those bytes at the site root would put a half-installed PWA in front of every learner
    who has ever visited the site. Silence about a missing application is worse, so `index.html` is
    required outright.
    """
    for name in STABLE_REQUIRED:
        if name not in tree_ids:
            raise StagingError(
                f"the published stable build has no {name} at its root: a site root without the "
                "application cannot be staged, and the tag named by the release gate is wrong"
            )
    present = [name for name in STABLE_PWA_FILES if name in tree_ids]
    if not present:
        return STABLE_REQUIRED
    if len(present) != len(STABLE_PWA_FILES):
        missing = [name for name in STABLE_PWA_FILES if name not in present]
        raise StagingError(
            f"the published stable build publishes {' and '.join(present)} but not "
            f"{', '.join(missing)}: a partial PWA set would leave an installed learner with a "
            "manifest that cannot install or a worker that cannot pre-cache, so staging refuses it"
        )
    return STABLE_REQUIRED + STABLE_PWA_FILES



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


def write_stable(site_dir: Path, stable_tag: str, repo: str, fetch=None, tree=None) -> tuple[str, ...]:
    """Rebuild the site root from the published stable tag, byte for byte.

    Returns the names it staged, because "byte for byte from the tag" means the root's file set is a
    property of that release and the caller cannot know it in advance — see `stable_pages_files`.
    """
    fetch = fetch or fetch_stable_blob
    tree = tree or fetch_tree_ids
    if not arg.VERSION.fullmatch(stable_tag or "") or not arg.STABLE_RE.fullmatch(stable_tag or ""):
        raise StagingError(f"the stable tag {stable_tag!r} is not a plain published stable version")
    if not REPO_RE.fullmatch(repo or ""):
        raise StagingError(f"the repository name {repo!r} is not an owner/repo pair")
    tree_ids = tree(repo, stable_tag)
    staged = stable_pages_files(tree_ids)
    pending: list[tuple[str, bytes]] = []
    for name in staged:
        # The tree is the authority that binds the tag to an object id; the blob read is the only
        # transport that returns that object's bytes unchanged (see fetch_stable_blob). Hashing what
        # came back against the id the tree named is what turns "we fetched index.html from the tag"
        # into "we fetched these exact bytes", and it is the check that catches a normalising proxy,
        # a truncated download or a wrong-branch ref long before anything is written.
        expected_sha = tree_ids[name]
        data = fetch(repo, expected_sha)
        blob = git_blob_sha(data)
        if blob != expected_sha:
            raise StagingError(
                f"{name} fetched from {stable_tag} is not the bytes that tag names "
                f"(object id {blob} != {expected_sha})"
            )
        if name in VERSION_BEARING:
            served = declared_version(name, data.decode(SITE_ENCODING))
            if served != stable_tag:
                raise StagingError(
                    f"{name} at tag {stable_tag} declares {served!r}: the root of the site must serve "
                    "the published stable version, never this build"
                )
        pending.append((name, data))
    # Nothing is written until every file has been verified. Writing while checking leaves a partial
    # root behind on the third failure of five, and the count assert in main() only catches that when
    # it runs — an artifact directory holding the stable index.html and no worker is exactly the
    # "silently partial staging" this step exists to refuse.
    for name, data in pending:
        destination = site_dir / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
    for name, data in pending:
        destination = site_dir / name
        if destination.read_bytes() != data:
            raise StagingError(f"{name} did not survive being written into the staging directory")
    return staged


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
            root_files = write_stable(site, args.stable, args.repo)
            copy_build(site, site / PREVIEW_DIRECTORY, version)
            # The root holds exactly what the published stable tagged — one file for a release from
            # before the PWA existed, four afterwards. The preview slot always holds exactly this
            # build. `deploy.yml` asserts the preview slot's count independently for the same reason
            # this line does not hard-code 8 any more: a number copied from the wrong side of that
            # distinction is how preview staging came to be unrunnable in the first place.
            expected = len(root_files) + len(PAGES_FILES)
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
