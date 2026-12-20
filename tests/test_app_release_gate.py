"""The staged application must have a published release in its own channel."""
import contextlib
import importlib.util
import io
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


def published_only(*versions):
    """A release_lookup double: the named versions are published, everything else is absent."""
    def lookup(version, repo):
        return gate.RELEASE_PUBLISHED if version in versions else gate.RELEASE_ABSENT
    return lookup


class AppReleaseGateTests(unittest.TestCase):
    def setUp(self) -> None:
        # These tests are about channel mechanics: which build owns the root, which may
        # stage /preview/, what force does. Rights are a separate gate with their own
        # tests in DistributionRightsTests, so the two concerns cannot silently decide
        # each other -- and no channel test can pass by accidentally tripping the other.
        patcher = patch.object(
            gate, 'distribution_rights_cleared',
            return_value=(True, 'cleared (channel-mechanics fixture)'),
        )
        patcher.start()
        self.addCleanup(patcher.stop)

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
        # A version that is not a well-formed tag must never trigger the lookup. Prereleases used to be in
        # this list, which is how a published beta came to be deployed without ever being compared to its own
        # tag: the lookup is the binding, and it applies to any release identity.
        for version in ('not-a-version', '', 'v1.0.0 rc11', 'v1.0.0-', '../v1.0.0'):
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
                # Published prerelease on push -> held for the ROOT (DP-36): it publishes under /preview/
                ('v1.0.0-rc10', True, {}, 'deploy=false'),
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
                     patch.object(gate, 'release_lookup',
                          side_effect=(lambda v, r, _p=published:
                                      gate.RELEASE_PUBLISHED if _p else gate.RELEASE_ABSENT)), \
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
                 patch.object(gate, 'release_lookup',
                          side_effect=(lambda v, r: gate.RELEASE_PUBLISHED
                                      if self.published_stable_only(v, r) else gate.RELEASE_ABSENT)), \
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
            # A prerelease whose release IS published is still the preview slot (DP-36): publication decides
            # whether /preview/ may be written, never which version the root declares. Returning
            # (version, None) here is what made the smoke test expect the beta at `/` and agree with a gate
            # that had authorized a stable cutover nobody approved.
            ('v1.1.0-beta1', ('v1.0.0', 'v1.1.0-beta1')),
        ]
        for version, expected in cases:
            with self.subTest(version=version, published=True), \
                 patch.object(gate, 'release_lookup', return_value=gate.RELEASE_PUBLISHED), \
                 patch.object(gate, 'newest_published_stable', side_effect=AssertionError('not consulted')):
                self.assertEqual(gate.served_versions(version, 'owner/repo'), expected)
        # An unpublished prerelease: root stays stable, the beta moves to /preview/.
        with patch.object(gate, 'release_lookup',
                          side_effect=(lambda v, r: gate.RELEASE_PUBLISHED
                                      if self.published_stable_only(v, r) else gate.RELEASE_ABSENT)), \
             patch.object(gate, 'newest_published_stable', return_value='v1.0.0'):
            self.assertEqual(gate.served_versions('v1.1.0-beta1', 'owner/repo'), ('v1.0.0', 'v1.1.0-beta1'))
        # A prerelease whose declared stable has no published release has no root expectation: the smoke test
        # must report a finding rather than assert a version nobody published.
        with patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT), \
             patch.object(gate, 'newest_published_stable', return_value='v1.0.0'):
            self.assertEqual(gate.served_versions('v1.1.0-beta1', 'owner/repo'), (None, 'v1.1.0-beta1'))
        # No identifiable stable release => no root expectation (a finding, never a silent pass).
        for stable in (None, ''):
            with self.subTest(stable=stable), \
                 patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT), \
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


    def test_a_newer_published_stable_does_not_move_a_deployed_expectation(self):
        """The smoke test derives the root from what the deployment staged, not from release state.

        `preview_root_version()` reads `LATEST_STABLE_VERSION` from this checkout, but a pull
        request's checkout may declare a different stable than the build Pages is serving, and the
        published-state of a NEWER stable must not enter the answer at all: publishing v1.2.0 and
        leaving its separate stable-deploy authorization pending is exactly the window in which the
        root still serves v1.0.0 (T50). The caller passes the deployed build's declaration.
        """
        with patch.object(gate, 'release_lookup', return_value=gate.RELEASE_PUBLISHED), \
                patch.object(gate, 'newest_published_stable', return_value='v1.2.0'), \
                patch.object(gate, 'declared_stable_version', return_value='v1.9.0'):
            self.assertEqual(gate.served_versions('v1.1.0-beta1', 'owner/repo', declared='v1.0.0'),
                             ('v1.0.0', 'v1.1.0-beta1'),
                             'the deployed declaration decides, not the newest publication and not this checkout')
            # Without the override the checkout still decides, which is the deploy gate's own case.
            self.assertEqual(gate.served_versions('v1.1.0-beta1', 'owner/repo'),
                             ('v1.9.0', 'v1.1.0-beta1'))
        # An unpublished deployed declaration still fails closed: there is nothing to expect at the root.
        with patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT):
            self.assertEqual(gate.served_versions('v1.1.0-beta1', 'owner/repo', declared='v1.0.0'),
                             (None, 'v1.1.0-beta1'))
        # A stable deployment never consults either: it owns the whole site.
        with patch.object(gate, 'release_lookup', return_value=gate.RELEASE_PUBLISHED):
            self.assertEqual(gate.served_versions('v1.0.0', 'owner/repo', declared='v1.0.0'),
                             ('v1.0.0', None))

    def test_the_preview_channel_never_opens_without_an_identifiable_stable(self):
        # Without a stable tag the root would have nothing to serve, so the whole publish is held.
        for stable in (None, ''):
            with self.subTest(stable=stable), tempfile.TemporaryDirectory() as directory:
                out = pathlib.Path(directory) / 'gh-output.txt'
                out.write_text('', encoding='utf-8')
                with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                     patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT), \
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
                     patch.object(gate, 'release_lookup',
                          side_effect=(lambda v, r: gate.RELEASE_PUBLISHED
                                      if self.published_stable_only(v, r) else gate.RELEASE_ABSENT)), \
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
                         patch.object(gate, 'release_lookup', return_value=gate.RELEASE_PUBLISHED), \
                         patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                         patcher, patch.dict('os.environ', env, clear=True):
                        self.assertEqual(gate.main(), 0)
                        written = outputs(out.read_text(encoding='utf-8'))
                        self.assertEqual(written.get('deploy'), 'false')
                        self.assertEqual(written.get('preview'), 'false',
                                         'a SHA mismatch on a stable build must not open any publish path')

    def test_a_published_prerelease_never_owns_the_site_root(self):
        """DP-36: publishing the beta release is not a promotion of the beta to `/`.

        This test used to be `test_prerelease_deploy_is_not_gated_on_the_stable_tag`, and it asserted the
        opposite of the owner decision: `deploy=true`, `preview=false`, and it patched
        `stable_tag_matches_deployment` with an AssertionError so the prerelease path could not even consult
        the tag. `release-published-dispatch.yml` fires on ANY published release, so the consequence was that
        publishing a prerelease for testing replaced the stable application at the site root — with no
        `stable_deploy_authorized` anywhere in the path — and did so from whatever `main` happened to contain.
        """
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'gh-output.txt'
            out.write_text('', encoding='utf-8')
            env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo'}
            with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'release_lookup',
                              side_effect=published_only('v1.0.0', 'v1.1.0-beta1')), \
                 patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                 patch.object(gate, 'stable_tag_matches_deployment', return_value=True), \
                 patch.object(gate, 'newest_published_stable', return_value='v1.0.0'), \
                 patch.dict('os.environ', env, clear=True):
                self.assertEqual(gate.main(), 0)
            written = outputs(out.read_text(encoding='utf-8'))
            self.assertEqual(written.get('deploy'), 'false', 'the root belongs to the stable channel')
            self.assertEqual(written.get('preview'), 'true', 'the beta publishes under /preview/')
            self.assertEqual(written.get('stable_tag'), 'v1.0.0')

    def test_a_published_prerelease_is_bound_to_its_own_tag_bytes(self):
        """Regression for the identity drift: publish beta1 at A, advance main to different bytes at B.

        `release_runtime_assets` and `release_application_sha` both rejected prerelease versions, so the
        byte-binding guard ran only for stable tags and a published prerelease could be deployed from a
        different commit than the one its release names. A docs-only advance (identical runtime bytes) must
        still pass, or the guard would freeze Pages on an unrelated commit.
        """
        for tag_matches, expected_preview in ((True, 'true'), (False, 'false')):
            with self.subTest(tag_matches=tag_matches), tempfile.TemporaryDirectory() as directory:
                out = pathlib.Path(directory) / 'gh-output.txt'
                out.write_text('', encoding='utf-8')
                env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo'}
                with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                     patch.object(gate, 'release_lookup',
                                       side_effect=published_only('v1.0.0', 'v1.1.0-beta1')), \
                     patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                     patch.object(gate, 'stable_tag_matches_deployment', return_value=tag_matches) as bound, \
                     patch.object(gate, 'newest_published_stable', return_value='v1.0.0'), \
                     patch.dict('os.environ', env, clear=True):
                    self.assertEqual(gate.main(), 0)
                written = outputs(out.read_text(encoding='utf-8'))
                self.assertEqual(written.get('preview'), expected_preview)
                self.assertEqual(written.get('deploy'), 'false')
                # The premise, not the conclusion: the prerelease path must actually ask.
                self.assertEqual(bound.call_count, 1 if tag_matches else 1,
                                 'the prerelease deploy has to consult the tag binding at all')

    def test_preview_staging_uses_the_declared_stable_not_the_newest_published_one(self):
        """A newly published stable must not reach the root through a preview deploy.

        Publishing a stable release leaves its separate stable-deploy authorization pending; the preview
        channel used to read `newest_published_stable()` and stage that tag at `/`, performing the cutover
        without approval. The root identity now comes from `LATEST_STABLE_VERSION` in
        `src/app/core/constants.js`, and the newer published tag is reported instead of obeyed.
        """
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'gh-output.txt'
            out.write_text('', encoding='utf-8')
            env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo'}
            with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'declared_stable_version', return_value='v1.0.0'), \
                 patch.object(gate, 'release_lookup',
                          side_effect=(lambda v, r: gate.RELEASE_PUBLISHED
                                      if self.published_stable_only(v, r) else gate.RELEASE_ABSENT)), \
                 patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                 patch.object(gate, 'stable_tag_matches_deployment', return_value=True), \
                 patch.object(gate, 'newest_published_stable', return_value='v1.2.0'), \
                 patch.dict('os.environ', env, clear=True):
                self.assertEqual(gate.main(), 0)
            written = outputs(out.read_text(encoding='utf-8'))
            self.assertEqual(written.get('stable_tag'), 'v1.0.0',
                             'the root stays the declared stable identity; promotion is its own deploy')
            self.assertEqual(written.get('preview'), 'true')

    def test_preview_is_held_when_the_declared_stable_is_not_published(self):
        """Staging fetches the declared tag's tree and bytes, so an unreal declaration holds the preview."""
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'gh-output.txt'
            out.write_text('', encoding='utf-8')
            env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo'}
            with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'declared_stable_version', return_value='v9.9.9'), \
                 patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT), \
                 patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                 patch.object(gate, 'stable_tag_matches_deployment', return_value=True), \
                 patch.object(gate, 'newest_published_stable', return_value='v1.0.0'), \
                 patch.dict('os.environ', env, clear=True):
                self.assertEqual(gate.main(), 0)
            written = outputs(out.read_text(encoding='utf-8'))
            self.assertEqual(written.get('preview'), 'false')
            self.assertEqual(written.get('stable_tag'), '', 'a held publish must not export a tag to stage')

    def published_stable_only(self, version, repo):
        """Fixture: the declared stable is published, every prerelease asked about is not."""
        return version == 'v1.0.0'


class ResolveRepoTests(unittest.TestCase):
    def setUp(self) -> None:
        # Same separation as AppReleaseGateTests: this class asserts what the gate prints
        # about where release state came from, not whether distribution is permitted.
        patcher = patch.object(
            gate, 'distribution_rights_cleared',
            return_value=(True, 'cleared (printing fixture)'),
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    """`resolve_repo()`: which repository the gate reads release state from, and whether it says so.

    Reported while testing the DP-36 gate locally: with `GITHUB_REPOSITORY` unset the gate looked up releases
    under an empty repository name, so every published check failed, and it reported that outcome as
    "LATEST_STABLE_VERSION is not declared uniquely ... or that tag is not a published release". The message
    was about a release that is published, and the reader was sent to look for a defect that existed only in
    their shell.
    """

    def test_the_environment_name_wins(self):
        with patch.dict('os.environ', {'GITHUB_REPOSITORY': '  owner/repo/  '}, clear=True):
            with patch.object(gate.subprocess, 'run', side_effect=AssertionError('must not consult git')):
                self.assertEqual(gate.resolve_repo(), ('owner/repo', 'GITHUB_REPOSITORY'))

    def test_an_https_origin_is_understood(self):
        def fake_run(cmd, **kwargs):
            self.assertEqual(cmd[-1], 'remote.origin.url')
            return subprocess.CompletedProcess(cmd, 0, 'https://github.com/coderunknow/Chuyen-Anh.git\n', '')
        with patch.dict('os.environ', {}, clear=True), patch.object(gate.subprocess, 'run', side_effect=fake_run):
            self.assertEqual(gate.resolve_repo(), ('coderunknow/Chuyen-Anh', 'git remote origin'))

    def test_an_ssh_origin_is_understood(self):
        def fake_run(cmd, **kwargs):
            return subprocess.CompletedProcess(cmd, 0, 'git@github.com:owner/repo.git\n', '')
        with patch.dict('os.environ', {}, clear=True), patch.object(gate.subprocess, 'run', side_effect=fake_run):
            self.assertEqual(gate.resolve_repo(), ('owner/repo', 'git remote origin'))

    def test_no_remote_is_reported_as_unavailable_rather_than_as_an_empty_repo(self):
        with patch.dict('os.environ', {}, clear=True), patch.object(gate.subprocess, 'run', side_effect=OSError):
            self.assertEqual(gate.resolve_repo(), ('', 'unavailable'))

    def test_the_gate_prints_where_its_release_state_came_from(self):
        # The reach line has to be printed whether or not the name resolved: a reader who sees a held deploy
        # must be able to tell "the release is not published" from "this shell cannot read releases".
        with tempfile.TemporaryDirectory() as d:
            out = pathlib.Path(d) / 'gh-output'
            out.write_text('', encoding='utf-8')
            env = {'GITHUB_OUTPUT': str(out), 'GITHUB_REPOSITORY': 'owner/repo'}
            with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT), \
                 patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                 patch.object(gate, 'preview_root_version', return_value='v1.0.0'), \
                 patch.dict('os.environ', env, clear=True):
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    self.assertEqual(gate.main(), 0)
            printed = buf.getvalue()
        self.assertIn('release state read from owner/repo (GITHUB_REPOSITORY', printed)
        self.assertIn('preview=true', '\n'.join(line for line in printed.splitlines() if 'preview=' in line))


class UnresolvedRepoTests(unittest.TestCase):
    """An environment that cannot name the repository must not masquerade as an unpublished release."""

    def test_the_hold_reason_names_the_missing_lookup_when_the_name_is_unknown(self):
        with tempfile.TemporaryDirectory() as d:
            out = pathlib.Path(d) / 'gh-output'
            out.write_text('', encoding='utf-8')
            with patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'resolve_repo', return_value=('', 'unavailable')), \
                 patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT), \
                 patch.object(gate, 'preview_root_version', return_value=None), \
                 patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                 patch.dict('os.environ', {'GITHUB_OUTPUT': str(out)}, clear=True):
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    self.assertEqual(gate.main(), 0)
                written = outputs(out.read_text(encoding='utf-8'))
            printed = buf.getvalue()
        self.assertEqual(written.get('preview'), 'false', 'a repository this shell cannot name cannot stage a preview')
        self.assertIn('no repository name', printed,
                      'the output has to say the lookup was impossible here, not only that the release is missing')


class DistributionRightsTests(unittest.TestCase):
    """C1's statement that the distribution gate blocks every artifact until rights evidence exists.

    The registry this repository ships records 106 of 106 papers as `unknown`, so the shipped
    build must not publish on either channel. These tests are the negative control a review
    asked for, plus the positive control that proves the gate opens when evidence appears
    rather than being welded shut.
    """

    SHIPPED = ROOT / 'docs' / 'v1.1.0' / 'exam-provenance-registry.json'

    def _registry(self, directory: str, records) -> pathlib.Path:
        path = pathlib.Path(directory) / 'registry.json'
        path.write_text(json.dumps({'schemaVersion': 1, 'records': records}), encoding='utf-8')
        return path

    def test_the_shipped_registry_cannot_publish(self) -> None:
        allowed, reason = gate.distribution_rights_cleared()
        self.assertFalse(allowed,
                         'every paper is copyright-unknown, so distribution must be held')
        self.assertIn('not copyright-cleared', reason)
        self.assertIn('106 of 106', reason)

    def test_a_missing_or_unreadable_registry_holds(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            missing, reason = gate.distribution_rights_cleared(
                pathlib.Path(directory) / 'absent.json')
            self.assertFalse(missing, 'no evidence of rights is not evidence of rights')
            self.assertIn('unreadable', reason)

            broken = pathlib.Path(directory) / 'broken.json'
            broken.write_text('{not json', encoding='utf-8')
            malformed, reason = gate.distribution_rights_cleared(broken)
            self.assertFalse(malformed, 'a registry that cannot be parsed must not open the gate')
            self.assertIn('unreadable', reason)

            empty, reason = gate.distribution_rights_cleared(
                self._registry(directory, []))
            self.assertFalse(empty, 'an empty record list is the absence of evidence')
            self.assertIn('no records', reason)

    def test_only_a_fully_cleared_registry_opens(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            cleared = [{'id': f'p{i}', 'copyright': {'copyrightStatus': 'cleared'}}
                       for i in range(3)]
            allowed, reason = gate.distribution_rights_cleared(self._registry(directory, cleared))
            self.assertTrue(allowed, reason)
            self.assertIn('3 of 3', reason)

            # One record short of cleared, and one that is not even an object: both hold.
            for broken in (cleared[:2] + [{'id': 'p2',
                                           'copyright': {'copyrightStatus': 'pending'}}],
                           cleared[:2] + [{'id': 'p2', 'copyright': {}}],
                           cleared[:2] + ['not-an-object']):
                allowed, reason = gate.distribution_rights_cleared(
                    self._registry(directory, broken))
                self.assertFalse(allowed, f'held, got: {reason}')

    def test_force_does_not_bypass_a_rights_hold(self) -> None:
        """FORCE_DEPLOY chooses which build goes out; it is not a copyright claim."""
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'out'
            out.write_text('', encoding='utf-8')
            registry = self._registry(directory, [
                {'id': 'p1', 'copyright': {'copyrightStatus': 'unknown'}}])
            with patch.object(gate, 'RIGHTS_REGISTRY', registry), \
                 patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT), \
                 patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                 patch.object(gate, 'preview_root_version', return_value='v1.0.0'), \
                 patch.dict('os.environ', {
                     'GITHUB_OUTPUT': str(out),
                     'GITHUB_REPOSITORY': 'owner/repo',
                     'FORCE_DEPLOY': 'true',
                 }, clear=True):
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    self.assertEqual(gate.main(), 0)
                written = outputs(out.read_text(encoding='utf-8'))
            self.assertEqual(written.get('deploy'), 'false',
                             'force must not publish content whose rights are unknown')
            self.assertEqual(written.get('preview'), 'false')
            self.assertEqual(written.get('stable_tag', ''), '',
                             'a held publish must not hand over a tag it was not authorised to stage')
            self.assertIn('not copyright-cleared', buf.getvalue())

    def test_cleared_rights_let_the_channel_decide_on_its_own(self) -> None:
        """Positive control: with evidence in place the channel rules apply unchanged."""
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'out'
            out.write_text('', encoding='utf-8')
            registry = self._registry(directory, [
                {'id': 'p1', 'copyright': {'copyrightStatus': 'cleared'}}])
            with patch.object(gate, 'RIGHTS_REGISTRY', registry), \
                 patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'release_lookup', return_value=gate.RELEASE_ABSENT), \
                 patch.object(gate, 'deployed_commit', return_value='a' * 40), \
                 patch.object(gate, 'preview_root_version', return_value='v1.0.0'), \
                 patch.dict('os.environ', {
                     'GITHUB_OUTPUT': str(out),
                     'GITHUB_REPOSITORY': 'owner/repo',
                 }, clear=True):
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    self.assertEqual(gate.main(), 0)
                written = outputs(out.read_text(encoding='utf-8'))
            self.assertEqual(written.get('preview'), 'true',
                             'cleared rights must not be what holds the preview channel')
            self.assertEqual(written.get('deploy'), 'false',
                             'the root still belongs to the stable channel (DP-36)')


class ReleaseLookupTests(unittest.TestCase):
    """A lookup that failed is not a release that is missing (P2).

    `gh api` exits 1 for a confirmed 404 and for a 5xx, a DNS failure and a timeout alike. The
    untagged preview path publishes when a release looks absent, so collapsing those two outcomes
    let a transient API failure publish a build whose published tag pointed at different bytes.
    """

    @staticmethod
    def gh(returncode=0, stdout='{}', stderr=''):
        return type('Result', (), {'returncode': returncode,
                                   'stdout': stdout,
                                   'stderr': stderr})()

    def test_a_confirmed_404_is_absent(self) -> None:
        with patch.object(gate.subprocess, 'run',
                          return_value=self.gh(1, '', 'gh: Not Found (HTTP 404)')):
            self.assertEqual(gate.release_lookup('v1.1.0-beta1', 'owner/repo'), gate.RELEASE_ABSENT)

    def test_a_5xx_is_not_a_confirmed_absence(self) -> None:
        for stderr in ('gh: HTTP 502 Bad Gateway',
                       'gh: HTTP 503 Service Unavailable',
                       'gh: Network error: dial tcp: lookup api.github.com',
                       'gh: authentication required'):
            with self.subTest(stderr=stderr), \
                 patch.object(gate.subprocess, 'run', return_value=self.gh(1, '', stderr)):
                self.assertEqual(gate.release_lookup('v1.1.0-beta1', 'owner/repo'),
                                 gate.RELEASE_LOOKUP_ERROR, stderr)

    def test_a_timeout_or_a_missing_gh_is_not_a_confirmed_absence(self) -> None:
        with patch.object(gate.subprocess, 'run',
                          side_effect=gate.subprocess.TimeoutExpired('gh', 15)):
            self.assertEqual(gate.release_lookup('v1.1.0-beta1', 'owner/repo'),
                             gate.RELEASE_LOOKUP_ERROR)
        with patch.object(gate.subprocess, 'run', side_effect=OSError('gh not found')):
            self.assertEqual(gate.release_lookup('v1.1.0-beta1', 'owner/repo'),
                             gate.RELEASE_LOOKUP_ERROR)

    def test_an_unparseable_200_is_not_a_confirmed_absence(self) -> None:
        with patch.object(gate.subprocess, 'run', return_value=self.gh(0, '<html>gateway</html>')):
            self.assertEqual(gate.release_lookup('v1.1.0-beta1', 'owner/repo'),
                             gate.RELEASE_LOOKUP_ERROR)

    def _publish(self, lookup_result, tag_matches):
        """Run main() for a prerelease build under the given lookup outcome."""
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'out'
            out.write_text('', encoding='utf-8')
            # Rights are a separate gate with their own tests; without this fixture the
            # shipped 0-clearable registry holds preview and the lookup assertion never runs.
            with patch.object(gate, 'release_lookup', return_value=lookup_result), \
                 patch.object(gate, 'distribution_rights_cleared',
                             return_value=(True, 'cleared (lookup fixture)')), \
                 patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'deployed_commit', return_value='b' * 40), \
                 patch.object(gate, 'stable_tag_matches_deployment', return_value=tag_matches), \
                 patch.object(gate, 'preview_root_version', return_value='v1.0.0'), \
                 patch.dict('os.environ', {'GITHUB_OUTPUT': str(out),
                                          'GITHUB_REPOSITORY': 'owner/repo'}, clear=True):
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    self.assertEqual(gate.main(), 0)
                return outputs(out.read_text(encoding='utf-8')), buf.getvalue()

    def test_a_lookup_failure_holds_both_channels_even_when_the_tag_would_match(self) -> None:
        """The concrete case: beta published at A, checkout at B, release lookup returns 5xx.

        Without the tri-state, `published` became False, the tag comparison was skipped entirely,
        and preview staged B under A's identity.
        """
        written, printed = self._publish(gate.RELEASE_LOOKUP_ERROR, tag_matches=False)
        self.assertEqual(written.get('deploy'), 'false')
        self.assertEqual(written.get('preview'), 'false',
                         'a failed lookup must not be read as "no such release"')
        self.assertEqual(written.get('stable_tag', ''), '')
        self.assertIn('could not be completed', printed)

    def test_a_confirmed_404_still_untags_the_preview_path(self) -> None:
        """Control: the legitimate unpublished-prerelease path must keep working."""
        written, _ = self._publish(gate.RELEASE_ABSENT, tag_matches=False)
        self.assertEqual(written.get('deploy'), 'false')
        self.assertEqual(written.get('preview'), 'true')

    def test_force_does_not_publish_on_a_failed_lookup(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            out = pathlib.Path(directory) / 'out'
            out.write_text('', encoding='utf-8')
            with patch.object(gate, 'release_lookup', return_value=gate.RELEASE_LOOKUP_ERROR), \
                 patch.object(gate, 'distribution_rights_cleared',
                             return_value=(True, 'cleared (lookup fixture)')), \
                 patch.object(gate, 'app_version', return_value='v1.1.0-beta1'), \
                 patch.object(gate, 'deployed_commit', return_value='b' * 40), \
                 patch.object(gate, 'stable_tag_matches_deployment', return_value=False), \
                 patch.dict('os.environ', {'GITHUB_OUTPUT': str(out),
                                          'GITHUB_REPOSITORY': 'owner/repo',
                                          'FORCE_DEPLOY': 'true'}, clear=True):
                with contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(gate.main(), 0)
                written = outputs(out.read_text(encoding='utf-8'))
            self.assertEqual(written.get('deploy'), 'false')
            self.assertEqual(written.get('preview'), 'false')
