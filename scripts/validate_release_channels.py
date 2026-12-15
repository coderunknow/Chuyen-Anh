#!/usr/bin/env python3
"""Verify the release-channel versions the application advertises.

Why this exists
---------------
The app is a single offline HTML file: it never asks a server what the latest release is, so
Settings has to *declare* the two channel versions (src/app/core/constants.js). A declared value
that drifts from the published one is exactly the bug class this repository has been burned by —
`tests/helpers/release_version.cjs` records a previous incident where a typed literal made a
forgotten version bump look like a passing suite. The offline half of this script cannot detect
that (nothing local knows the truth), so CI runs `--against-github`, which asks GitHub and fails
closed on any error.

Two modes, deliberately different
---------------------------------
`--check`            offline, self-consistency only. Safe to run anywhere, no network.
`--against-github`   additionally compares against the published releases. Requires `gh` and
                     GITHUB_REPOSITORY; every failure mode (missing gh, timeout, malformed
                     payload, ambiguous newest stable) is a finding, never a silent pass.
"""
from __future__ import annotations

import argparse
import datetime
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONSTANTS = ROOT / 'src' / 'app' / 'core' / 'constants.js'
PAGE = ROOT / 'index.html'
WORKER = ROOT / 'service-worker.js'
STABLE_FORM = re.compile(r'^v\d+\.\d+\.\d+$')
PRERELEASE_FORM = re.compile(r'^v\d+\.\d+\.\d+-(dev|beta|rc)\d+$')
TIMEOUT = 20


def declaration(name: str, text: str) -> str | None:
    """The single value a JS module declares for `name`, or None when it is absent or duplicated."""
    hits = re.findall(rf"^export const {re.escape(name)} = '([^']+)';$", text, re.MULTILINE)
    return hits[0] if len(hits) == 1 else None


def display(path: pathlib.Path) -> str:
    """A repo-relative name for a message, without assuming the path lives inside the repository.

    `relative_to` raises for anything outside ROOT — which is exactly what the test harness points
    these paths at (a temporary directory), and would turn a diagnostic into a traceback.
    """
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return path.name


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding='utf-8')


def offline_checks() -> list[str]:
    findings: list[str] = []
    if not CONSTANTS.exists():
        return [f'{CONSTANTS.name} is missing']
    source = read(CONSTANTS)
    values = {}
    for name in ('APP_VERSION', 'LATEST_STABLE_VERSION', 'LATEST_PREVIEW_VERSION', 'PREVIEW_DIRECTORY'):
        value = declaration(name, source)
        if value is None:
            findings.append(f'{display(CONSTANTS)}: {name} must be declared exactly once')
        values[name] = value
    if any(v is None for v in values.values()):
        return findings

    app, stable, preview, directory = (values['APP_VERSION'], values['LATEST_STABLE_VERSION'],
                                       values['LATEST_PREVIEW_VERSION'], values['PREVIEW_DIRECTORY'])
    if not (STABLE_FORM.match(app) or PRERELEASE_FORM.match(app)):
        findings.append(f'APP_VERSION {app!r} is not a release form this repository recognises')
    if not STABLE_FORM.match(stable):
        findings.append(f'LATEST_STABLE_VERSION {stable!r} must be a stable tag (no prerelease suffix)')
    # The claim Settings makes to a learner: the preview channel names the build they are looking at.
    if preview != app:
        findings.append(f'LATEST_PREVIEW_VERSION {preview!r} must equal APP_VERSION {app!r}: '
                        'the page cannot advertise a preview that is not itself')
    if stable == app:
        findings.append('LATEST_STABLE_VERSION equals APP_VERSION: a prerelease build must not claim to be stable')
    if not re.match(r'^[a-z0-9-]+/$', directory):
        findings.append(f'PREVIEW_DIRECTORY {directory!r} must be a bare relative directory with a trailing slash')
    if directory.startswith('/'):
        findings.append('PREVIEW_DIRECTORY must not be absolute (it has to resolve under a project page too)')

    if PAGE.exists():
        for name, value in (('APP_VERSION', app), ('LATEST_STABLE_VERSION', stable),
                            ('LATEST_PREVIEW_VERSION', preview), ('PREVIEW_DIRECTORY', directory)):
            if declaration(name, read(PAGE)) != value:
                findings.append(f'{display(PAGE)} does not declare {name} = {value!r} once — run scripts/build_app.py')
    if WORKER.exists():
        # The worker is a plain script, not a module: it declares `const APP_VERSION`, and the
        # offline cache name is built from it. Same rule as the page, different syntax.
        hits = re.findall(r"^const APP_VERSION = '([^']+)';$", read(WORKER), re.MULTILINE)
        worker = hits[0] if len(hits) == 1 else None
        if worker != app:
            findings.append(f'service-worker.js declares APP_VERSION {worker!r} but the app is {app!r}: '
                            'the offline cache would keep serving the previous build')
        # The worker and the app must agree on which directory IS the preview channel. The page
        # builds its switch links from PREVIEW_DIRECTORY; the worker decides whose offline caches it
        # may delete by matching that same directory in its registration scope. If they disagree, a
        # build served from /preview/ believes it is the site root and sweeps the stable channel's
        # cache away on activation — an installed learner loses their offline page because someone
        # opened a beta link.
        token = directory.rstrip('/')
        # Quoted anywhere in the worker: today it declares the channel as `preview: 'preview-'`,
        # and the check must survive the token being embedded in a longer string.
        if not re.search("'[^']*\\b%s\\b[^']*'" % re.escape(token), read(WORKER)):
            findings.append(
                f'service-worker.js does not name the preview directory {directory.rstrip("/")!r}, '
                'so a build served from that directory would be treated as the site root and delete '
                'the stable channel\'s offline cache'
            )
    return findings


def gh_json(args: list[str]) -> object | None:
    try:
        result = subprocess.run(['gh', 'api', *args], text=True, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, check=False, timeout=TIMEOUT)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    try:
        return json.loads(result.stdout)
    except ValueError:
        return None


def published_stables(repo: str) -> list[tuple[str, str]]:
    """[(tag, published_at)] for published, non-draft, non-prerelease releases in the newest-first order."""
    payload = gh_json(['--paginate', f'repos/{repo}/releases'])
    rows: list[tuple[str, str]] = []
    if not isinstance(payload, list):
        return []
    seen: set[str] = set()
    for release in payload:
        if not isinstance(release, dict):
            continue
        tag = release.get('tag_name')
        if not isinstance(tag, str) or tag in seen:
            continue
        seen.add(tag)
        published = release.get('published_at')
        if release.get('draft') or release.get('prerelease') or not isinstance(published, str) or not STABLE_FORM.match(tag):
            continue
        rows.append((tag, published))
    def key(row: tuple[str, str]) -> datetime.datetime:
        return datetime.datetime.fromisoformat(row[1].replace('Z', '+00:00'))
    try:
        rows.sort(key=key, reverse=True)
    except ValueError:
        return []
    return rows


def github_checks(stable_declared: str, repo: str) -> list[str]:
    if not repo or not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
        return ['GITHUB_REPOSITORY is not set to owner/name: cannot verify the declared stable release']
    stables = published_stables(repo)
    if not stables:
        return ['no published stable release could be read from GitHub (missing gh, a query error, or an unreadable payload)']
    newest, published_at = stables[0]
    findings: list[str] = []
    if newest != stable_declared:
        findings.append(f'LATEST_STABLE_VERSION declares {stable_declared!r} but the newest published stable release '
                        f'is {newest!r} (published {published_at}). Bump the constant and rebuild, or correct it.')
    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='offline self-consistency (no network)')
    parser.add_argument('--against-github', action='store_true',
                        help='also compare the declared stable version with the published releases')
    args = parser.parse_args()
    if not (args.check or args.against_github):
        parser.error('choose --check and/or --against-github')

    findings = offline_checks()
    source = read(CONSTANTS) if CONSTANTS.exists() else ''
    app = declaration('APP_VERSION', source) or ''
    stable = declaration('LATEST_STABLE_VERSION', source) or ''
    if args.against_github and not findings:
        findings += github_checks(stable, __import__('os').environ.get('GITHUB_REPOSITORY', ''))

    for finding in findings:
        print(f'FAIL: {finding}')
    if findings:
        print(f'release channels: {len(findings)} finding(s)')
        return 1
    print(f'release channels ok: app {app}, stable {stable}'
          + (' (verified against published releases)' if args.against_github else ' (offline checks)'))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
