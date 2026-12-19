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
import os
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
# A paginated release list over a cold runner: 20 s was tight enough that a slow answer read as a
# release-process failure. The check still fails closed on a timeout, with the timeout named.
TIMEOUT = 60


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
    # Equality is only a lie when a PRERELEASE claims it. A promoted stable release is supposed to
    # have APP_VERSION == LATEST_STABLE_VERSION -- that pair is precisely the state the next stable
    # cutover must reach -- so gating on the equality alone would fail this blocking check on the
    # very release it exists to validate.
    if PRERELEASE_FORM.match(app) and stable == app:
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


def json_stream(text: str) -> object:
    """Every JSON value in `gh api --paginate` output, not only the first.

    `--paginate` fetches one page at a time, so a release list that spans pages arrives as several
    JSON values concatenated — `[...]` then `[...]`. `json.loads` reads the first and reports
    "Extra data" on the second, which fails on exactly the repositories large enough to paginate:
    reported as an unreadable query rather than as "no stable release", so the annotation still
    points at the network instead of at the release process. `scripts/app_release_gate.py` has the
    same loop for the same endpoint; this is that loop, kept beside its own caller because the two
    scripts are run by different workflows and neither may import the other's module.
    """
    decoder = json.JSONDecoder()
    values: list[object] = []
    position = 0
    while position < len(text):
        while position < len(text) and text[position] in ' \t\r\n':
            position += 1
        if position >= len(text):
            break
        value, position = decoder.raw_decode(text, position)
        values.append(value)
    if not values:
        raise ValueError('the response contained no JSON value')
    if len(values) == 1:
        return values[0]
    # Pages of one list endpoint are lists. Anything else means the response is not the release
    # list, which is a reason to refuse — not to concatenate shapes and guess.
    if not all(isinstance(value, list) for value in values):
        kinds = ', '.join(type(value).__name__ for value in values)
        raise ValueError(f'the paginated response is {len(values)} JSON values that are not all lists ({kinds})')
    merged: list[object] = []
    for value in values:
        merged.extend(value)
    return merged


def gh_json(args: list[str]) -> tuple[object | None, str | None]:
    """Run `gh api`, returning (payload, reason). The reason is never None-safe to skip.

    An unreadable query must not look like "this repository has no stable releases": the first is a
    CI or credentials problem and the second is a release-process problem, and a single `None` return
    collapsed them into one message that sent the next reader to the wrong file. Actions logs are not
    reachable from here, so the distinction is carried in the annotation text itself.
    """
    try:
        result = subprocess.run(['gh', 'api', *args], text=True, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, check=False, timeout=TIMEOUT)
    except OSError as error:
        return None, f'gh could not be run at all: {error}'
    except subprocess.TimeoutExpired:
        return None, f'gh api did not answer within {TIMEOUT}s'
    if result.returncode != 0:
        detail = (result.stderr or '').strip().replace('\n', ' ')[:200]
        return None, f'gh api exited {result.returncode}: {detail or "no stderr"}'
    try:
        return json_stream(result.stdout), None
    except ValueError as error:
        return None, f'gh api did not return JSON: {error}'


def gh_error(reason: str | None) -> str:
    """The same reason, phrased for a reader who has only the annotation."""
    return ('the published releases could not be read from GitHub: '
            + (reason or 'the query returned nothing readable'))


def published_stables(repo: str) -> tuple[list[tuple[str, str]], str | None]:
    """[(tag, published_at)] for published stable releases, newest first, plus a failure reason."""
    payload, reason = gh_json(['--paginate', f'repos/{repo}/releases'])
    rows: list[tuple[str, str]] = []
    if reason is not None:
        return [], reason
    if not isinstance(payload, list):
        return [], 'the releases endpoint returned a ' + type(payload).__name__ + ', not a list'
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
    except ValueError as error:
        return [], f'a published_at timestamp is not parseable: {error}'
    return rows, None


def github_checks(stable_declared: str, repo: str) -> list[str]:
    if not repo or not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
        return ['GITHUB_REPOSITORY is not set to owner/name: cannot verify the declared stable release']
    stables, reason = published_stables(repo)
    if not stables:
        return [gh_error(reason) if reason is not None else
                'no published stable release exists in this repository, so LATEST_STABLE_VERSION '
                f'{stable_declared!r} cannot be the newest one']
    newest, published_at = stables[0]
    findings: list[str] = []
    if newest != stable_declared:
        findings.append(f'LATEST_STABLE_VERSION declares {stable_declared!r} but the newest published stable release '
                        f'is {newest!r} (published {published_at}). Bump the constant and rebuild, or correct it.')
    return findings


def main(argv: list[str] | None = None) -> int:
    # argv is a parameter, not an implicit sys.argv read: the annotation contract below has to drive
    # this function with a chosen flag without hijacking the test runner's own arguments.
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='offline self-consistency (no network)')
    parser.add_argument('--against-github', action='store_true',
                        help='also compare the declared stable version with the published releases')
    args = parser.parse_args(argv)
    if not (args.check or args.against_github):
        parser.error('choose --check and/or --against-github')

    findings = offline_checks()
    source = read(CONSTANTS) if CONSTANTS.exists() else ''
    app = declaration('APP_VERSION', source) or ''
    stable = declaration('LATEST_STABLE_VERSION', source) or ''
    # Both halves run even when the first is red: one push has to reveal everything that is wrong,
    # because the Actions log itself is not readable from here and each round trip costs a run.
    if args.against_github:
        findings += github_checks(stable, os.environ.get('GITHUB_REPOSITORY', ''))

    for finding in findings:
        # `::error::` on stderr is what surfaces in the check-run annotations, which are the only
        # remote diagnosis channel this repository has.
        print(f'::error::{finding}', file=sys.stderr)
    if findings:
        print(f'release channels: {len(findings)} finding(s)')
        return 1
    print(f'release channels ok: app {app}, stable {stable}'
          + (' (verified against published releases)' if args.against_github else ' (offline checks)'))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
