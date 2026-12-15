#!/usr/bin/env python3
"""Stage the GitHub Pages site for the two release channels.

The site publishes two builds of the same application side by side:

    <root>/        the newest published STABLE release (its committed files, byte for byte)
    <root>/preview the prerelease build being deployed (this working tree)

Why the stable files are fetched instead of rebuilt: `index.html` is generated from `src/`, so
building the stable release from `main` is impossible without checking out its tag — and rebuilding
it would risk publishing bytes that are not what the tag and its release assets name. GitHub's
contents API returns both the file and its git blob id, so every staged byte is verified against the
object the tag names. Nothing here trusts a network payload it cannot check.

Modes (chosen by the deploy job from scripts/app_release_gate.py's outputs):
    --mode app                 root = this working tree. The historical behaviour: a build the
                               release gates authorised to be *the* site. No preview directory.
    --mode preview --stable T  root = the files at tag T, preview = this working tree. Used when the
                               app version is a prerelease that has not been published as a release:
                               the beta becomes reachable without replacing stable.

Every failure is fatal and explains itself; a partially staged site must never be uploaded.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
RUNTIME_ASSETS = ['index.html', 'manifest.webmanifest', 'service-worker.js', 'assets/pwa-icon.svg']
PREVIEW_DIR = 'preview'
TIMEOUT = 30
VERSION_DECL = re.compile(rb"APP_VERSION = '([^']+)'")


def git_blob_sha(data: bytes) -> str:
    """The git object id of `data` as a blob — the same id GitHub reports for a file."""
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()


def declared_version(text: str) -> str | None:
    hits = re.findall(r"APP_VERSION = '([^']+)'", text)
    return hits[0] if len(hits) == 1 else None


def fetch_from_tag(repo: str, tag: str, relative: str) -> bytes:
    """The bytes of `relative` at `tag`, verified against the git object id GitHub reports."""
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        raise RuntimeError(f'repository identity is not owner/name: {repo!r}')
    if not re.fullmatch(r'[A-Za-z0-9._-]+', tag or ''):
        raise RuntimeError(f'release tag is not a single safe path segment: {tag!r}')
    try:
        result = subprocess.run(
            ['gh', 'api', f'repos/{repo}/contents/{relative}?ref={tag}'],
            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False, timeout=TIMEOUT)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise RuntimeError(f'could not query {relative} at {tag}: {error}') from error
    if result.returncode != 0:
        raise RuntimeError(f'GitHub refused {relative} at {tag}: {result.stderr.strip()[:200] or result.returncode}')
    try:
        payload = json.loads(result.stdout)
    except ValueError as error:
        raise RuntimeError(f'GitHub returned unreadable JSON for {relative} at {tag}') from error
    if not isinstance(payload, dict) or payload.get('encoding') != 'base64':
        raise RuntimeError(f'{relative} at {tag} was not returned as base64 file content')
    try:
        data = base64.b64decode(payload['content'], validate=True)
    except (KeyError, ValueError) as error:
        raise RuntimeError(f'{relative} at {tag} carries undecodable content') from error
    reported = payload.get('sha')
    if not isinstance(reported, str) or not re.fullmatch(r'[0-9a-f]{40}', reported):
        raise RuntimeError(f'{relative} at {tag} has no usable git object id')
    actual = git_blob_sha(data)
    if actual != reported:
        raise RuntimeError(f'{relative} at {tag} does not match its git object id ({actual} != {reported})')
    return data


def stage_working_tree(site: pathlib.Path, prefix: str = '') -> list[str]:
    staged = []
    for relative in RUNTIME_ASSETS:
        source = ROOT / relative
        if not source.is_file():
            raise RuntimeError(f'{relative} is missing from the working tree')
        target = site / prefix / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        staged.append(str(target.relative_to(site)))
    return staged


def stage_stable_root(site: pathlib.Path, repo: str, tag: str) -> list[str]:
    staged = []
    for relative in RUNTIME_ASSETS:
        data = fetch_from_tag(repo, tag, relative)
        target = site / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        staged.append(relative)
    return staged


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--site', default=str(ROOT / '_site'), help='directory to stage into (created fresh)')
    parser.add_argument('--mode', choices=('app', 'preview'), required=True)
    parser.add_argument('--stable', default='', help='published stable tag whose files become the site root (preview mode)')
    parser.add_argument('--repo', default='', help='owner/name, for the contents query (preview mode)')
    args = parser.parse_args()

    site = pathlib.Path(args.site)
    app_version = declared_version((ROOT / 'index.html').read_text(encoding='utf-8', errors='replace'))
    if app_version is None:
        print('FAIL: index.html does not declare exactly one APP_VERSION', file=sys.stderr)
        return 1

    try:
        if args.mode == 'app':
            shutil.rmtree(site, ignore_errors=True)
            site.mkdir(parents=True)
            staged = stage_working_tree(site)
            expected_root = app_version
        else:
            if not args.stable or not args.repo:
                raise RuntimeError('preview mode needs --stable <published tag> and --repo owner/name')
            if '-' in app_version and args.stable == app_version:
                raise RuntimeError(f'the stable root and the preview build would be the same file ({app_version})')
            if '-' not in app_version:
                raise RuntimeError(f'preview mode is for prerelease builds; index.html declares {app_version}')
            shutil.rmtree(site, ignore_errors=True)
            site.mkdir(parents=True)
            stage_stable_root(site, args.repo, args.stable)
            (site / PREVIEW_DIR).mkdir(parents=True, exist_ok=True)
            stage_working_tree(site, PREVIEW_DIR)
            staged = [p for p in sorted(str(path.relative_to(site)) for path in site.rglob('*') if path.is_file())]
            expected_root = args.stable
    except RuntimeError as error:
        print(f'FAIL: {error}', file=sys.stderr)
        return 1

    # The staged site is checked as a whole: the count is the contract with deploy.yml, and the
    # versions are what pages-smoke will demand from the live URLs.
    files = sorted(str(path.relative_to(site)) for path in site.rglob('*') if path.is_file())
    expected_files = sorted(RUNTIME_ASSETS + ([f'{PREVIEW_DIR}/{r}' for r in RUNTIME_ASSETS] if args.mode == 'preview' else []))
    if files != expected_files:
        print(f'FAIL: staged {len(files)} file(s), expected {len(expected_files)}: {files}', file=sys.stderr)
        return 1
    root_version = declared_version((site / 'index.html').read_text(encoding='utf-8', errors='replace'))
    if root_version != expected_root:
        print(f'FAIL: staged root declares {root_version!r}, expected {expected_root!r}', file=sys.stderr)
        return 1
    if args.mode == 'preview':
        preview_version = declared_version((site / PREVIEW_DIR / 'index.html').read_text(encoding='utf-8', errors='replace'))
        if preview_version != app_version:
            print(f'FAIL: staged preview declares {preview_version!r}, expected {app_version!r}', file=sys.stderr)
            return 1
        if preview_version == root_version:
            print('FAIL: preview and stable root are the same version', file=sys.stderr)
            return 1
        for worker, where in ((site / 'service-worker.js', 'root'), (site / PREVIEW_DIR / 'service-worker.js', 'preview')):
            worker_version = declared_version(worker.read_text(encoding='utf-8', errors='replace'))
            if worker_version != (root_version if where == 'root' else preview_version):
                print(f'FAIL: the {where} service worker declares {worker_version!r}, not its page version', file=sys.stderr)
                return 1
    print(f'staged {len(files)} file(s) into {site}: root={root_version}'
          + (f' preview={app_version}' if args.mode == 'preview' else ''))
    print('files: ' + ', '.join(staged if args.mode == 'app' else files))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
