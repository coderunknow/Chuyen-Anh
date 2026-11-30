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
    """Stable release tag must identify the exact commit being deployed from main."""
    if version != 'v1.0.0' or not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return False
    try:
        result = subprocess.run(['gh', 'api', f'repos/{repo}/commits/{version}'],
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=False, timeout=TIMEOUT)
        if result.returncode != 0:
            return False
        payload = json.loads(result.stdout)
        tag_sha = payload.get('sha') if isinstance(payload, dict) else None
        return bool(re.fullmatch(r'[0-9a-f]{40,64}', main_sha or '') and tag_sha == main_sha)
    except (OSError, subprocess.TimeoutExpired, ValueError, TypeError):
        return False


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
    try:
        deployed_sha = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True,
                                      stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                      check=True, timeout=TIMEOUT).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        deployed_sha = ''
    stable_sha_ok = (version != 'v1.0.0' or
                     stable_tag_matches_main(version, repo, deployed_sha))
    if version == 'v1.0.0' and not stable_sha_ok:
        allowed = False
        reason = 'stable release tag commit does not match the exact main commit being deployed (or SHA query failed)'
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
    print(f'app-release gate: deploy={str(allowed).lower()} ({reason})')
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
            output.write(f'deploy={str(allowed).lower()}\n')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
