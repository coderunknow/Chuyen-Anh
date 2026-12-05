#!/usr/bin/env python3
"""Build and safely attach the established HTML/ZIP artifacts for GitHub releases."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
FILES = ("index.html", "README.md", "LICENSE")

# Prereleases retain their existing pattern. Only the explicitly targeted stable
# version is newly accepted; arbitrary stable refs remain rejected.
TAG_RE = re.compile(r"^v\d+\.\d+\.\d+-(?:dev|beta|rc)\d+$")
STABLE_TAG = "v1.0.0"
# A commit identity is a full SHA (40 for SHA-1, 64 for SHA-256 repositories);
# an abbreviated SHA is a name for a commit, not the commit, and must not be
# compared as if it were one.
FULL_SHA = re.compile(r"^[0-9a-f]{40}(?:[0-9a-f]{24})?$")
REMOTE_TIMEOUT_SEC = 30


def is_supported_tag(tag: str) -> bool:
    return tag == STABLE_TAG or bool(TAG_RE.fullmatch(tag or ""))


def is_prerelease_tag(tag: str) -> bool:
    return bool(TAG_RE.fullmatch(tag or ""))


def release_create_command(tag: str) -> list[str]:
    if not is_supported_tag(tag):
        raise ValueError(f"Unsupported release tag: {tag}")
    command = ["gh", "release", "create", tag, "--draft"]
    if is_prerelease_tag(tag):
        command.append("--prerelease")
    return command + ["--title", f"Chuyên Anh {tag}", "--notes", release_notes(tag)]


def run(args: list[str], *, cwd: pathlib.Path = ROOT, capture: bool = False) -> str:
    """Run a subprocess from the repository root and return its stdout when asked."""
    result = subprocess.run(args, cwd=cwd, check=True, text=True,
                            stdout=subprocess.PIPE if capture else None)
    return result.stdout.strip() if capture else ""


def sha(path: pathlib.Path) -> str:
    """Lowercase hex SHA-256 of a file, streamed so a 28 MB index.html is not held twice."""
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def release_for(tag: str) -> dict | None:
    """The release record for a tag, or None when no release exists."""
    result = subprocess.run(["gh", "release", "view", tag, "--json", "tagName,isDraft,isPrerelease,assets"],
                            cwd=ROOT, text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    return json.loads(result.stdout) if result.returncode == 0 else None


def test_source(source: pathlib.Path) -> None:
    """Run the same content-integrity and logic tests against this tag's tree."""
    run([sys.executable, "scripts/build_vocabulary.py", "--check"], cwd=source)
    run([sys.executable, "scripts/validate_vocab.py"], cwd=source)
    run([sys.executable, "scripts/embed_vocabulary.py", "--check"], cwd=source)
    if (source / "scripts/exams/embed_archive.py").exists():
        run(["node", "scripts/exams/build_answer_keys.mjs", "--check"], cwd=source)
        if (source / "scripts/exams/verify_curated_keys.mjs").exists():
            run(["node", "scripts/exams/verify_curated_keys.mjs"], cwd=source)
        run(["node", "scripts/exams/audit_rendering.mjs", "--check"], cwd=source)
        run([sys.executable, "scripts/exams/embed_archive.py", "--check"], cwd=source)
    if (source / "tests").exists():
        run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py"], cwd=source)
        if (source / "tests/static-app.test.js").exists():
            node_suites = ["tests/static-app.test.js", "tests/exam-scoring.test.js"]
            # Older tags predate the later suites: only run files this tree actually
            # contains, because `node --test` fails on a path that does not exist and
            # that would make a historical tag impossible to re-check.
            for extra in ("tests/exam-anomalies.test.js", "tests/rc10-cefr.test.js", "tests/v100-senses.test.js",
                          "tests/telemetry-api.test.js", "tests/telemetry-entrypoint.test.js", "tests/exam-exempt-rubric.test.js",
                          "tests/core-invariants.test.js", "tests/exam-persistence.test.js",
                          "tests/critical-path-invariants.test.js",
                          "tests/sec01-html-escaping.test.js"):
                if (source / extra).exists():
                    node_suites.append(extra)
            run(["node", "--test", *node_suites], cwd=source)


def write_manifest(artifacts: dict[str, pathlib.Path], manifest_path: pathlib.Path) -> None:
    """Write a sha256sum-compatible manifest covering the published artifacts.

    The manifest lists only the HTML and ZIP deliverables so `sha256sum -c` on the
    downloaded pair verifies the release package without extra bookkeeping.
    """
    deliverables = [name for name in artifacts if not name.endswith("-checksums.txt")]
    lines = [f"{sha(artifacts[name])}  {name}" for name in deliverables]
    manifest_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def verify_zip_contract(zip_path: pathlib.Path, extracted: pathlib.Path) -> None:
    """The ZIP must unpack to exactly the three root files with byte-identical contents."""
    with zipfile.ZipFile(zip_path) as bundle:
        if bundle.testzip() is not None or bundle.namelist() != list(FILES):
            raise RuntimeError(f"ZIP validation failed for {zip_path.name}")
        for name in FILES:
            if bundle.read(name) != (extracted / name).read_bytes():
                raise RuntimeError(f"ZIP content mismatch for {zip_path.name}: {name}")


def build(tag: str, commit: str, temp: pathlib.Path) -> dict[str, pathlib.Path]:
    """Materialise `commit` and build the HTML/ZIP/checksum artifacts for `tag` in `temp`."""
    extracted = temp / "source"
    extracted.mkdir()
    archive = subprocess.Popen(["git", "archive", commit], cwd=ROOT, stdout=subprocess.PIPE)
    assert archive.stdout is not None
    # Extract git archive without trusting external archive paths. Explicitly
    # close the pipe and reap the child even if validation/extraction raises.
    import inspect
    import tarfile
    supports_filter = "filter" in inspect.signature(tarfile.TarFile.extract).parameters
    try:
        with archive.stdout as archive_stream:
            with tarfile.open(fileobj=archive_stream, mode="r|*") as tar:
                for member in tar:
                    target = (extracted / member.name).resolve()
                    if extracted.resolve() not in target.parents and target != extracted.resolve():
                        raise RuntimeError(f"Unsafe path in git archive: {member.name}")
                    if member.issym() or member.islnk() or not (member.isfile() or member.isdir()):
                        raise RuntimeError(f"Unexpected archive member type: {member.name}")
                    if supports_filter:
                        tar.extract(member, extracted, filter="data")
                    else:
                        tar.extract(member, extracted)
    finally:
        archive_status = archive.wait()
    if archive_status != 0:
        raise RuntimeError(f"git archive failed for {tag}")
    if tag == STABLE_TAG:
        # A stable package must contain the version it purports to release.
        app = (extracted / "index.html").read_text(encoding="utf-8")
        declarations = re.findall(r"^\s*export\s+const\s+APP_VERSION\s*=\s*['\"]([^'\"]+)['\"]\s*;", app, re.MULTILINE)
        if declarations != [tag]:
            raise RuntimeError(f"Application version does not match stable tag {tag}")
    test_source(extracted)

    html_name = f"chuyen-anh-{tag}.html"
    zip_name = f"chuyen-anh-{tag}.zip"
    manifest_name = f"chuyen-anh-{tag}-checksums.txt"
    html_path = temp / html_name
    zip_path = temp / zip_name
    manifest_path = temp / manifest_name
    shutil.copyfile(extracted / "index.html", html_path)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for name in FILES:
            if tag == STABLE_TAG:
                # Avoid local timezone, extraction timestamps and umask affecting ZIP bytes.
                info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                bundle.writestr(info, (extracted / name).read_bytes())
            else:
                # Preserve historical prerelease backfill byte contracts.
                bundle.write(extracted / name, arcname=name)
    verify_zip_contract(zip_path, extracted)
    if html_path.read_bytes() != (extracted / "index.html").read_bytes():
        raise RuntimeError(f"HTML content mismatch for {tag}")
    artifacts = {html_name: html_path, zip_name: zip_path}
    write_manifest(artifacts, manifest_path)
    artifacts[manifest_name] = manifest_path
    print(f"{tag}: html sha256={sha(html_path)}; zip sha256={sha(zip_path)}; "
          f"manifest sha256={sha(manifest_path)}", flush=True)
    return artifacts


def verified_asset_table(artifacts: dict[str, pathlib.Path]) -> str:
    """The release-notes section that publishes each asset's full SHA-256.

    Digests are taken from the files that were built here, and the run only
    reaches this point after every download was re-verified, so the table is
    evidence rather than a restatement of "upload accepted".
    """
    rows = ["| Asset | SHA-256 |", "| --- | --- |"]
    for name in sorted(artifacts):
        if not name.endswith("-checksums.txt"):
            rows.append(f"| `{name}` | `{sha(artifacts[name])}` |")
    return "\n".join(rows)


def attach_verified_notes(tag: str, artifacts: dict[str, pathlib.Path]) -> None:
    """Append the verified asset digests to the release body.

    `gh release edit` only touches the release description; it never changes the
    draft/prerelease state, the tag or the assets. Skipped when the table is
    already present so a rerun is idempotent.
    """
    table = verified_asset_table(artifacts)
    try:
        body = json.loads(run(["gh", "release", "view", tag, "--json", "body"], capture=True)).get("body") or ""
    except (RuntimeError, ValueError, AttributeError, subprocess.CalledProcessError):
        body = ""
    if table in body:
        print(f"{tag}: verified asset table already published in release notes", flush=True)
        return
    combined = (body.rstrip() + "\n\n### Verified assets\n\n" + table + "\n"
                "\nEach digest above was recomputed from a fresh download of the published "
                "asset and matched the built artifact byte for byte.\n")
    run(["gh", "release", "edit", tag, "--notes", combined])
    print(f"{tag}: published verified asset digests in release notes", flush=True)


def release_notes(tag: str) -> str:
    """The release body: what the assets are and how to verify them."""
    return (
        f"Automated {'prerelease' if is_prerelease_tag(tag) else 'stable release'} draft for `{tag}`, built from the tagged commit by "
        "`scripts/release_artifacts.py`.\n\n"
        f"- `chuyen-anh-{tag}.html` is byte-identical to `index.html` at the tag.\n"
        f"- `chuyen-anh-{tag}.zip` unpacks to exactly `index.html`, `README.md`, `LICENSE` "
        "at the archive root.\n"
        f"- `chuyen-anh-{tag}-checksums.txt` lists SHA-256 digests for the HTML and ZIP.\n\n"
        "Verify a download with:\n\n"
        "```\n"
        f"sha256sum -c chuyen-anh-{tag}-checksums.txt\n"
        "```\n\n"
        "Review the attached assets, then publish this draft explicitly."
    )


def remote_main_sha() -> str:
    """The full SHA of remote `main` HEAD.

    Returned only when exactly one ref line comes back and it carries a full
    commit SHA. Every other outcome — an unreachable remote, a timeout, a
    malformed ref or an abbreviated SHA — raises: a caller about to cut a
    stable release must not treat "could not ask" as "matches".
    """
    try:
        result = subprocess.run(["git", "ls-remote", "origin", "refs/heads/main"], cwd=ROOT,
                                check=True, text=True, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=REMOTE_TIMEOUT_SEC)
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(f"Could not query remote main SHA: git ls-remote exited {exc.returncode}") from exc
    except (OSError, subprocess.SubprocessError) as exc:
        raise RuntimeError(f"Could not query remote main SHA: {exc}") from exc
    lines = [line.split() for line in result.stdout.splitlines() if line.strip()]
    if len(lines) != 1 or len(lines[0]) != 2 or not FULL_SHA.fullmatch(lines[0][0]):
        raise RuntimeError("Could not resolve exactly one full origin/main SHA")
    return lines[0][0]


def require_stable_sha(tag: str, commit: str, main_sha: str) -> None:
    """Stable artifacts may only be built from the current remote `main` tip.

    Compares full commit SHAs. Version strings and ancestry are not evidence:
    the stable package must be the commit `main` resolves to right now, so a
    release can never be cut from a branch tip, a stale fetch or a re-pointed
    tag.
    """
    if not FULL_SHA.fullmatch(commit or "") or not FULL_SHA.fullmatch(main_sha or ""):
        raise RuntimeError(f"Stable tag {tag} or origin/main did not resolve to a full commit SHA")
    if commit != main_sha:
        raise RuntimeError(f"Stable tag {tag} commit {commit} does not match origin/main HEAD {main_sha}")


def assert_stable_release(tag: str) -> str:
    """Pre-flight for a stable tag: resolve remote `main` and confirm the tag points at it.

    Runs before `build()`, draft creation or upload. README/docs edits on `main`
    after the tag was cut legitimately move `main` ahead; they must NOT make
    publication impossible — the published release still has to match the
    deployable app bytes exactly. So a diverged tag is accepted only when the
    application bytes are identical on both commits; any difference, an
    unanswerable query, or a non-full SHA fails closed.
    """
    main_sha = remote_main_sha()
    tag_sha = run(["git", "rev-parse", f"{tag}^{{commit}}"], capture=True)
    if not FULL_SHA.fullmatch(tag_sha or ""):
        raise RuntimeError(f"Tag {tag} did not resolve to a full commit SHA")
    if tag_sha == main_sha:
        return main_sha
    tip_app = run(["git", "rev-parse", f"{main_sha}:index.html"], capture=True)
    tag_app = run(["git", "rev-parse", f"{tag_sha}:index.html"], capture=True)
    if not FULL_SHA.fullmatch(tip_app or "") or tip_app != tag_app:
        raise RuntimeError(
            f"Stable tag {tag} commit {tag_sha} is not origin/main HEAD {main_sha} and its "
            "index.html differs from main's; refusing to build or publish")
    print(f"stable guard: tag {tag} is {tag_sha}, main advanced to {main_sha}; "
          "index.html blob is identical, publishing the tagged application bytes", flush=True)
    return main_sha


def process(tag: str, *, future: bool = False, dry_run: bool = False) -> None:
    """Verify one release and attach any missing artifact; never replaces an asset.

    A dry run performs the same tag resolution, archive materialization, tests,
    artifact build, and read-only comparison of existing assets, but refuses all
    release creation and upload operations. It is intentionally limited to an
    explicit existing tag; it cannot masquerade as a pushed-tag release.
    """
    if dry_run and future:
        raise RuntimeError("A dry run cannot process a future/pushed tag")
    # Confirm the release's tag association; use the immutable resolved tag commit for all work.
    release = release_for(tag)
    if release is None:
        if not future:
            raise RuntimeError(f"No GitHub release exists for {tag}; refusing to create one during backfill")
        commit = run(["git", "rev-parse", f"{tag}^{{commit}}"], capture=True)
    else:
        if release.get("tagName") != tag:
            raise RuntimeError(f"Release/tag association mismatch for {tag}")
        if is_supported_tag(tag) and release.get("isPrerelease") is not is_prerelease_tag(tag):
            raise RuntimeError(f"Release channel mismatch for {tag}")
        commit = run(["git", "rev-parse", f"{tag}^{{commit}}"], capture=True)

    # Tag must exist remotely and GitHub must resolve it to the same commit.
    remote = json.loads(run(["gh", "api", f"repos/{os.environ['GH_REPO']}/commits/{tag}"], capture=True))
    if remote["sha"] != commit:
        raise RuntimeError(f"GitHub tag {tag} resolves to {remote['sha']}, local fetched tag resolves to {commit}")

    # A stable package must be the application remote `main` currently ships.
    # Checked here — after tag resolution, before `build()`, draft creation or
    # any upload — so a mismatch has no side effects. Prereleases are untouched.
    if tag == STABLE_TAG:
        assert_stable_release(tag)

    with tempfile.TemporaryDirectory(prefix="release-assets-") as directory:
        temp = pathlib.Path(directory)
        artifacts = build(tag, commit, temp)
        if release is None:
            if dry_run:
                raise RuntimeError(f"Dry run requires an existing release for {tag}")
            run(release_create_command(tag))
            release = release_for(tag)
            if (release is None or release.get("tagName") != tag or not release.get("isDraft")
                    or release.get("isPrerelease") is not is_prerelease_tag(tag)):
                raise RuntimeError(f"Could not verify draft release creation for {tag}")
        elif not release.get("isDraft") and release.get("isPrerelease") is False:
            # An already-published stable release is never re-created or re-drafted.
            # Completing a missing asset set on it is the only safe repair, so allow
            # it here and publish the verified digests in the notes afterwards.
            print(f"{tag} is already published and stable; only missing assets will be "
                  "uploaded, and it will be published the same release", flush=True)
        existing = {asset["name"] for asset in release.get("assets", [])}
        upload: list[str] = []
        for name, path in artifacts.items():
            if name not in existing:
                upload.append(str(path))
                continue
            download_dir = temp / "existing"
            download_dir.mkdir(exist_ok=True)
            run(["gh", "release", "download", tag, "--pattern", name, "--dir", str(download_dir)])
            downloaded_path = download_dir / name
            if not downloaded_path.exists():
                raise RuntimeError(f"Expected existing asset could not be downloaded: {name}")
            if sha(downloaded_path) != sha(path):
                raise RuntimeError(f"Asset {name} exists with different content; refusing to replace it")
        if dry_run:
            # A safe run may read an existing release and download matching assets,
            # but must never create or mutate one. Report missing files as the
            # actions a real run would take, not as a successful upload.
            final = release_for(tag)
            if final is None or final.get("tagName") != tag:
                raise RuntimeError(f"Release disappeared during dry run: {tag}")
            if final["isDraft"] != release["isDraft"] or final["isPrerelease"] != release["isPrerelease"]:
                raise RuntimeError(f"Release state changed during dry run: {tag}")
            for asset in final.get("assets", []):
                digest = asset.get("digest")
                if asset.get("name") in artifacts and digest:
                    expected = f"sha256:{sha(artifacts[asset['name']])}"
                    if digest != expected:
                        raise RuntimeError(f"Asset {asset['name']} digest {digest} != built {expected}")
            missing = sorted(pathlib.Path(item).name for item in upload)
            print(f"DRY RUN verified {tag}: {commit}; draft={final['isDraft']}; "
                  f"prerelease={final['isPrerelease']}; matching_existing={sorted(existing.intersection(artifacts))}; "
                  f"would_upload={missing}; no release mutation performed", flush=True)
            return
        if upload:
            run(["gh", "release", "upload", tag, *upload])
        # Assert names and digests after upload and ensure the release state did not change.
        final = release_for(tag)
        if final is None:
            raise RuntimeError(f"Release disappeared after upload: {tag}")
        final_assets = {asset["name"] for asset in final.get("assets", [])}
        for name in artifacts:
            if name not in final_assets:
                raise RuntimeError(f"Asset missing after upload: {name}")
        if release is not None and (final["isDraft"] != release["isDraft"] or final["isPrerelease"] != release["isPrerelease"]):
            raise RuntimeError(f"Release state changed unexpectedly for {tag}")
        # When GitHub reports a digest, it must match the built artifact.
        for asset in final.get("assets", []):
            digest = asset.get("digest")
            if asset.get("name") in artifacts and digest:
                expected = f"sha256:{sha(artifacts[asset['name']])}"
                if digest != expected:
                    raise RuntimeError(f"Asset {asset['name']} digest {digest} != built {expected}")
        # "Upload accepted" is not success: re-download every expected asset from
        # GitHub and compare its bytes with the artifacts built above.
        verify_dir = temp / "verify"
        verify_dir.mkdir()
        run(["gh", "release", "download", tag, "--dir", str(verify_dir)])
        for name, path in artifacts.items():
            downloaded = verify_dir / name
            if not downloaded.exists():
                raise RuntimeError(f"Asset missing from post-upload download: {name}")
            if sha(downloaded) != sha(path):
                raise RuntimeError(f"Asset {name} differs from the built artifact after upload")
        if tag == STABLE_TAG:
            # Prerelease releases keep their existing notes untouched; only the
            # stable release publishes the full digests it was verified against.
            attach_verified_notes(tag, artifacts)
        print(f"Verified release {tag}: {commit}; draft={final['isDraft']}; prerelease={final['isPrerelease']}; "
              f"assets={sorted(final_assets)}", flush=True)


def main() -> None:
    push_tag = os.environ.get("PUSH_TAG", "").strip()
    requested = os.environ.get("INPUT_TAG", "").strip()
    dry_run = os.environ.get("DRY_RUN", "").strip().lower() in {"1", "true", "yes"}
    # An explicit, off-by-default recovery switch for a tag that was already
    # pushed but whose packaging run failed (or never started): the normal
    # dispatch path is a backfill that refuses to create a missing release, and
    # re-pushing the same tag is not a way to retrigger anything.
    create_if_missing = os.environ.get("CREATE_IF_MISSING", "").strip().lower() in {"1", "true", "yes"}
    if dry_run and push_tag:
        raise RuntimeError("DRY_RUN is only allowed for an explicit workflow_dispatch tag, not a pushed tag")
    if dry_run and not requested:
        raise RuntimeError("DRY_RUN requires INPUT_TAG for one existing release")
    if create_if_missing and (dry_run or not requested or push_tag):
        raise RuntimeError("CREATE_IF_MISSING requires INPUT_TAG and is incompatible with DRY_RUN/push")
    if push_tag:
        if not is_supported_tag(push_tag):
            raise RuntimeError(f"Unexpected tag push: {push_tag}")
        process(push_tag, future=True)
    elif requested:
        if create_if_missing and not is_supported_tag(requested):
            raise RuntimeError(f"Unsupported release tag: {requested}")
        process(requested, future=create_if_missing, dry_run=dry_run)
    else:
        releases = json.loads(run(["gh", "api", "repos/{owner}/{repo}/releases?per_page=100"], capture=True))
        for release in releases:
            process(release["tag_name"])


def cli(argv=None):
    """Parse arguments before any release work happens.

    The script had no argument parser, so `--help` was ignored and the module went
    straight to `main()`: it read `PUSH_TAG`/`INPUT_TAG`, could call `gh release
    create --draft` and could upload assets. `--help` is now a query that exits 0
    without touching a release, and unknown arguments are refused instead of being
    silently ignored (D75). `main()` keeps its environment-driven behaviour for the
    workflow and the tests.
    """
    parser = argparse.ArgumentParser(
        prog='release_artifacts.py',
        description='Build and attach the release artifacts for a tag. Driven by the '
                    'PUSH_TAG / INPUT_TAG environment variables; with neither set it walks '
                    'the existing releases. DRY_RUN=true performs the same archive validation/build '
                    'plus read-only existing-asset checks for one explicit existing tag.')
    parser.parse_args(argv)
    main()


if __name__ == "__main__":
    try:
        cli()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
