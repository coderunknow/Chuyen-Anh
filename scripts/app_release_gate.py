#!/usr/bin/env python3
"""Hold Pages until the exact application version is published in its release channel.

This is an additional gate, not a replacement for DEPLOY_HOLD. Prereleases may
deploy once their matching GitHub prerelease is published; stable versions also
require explicit separate workflow_dispatch authorization (`STABLE_DEPLOY_AUTHORIZED=true`)
so a push to `main` after stable release publication cannot deploy without explicit
confirmation. The deploy workflow permits its manual force override for both gates.
"""
from __future__ import annotations

import datetime
import json
import os
import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[1]
VERSION = re.compile(r'v\d+\.\d+\.\d+(?:-(?:dev|beta|rc)\d+)?\Z')
# A stable tag has no prerelease suffix; the preview channel needs one of these to keep at the root.
STABLE_RE = re.compile(r'v\d+\.\d+\.\d+\Z')
# Full commit SHA only: an abbreviated SHA names a commit, it is not the commit.
COMMIT = re.compile(r'[0-9a-f]{40}(?:[0-9a-f]{24})?\Z')
DECLARATION = re.compile(r'^\s*export\s+const\s+APP_VERSION\s*=\s*[\'"]([^\'"]+)[\'"]\s*;', re.MULTILINE)
TIMEOUT = 15


def app_version(path: pathlib.Path) -> str | None:
    """Extract the single validated APP_VERSION string from index.html, or None."""
    try:
        matches = DECLARATION.findall(path.read_text(encoding='utf-8'))
    except (OSError, UnicodeError):
        return None
    return matches[0] if len(matches) == 1 and VERSION.fullmatch(matches[0]) else None


def release_is_published(version: str, repo: str) -> bool:
    """Return True iff `version` is a non-draft published GitHub release in its proper channel."""
    if not VERSION.fullmatch(version or '') or not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return False
    try:
        result = subprocess.run(['gh', 'api', f'repos/{repo}/releases/tags/{version}'],
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=False, timeout=TIMEOUT)
        if result.returncode != 0:
            return False
        payload = json.loads(result.stdout)
        if not isinstance(payload, dict):
            return False
        published = payload.get('published_at')
        if not isinstance(published, str):
            return False
        timestamp = datetime.datetime.fromisoformat(published.replace('Z', '+00:00'))
        if timestamp.tzinfo is None:
            return False
        return (payload.get('tag_name') == version and payload.get('draft') is False
                and payload.get('prerelease') is ('-' in version))
    except (OSError, subprocess.TimeoutExpired, ValueError, TypeError):
        return False


def stable_tag_matches_main(version: str, repo: str, main_sha: str) -> bool:
    """True only if the stable release tag resolves to exactly `main_sha`.

    Fail-closed: a query error, a timeout, a non-dict payload, a missing/abbreviated
    `sha`, or any difference is False. Ancestry and version strings are not
    evidence — the deploy must publish the very commit the tag names.
    """
    if not VERSION.fullmatch(version or '') or '-' in version:
        return False
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return False
    if not COMMIT.fullmatch(main_sha or ''):
        return False
    try:
        result = subprocess.run(['gh', 'api', f'repos/{repo}/commits/{version}'],
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=False, timeout=TIMEOUT)
        if result.returncode != 0:
            return False
        payload = json.loads(result.stdout)
    except (OSError, subprocess.TimeoutExpired, ValueError, TypeError):
        return False
    if not isinstance(payload, dict):
        return False
    return payload.get('sha') == main_sha


def deployed_commit() -> str:
    """The full commit SHA this job actually deployed from.

    `GITHUB_SHA` is what the workflow run was started for; `git rev-parse HEAD`
    in the checked-out tree is what the job's files are. Both must agree, so an
    unusual checkout or a locally modified tree cannot pass off another commit
    as the deployment commit. Any disagreement or failure returns '' (blocked).
    """
    try:
        head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              check=True, timeout=TIMEOUT).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ''
    event_sha = os.environ.get('GITHUB_SHA', '').strip()
    if event_sha and event_sha != head:
        return ''
    return head if COMMIT.fullmatch(head) else ''


RUNTIME_ASSETS = ('index.html', 'service-worker.js', 'manifest.webmanifest', 'assets/pwa-icon.svg')


def deployed_runtime_assets() -> dict[str, str]:
    """Git object IDs for every public runtime asset, or {} if any is unverifiable."""
    objects: dict[str, str] = {}
    for relative in RUNTIME_ASSETS:
        path = ROOT / relative
        if not path.is_file():
            return {}
        try:
            result = subprocess.run(['git', 'hash-object', str(path)], cwd=ROOT, text=True,
                                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    check=True, timeout=TIMEOUT)
        except (OSError, subprocess.SubprocessError):
            return {}
        object_id = result.stdout.strip()
        if not re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', object_id):
            return {}
        objects[relative] = object_id
    return objects


def release_runtime_assets(repo: str, version: str) -> dict[str, str]:
    """GitHub object IDs for all runtime assets at a stable release tag, or {}."""
    if not VERSION.fullmatch(version or '') or '-' in version:
        return {}
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return {}
    objects: dict[str, str] = {}
    for relative in RUNTIME_ASSETS:
        try:
            result = subprocess.run(['gh', 'api', f'repos/{repo}/contents/{relative}?ref={version}', '--jq', '.sha'],
                                    text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    check=False, timeout=TIMEOUT)
        except (OSError, subprocess.TimeoutExpired):
            return {}
        object_id = result.stdout.strip()
        if result.returncode != 0 or not re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', object_id):
            return {}
        objects[relative] = object_id
    return objects


def deployed_application() -> str:
    """True object id of the application this job would publish, or ''.

    `git hash-object` of the checked-out `index.html` names its content, so two
    commits that ship identical bytes name the same application no matter how
    far ahead `main` has moved. Anything unreadable returns '' (blocked).
    """
    app = ROOT / 'index.html'
    if not app.is_file():
        return ''
    try:
        result = subprocess.run(['git', 'hash-object', str(app)], cwd=ROOT, text=True,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=True, timeout=TIMEOUT)
    except (OSError, subprocess.SubprocessError):
        return ''
    object_id = result.stdout.strip()
    return object_id if re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', object_id) else ''


def release_application_sha(repo: str, version: str) -> str:
    """Object id of `index.html` at the stable tag, read from GitHub, or ''.

    This is the *second* half of the SHA consistency guard: the tag must name
    the same application bytes the deploy publishes, which is what makes a
    release "the one deployed" even though `main` may carry later non-app
    commits (a docs or workflow commit must not freeze Pages forever).
    """
    if not VERSION.fullmatch(version or '') or '-' in version:
        return ''
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return ''
    try:
        result = subprocess.run(['gh', 'api', f'repos/{repo}/contents/index.html?ref={version}',
                                 '--jq', '.sha'],
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=False, timeout=TIMEOUT)
        if result.returncode != 0:
            return ''
        object_id = result.stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return ''
    return object_id if re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', object_id) else ''


def stable_tag_matches_deployment(version: str, repo: str, deployed: str) -> bool:
    """The deployable application at the tag must be the application deployed.

    Accepts an exact commit match or, when `main` legitimately advanced past the
    tag with non-application commits, an identical `index.html` object. A
    differing application, an unverifiable tag, or an unknown deployment commit
    is False.
    """
    if not deployed:
        return False
    if stable_tag_matches_main(version, repo, deployed):
        return True
    tag_assets = release_runtime_assets(repo, version)
    deployed_assets = deployed_runtime_assets()
    # A non-app commit on main is deployable only if every byte staged for Pages
    # is exactly the corresponding stable-tag asset. Matching index.html alone
    # cannot authorize an untagged worker, manifest or icon.
    return bool(tag_assets) and tag_assets == deployed_assets


def newest_published_stable(repo: str) -> str | None:
    """The tag of the newest published, non-draft, non-prerelease stable release, or None.

    Only the preview decision needs this, and it needs it absolutely: the preview deployment keeps
    the site root serving the newest published stable build, so if that tag cannot be identified the
    preview must not publish at all. Fail closed — a query error, a timeout, an unreadable payload,
    a non-string date, or a release list with no stable entry is None. Sorting by published_at (not
    by name) is deliberate: `v1.0.10` sorts below `v1.0.9` as text.
    """
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return None
    try:
        result = subprocess.run(
            ['gh', 'api', '--paginate', f'repos/{repo}/releases',
             '--jq', '[.[] | select(.draft == false and .prerelease == false) | {tag: .tag_name, at: .published_at}]'],
            text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=False, timeout=TIMEOUT)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    # `--paginate` runs the `--jq` filter once per page, so a release list that spans pages arrives as
    # several JSON values concatenated — `[...]` then `[...]`. `json.loads` reads the first and then
    # reports "Extra data", which used to make this return None on exactly the repositories large
    # enough to paginate: a silently missing newest stable, and a preview publish that cannot decide
    # what the site root should serve. Reading every value in the stream is the shape the flag
    # actually produces.
    decoder = json.JSONDecoder()
    rows: list[object] = []
    position = 0
    try:
        while position < len(result.stdout):
            while position < len(result.stdout) and result.stdout[position] in ' \t\r\n':
                position += 1
            if position >= len(result.stdout):
                break
            value, position = decoder.raw_decode(result.stdout, position)
        # Each page must be an array of candidate objects; a bare object or a scalar means the
        # response is not the release list, which is a reason to refuse, not to guess.
            if not isinstance(value, list):
                return None
            rows.extend(value)
    except ValueError:
        return None
    if not rows:
        return None
    candidates: list[tuple[str, str]] = []
    for row in rows:
        if not isinstance(row, dict):
            return None
        tag, published = row.get('tag'), row.get('at')
        if not STABLE_RE.fullmatch(tag or '') or not isinstance(published, str):
            continue
        try:
            moment = datetime.datetime.fromisoformat(published.replace('Z', '+00:00'))
        except ValueError:
            return None
        if moment.tzinfo is None:
            return None
        candidates.append((tag, moment.isoformat()))
    if not candidates:
        return None
    candidates.sort(key=lambda item: item[1], reverse=True)
    return candidates[0][0]

def served_versions(version: str | None, repo: str) -> tuple[str | None, str | None]:
    """What the live site must declare at its root, and what /preview/ must declare.

    The deploy gate publishes one of two shapes, and the smoke test has to expect the same one:
      * a stable build, or a prerelease whose release is published  -> this build owns the whole site;
      * an UNPUBLISHED prerelease (the preview channel)             -> the root keeps the newest
        published stable release and this build appears under /preview/.

    Returns (root_version, preview_version), with preview None when there is no preview path. It
    fails closed: an unclassifiable version yields (None, None) so a caller cannot probe a page whose
    identity is unknown, and a preview channel with no identifiable stable release yields (None,
    version) — there is nothing to expect at the root, which is a finding, not a pass.
    """
    if not version or not VERSION.fullmatch(version):
        return (None, None)
    if '-' not in version:
        return (version, None)
    if release_is_published(version, repo):
        return (version, None)
    return (newest_published_stable(repo) or None, version)

def main() -> int:
    """Evaluate application release publication and stable-deploy authorization for GitHub Actions.

    Dispatch-only escape hatches (both require an explicit manual workflow_dispatch,
    documented on deploy.yml's inputs): FORCE_DEPLOY=true alone deploys an unpublished
    prerelease; FORCE_DEPLOY=true together with STABLE_DEPLOY_AUTHORIZED=true deploys a
    stable release even before its tag is published. FORCE_DEPLOY alone never deploys a
    stable release — and when APP_VERSION cannot be classified (missing, malformed, or
    duplicated declaration), the build cannot be proven non-stable, so force alone is
    also denied: it requires the same separate STABLE_DEPLOY_AUTHORIZED=true as a
    known-stable tag.
    """
    force = os.environ.get('FORCE_DEPLOY', '').strip().lower() in {'1', 'true', 'yes'}
    stable_auth = os.environ.get('STABLE_DEPLOY_AUTHORIZED', '').strip().lower() in {'1', 'true', 'yes'}
    version = app_version(ROOT / 'index.html')
    is_stable = bool(version and '-' not in version)
    repo = os.environ.get('GITHUB_REPOSITORY', '')
    published = bool(version and release_is_published(version, repo))
    # Stable publication and authorization are necessary but not sufficient: the
    # release tag must name the exact commit this job deploys. Checked before any
    # decision branch so no override combination (force, stable_deploy_authorized)
    # can deploy a stable build from a different commit.
    sha_mismatch = False
    if is_stable:
        sha_mismatch = not stable_tag_matches_deployment(version, repo, deployed_commit())
    if sha_mismatch:
        allowed = False
        reason = (f'stable release {version} tag does not carry the exact application being '
                  'deployed (or the SHA could not be verified); held')
    elif force and (version is None or is_stable) and not stable_auth:
        if version is None:
            reason = ('APP_VERSION unclassified (missing, malformed, or duplicated declaration): '
                      'the build cannot be proven non-stable, so force override also requires '
                      'stable_deploy_authorized=true')
        else:
            reason = f'stable release {version} requires separate stable_deploy_authorized=true; force override not sufficient'
        allowed = False
    elif force:
        allowed = True
        reason = 'manual force override' if version is not None else 'manual force override with explicit stable_deploy_authorized (APP_VERSION unclassified)'
    elif not published:
        allowed = False
        reason = f'application release {version or "unknown"} not verified; held'
    elif is_stable and not stable_auth:
        allowed = False
        reason = f'stable release {version} requires separate stable_deploy_authorized=true; held'
    else:
        allowed = True
        reason = f'exact release {version} published in the correct channel'
    # The preview channel: an unpublished prerelease build may be published at <root>/preview while
    # the site root keeps serving the newest published STABLE build. This is deliberately additive —
    # it never changes `deploy`, so an authorised stable release still becomes the whole site exactly
    # as before, and a published prerelease dispatched for testing is unaffected.
    #
    # Conditions, all required: the app version is a well-formed prerelease (so it cannot be a stable
    # build arriving by accident), the stable release gate held it (not `force`, which is an explicit
    # maintainer decision about the root), and the newest published stable tag can actually be read.
    # No git tag and no GitHub release is created by this path; nothing here authorises a stable
    # deploy, and `stable_deploy_authorized` never appears in it.
    preview = (not allowed and not force and version is not None and '-' in version
               and VERSION.fullmatch(version) is not None)
    stable_tag = ''
    if preview:
        stable_tag = newest_published_stable(repo) or ''
        if not stable_tag:
            preview = False
            reason += '; preview channel held (no published stable release could be identified)'
    print(f'app-release gate: deploy={str(allowed).lower()} ({reason})')
    if preview:
        print(f'app-release gate: preview=true (root stays {stable_tag}, this build {version} is published under /preview/)')
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
            output.write(f'deploy={str(allowed).lower()}\n')
            output.write(f'preview={str(preview).lower()}\n')
            output.write(f'stable_tag={stable_tag}\n')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
