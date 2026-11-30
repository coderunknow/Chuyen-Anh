"""Regression tests for the release-artifact pipeline (scripts/release_artifacts.py).

The network-facing `gh`/`git` calls are replaced with recorded fakes so every
branch of the packaging contract can be exercised deterministically.
"""
import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess
import tempfile
import unittest
import zipfile
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]


def load_module():
    spec = importlib.util.spec_from_file_location('release_artifacts', ROOT / 'scripts' / 'release_artifacts.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ReleaseArtifactUnitTests(unittest.TestCase):
    def setUp(self):
        self.mod = load_module()
        self.tmp = tempfile.TemporaryDirectory(prefix='rel-test-')
        self.addCleanup(self.tmp.cleanup)
        self.temp = pathlib.Path(self.tmp.name)
        os.environ['GH_REPO'] = 'coderunknow/Chuyen-Anh'

    def test_sha256_matches_known_vector(self):
        probe = self.temp / 'probe.bin'
        probe.write_bytes(b'abc')
        self.assertEqual(self.mod.sha(probe),
                         'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')

    def test_manifest_lists_sha256sum_compatible_lines_for_html_and_zip(self):
        html = self.temp / 'chuyen-anh-vX.html'
        zipf = self.temp / 'chuyen-anh-vX.zip'
        manifest = self.temp / 'chuyen-anh-vX-checksums.txt'
        html.write_text('<html></html>', encoding='utf-8')
        zipf.write_bytes(b'zip-bytes')
        self.mod.write_manifest({html.name: html, zipf.name: zipf, manifest.name: manifest}, manifest)
        lines = manifest.read_text(encoding='utf-8').strip().splitlines()
        self.assertEqual(len(lines), 2)
        for line, name in zip(lines, [html.name, zipf.name]):
            digest, _, listed = line.partition('  ')
            self.assertEqual(listed, name)
            self.assertEqual(digest, self.mod.sha(self.temp / name))
            self.assertRegex(digest, r'^[a-f0-9]{64}$')

    def test_zip_contract_requires_exact_root_files_with_identical_bytes(self):
        extracted = self.temp / 'source'
        extracted.mkdir()
        for name in self.mod.FILES:
            (extracted / name).write_text(f'content-of-{name}', encoding='utf-8')
        good = self.temp / 'good.zip'
        with zipfile.ZipFile(good, 'w') as bundle:
            for name in self.mod.FILES:
                bundle.write(extracted / name, arcname=name)
        self.mod.verify_zip_contract(good, extracted)

        extra = self.temp / 'extra.zip'
        with zipfile.ZipFile(extra, 'w') as bundle:
            for name in self.mod.FILES:
                bundle.write(extracted / name, arcname=name)
            bundle.writestr('extra.txt', 'surplus')
        with self.assertRaises(RuntimeError):
            self.mod.verify_zip_contract(extra, extracted)

        wrong = self.temp / 'wrong.zip'
        with zipfile.ZipFile(wrong, 'w') as bundle:
            for name in self.mod.FILES:
                bundle.writestr(name, 'tampered')
        with self.assertRaises(RuntimeError):
            self.mod.verify_zip_contract(wrong, extracted)

    def test_build_materializes_tag_commit_into_html_zip_and_manifest(self):
        repo = self.temp / 'repo'
        repo.mkdir()
        (repo / 'index.html').write_text('<html><body>app</body></html>', encoding='utf-8')
        (repo / 'README.md').write_text('# readme', encoding='utf-8')
        (repo / 'LICENSE').write_text('license text', encoding='utf-8')
        subprocess.run(['git', 'init', '-q'], cwd=repo, check=True)
        subprocess.run(['git', 'config', 'user.email', 'test@example.com'], cwd=repo, check=True)
        subprocess.run(['git', 'config', 'user.name', 'test'], cwd=repo, check=True)
        subprocess.run(['git', 'add', '.'], cwd=repo, check=True)
        subprocess.run(['git', 'commit', '-qm', 'fixture'], cwd=repo, check=True)
        commit = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=repo, check=True,
                                text=True, stdout=subprocess.PIPE).stdout.strip()

        self.mod.ROOT = repo
        self.mod.test_source = lambda source: None  # the fixture tree has no test suite
        out = self.temp / 'out'
        out.mkdir()
        artifacts = self.mod.build('v0.0.0-test', commit, out)

        html_name = 'chuyen-anh-v0.0.0-test.html'
        zip_name = 'chuyen-anh-v0.0.0-test.zip'
        manifest_name = 'chuyen-anh-v0.0.0-test-checksums.txt'
        self.assertEqual(sorted(artifacts), sorted([html_name, zip_name, manifest_name]))
        self.assertEqual(artifacts[html_name].read_bytes(), (repo / 'index.html').read_bytes())
        with zipfile.ZipFile(artifacts[zip_name]) as bundle:
            self.assertEqual(bundle.namelist(), list(self.mod.FILES))
            for name in self.mod.FILES:
                self.assertEqual(bundle.read(name), (repo / name).read_bytes())
        manifest_lines = artifacts[manifest_name].read_text(encoding='utf-8').strip().splitlines()
        self.assertEqual(manifest_lines[0], f"{self.mod.sha(artifacts[html_name])}  {html_name}")
        self.assertEqual(manifest_lines[1], f"{self.mod.sha(artifacts[zip_name])}  {zip_name}")


class StableShaGuardUnitTests(unittest.TestCase):
    """The stable guard compares full commit SHAs and fails closed on every gap."""

    MAIN = '1' * 40

    def setUp(self):
        self.mod = load_module()

    def result(self, stdout='', code=0):
        return type('Result', (), {'returncode': code, 'stdout': stdout})()

    def test_remote_main_sha_returns_the_single_full_ref_sha(self):
        with patch.object(self.mod.subprocess, 'run',
                          return_value=self.result(f'{self.MAIN}\trefs/heads/main\n')) as run:
            self.assertEqual(self.mod.remote_main_sha(), self.MAIN)
        self.assertEqual(run.call_args.kwargs['timeout'], self.mod.REMOTE_TIMEOUT_SEC)
        self.assertEqual(run.call_args.args[0], ['git', 'ls-remote', 'origin', 'refs/heads/main'])

    def test_remote_main_sha_refuses_abbreviated_absent_or_ambiguous_results(self):
        outputs = ['', f'{self.MAIN[:12]}\trefs/heads/main\n',
                   f'{self.MAIN}\trefs/heads/main\n{"2" * 40}\trefs/heads/main\n',
                   f'{self.MAIN}\n', 'not-a-sha\trefs/heads/main\n']
        for stdout in outputs:
            with self.subTest(stdout=stdout), \
                 patch.object(self.mod.subprocess, 'run', return_value=self.result(stdout)):
                with self.assertRaisesRegex(RuntimeError, 'exactly one full origin/main SHA'):
                    self.mod.remote_main_sha()

    def test_remote_main_sha_fails_closed_when_the_remote_cannot_be_queried(self):
        failures = (subprocess.CalledProcessError(128, 'git ls-remote'),
                    subprocess.TimeoutExpired('git', 30), OSError('no network'))
        for failure in failures:
            with self.subTest(failure=type(failure).__name__), \
                 patch.object(self.mod.subprocess, 'run', side_effect=failure):
                with self.assertRaisesRegex(RuntimeError, 'Could not query remote main SHA'):
                    self.mod.remote_main_sha()

    def test_require_stable_sha_compares_full_commit_identity_only(self):
        self.mod.require_stable_sha('v1.0.0', self.MAIN, self.MAIN)
        for commit, main in ((self.MAIN, '2' * 40), (self.MAIN[:12], self.MAIN),
                             (self.MAIN, self.MAIN[:12]), ('', self.MAIN), (self.MAIN, '')):
            with self.subTest(commit=commit, main=main):
                with self.assertRaises(RuntimeError):
                    self.mod.require_stable_sha('v1.0.0', commit, main)

    def test_assert_stable_release_accepts_main_and_identical_application_bytes(self):
        tag = 'HEAD^{commit}'
        self.assertEqual(tag, 'HEAD^{commit}')
        calls = []

        def fake_run(args, *, cwd=None, capture=False):
            calls.append(args)
            if args[:2] == ['git', 'rev-parse']:
                object_ = args[2]
                if object_.endswith('^{commit}'):
                    return '1' * 40          # tag commit == remote main
                return 'a' * 40              # the identical app blob
            raise AssertionError(args)

        with patch.object(self.mod, 'remote_main_sha', return_value='1' * 40), \
             patch.object(self.mod, 'run', side_effect=fake_run):
            self.assertEqual(self.mod.assert_stable_release('v1.0.0'), '1' * 40)
        self.assertEqual(calls, [['git', 'rev-parse', 'v1.0.0^{commit}']],
                         'an aligned tag must not need any further blob comparison')

    def test_assert_stable_release_allows_a_main_advanced_by_non_app_commits(self):
        blobs = {'2' * 40 + ':index.html': 'b' * 40, '1' * 40 + ':index.html': 'b' * 40}

        def fake_run(args, *, cwd=None, capture=False):
            if args[2].endswith('^{commit}'):
                return '1' * 40
            return blobs[args[2]]

        with patch.object(self.mod, 'remote_main_sha', return_value='2' * 40), \
             patch.object(self.mod, 'run', side_effect=fake_run):
            self.assertEqual(self.mod.assert_stable_release('v1.0.0'), '2' * 40)

    def test_assert_stable_release_refuses_a_diverged_tag_with_other_app_bytes(self):
        blobs = {'2' * 40 + ':index.html': 'b' * 40, '1' * 40 + ':index.html': 'c' * 40}

        def fake_run(args, *, cwd=None, capture=False):
            if args[2].endswith('^{commit}'):
                return '1' * 40
            return blobs[args[2]]

        with patch.object(self.mod, 'remote_main_sha', return_value='2' * 40), \
             patch.object(self.mod, 'run', side_effect=fake_run):
            with self.assertRaisesRegex(RuntimeError, 'differs from main'):
                self.mod.assert_stable_release('v1.0.0')

    def test_assert_stable_release_refuses_a_tag_that_is_not_a_full_sha(self):
        with patch.object(self.mod, 'remote_main_sha', return_value='2' * 40), \
             patch.object(self.mod, 'run', return_value='1' * 12):
            with self.assertRaisesRegex(RuntimeError, 'full commit SHA'):
                self.mod.assert_stable_release('v1.0.0')

    def test_assert_stable_release_propagates_a_remote_query_failure(self):
        for failure in (RuntimeError('Could not query remote main SHA: boom'),
                        subprocess.CalledProcessError(1, 'git')):
            with self.subTest(failure=repr(failure)), \
                 patch.object(self.mod, 'remote_main_sha', side_effect=failure):
                with self.assertRaises(Exception):
                    self.mod.assert_stable_release('v1.0.0')


class ProcessFlowTests(unittest.TestCase):
    """Branch coverage for process(): tag resolution, uploads, and re-verification."""

    TAG = 'v1.0.0-dev5'
    COMMIT = 'a' * 40

    def setUp(self):
        self.mod = load_module()
        self.tmp = tempfile.TemporaryDirectory(prefix='rel-flow-')
        self.addCleanup(self.tmp.cleanup)
        self.temp = pathlib.Path(self.tmp.name)
        os.environ['GH_REPO'] = 'coderunknow/Chuyen-Anh'
        self.uploaded = []
        self.created = []
        self.release_state = {'assets': [], 'isDraft': True, 'isPrerelease': True, 'tagName': self.TAG}
        self.remote_sha = self.COMMIT
        self.release_body = 'Existing release notes for v1.0.0-dev5.'
        self.notes_edits = []
        self.download_content = {}
        self.artifacts = {}
        for name in (f'chuyen-anh-{self.TAG}.html', f'chuyen-anh-{self.TAG}.zip',
                     f'chuyen-anh-{self.TAG}-checksums.txt'):
            path = self.temp / name
            path.write_bytes(f'bytes-of-{name}'.encode('utf-8'))
            self.artifacts[name] = path

        mod = self.mod
        mod.build = lambda tag, commit, temp: dict(self.artifacts)
        mod.release_for = lambda tag: json.loads(json.dumps(self.release_state)) if self.release_state else None

        def fake_run(args, *, cwd=mod.ROOT, capture=False):
            if args[:2] == ['git', 'rev-parse']:
                return self.COMMIT
            if args[0] == 'gh' and args[1] == 'api':
                return json.dumps({'sha': self.remote_sha})
            if args[0] == 'gh' and args[1] == 'release' and args[2] == 'create':
                self.created.append(args)
                self.release_state = {'assets': [], 'isDraft': True, 'isPrerelease': '--prerelease' in args, 'tagName': self.TAG}
                return ''
            if args[0] == 'gh' and args[1] == 'release' and args[2] == 'upload':
                self.uploaded.extend(args[4:])
                for item in args[4:]:
                    name = pathlib.Path(item).name
                    self.release_state['assets'].append({
                        'name': name,
                        'digest': f"sha256:{mod.sha(self.artifacts[name])}",
                    })
                return ''
            if args[0] == 'gh' and args[1] == 'release' and args[2] == 'view':
                return json.dumps({'body': self.release_body})
            if args[0] == 'gh' and args[1] == 'release' and args[2] == 'edit':
                self.notes_edits.append(args)
                self.release_body = args[args.index('--notes') + 1]
                return ''
            if args[0] == 'gh' and args[1] == 'release' and args[2] == 'download':
                target = pathlib.Path(args[-1])
                target.mkdir(parents=True, exist_ok=True)
                if '--pattern' in args:
                    names = [args[args.index('--pattern') + 1]]
                else:
                    names = [asset['name'] for asset in self.release_state['assets']] or list(self.artifacts)
                for name in names:
                    content = self.download_content.get(name, self.artifacts[name].read_bytes())
                    (target / name).write_bytes(content)
                return ''
            raise AssertionError(f'unexpected run args: {args}')

        mod.run = fake_run

    def test_backfill_refuses_a_tag_without_an_existing_release(self):
        self.release_state = None
        with self.assertRaisesRegex(RuntimeError, 'refusing to create one during backfill'):
            self.mod.process(self.TAG)
        self.assertEqual(self.created, [])

    def test_tag_resolving_to_another_commit_is_refused(self):
        self.remote_sha = 'b' * 40
        with self.assertRaisesRegex(RuntimeError, 'resolves to'):
            self.mod.process(self.TAG, future=True)
        self.assertEqual(self.created, [])

    def test_same_name_asset_with_other_content_is_never_replaced(self):
        name = f'chuyen-anh-{self.TAG}.html'
        self.release_state['assets'].append({'name': name, 'digest': 'sha256:' + '0' * 64})
        self.download_content[name] = b'tampered-bytes'
        with self.assertRaisesRegex(RuntimeError, 'refusing to replace it'):
            self.mod.process(self.TAG, future=True)
        self.assertEqual(self.uploaded, [])

    def test_matching_existing_assets_are_skipped_and_only_missing_assets_upload(self):
        name = f'chuyen-anh-{self.TAG}.html'
        self.release_state['isDraft'] = False
        self.release_state['assets'].append({'name': name, 'digest': f'sha256:{self.mod.sha(self.artifacts[name])}'})
        self.mod.process(self.TAG, future=True)
        self.assertEqual([pathlib.Path(item).name for item in self.uploaded],
                         [f'chuyen-anh-{self.TAG}.zip', f'chuyen-anh-{self.TAG}-checksums.txt'])

    def test_dry_run_builds_and_compares_without_creating_or_uploading_assets(self):
        self.mod.process(self.TAG, dry_run=True)
        self.assertEqual(self.created, [])
        self.assertEqual(self.uploaded, [])

    def test_dry_run_checks_existing_asset_bytes_and_never_replaces_a_mismatch(self):
        name = f'chuyen-anh-{self.TAG}.html'
        self.release_state['assets'].append({'name': name})
        self.download_content[name] = b'not-the-built-file'
        with self.assertRaisesRegex(RuntimeError, 'refusing to replace it'):
            self.mod.process(self.TAG, dry_run=True)
        self.assertEqual(self.created, [])
        self.assertEqual(self.uploaded, [])

    def test_a_changed_download_after_upload_fails_verification(self):
        zip_name = f'chuyen-anh-{self.TAG}.zip'
        # The upload reports success, but the re-download does not match the built file.
        self.download_content[zip_name] = b'corrupted-in-flight'
        with self.assertRaisesRegex(RuntimeError, 'differs from the built artifact'):
            self.mod.process(self.TAG, future=True)
        self.assertEqual(len(self.uploaded), 3)

    def test_reported_asset_digest_must_match_the_built_artifact(self):
        self.mod.release_for = lambda tag: {
            'assets': [{'name': name, 'digest': 'sha256:' + '1' * 64} for name in self.artifacts],
            'isDraft': True, 'isPrerelease': True, 'tagName': self.TAG
        }
        with self.assertRaisesRegex(RuntimeError, 'digest'):
            self.mod.process(self.TAG, future=True)

    def stable_artifacts(self):
        self.TAG = 'v1.0.0'
        self.artifacts = {}
        for suffix in ('.html', '.zip', '-checksums.txt'):
            name = f'chuyen-anh-{self.TAG}{suffix}'
            path = self.temp / name
            path.write_bytes(f'stable-{name}'.encode())
            self.artifacts[name] = path
        self.release_state = None

    def stable_guard_attempt(self, *, process_kwargs=None, **patch_kwargs):
        """Run a stable process() with the real guard, capturing every git/gh call.

        The pre-guard tag checks are faked exactly as GitHub reports them (local
        and remote tag agree); only the remote-main comparison decides. `build`
        raising AssertionError proves the failure happened before packaging, and
        any `gh release create/upload` would be recorded as a side effect.
        """
        self.stable_artifacts()
        calls = []

        def fake_run(args, *, cwd=None, capture=False):
            calls.append(args)
            if args[:2] == ['git', 'rev-parse']:
                if args[2].endswith('^{commit}'):
                    return self.COMMIT
                # Distinct trees get distinct app blobs: only an explicitly
                # identical object would make a diverged tag acceptable.
                return hashlib.sha1(args[2].encode()).hexdigest()
            if args[:2] == ['gh', 'api']:
                return json.dumps({'sha': self.COMMIT})
            if args[0] == 'gh' and args[1] == 'release' and args[2] == 'create':
                self.created.append(args)
                return ''
            if args[0] == 'gh' and args[1] == 'release' and args[2] == 'upload':
                self.uploaded.extend(args[4:])
                return ''
            raise AssertionError(f'unexpected call: {args}')

        with patch.object(self.mod, 'run', side_effect=fake_run), \
             patch.object(self.mod, 'build', side_effect=AssertionError('must not build')), \
             patch.multiple(self.mod, **patch_kwargs):
            self.mod.process(self.TAG, **process_kwargs)
        return calls

    def test_stable_sha_mismatch_blocks_build_create_and_upload(self):
        with self.assertRaisesRegex(RuntimeError, 'not origin/main HEAD'):
            self.stable_guard_attempt(process_kwargs={'future': True}, remote_main_sha=lambda: '2' * 40)
        self.assertEqual(self.created, [], 'a mismatched stable tag must create no release')
        self.assertEqual(self.uploaded, [], 'a mismatched stable tag must upload nothing')

    def test_unreachable_remote_main_blocks_before_any_side_effect(self):
        def explode():
            raise RuntimeError('Could not query remote main SHA')

        with self.assertRaisesRegex(RuntimeError, 'Could not query remote main SHA'):
            self.stable_guard_attempt(process_kwargs={'future': True}, remote_main_sha=explode)
        self.assertEqual(self.created, [])
        self.assertEqual(self.uploaded, [])

    def test_stable_dry_run_is_subject_to_the_same_sha_guard(self):
        self.release_state = {'assets': [], 'isDraft': True, 'isPrerelease': False, 'tagName': 'v1.0.0'}
        with self.assertRaisesRegex(RuntimeError, 'not origin/main HEAD'):
            self.stable_guard_attempt(
                process_kwargs={'dry_run': True},
                remote_main_sha=lambda: '2' * 40,
                release_for=lambda tag: {'assets': [], 'isDraft': True,
                                         'isPrerelease': False, 'tagName': 'v1.0.0'})
        self.assertEqual(self.uploaded, [])

    def test_prerelease_flow_never_consults_remote_main(self):
        def refuse():
            raise AssertionError('prereleases must not be gated on main')

        self.release_state = None
        with patch.object(self.mod, 'remote_main_sha', side_effect=refuse), \
             patch.object(self.mod, 'assert_stable_release', side_effect=refuse):
            self.mod.process(self.TAG, future=True)
        self.assertEqual(len(self.created), 1)
        self.assertEqual(len(self.uploaded), 3)

    def test_future_stable_tag_creates_only_stable_draft_and_uploads_assets(self):
        self.TAG = 'v1.0.0'
        self.release_state = None
        self.artifacts = {}
        for suffix in ('.html', '.zip', '-checksums.txt'):
            name = f'chuyen-anh-{self.TAG}{suffix}'
            path = self.temp / name
            path.write_bytes(f'stable-{name}'.encode())
            self.artifacts[name] = path
        with patch.object(self.mod, 'assert_stable_release', return_value=self.COMMIT):
            self.mod.process(self.TAG, future=True)
        self.assertEqual(len(self.created), 1)
        self.assertIn('--draft', self.created[0])
        self.assertNotIn('--prerelease', self.created[0])
        self.assertEqual(len(self.uploaded), 3)
        self.assertTrue(self.release_state['isDraft'])
        self.assertFalse(self.release_state['isPrerelease'])

    def test_published_stable_release_without_assets_is_completed_in_place(self):
        """The incident case: v1.0.0 published with zero assets.

        No second release may be created and the release must not be re-drafted;
        the only repair is uploading the three missing assets to that release and
        verifying the downloads.
        """
        self.TAG = 'v1.0.0'
        self.release_state = {'assets': [], 'isDraft': False, 'isPrerelease': False, 'tagName': self.TAG}
        self.artifacts = {}
        for suffix in ('.html', '.zip', '-checksums.txt'):
            name = f'chuyen-anh-{self.TAG}{suffix}'
            path = self.temp / name
            path.write_bytes(f'stable-{name}'.encode())
            self.artifacts[name] = path
        with patch.object(self.mod, 'assert_stable_release', return_value=self.COMMIT):
            self.mod.process(self.TAG)
        self.assertEqual(self.created, [], 'an existing release must never be created again')
        self.assertEqual(len(self.uploaded), 3, 'all three missing assets are uploaded')
        self.assertEqual(len(self.release_state['assets']), 3)
        self.assertFalse(self.release_state['isDraft'], 'the release must stay published, not re-drafted')

    def test_published_prerelease_without_assets_is_completed_in_place(self):
        self.release_state = {'assets': [], 'isDraft': False, 'isPrerelease': True, 'tagName': self.TAG}
        self.mod.process(self.TAG)
        self.assertEqual(self.created, [])
        self.assertEqual(len(self.uploaded), 3)

    def test_draft_release_is_still_filled_as_a_draft(self):
        self.release_state = {'assets': [], 'isDraft': True, 'isPrerelease': True, 'tagName': self.TAG}
        self.mod.process(self.TAG, future=True)
        self.assertEqual(self.created, [], 'an existing draft is reused, never recreated')
        self.assertEqual(len(self.uploaded), 3)
        self.assertTrue(self.release_state['isDraft'])

    def stable_with_existing_notes(self):
        """A stable tag whose release already exists, ready for the notes assertions."""
        self.stable_artifacts()
        self.release_state = {'assets': [], 'isDraft': True, 'isPrerelease': False, 'tagName': 'v1.0.0'}
        return patch.object(self.mod, 'assert_stable_release', return_value=self.COMMIT)

    def test_verified_digests_are_published_in_the_release_notes(self):
        with self.stable_with_existing_notes():
            self.mod.process(self.TAG, future=True)
        self.assertEqual(len(self.notes_edits), 1, 'the verified digests must be attached once')
        args = self.notes_edits[0]
        notes = args[args.index('--notes') + 1]
        for name in self.artifacts:
            if name.endswith('-checksums.txt'):
                continue
            self.assertIn(self.mod.sha(self.artifacts[name]), notes, name)
            self.assertIn(name, notes)
        self.assertIn('### Verified assets', notes)
        self.assertIn('Existing release notes for v1.0.0-dev5.', notes, 'existing notes are preserved')

    def test_attaching_notes_is_idempotent(self):
        with self.stable_with_existing_notes():
            self.mod.process(self.TAG, future=True)
            first = self.release_body
            self.mod.process(self.TAG, future=True)
        self.assertEqual(len(self.notes_edits), 1, 'a rerun must not duplicate the table')
        self.assertEqual(self.release_body, first)

    def test_notes_edit_never_changes_release_state(self):
        with self.stable_with_existing_notes():
            self.mod.process(self.TAG, future=True)
        args = self.notes_edits[0]
        self.assertEqual(args[:3], ['gh', 'release', 'edit'])
        for forbidden in ('--draft', '--prerelease', '--latest', '--tag', '--target'):
            self.assertNotIn(forbidden, args, f'release notes must not touch {forbidden}')

    def test_prerelease_notes_are_left_untouched(self):
        self.mod.process(self.TAG, future=True)
        self.assertEqual(self.notes_edits, [],
                         'prerelease publication behaviour must not change')

    def test_future_tag_creates_a_draft_prerelease_with_verification_notes(self):
        self.release_state = None
        self.mod.process(self.TAG, future=True)
        self.assertEqual(len(self.created), 1)
        args = self.created[0]
        self.assertIn('--draft', args)
        self.assertIn('--prerelease', args)
        self.assertIn(f'Chuyên Anh {self.TAG}', args)
        notes = args[args.index('--notes') + 1]
        self.assertIn(f'chuyen-anh-{self.TAG}-checksums.txt', notes)
        self.assertIn('sha256sum -c', notes)
        self.assertEqual(len(self.uploaded), 3)


class PushTagValidationTests(unittest.TestCase):
    """A pushed tag is the only thing that can create a release draft, so the
    accepted refs are an explicit prerelease allowlist. The beta1 candidate must
    pass without weakening the refusal of arbitrary refs."""

    def setUp(self):
        self.mod = load_module()

    def test_prerelease_candidates_are_supported(self):
        for tag in ('v1.0.0-beta1', 'v1.0.0-dev5', 'v1.0.0-rc2', 'v12.3.4-beta10'):
            self.assertTrue(self.mod.is_supported_tag(tag), tag)

    def test_arbitrary_and_other_final_refs_are_refused(self):
        for tag in ('', 'v1.0.1', 'v1.0.0-beta1/../x', 'v1.0.0-beta1x', 'v1.0.0-evil1',
                    'beta1', 'v1.0.0-beta', 'main', 'refs/tags/v1.0.0-beta1'):
            self.assertFalse(self.mod.is_supported_tag(tag), tag)

    def test_main_packages_a_beta1_tag_push(self):
        calls = []
        with patch.dict(os.environ, {'PUSH_TAG': 'v1.0.0-beta1', 'INPUT_TAG': '', 'DRY_RUN': ''}, clear=False), \
                patch.object(self.mod, 'process', lambda tag, **kw: calls.append((tag, kw))):
            self.mod.main()
        self.assertEqual(calls, [('v1.0.0-beta1', {'future': True})])

    def test_main_dispatches_an_explicit_safe_dry_run(self):
        calls = []
        with patch.dict(os.environ, {'PUSH_TAG': '', 'INPUT_TAG': 'v1.0.0-rc10', 'DRY_RUN': 'true'}, clear=False), \
                patch.object(self.mod, 'process', lambda tag, **kw: calls.append((tag, kw))):
            self.mod.main()
        self.assertEqual(calls, [('v1.0.0-rc10', {'future': False, 'dry_run': True})])

    def test_dry_run_refuses_a_blank_backfill_before_listing_releases(self):
        with patch.dict(os.environ, {'PUSH_TAG': '', 'INPUT_TAG': '', 'DRY_RUN': 'true'}, clear=False):
            with self.assertRaisesRegex(RuntimeError, 'requires INPUT_TAG'):
                self.mod.main()

    def test_dry_run_refuses_a_tag_push(self):
        with patch.dict(os.environ, {'PUSH_TAG': 'v1.0.0-rc10', 'INPUT_TAG': '', 'DRY_RUN': 'true'}, clear=False):
            with self.assertRaisesRegex(RuntimeError, 'not a pushed tag'):
                self.mod.main()

    def test_main_refuses_an_unsupported_push_before_touching_a_release(self):
        calls = []
        with patch.dict(os.environ, {'PUSH_TAG': 'v1.0.0-alpha1', 'INPUT_TAG': ''}, clear=False), \
                patch.object(self.mod, 'process', lambda tag, **kw: calls.append((tag, kw))):
            with self.assertRaises(RuntimeError):
                self.mod.main()
        self.assertEqual(calls, [], 'no release may be created or mutated for an unknown tag')


class ReleaseWorkflowContractTests(unittest.TestCase):
    def test_workflow_scopes_write_permission_to_the_mutating_job(self):
        text = (ROOT / '.github' / 'workflows' / 'release-artifacts.yml').read_text(encoding='utf-8')
        self.assertIn('"v1.0.0-*"', text, 'beta1 and later prereleases must trigger the workflow')
        self.assertNotIn('"v1.0.0-dev*"', text, 'the trigger is no longer dev-only')
        self.assertIn('permissions:\n  contents: read', text,
                      'the workflow default is least-privilege read access')
        dry_run_job, release_job = text.split('\n  release:', 1)
        self.assertIn('dry-run:', dry_run_job)
        self.assertIn('permissions:\n      contents: read', dry_run_job)
        self.assertNotIn('contents: write', dry_run_job)
        self.assertIn("DRY_RUN: 'true'", dry_run_job)
        self.assertIn('inputs.dry_run == true', dry_run_job)
        self.assertIn('contents: write', release_job,
                      'only actual release creation/upload needs write permission')
        self.assertIn("DRY_RUN: 'false'", release_job)
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.dry_run != true", release_job,
                      "the write-enabled job must be skipped for a read-only dry run")
        self.assertIn('scripts/release_artifacts.py', text)
        self.assertIn('PUSH_TAG', release_job)
        self.assertIn('without creating or uploading release assets', text)
        self.assertNotIn('pull_request', text)


if __name__ == '__main__':
    unittest.main()
