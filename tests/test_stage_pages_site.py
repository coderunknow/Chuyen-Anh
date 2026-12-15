"""Controls for scripts/stage_pages_site.py — the step that decides what Pages serves.

The staging step is the last place a mistake can hide: it chooses which bytes learners get at the
site root. So these tests check both directions — the site must contain exactly the files the deploy
job asserts, and it must refuse to stage a root that is not the published stable build.

`gh api` is stubbed with a fake that returns the same JSON shape GitHub does, including a git blob id
computed from the bytes handed back, so the verifier is exercised rather than bypassed.
"""
from __future__ import annotations

import base64
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
SPEC = importlib.util.spec_from_file_location('stage_pages_site', ROOT / 'scripts' / 'stage_pages_site.py')
staging = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(staging)

STABLE_VERSION = 'v1.0.0'


def gh_payload(content: bytes, *, sha: str | None = None, encoding: str = 'base64') -> str:
    return json.dumps({
        'name': 'index.html', 'encoding': encoding,
        'content': base64.b64encode(content).decode('ascii'),
        'sha': sha if sha is not None else staging.git_blob_sha(content)
    })


def stable_index_bytes() -> bytes:
    """The published stable page: this build's file with its version rewritten, as the tag would hold it."""
    text = (ROOT / 'index.html').read_text(encoding='utf-8')
    return text.replace("APP_VERSION = 'v1.1.0-beta1'", f"APP_VERSION = '{STABLE_VERSION}'").encode('utf-8')


class FakeGh:
    """Answers repos/o/r/contents/<path>?ref=<tag> from a mapping, recording each query."""

    def __init__(self, files: dict[str, bytes], *, returncode: int = 0, stdout: str | None = None):
        self.files = files
        self.returncode = returncode
        self.stdout = stdout
        self.queries: list[str] = []

    def run(self, argv, **_kwargs):
        url = argv[2]
        self.queries.append(url)
        path = url.split('contents/', 1)[1].split('?ref=', 1)[0]
        if self.stdout is not None:
            return subprocess.CompletedProcess(argv, self.returncode, self.stdout, '')
        if self.returncode or path not in self.files:
            return subprocess.CompletedProcess(argv, 1, '', f'no {path} at that ref')
        return subprocess.CompletedProcess(argv, 0, gh_payload(self.files[path]), '')


def fake_files(root_bytes: bytes) -> dict[str, bytes]:
    out = {'index.html': root_bytes}
    for relative in staging.RUNTIME_ASSETS:
        if relative == 'index.html':
            continue
        body = (ROOT / relative).read_bytes()
        out[relative] = body.replace(b"APP_VERSION = 'v1.1.0-beta1'", f"APP_VERSION = '{STABLE_VERSION}'".encode())
    return out


class GitBlobTests(unittest.TestCase):
    def test_matches_the_hash_git_itself_computes(self):
        for sample in (b'', b'a', b"export const APP_VERSION = 'v1.0.0';\n"):
            with self.subTest(size=len(sample)):
                with tempfile.TemporaryDirectory() as tmp:
                    file = pathlib.Path(tmp) / 'f'
                    file.write_bytes(sample)
                    actual = subprocess.run(['git', 'hash-object', str(file)], capture_output=True, text=True).stdout.strip()
                self.assertEqual(staging.git_blob_sha(sample), actual)


class AppModeTests(unittest.TestCase):
    def test_stages_exactly_the_runtime_files_of_this_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = pathlib.Path(tmp) / 'site'
            code = subprocess.run([sys.executable, str(ROOT / 'scripts' / 'stage_pages_site.py'),
                                   '--mode', 'app', '--site', str(site)], capture_output=True, text=True)
            self.assertEqual(code.returncode, 0, code.stderr)
            files = sorted(str(p.relative_to(site)) for p in site.rglob('*') if p.is_file())
            self.assertEqual(files, sorted(staging.RUNTIME_ASSETS))
            self.assertIn(STABLE_VERSION, (site / 'index.html').read_text(encoding='utf-8'))
            self.assertIn("APP_VERSION = 'v1.1.0-beta1'", (site / 'index.html').read_text(encoding='utf-8'))
            self.assertFalse((site / 'preview').exists(), 'a build authorised to be the site needs no preview copy')


class PreviewModeTests(unittest.TestCase):
    def _stage(self, site: pathlib.Path, files: dict[str, bytes], *, returncode: int = 0, stdout: str | None = None,
               stable: str = STABLE_VERSION, repo: str = 'o/r'):
        fake = FakeGh(files, returncode=returncode, stdout=stdout)
        argv = ['--mode', 'preview', '--site', str(site), '--stable', stable, '--repo', repo]
        with mock.patch.object(sys, 'argv', ['stage_pages_site.py', *argv]), \
             mock.patch.object(staging.subprocess, 'run', fake.run), \
             mock.patch('builtins.print'):
            rc = staging.main()
        return rc, fake

    def test_root_is_the_stable_build_and_preview_is_this_one(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = pathlib.Path(tmp) / 'site'
            rc, fake = self._stage(site, fake_files(stable_index_bytes()))
            self.assertEqual(rc, 0)
            files = sorted(str(p.relative_to(site)) for p in site.rglob('*') if p.is_file())
            self.assertEqual(files, sorted(staging.RUNTIME_ASSETS + [f'preview/{r}' for r in staging.RUNTIME_ASSETS]))
            root = (site / 'index.html').read_text(encoding='utf-8')
            preview = (site / 'preview' / 'index.html').read_text(encoding='utf-8')
            self.assertIn(f"APP_VERSION = '{STABLE_VERSION}'", root)
            self.assertNotIn("APP_VERSION = 'v1.1.0-beta1'", root)
            self.assertIn("APP_VERSION = 'v1.1.0-beta1'", preview)
            self.assertIn("APP_VERSION = 'v1.0.0'", (site / 'service-worker.js').read_text(encoding='utf-8'))
            self.assertEqual(len(fake.queries), len(staging.RUNTIME_ASSETS), 'every runtime asset is fetched from the tag')

    def test_a_root_that_is_not_the_stable_version_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            # The tag returns this build's bytes: staging must notice and refuse, not publish the beta
            # at the root where learners expect stable.
            rc, _ = self._stage(pathlib.Path(tmp) / 'site', fake_files((ROOT / 'index.html').read_bytes()))
            self.assertEqual(rc, 1)

    def test_a_tampered_blob_is_refused(self):
        files = fake_files(stable_index_bytes())
        bad = dict(files)
        payload = json.loads(gh_payload(files['index.html']))
        payload['sha'] = '0' * 40
        bad['index.html'] = files['index.html']
        fake = FakeGh(bad, stdout=json.dumps(payload))
        with tempfile.TemporaryDirectory() as tmp:
            site = pathlib.Path(tmp) / 'site'
            with mock.patch.object(sys, 'argv', ['x', '--mode', 'preview', '--site', str(site),
                                                 '--stable', STABLE_VERSION, '--repo', 'o/r']), \
                 mock.patch.object(staging.subprocess, 'run', fake.run), mock.patch('builtins.print'):
                self.assertEqual(staging.main(), 1)

    def test_a_missing_asset_at_the_tag_is_fatal(self):
        files = fake_files(stable_index_bytes())
        del files['manifest.webmanifest']
        with tempfile.TemporaryDirectory() as tmp:
            rc, _ = self._stage(pathlib.Path(tmp) / 'site', files)
            self.assertEqual(rc, 1)

    def test_preview_requires_the_stable_tag_and_repository(self):
        for stable, repo in (('', 'o/r'), (STABLE_VERSION, ''), ('../../etc', 'o/r'), ('v1.0.0', 'nope')):
            with self.subTest(stable=stable, repo=repo):
                with tempfile.TemporaryDirectory() as tmp:
                    rc, _ = self._stage(pathlib.Path(tmp) / 'site', fake_files(stable_index_bytes()),
                                        stable=stable, repo=repo)
                    self.assertEqual(rc, 1)

    def test_preview_refuses_a_stable_app_version(self):
        text = (ROOT / 'index.html').read_text(encoding='utf-8').replace("APP_VERSION = 'v1.1.0-beta1'",
                                                                        "APP_VERSION = 'v9.9.9'")
        with tempfile.TemporaryDirectory() as tmp:
            tree = pathlib.Path(tmp) / 'tree'
            tree.mkdir()
            for relative in staging.RUNTIME_ASSETS:
                target = tree / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(text if relative == 'index.html' else (ROOT / relative).read_text(encoding='utf-8'),
                                  encoding='utf-8')
            with mock.patch.object(staging, 'ROOT', tree):
                argv = ['x', '--mode', 'preview', '--site', str(pathlib.Path(tmp) / 'site'),
                        '--stable', STABLE_VERSION, '--repo', 'o/r']
                with mock.patch.object(sys, 'argv', argv), \
                     mock.patch.object(staging.subprocess, 'run', FakeGh(fake_files(stable_index_bytes())).run), \
                     mock.patch('builtins.print'):
                    self.assertEqual(staging.main(), 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
