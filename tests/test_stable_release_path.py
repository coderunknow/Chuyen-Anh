"""Stable tags use the stable release channel, never a prerelease draft."""
import importlib.util
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('release_artifacts_stable', ROOT / 'scripts/release_artifacts.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class StableReleasePathTests(unittest.TestCase):
    def test_only_target_stable_tag_is_newly_allowed(self):
        self.assertTrue(mod.is_supported_tag('v1.0.0'))
        for invalid in ('v1.0.1', 'v1.0.0-rc', 'v1.0.0/../x', 'main'):
            self.assertFalse(mod.is_supported_tag(invalid), invalid)

    def test_stable_push_is_dispatched_for_packaging(self):
        calls = []
        with patch.dict(os.environ, {'PUSH_TAG': 'v1.0.0', 'INPUT_TAG': ''}), \
             patch.object(mod, 'process', lambda tag, **kw: calls.append((tag, kw))):
            mod.main()
        self.assertEqual(calls, [('v1.0.0', {'future': True})])

    def test_stable_notes_and_workflow_do_not_describe_prerelease(self):
        notes = mod.release_notes('v1.0.0')
        self.assertIn('stable', notes.lower())
        self.assertNotIn('prerelease', notes.lower())
        text = (ROOT / '.github/workflows/release-artifacts.yml').read_text(encoding='utf-8')
        self.assertIn('"v1.0.0"', text)

    def test_stable_build_checks_tagged_app_version_before_testing(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'repo'
            root.mkdir()
            for name, text in [('index.html', "export const APP_VERSION = 'v1.0.0-rc10';"),
                               ('README.md', 'readme'), ('LICENSE', 'license')]:
                (root / name).write_text(text, encoding='utf-8')
            subprocess.run(['git', 'init', '-q'], cwd=root, check=True)
            subprocess.run(['git', 'config', 'user.email', 'test@example.com'], cwd=root, check=True)
            subprocess.run(['git', 'config', 'user.name', 'test'], cwd=root, check=True)
            subprocess.run(['git', 'add', '.'], cwd=root, check=True)
            subprocess.run(['git', 'commit', '-qm', 'test'], cwd=root, check=True)
            out = Path(directory) / 'out'
            out.mkdir()
            with patch.object(mod, 'ROOT', root), patch.object(mod, 'test_source') as checks:
                with self.assertRaisesRegex(RuntimeError, 'does not match stable tag'):
                    mod.build('v1.0.0', 'HEAD', out)
                checks.assert_not_called()
            (root / 'index.html').write_text("export const APP_VERSION = 'v1.0.0';", encoding='utf-8')
            subprocess.run(['git', 'add', 'index.html'], cwd=root, check=True)
            subprocess.run(['git', 'commit', '-qm', 'stable'], cwd=root, check=True)
            out = Path(directory) / 'out2'
            out.mkdir()
            with patch.object(mod, 'ROOT', root), patch.object(mod, 'test_source') as checks:
                assets = mod.build('v1.0.0', 'HEAD', out)
                checks.assert_called_once()
                self.assertEqual(len(assets), 3)
            second = Path(directory) / 'out3'
            second.mkdir()
            # Archive metadata must not depend on extraction time, timezone or umask.
            with patch.dict(os.environ, {'TZ': 'Pacific/Honolulu'}), patch.object(mod, 'ROOT', root), patch.object(mod, 'test_source'):
                if hasattr(time, 'tzset'):
                    time.tzset()
                try:
                    second_assets = mod.build('v1.0.0', 'HEAD', second)
                finally:
                    os.environ.pop('TZ', None)
                    if hasattr(time, 'tzset'):
                        time.tzset()
            for name in assets:
                self.assertEqual(assets[name].read_bytes(), second_assets[name].read_bytes(), name)
            manifest = assets['chuyen-anh-v1.0.0-checksums.txt'].read_text()
            self.assertIn(mod.sha(assets['chuyen-anh-v1.0.0.html']), manifest)
            self.assertIn(mod.sha(assets['chuyen-anh-v1.0.0.zip']), manifest)

    def test_existing_wrong_channel_fails_before_build_or_upload(self):
        release = {'tagName': 'v1.0.0', 'isDraft': True, 'isPrerelease': True, 'assets': []}
        with patch.object(mod, 'release_for', return_value=release), patch.object(mod, 'run') as run:
            with self.assertRaisesRegex(RuntimeError, 'channel mismatch'):
                mod.process('v1.0.0', future=True)
            run.assert_not_called()

    def test_stable_draft_creation_does_not_request_prerelease(self):
        self.assertFalse(mod.is_prerelease_tag('v1.0.0'))
        self.assertTrue(mod.is_prerelease_tag('v1.0.0-rc10'))
        self.assertNotIn('--prerelease', mod.release_create_command('v1.0.0'))
        self.assertIn('--prerelease', mod.release_create_command('v1.0.0-rc10'))
        self.assertIn('--draft', mod.release_create_command('v1.0.0'))


class StableArtifactRecoveryTests(unittest.TestCase):
    """A pushed tag whose packaging run failed must be recoverable without moving it."""

    def test_a_pushed_tag_can_be_packaged_by_explicit_dispatch(self):
        calls = []
        with patch.dict(os.environ, {'PUSH_TAG': '', 'INPUT_TAG': 'v1.0.0',
                                     'CREATE_IF_MISSING': 'true'}, clear=True), \
             patch.object(mod, 'process', lambda tag, **kw: calls.append((tag, kw))):
            mod.main()
        self.assertEqual(calls, [('v1.0.0', {'future': True, 'dry_run': False})],
                         'recovery packages the existing tag exactly like a tag push')

    def test_recovery_is_off_by_default(self):
        calls = []
        with patch.dict(os.environ, {'PUSH_TAG': '', 'INPUT_TAG': 'v1.0.0'}, clear=True), \
             patch.object(mod, 'process', lambda tag, **kw: calls.append((tag, kw))):
            mod.main()
        self.assertEqual(calls, [('v1.0.0', {'future': False, 'dry_run': False})],
                         'the plain dispatch path must keep refusing a missing release')

    def test_recovery_refuses_ambiguous_or_conflicting_invocations(self):
        for env in ({'INPUT_TAG': '', 'CREATE_IF_MISSING': 'true'},
                    {'INPUT_TAG': 'v1.0.0', 'CREATE_IF_MISSING': 'true', 'DRY_RUN': 'true'},
                    {'INPUT_TAG': 'v1.0.0', 'PUSH_TAG': 'v1.0.0', 'CREATE_IF_MISSING': 'true'},
                    {'INPUT_TAG': 'v1.0.1', 'CREATE_IF_MISSING': 'true'}):
            with self.subTest(env=env), patch.dict(os.environ, env, clear=True), \
                 patch.object(mod, 'process', side_effect=AssertionError('must not process')):
                with self.assertRaises(RuntimeError):
                    mod.main()

    def test_recovery_still_runs_the_stable_sha_guard(self):
        import importlib.util as loader
        spec = loader.spec_from_file_location('release_artifacts_recovery',
                                              ROOT / 'scripts/release_artifacts.py')
        module = loader.module_from_spec(spec)
        spec.loader.exec_module(module)

        def fake(args, *, cwd=None, capture=False):
            if args[:2] == ['git', 'rev-parse']:
                if args[2].endswith('^{commit}'):
                    return '1' * 40
                return '3' * 40 if args[2].startswith('2' * 40) else '4' * 40
            if args[:2] == ['gh', 'api']:
                return json.dumps({'sha': '1' * 40})
            raise AssertionError(args)

        with patch.object(module, 'remote_main_sha', return_value='2' * 40), \
             patch.object(module, 'release_for', return_value=None), \
             patch.object(module, 'run', side_effect=fake), \
             patch.dict(os.environ, {'GH_REPO': 'coderunknow/Chuyen-Anh'}), \
             patch.object(module, 'build', side_effect=AssertionError('must not build')):
            with self.assertRaisesRegex(RuntimeError, 'not origin/main HEAD'):
                module.process('v1.0.0', future=True)

    def test_workflow_exposes_the_recovery_input(self):
        text = (ROOT / '.github/workflows/release-artifacts.yml').read_text(encoding='utf-8')
        self.assertIn('create_if_missing:', text)
        self.assertIn('default: false', text.split('create_if_missing:', 1)[1][:220])
        line = next(line for line in text.splitlines() if 'CREATE_IF_MISSING:' in line)
        self.assertIn('inputs.create_if_missing == true', line,
                      'the manual recovery input must keep working')
        self.assertIn("github.event_name == 'repository_dispatch'", line)


class RepositoryDispatchTriggerTests(unittest.TestCase):
    """A contents-scoped token can resume packaging but must not gain new powers.

    `workflow_dispatch` needs `actions: write`; `repository_dispatch` needs only
    `contents: write`. The resume path must therefore exist on the same jobs, and
    must not become a way around the guards.
    """

    def test_release_artifacts_resumes_on_a_repository_dispatch(self):
        text = (ROOT / '.github/workflows/release-artifacts.yml').read_text(encoding='utf-8')
        self.assertIn('repository_dispatch:', text)
        self.assertIn('- release-artifacts-resume', text)
        self.assertIn("github.event_name == 'repository_dispatch'", text)
        self.assertIn('github.event.client_payload.tag', text)
        # The dispatch starts the same job, so the stable guard still runs.
        self.assertIn('scripts/release_artifacts.py', text)
        # The dry-run job stays dispatch-only: a resume must never be read-only.
        dry_run_job = text.split('\n  release:', 1)[0]
        self.assertNotIn('repository_dispatch', dry_run_job.split('\njobs:', 1)[1])

    def test_artifact_resume_only_fills_missing_assets(self):
        """Resume is `create_if_missing` under a different trigger, nothing more."""
        text = (ROOT / '.github/workflows/release-artifacts.yml').read_text(encoding='utf-8')
        line = next(line for line in text.splitlines() if 'CREATE_IF_MISSING:' in line)
        self.assertIn("github.event_name == 'repository_dispatch'", line)
        self.assertIn('inputs.create_if_missing == true', line)

    def test_stable_deploy_can_be_authorized_by_a_repository_dispatch(self):
        text = (ROOT / '.github/workflows/release-published-dispatch.yml').read_text(encoding='utf-8')
        self.assertIn('repository_dispatch:', text)
        self.assertIn('- stable-deploy-authorized', text)
        job = text.split('dispatch-stable-deploy:', 1)[1]
        self.assertIn("github.event_name == 'repository_dispatch'", job.split('runs-on:', 1)[0])
        self.assertIn("STABLE_DEPLOY_AUTHORIZED: ${{ github.event_name == 'repository_dispatch' || "
                      "inputs.stable_deploy_authorized == true }}", job)
        # It still only requests the deploy: the gate decides, and the request
        # carries the same explicit input the manual path sends.
        self.assertIn('python3 scripts/app_release_gate.py', job)
        self.assertIn("steps.app_release.outputs.deploy == 'true'", job)
        self.assertIn('"stable_deploy_authorized":true', job)

    def test_prerelease_dispatch_path_is_unchanged_and_stable_is_not_routed_through_it(self):
        text = (ROOT / '.github/workflows/release-published-dispatch.yml').read_text(encoding='utf-8')
        prerelease_job = text.split('dispatch-deploy:', 1)[1].split('dispatch-stable-deploy:', 1)[0]
        self.assertIn('github.event.release.prerelease == true', prerelease_job)
        self.assertNotIn('repository_dispatch', prerelease_job,
                         'a repository dispatch must never take the prerelease shortcut')

    def test_smoke_wait_accepts_the_deploy_gate_identity_rule(self):
        # The tag is d9731a2 and Pages deployed d319062, because `main` advanced
        # only with non-application commits. app_release_gate accepts that when
        # the index.html object is identical; the probe has to use the same rule
        # or it can never pass for a legitimately deployed stable release.
        text = (ROOT / '.github/workflows/pages-smoke.yml').read_text(encoding='utf-8')
        wait = text.split('Wait for the Pages deployment of a released commit', 1)[1]
        wait = wait.split('Determine the version that should be served', 1)[0]
        self.assertIn('tag_sha="$(gh api "repos/${GITHUB_REPOSITORY}/commits/${tag}" --jq .sha)"', wait)
        # The wait now reads the tag's application bytes through the four-asset
        # fingerprint rather than a hard-coded index.html URL.
        self.assertIn('contents/${asset}?ref=${ref}', wait)
        self.assertIn('tag_app="$(app_fingerprint \"${tag}\")"', wait)
        self.assertIn('deployments?environment=github-pages&per_page=1', wait)
        self.assertIn('if [ "$newest_app" = "$tag_app" ]', wait,
                      'the fallback must require identical application bytes, not just a newer commit')
        for asset in ('index.html', 'service-worker.js', 'manifest.webmanifest',
                      'assets/pwa-icon.svg'):
            self.assertIn(asset, wait,
                          f'{asset} is a runtime asset the fallback must fingerprint')
        self.assertIn('candidates+=("$newest")', wait)
        self.assertIn('for sha in "${candidates[@]}"', wait)
        # Still fail closed on anything it cannot prove.
        self.assertIn('Timed out waiting for the Pages deployment', wait)
        self.assertIn('Refusing to wait for an invalid release tag', wait)
        # The exact-commit candidate always comes first.
        self.assertIn('candidates=("${tag_sha}")', wait)

    @staticmethod
    def _fingerprint_block() -> str:
        text = (ROOT / '.github/workflows/pages-smoke.yml').read_text(encoding='utf-8')
        start = text.index('runtime_assets=(index.html')
        end = text.index('candidates=("${tag_sha}")')
        return text[start:end]

    def _fingerprints(self, assets_by_ref: dict) -> tuple:
        """Run the workflow's own `app_fingerprint` under a mocked `gh`."""
        rows = '\n'.join(
            "MAP['%s/%s']='%s'" % (ref, asset, sha)
            for ref, per_asset in assets_by_ref.items()
            for asset, sha in per_asset.items()
        )
        block = self._fingerprint_block()
        script = (
            'set -e\n'
            'declare -A MAP\n'
            + rows + '\n'
            'GITHUB_REPOSITORY=owner/repo\n'
            'gh() {\n'
            '  local url="$2"\n'
            '  local rest="${url#*/contents/}"\n'
            '  local asset="${rest%%\\?*}"\n'
            '  local ref="${rest##*ref=}"\n'
            '  printf \'%s\' "${MAP[$ref/$asset]:-}"\n'
            '}\n'
            + block + '\n'
            'printf \'%s\\n\' "$(app_fingerprint v1.0.0)"\n'
            'printf \'%s\\n\' "$(app_fingerprint main)"\n'
        )
        result = subprocess.run(['bash', '-c', script], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        lines = result.stdout.splitlines()
        self.assertEqual(len(lines), 2, result.stdout)
        return lines[0], lines[1]

    def test_the_smoke_fingerprint_rejects_a_deployment_that_only_swapped_the_worker(self):
        """Negative control: identical index.html, different service-worker.js.

        The fallback used to compare index.html alone, so a deployment that kept the released
        HTML and changed the worker a browser actually executes was accepted as the release.
        """
        tag = {'index.html': 'h1', 'service-worker.js': 'w1',
               'manifest.webmanifest': 'm1', 'assets/pwa-icon.svg': 'i1'}
        swapped = dict(tag, **{'service-worker.js': 'w2'})
        tag_fp, same_fp = self._fingerprints({'v1.0.0': tag, 'main': tag})
        self.assertEqual(tag_fp, same_fp, 'identical bytes must still match')
        _, other_fp = self._fingerprints({'v1.0.0': tag, 'main': swapped})
        self.assertNotEqual(tag_fp, other_fp,
                            'a swapped service-worker.js must break the fallback')

    def test_the_smoke_fingerprint_refuses_to_guess_when_an_asset_cannot_be_read(self):
        """A missing asset yields an empty fingerprint, which never equals a complete one."""
        tag = {'index.html': 'h1', 'service-worker.js': 'w1',
               'manifest.webmanifest': 'm1', 'assets/pwa-icon.svg': 'i1'}
        partial = {'index.html': 'h1', 'service-worker.js': 'w1',
                   'manifest.webmanifest': 'm1'}
        tag_fp, partial_fp = self._fingerprints({'v1.0.0': tag, 'main': partial})
        self.assertTrue(tag_fp, 'a complete set must fingerprint to something')
        self.assertEqual(partial_fp, '', 'an unreadable asset must not produce a partial match')
        self.assertNotEqual(tag_fp, partial_fp)

    def test_pages_smoke_can_be_run_by_a_repository_dispatch(self):
        text = (ROOT / '.github/workflows/pages-smoke.yml').read_text(encoding='utf-8')
        self.assertIn('repository_dispatch:', text)
        self.assertIn('- pages-smoke', text)
        self.assertIn('github.event.client_payload.release_tag', text)
        # The tag still has to pass the in-step regex, so a dispatch cannot probe
        # an arbitrary ref, and the version assertion is unchanged.
        self.assertIn('Refusing to wait for an invalid release tag', text)
        self.assertIn('EXPECTED_VERSION: ${{ steps.expected.outputs.expected || steps.deployed.outputs.expected }}', text)
        self.assertIn('python tests/pages_smoke.py', text)

    def test_dispatch_trigger_does_not_weaken_the_stable_sha_guard(self):
        source = (ROOT / 'scripts/release_artifacts.py').read_text(encoding='utf-8')
        # No environment variable introduced by the dispatch may skip the guard.
        self.assertIn('if tag == STABLE_TAG:\n        assert_stable_release(tag)', source)
        gate = (ROOT / 'scripts/app_release_gate.py').read_text(encoding='utf-8')
        self.assertIn('sha_mismatch = not stable_tag_matches_deployment(', gate)
        self.assertNotIn('BYPASS', source)
        self.assertNotIn('BYPASS', gate)


class StableShaConsistencyContractTests(unittest.TestCase):
    """End-to-end wiring: the guards exist in code AND the workflows can satisfy them."""

    def test_release_workflow_gives_the_guard_a_credential_free_origin(self):
        text = (ROOT / '.github/workflows/release-artifacts.yml').read_text(encoding='utf-8')
        # The stable guard calls `git ls-remote origin refs/heads/main`, so the
        # remote must exist and must not carry a credential. The first tag run
        # failed because a checkout DOES define `origin` and the step added it
        # again; the step must therefore be idempotent.
        self.assertIn('git remote remove origin 2>/dev/null || true', text,
                      'the step must tolerate an origin the checkout already created')
        self.assertIn('origin_url="${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}.git"', text)
        self.assertIn('test "$(git remote get-url origin)" = "${origin_url}"', text)
        self.assertIn('persist-credentials: false', text)
        self.assertNotIn('x-access-token', text, 'never register a token-bearing remote URL')
        for anchor in ('- name: Backfill releases or package pushed tag',
                       '- name: Build and validate one existing tag without mutation'):
            self.assertLess(text.index('origin_url='), text.index(anchor),
                            'the origin must be normalised before the release script runs')

    def test_release_script_consults_remote_main_before_building_stable_artifacts(self):
        source = (ROOT / 'scripts/release_artifacts.py').read_text(encoding='utf-8')
        guard = source.index('assert_stable_release(tag)')
        self.assertLess(guard, source.index('artifacts = build(tag, commit, temp)'),
                        'the stable SHA guard must run before any artifact is built')
        self.assertLess(guard, source.index('run(release_create_command(tag))'),
                        'the stable SHA guard must run before a draft release is created')
        self.assertIn('if tag == STABLE_TAG:', source.split('def process', 1)[1],
                      'the guard must be limited to the stable tag')

    def test_deploy_workflow_checks_out_main_so_the_sha_gate_has_a_real_commit(self):
        text = (ROOT / '.github/workflows/deploy.yml').read_text(encoding='utf-8')
        checkout = text.index('- name: Checkout')
        self.assertIn('ref: main', text[checkout:checkout + 250])
        gate_step = text.index('- name: Verify the application release')
        run_block = text[gate_step:gate_step + 900]
        self.assertIn('python3 scripts/app_release_gate.py', run_block)
        self.assertIn('STABLE_DEPLOY_AUTHORIZED:', run_block)
        self.assertIn('GITHUB_SHA: ${{ github.sha }}', run_block,
                      'the gate cross-checks the checked-out commit against the run SHA')


class StableDispatchContractTests(unittest.TestCase):
    def test_stable_dispatch_requires_separate_explicit_confirmation(self):
        text = (ROOT / '.github/workflows/release-published-dispatch.yml').read_text(encoding='utf-8')
        self.assertIn('workflow_dispatch:', text)
        self.assertIn('stable_deploy_authorized:', text)
        self.assertIn("github.event_name == 'workflow_dispatch'", text)
        self.assertIn("github.ref == 'refs/heads/main'", text)
        self.assertIn('inputs.stable_deploy_authorized == true', text)
        self.assertIn('STABLE_DEPLOY_AUTHORIZED:', text)
        self.assertIn('"stable_deploy_authorized":true', text)
        self.assertIn('python3 scripts/app_release_gate.py', text)
        self.assertIn("steps.app_release.outputs.deploy == 'true'", text)
        self.assertNotIn('force_deploy', text)
        deploy_text = (ROOT / '.github/workflows/deploy.yml').read_text(encoding='utf-8')
        self.assertIn('stable_deploy_authorized:', deploy_text)
        self.assertIn('STABLE_DEPLOY_AUTHORIZED:', deploy_text)


if __name__ == '__main__':
    unittest.main()
