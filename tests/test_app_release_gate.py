"""The staged application must have a published release in its own channel."""
import importlib.util
import subprocess
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('app_release_gate', ROOT / 'scripts/app_release_gate.py')
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


def outputs(text: str) -> dict[str, str]:
    """The GITHUB_OUTPUT key/value pairs the gate wrote, as a dict.

    Parsed rather than compared as one string: the gate now writes three outputs, and a test that
    asserts each key separately cannot be satisfied by an accidental extra line or a reordered file.
    """
    rows = {}
    for line in text.strip().splitlines():
        key, _, value = line.partition('=')
        rows[key.strip()] = value.strip()
    return rows


class AppReleaseGateTests(unittest.TestCase):
    def test_exact_version_channel_and_publication(self):
        def result(payload, code=0):
            return type('Result', (), {'returncode': code, 'stdout': json.dumps(payload)})()
        stable = {'tag_name': 'v1.0.0', 'draft': False, 'prerelease': False, 'published_at': '2026-11-04T12:00:00Z'}
        prerelease = {'tag_name': 'v1.0.0-rc10', 'draft': False, 'prerelease': True, 'published_at': '2026-11-03T12:00:00Z'}
        cases = [
            ('v1.0.0', prerelease, False), ('v1.0.0', {**stable, 'draft': True}, False),
            ('v1.0.0', {**stable, 'prerelease': True}, False), ('v1.0.0', stable, True),
            ('v1.0.0', {**stable, 'tag_name': 'v1.0.1'}, False),
            ('v1.0.0', {**stable, 'published_at': None}, False),
            ('v1.0.0-rc10', prerelease, True), ('v1.0.0-rc10', {**prerelease, 'prerelease': False}, False),
            ('v1.0.0', [], False), ('v1.0.0', {}, False),
        ]
        for version, payload, expected in cases:
            with self.subTest(version=version, payload=payload), patch.object(gate.subprocess, 'run', return_value=result(payload)) as run:
                self.assertEqual(gate.release_is_published(version, 'owner/repo'), expected)
                self.assertEqual(run.call_args.kwargs['timeout'], 15)
                self.assertIn(f'/releases/tags/{version}', run.call_args.args[0][-1])
        for failure in (OSError('unavailable'), gate.subprocess.TimeoutExpired('gh', 15)):
            with patch.object(gate.subprocess, 'run', side_effect=failure):
                self.assertFalse(gate.release_is_published('v1.0.0', 'owner/repo'))
        with patch.object(gate.subprocess, 'run', return_value=result(stable, 1)):
            self.assertFalse(gate.release_is_published('v1.0.0', 'owner/repo'))
        with patch.object(gate.subprocess, 'run', return_value=type('Result', (), {'returncode': 0, 'stdout': 'not json'})()):
            self.assertFalse(gate.release_is_published('v1.0.0', 'owner/repo'))

    def test_stable_tag_sha_must_equal_the_deployment_commit(self):
        main = 'a' * 40

        def result(payload, code=0):
            return type('Result', (), {'returncode': code, 'stdout': json.dumps(payload)})()

        with patch.object(gate.subprocess, 'run', return_value=result({'sha': main})) as run:
            self.assertTrue(gate.stable_tag_matches_main('v1.0.0', 'owner/repo', main))
        self.assertEqual(run.call_args.kwargs['timeout'], 15)
        self.assertIn('/commits/v1.0.0', run.call_args.args[0][-1])
        refusals = [
            ({'sha': 'b' * 40}, main, 0),      # different commit
            ({'sha': main[:12]}, main, 0),     # abbreviated answer is not the commit
            ({}, main, 0),                     # no sha field
            ({'sha': main}, main[:12], 0),     # abbreviated deployment sha
            ({'sha': main}, '', 0),            # unknown deployment sha
            ({'sha': main}, main, 1),          # gh answered with an error
        ]
        for payload, deployed, code in refusals:
            with self.subTest(payload=payload, deployed=deployed, code=code), \
                 patch.object(gate.subprocess, 'run', return_value=result(payload, code)):
                self.assertFalse(gate.stable_tag_matches_main('v1.0.0', 'owner/repo', deployed))
        for failure in (OSError('offline'), gate.subprocess.TimeoutExpired('gh', 15)):
            with patch.object(gate.subprocess, 'run', side_effect=failure):
                self.assertFalse(gate.stable_tag_matches_main('v1.0.0', 'owner/repo', main))
        with patch.object(gate.subprocess, 'run', return_value=type('Result', (), {'returncode': 0, 'stdout': '[]'})()):
            self.assertFalse(gate.stable_tag_matches_main('v1.0.0', 'owner/repo', main))
        # Only the stable channel is subject to this guard.
        self.assertFalse(gate.stable_tag_matches_main('v1.0.0-rc10', 'owner/repo', main))
        self.assertFalse(gate.stable_tag_matches_main('v1.0.0', 'not-a-repo', main))

    def test_deployed_commit_requires_agreement_between_checkout_and_run(self):
        def git(value, code=0):
            return type('Result', (), {'returncode': code, 'stdout': value})()

        sha = 'a' * 40
        with patch.object(gate.subprocess, 'run', return_value=git(sha + '\n')) as run, \
             patch.dict('os.environ', {'GITHUB_SHA': sha}, clear=True):
            self.assertEqual(gate.deployed_commit(), sha)
        self.assertEqual(run.call_args.args[0], ['git', 'rev-parse', 'HEAD'])
        with patch.object(gate.subprocess, 'run', return_value=git(sha + '\n')), \
             patch.dict('os.environ', {}, clear=True):
            self.assertEqual(gate.deployed_commit(), sha, 'a local run without GITHUB_SHA is still verifiable')
        for event_sha, output in ((('b' * 40), sha + '\n'), (('a' * 12), sha + '\n'), (sha, sha[:12] + '\n')):
            with self.subTest(event_sha=event_sha, output=output), \
                 patch.object(gate.subprocess, 'run', return_value=git(output)), \
                 patch.dict('os.environ', {'GITHUB_SHA': event_sha}, clear=True):
                self.assertEqual(gate.deployed_commit(), '')
        with patch.object(gate.subprocess, 'run', side_effect=gate.subprocess.CalledProcessError(128, 'git')), \
             patch.dict('os.environ', {}, clear=True):
            self.assertEqual(gate.deployed_commit(), '')

    def test_stable_gate_accepts_an_identical_application_after_main_moves_on(self):
        """`main` legitimately advances past the tag (docs, workflows, CI fixes).

        Requiring the tag commit to equal `main` HEAD would freeze Pages forever
        the moment a README commit lands, which is how the cutover was blocked.
        The honest invariant is the application bytes: the tag must ship the same
        `index.html` object the deploy publishes.
        """
        assets = {name: chr(97 + i) * 40 for i, name in enumerate(gate.RUNTIME_ASSETS)}
        with patch.object(gate, 'stable_tag_matches_main', return_value=False), \
             patch.object(gate, 'release_runtime_assets', return_value=assets), \
             patch.object(gate, 'deployed_runtime_assets', return_value=assets):
            self.assertTrue(gate.stable_tag_matches_deployment('v1.0.0', 'owner/repo', 'a' * 40))
        # An exact commit match means the complete Git tree (all four files) is identical.
        with patch.object(gate, 'stable_tag_matches_main', return_value=True), \
             patch.object(gate, 'release_runtime_assets', side_effect=AssertionError('no lookup needed')):
            self.assertTrue(gate.stable_tag_matches_deployment('v1.0.0', 'owner/repo', 'a' * 40))

    def test_stable_gate_refuses_different_application_or_unknown_commits(self):
        matching = {name: chr(97 + i) * 40 for i, name in enumerate(gate.RUNTIME_ASSETS)}
        cases = {
            'different runtime asset': ({**matching, 'service-worker.js': 'z' * 40}, matching),
            'unknown tag runtime asset': ({}, matching),
            'unknown local runtime asset': (matching, {}),
            'unknown deployment commit': (matching, matching),
        }
        for label, (tag_assets, local_assets) in cases.items():
            deployed = '' if label == 'unknown deployment commit' else 'a' * 40
            with self.subTest(label), \
                 patch.object(gate, 'stable_tag_matches_main', return_value=False), \
                 patch.object(gate, 'release_runtime_assets', return_value=tag_assets), \
                 patch.object(gate, 'deployed_runtime_assets', return_value=local_assets):
                self.assertFalse(gate.stable_tag_matches_deployment('v1.0.0', 'owner/repo', deployed), label)

    def test_stable_runtime_asset_comparison_covers_every_staged_file(self):
        assets = gate.RUNTIME_ASSETS
        self.assertEqual(assets, ('index.html', 'service-worker.js', 'manifest.webmanifest', 'assets/pwa-icon.svg'))

        def result(stdout, code=0):
            return type('Result', (), {'returncode': code, 'stdout': stdout})()

        # Each tag lookup is tied to its exact path and release ref.
        with patch.object(gate.subprocess, 'run', side_effect=[result('a' * 40 + '\n') for _ in assets]) as run:
            self.assertEqual(gate.release_runtime_assets('owner/repo', 'v1.0.0'),
                             {name: 'a' * 40 for name in assets})
        self.assertEqual([call.args[0][2] for call in run.call_args_list],
                         [f'repos/owner/repo/contents/{name}?ref=v1.0.0' for name in assets])

        # Any missing/malformed response blocks the full set; no partial dict is accepted.
        for bad in (result('short'), result('', 1)):
            with patch.object(gate.subprocess, 'run', side_effect=[result('a' * 40), bad]):
                self.assertEqual(gate.release_runtime_assets('owner/repo', 'v1.0.0'), {})
        with patch.object(gate.subprocess, 'run', side_effect=gate.subprocess.TimeoutExpired('gh', 15)):
            self.assertEqual(gate.release_runtime_assets('owner/repo', 'v1.0.0'), {})

        with patch.object(gate, 'ROOT', pathlib.Path('/tmp')):
            with patch.object(pathlib.Path, 'is_file', return_value=True), \
                 patch.object(gate.subprocess, 'run', side_effect=[result('b' * 40 + '\n') for _ in assets]):
                self.assertEqual(gate.deployed_runtime_assets(), {name: 'b' * 40 for name in assets})
            with patch.object(pathlib.Path, 'is_file', side_effect=[True, False]):
                self.assertEqual(gate.deployed_runtime_assets(), {})

    def test_application_lookups_fail_closed(self):
        def result(stdout, code=0):
            return type('Result', (), {'returncode': code, 'stdout': stdout})()

        with patch.object(gate.subprocess, 'run', return_value=result('b' * 40 + '\n')) as run, \
             patch.object(gate, 'ROOT', pathlib.Path('/tmp')):
            with patch.object(pathlib.Path, 'is_file', return_value=True):
                self.assertEqual(gate.deployed_application(), 'b' * 40)
        self.assertEqual(run.call_args.args[0][:2], ['git', 'hash-object'])
        # A non-zero exit must be checked with check=True honoured, so feed the
        # helper a raised error rather than a result object with returncode 1.
        for stdout in ('', '   \n', 'not-a-sha\n', 'b' * 12 + '\n'):
            with patch.object(gate, 'ROOT', pathlib.Path('/tmp')), \
                 patch.object(pathlib.Path, 'is_file', return_value=True), \
                 patch.object(gate.subprocess, 'run', return_value=result(stdout)):
                self.assertEqual(gate.deployed_application(), '', repr(stdout))
        with patch.object(gate, 'ROOT', pathlib.Path('/tmp')), \
             patch.object(pathlib.Path, 'is_file', return_value=True), \
             patch.object(gate.subprocess, 'run',
                          side_effect=gate.subprocess.CalledProcessError(128, 'git')):
            self.assertEqual(gate.deployed_application(), '')
        with patch.object(gate, 'ROOT', pathlib.Path('/tmp')), \
             patch.object(pathlib.Path, 'is_file', return_value=False):
            self.assertEqual(gate.deployed_application(), '', 'a missing index.html is not an application')
        with patch.object(gate, 'ROOT', pathlib.Path('/tmp')), \
             patch.object(pathlib.Path, 'is_file', return_value=True), \
             patch.object(gate.subprocess, 'run', side_effect=OSError('no git')):
            self.assertEqual(gate.deployed_application(), '')

        with patch.object(gate.subprocess, 'run', return_value=result('b' * 40 + '\n')) as run:
            self.assertEqual(gate.release_application_sha('owner/repo', 'v1.0.0'), 'b' * 40)
        self.assertIn('contents/index.html?ref=v1.0.0', run.call_args.args[0][2])
        for stdout in ('', '   \n', 'short\n', 'b' * 12 + '\n'):
            with patch.object(gate.subprocess, 'run', return_value=result(stdout)):
                self.assertEqual(gate.release_application_sha('owner/repo', 'v1.0.0'), '', repr(stdout))
        with patch.object(gate.subprocess, 'run', return_value=result('b' * 40, 1)):
            self.assertEqual(gate.release_application_sha('owner/repo', 'v1.0.0'), '')
        with patch.object(gate.subprocess, 'run', side_effect=gate.subprocess.TimeoutExpired('gh', 15)):
            self.assertEqual(gate.release_application_sha('owner/repo', 'v1.0.0'), '')
        # A prerelease version must never trigger the lookup at all.
        for version in ('v1.0.0-rc11', 'v1.0.0-dev5', 'not-a-version', ''):
            with patch.object(gate.subprocess, 'run',
                              side_effect=AssertionError(f'unexpected lookup for {version!r}')):
                self.assertEqual(gate.release_application_sha('owner/repo', version), '',
                                 f'{version!r} must not be looked up')
        for repo in ('', 'not-a-repo', 'a/b/c'):
            with patch.object(gate.subprocess, 'run', side_effect=AssertionError('unexpected lookup')):
                self.assertEqual(gate.release_application_sha(repo, 'v1.0.0'), '',
                                 f'{repo!r} must not be looked up')

    def test_version_extraction_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / 'index.html'
            self.assertIsNone(gate.app_version(path))
            for content, expected in [
                ("export const APP_VERSION = 'v1.0.0';", 'v1.0.0'),
                ('export const APP_VERSION = "v1.0.0-rc10";', 'v1.0.0-rc10'),
                ("export const APP_VERSION = 'v1.0.0';\nexport const APP_VERSION = 'v1.0.1';", None),
                ("export const APP_VERSION = 'bogus';", None), ('', None),
            ]:
                path.write_text(content, encoding='utf-8')
                self.assertEqual(gate.app_version(path), expected)

    def test_workflow_requires_both_gates_at_every_publish_step(self):
        text = (ROOT / '.github/workflows/deploy.yml').read_text(encoding='utf-8')
        self.assertIn('python3 scripts/app_release_gate.py', text)
        self.assertIn('STABLE_DEPLOY_AUTHORIZED:', text)
        self.assertIn('inputs.stable_deploy_authorized == true', text)
        publish = 'steps.gate.outputs.deploy == \'true\''
        app_gate = 'steps.app_release.outputs.deploy == \'true\''
        preview_gate = 'steps.app_release.outputs.preview == \'true\''
        for step in ('Stage the Pages site for the release channels', 'Configure Pages',
                     'Upload Pages artifact', 'Deploy'):
            snippet = text.split(f'- name: {step}', 1)[1][:400]
            self.assertIn(publish, snippet, step)
            self.assertIn(app_gate, snippet, step)
            self.assertIn(preview_gate, snippet, step)
        # The added authorisation must not become a way around the hold: every publish step still
        # requires the DEPLOY_HOLD gate, and the preview branch cannot stage a root by itself.
        self.assertEqual(text.count(publish), 4, 'exactly the four publish steps may be conditional')
        self.assertIn('python3 scripts/stage_pages_site.py --site _site --mode app', text)
        self.assertIn('--mode preview --stable "$STABLE_TAG"', text)
        self.assertNotIn('cp index.html manifest.webmanifest service-worker.js _site/', text,
                         'staging must go through the tested script, not inline shell')

    def test_main_holds_published_stable_release_until_separately_authorized(self):
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'gh-output.txt'
            cases = [
                # Published stable release on push (no STABLE_DEPLOY_AUTHORIZED) -> held
                ('v1.0.0', True, {}, 'deploy=false'),
                # Published stable release with STABLE_DEPLOY_AUTHORIZED=true -> allowed
                ('v1.0.0', True, {'STABLE_DEPLOY_AUTHORIZED': 'true'}, 'deploy=true'),
                # Unpublished stable release even with STABLE_DEPLOY_AUTHORIZED=true -> held
                ('v1.0.0', False, {'STABLE_DEPLOY_AUTHORIZED': 'true'}, 'deploy=false'),
                # Force override alone cannot bypass stable_deploy_authorized on a stable tag
                ('v1.0.0', False, {'FORCE_DEPLOY': 'true'}, 'deploy=false'),
                # Force override with explicit stable_deploy_authorized -> allowed
                ('v1.0.0', False, {'FORCE_DEPLOY': 'true', 'STABLE_DEPLOY_AUTHORIZED': 'true'}, 'deploy=true'),
                # Published prerelease on push (no STABLE_DEPLOY_AUTHORIZED needed) -> allowed
                ('v1.0.0-rc10', True, {}, 'deploy=true'),
                # An UNCLASSIFIABLE version (None) cannot be proven non-stable: force alone is denied
                (None, False, {'FORCE_DEPLOY': 'true'}, 'deploy=false'),
                # ...and no force at all keeps holding it
                (None, False, {}, 'deploy=false'),
                # Force with explicit stable_deploy_authorized stays allowed for an unclassified version
                (None, False, {'FORCE_DEPLOY': 'true', 'STABLE_DEPLOY_AUTHORIZED': 'true'}, 'deploy=true'),
            ]
            for version, published, extra_env, expected in cases:
                out.write_text('', encoding='utf-8')
                env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo', **extra_env}
                with self.subTest(version=version, published=published, extra_env=extra_env), \
                     patch.object(gate, 'app_version', return_value=version), \
                     patch.object(gate, 'release_is_published', return_value=published), \
                     patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                     patch.object(gate, 'stable_tag_matches_deployment', return_value=True), \
                     patch.object(gate, 'newest_published_stable', return_value='v1.0.0'), \
                     patch.dict('os.environ', env, clear=True):
                    self.assertEqual(gate.main(), 0)
                    self.assertEqual(outputs(out.read_text(encoding='utf-8')).get('deploy'),
                                     expected.split('=', 1)[1], out.read_text(encoding='utf-8'))

    def test_an_unpublished_prerelease_opens_only_the_preview_channel(self):
        """The beta ships to /preview/ while the root keeps the published stable build.

        No tag and no GitHub release is created for this: it is the one case where a build publishes
        while its own release is unpublished, so it is confined to the preview directory and to a
        root the gate can name.
        """
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'gh-output.txt'
            env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo'}
            out.write_text('', encoding='utf-8')
            with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'release_is_published', return_value=False), \
                 patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                 patch.object(gate, 'newest_published_stable', return_value='v1.0.0'), \
                 patch.dict('os.environ', env, clear=True):
                self.assertEqual(gate.main(), 0)
            written = outputs(out.read_text(encoding='utf-8'))
            self.assertEqual(written.get('deploy'), 'false', 'the root is not overwritten by an unpublished beta')
            self.assertEqual(written.get('preview'), 'true')
            self.assertEqual(written.get('stable_tag'), 'v1.0.0')

    def test_served_versions_matches_the_site_shape_the_gate_publishes(self):
        """The smoke test derives its expectation from this function, so it must agree with the gate."""
        cases = [
            # A stable build owns the whole site; there is no separate preview copy of it.
            ('v1.0.0', ('v1.0.0', None)),
            # A prerelease whose release IS published behaves as before: it is the site.
            ('v1.1.0-beta1', ('v1.1.0-beta1', None)),
        ]
        for version, expected in cases:
            with self.subTest(version=version, published=True), \
                 patch.object(gate, 'release_is_published', return_value=True), \
                 patch.object(gate, 'newest_published_stable', side_effect=AssertionError('not consulted')):
                self.assertEqual(gate.served_versions(version, 'owner/repo'), expected)
        # An unpublished prerelease: root stays stable, the beta moves to /preview/.
        with patch.object(gate, 'release_is_published', return_value=False), \
             patch.object(gate, 'newest_published_stable', return_value='v1.0.0'):
            self.assertEqual(gate.served_versions('v1.1.0-beta1', 'owner/repo'), ('v1.0.0', 'v1.1.0-beta1'))
        # No identifiable stable release => no root expectation (a finding, never a silent pass).
        for stable in (None, ''):
            with self.subTest(stable=stable), \
                 patch.object(gate, 'release_is_published', return_value=False), \
                 patch.object(gate, 'newest_published_stable', return_value=stable):
                self.assertEqual(gate.served_versions('v1.1.0-beta1', 'owner/repo'), (None, 'v1.1.0-beta1'))
        # An unclassifiable version cannot be probed at all.
        for version in (None, '', 'bogus', 'v1.0.0-rc99x'):
            with self.subTest(version=version):
                self.assertEqual(gate.served_versions(version, 'owner/repo'), (None, None))

    def test_newest_published_stable_fails_closed(self):
        rows = json.dumps([{'tag': 'v1.0.0', 'at': '2026-11-30T00:00:00Z'},
                           {'tag': 'v1.1.0-beta1', 'at': '2026-12-01T00:00:00Z'}])
        with patch.object(gate.subprocess, 'run', lambda *a, **k: subprocess.CompletedProcess(a, 0, rows, '')):
            self.assertEqual(gate.newest_published_stable('owner/repo'), 'v1.0.0')
        for payload, label in (('not json', 'unparsable'), ('{}', 'not a list'),
                               ('[{"tag": "v1.0.0"}]', 'no date'),
                               ('[{"tag": "v1.0.0", "at": "yesterday"}]', 'unreadable date'),
                               ('[{"tag": "v1.0.0-rc1", "at": "2026-11-30T00:00:00Z"}]', 'no stable entry')):
            with self.subTest(case=label), \
                 patch.object(gate.subprocess, 'run', lambda *a, **k: subprocess.CompletedProcess(a, 0, payload, '')):
                self.assertIsNone(gate.newest_published_stable('owner/repo'))
        for failure in (subprocess.TimeoutExpired(['gh'], 1), OSError('no gh')):
            with self.subTest(error=type(failure).__name__), \
                 patch.object(gate.subprocess, 'run', side_effect=failure):
                self.assertIsNone(gate.newest_published_stable('owner/repo'))
        with patch.object(gate.subprocess, 'run', lambda *a, **k: subprocess.CompletedProcess(a, 1, '', 'boom')):
            self.assertIsNone(gate.newest_published_stable('owner/repo'))
        for repo in ('', 'nope', 'a/b/c'):
            with self.subTest(repo=repo):
                self.assertIsNone(gate.newest_published_stable(repo))

    def test_newest_published_stable_spans_every_page_of_output(self):
        """`--paginate` runs the `--jq` filter once per page, so stdout is a stream of arrays.

        The value this returns decides what the preview channel puts at the site root, and the old
        implementation read only the first JSON value: `json.loads` hit the second page and raised
        "Extra data", the fail-closed path returned None, and the entire preview publish was held —
        with no stable tag there is nothing to serve at the root. The newest stable here is
        deliberately on the second page so the bug cannot pass this test.
        """
        page1 = json.dumps([{'tag': 'v1.0.0', 'at': '2026-11-30T00:00:00Z'}])
        page2 = json.dumps([{'tag': 'v1.2.0', 'at': '2026-12-12T00:00:00Z'},
                            {'tag': 'v1.1.0', 'at': '2026-12-05T00:00:00Z'}])
        streamed = page1 + "\n" + page2
        with patch.object(gate.subprocess, 'run',
                          lambda *a, **k: subprocess.CompletedProcess(a, 0, streamed, '')):
            self.assertEqual(gate.newest_published_stable('owner/repo'), 'v1.2.0')
        # The premise, asserted rather than described: this is exactly what the previous
        # single-value parse could not read.
        self.assertRaises(json.JSONDecodeError, json.loads, streamed)


    def test_the_preview_channel_never_opens_without_an_identifiable_stable(self):
        # Without a stable tag the root would have nothing to serve, so the whole publish is held.
        for stable in (None, ''):
            with self.subTest(stable=stable), tempfile.TemporaryDirectory() as directory:
                out = pathlib.Path(directory) / 'gh-output.txt'
                out.write_text('', encoding='utf-8')
                with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                     patch.object(gate, 'release_is_published', return_value=False), \
                     patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                     patch.object(gate, 'newest_published_stable', return_value=stable), \
                     patch.dict('os.environ', {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo'}, clear=True):
                    self.assertEqual(gate.main(), 0)
                written = outputs(out.read_text(encoding='utf-8'))
                self.assertEqual(written.get('deploy'), 'false')
                self.assertEqual(written.get('preview'), 'false')
                self.assertEqual(written.get('stable_tag'), '')

    def test_the_preview_channel_never_opens_for_stable_or_unclassified_versions(self):
        cases = [
            ('v1.0.0', False, {}),                                            # unpublished stable
            ('v1.0.0', True, {'STABLE_DEPLOY_AUTHORIZED': 'true'}),           # authorised stable
            (None, False, {'FORCE_DEPLOY': 'true'}),                          # unclassified + force
            ('v1.1.0-beta1', False, {'FORCE_DEPLOY': 'true'}),                # force already decides the root
            ('v1.1.0-beta1', True, {}),                                       # published prerelease owns the root
        ]
        for version, published, extra in cases:
            with self.subTest(version=version, published=published, extra=extra), \
                 tempfile.TemporaryDirectory() as directory:
                out = pathlib.Path(directory) / 'gh-output.txt'
                out.write_text('', encoding='utf-8')
                queried = []

                def record(repo):
                    queried.append(repo)
                    return 'v1.0.0'

                with patch.object(gate, 'app_version', return_value=version), \
                     patch.object(gate, 'release_is_published', return_value=published), \
                     patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                     patch.object(gate, 'stable_tag_matches_deployment', return_value=True), \
                     patch.object(gate, 'newest_published_stable', side_effect=record), \
                     patch.dict('os.environ', {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo', **extra}, clear=True):
                    self.assertEqual(gate.main(), 0)
                written = outputs(out.read_text(encoding='utf-8'))
                self.assertEqual(written.get('preview'), 'false', written)
                self.assertEqual(written.get('stable_tag'), '', written)
                self.assertEqual(queried, [], 'a build that owns the root must not spend a query on the preview path')

    def test_stable_sha_mismatch_holds_even_with_every_authorization(self):
        """Publication, stable authorization and force are all satisfied — and the
        deploy is still refused, because the tag names a different commit."""
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'gh-output.txt'
            for extra_env in ({'STABLE_DEPLOY_AUTHORIZED': 'true'},
                              {'FORCE_DEPLOY': 'true', 'STABLE_DEPLOY_AUTHORIZED': 'true'}):
                for matches in (False, None):
                    out.write_text('', encoding='utf-8')
                    env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo', **extra_env}
                    patcher = (patch.object(gate, 'stable_tag_matches_deployment', return_value=matches)
                               if matches is not None else
                               patch.object(gate, 'stable_tag_matches_deployment', return_value=False))
                    with self.subTest(extra_env=extra_env, matches=matches), \
                         patch.object(gate, 'app_version', return_value='v1.0.0'), \
                         patch.object(gate, 'release_is_published', return_value=True), \
                         patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                         patcher, patch.dict('os.environ', env, clear=True):
                        self.assertEqual(gate.main(), 0)
                        written = outputs(out.read_text(encoding='utf-8'))
                        self.assertEqual(written.get('deploy'), 'false')
                        self.assertEqual(written.get('preview'), 'false',
                                         'a SHA mismatch on a stable build must not open any publish path')

    def test_prerelease_deploy_is_not_gated_on_the_stable_tag(self):
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'gh-output.txt'
            env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo'}
            with patch.object(gate, 'app_version', return_value='v1.0.0-rc10'), \
                 patch.object(gate, 'release_is_published', return_value=True), \
                 patch.object(gate, 'deployed_commit', side_effect=AssertionError('prerelease must not query')), \
                 patch.object(gate, 'stable_tag_matches_deployment', side_effect=AssertionError('prerelease must not query')), \
                 patch.object(gate, 'newest_published_stable', side_effect=AssertionError('a deployed prerelease needs no preview root')), \
                 patch.dict('os.environ', env, clear=True):
                self.assertEqual(gate.main(), 0)
            written = outputs(out.read_text(encoding='utf-8'))
            self.assertEqual(written.get('deploy'), 'true')
            self.assertEqual(written.get('preview'), 'false',
                             'a published prerelease IS the site; it does not also need a preview copy')
