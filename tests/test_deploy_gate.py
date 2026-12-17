"""Regression tests for the deploy-hold gate (scripts/deploy_gate.py) and its workflow."""
import importlib.util
import json
import os
import pathlib
import sys
import tempfile
import re
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]


def load_module():
    spec = importlib.util.spec_from_file_location('deploy_gate', ROOT / 'scripts' / 'deploy_gate.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ReadHoldTests(unittest.TestCase):
    def setUp(self):
        self.mod = load_module()
        self.tmp = tempfile.TemporaryDirectory(prefix='hold-test-')
        self.addCleanup(self.tmp.cleanup)
        self.root = pathlib.Path(self.tmp.name)

    def write(self, text):
        (self.root / self.mod.HOLD_FILE).write_text(text, encoding='utf-8')

    def test_missing_marker_means_no_hold(self):
        self.assertEqual(self.mod.read_hold(self.root), (False, None))

    def test_marker_names_the_release_that_must_publish_first(self):
        self.write('# hold Pages until this prerelease is published\nv1.0.0-dev5\n')
        self.assertEqual(self.mod.read_hold(self.root), (True, 'v1.0.0-dev5'))

    def test_unreadable_or_empty_markers_hold_instead_of_deploying(self):
        self.write('')
        self.assertEqual(self.mod.read_hold(self.root), (True, None))
        self.write('   \n# only comments\n')
        self.assertEqual(self.mod.read_hold(self.root), (True, None))
        self.write('not a tag! with spaces')
        self.assertEqual(self.mod.read_hold(self.root), (True, None))

    def test_nonexistent_root_holds_instead_of_deploying(self):
        # A mistyped --root is a caller error, not a lifted hold: treating a
        # missing directory as "no marker" would print deploy=true past an
        # active hold (the only fail-open direction in the gate).
        missing = self.root / 'does-not-exist'
        self.assertEqual(self.mod.read_hold(missing), (True, None))
        deploy, reason = self.mod.decide_deploy(
            has_hold=True, hold_tag=None, status='missing', force=False, repo=None)
        self.assertFalse(deploy)
        self.assertIn('held', reason)


class ReleaseStatusTests(unittest.TestCase):
    def setUp(self):
        self.mod = load_module()

    def status(self, payload, tag):
        result = type('Result', (), {'returncode': 0, 'stdout': json.dumps(payload)})()
        with patch.object(self.mod.subprocess, 'run', return_value=result):
            return self.mod.release_status(tag, 'owner/repo')

    def test_only_a_published_prerelease_opens_a_prerelease_hold(self):
        payloads = [
            ({'draft': True, 'prerelease': True}, 'draft'),
            ({'draft': False, 'prerelease': False}, 'not-prerelease'),
            ({'draft': False, 'prerelease': True}, 'published'),
        ]
        payloads.extend([({}, 'missing'), ({'draft': False, 'prerelease': 1}, 'missing')])
        for payload, expected in payloads:
            self.assertEqual(self.status(payload, 'v1.0.0-dev5'), expected, payload)

    def test_a_published_stable_opens_a_stable_hold(self):
        # Before channel awareness this was 'not-prerelease' -> held forever, so
        # a marker naming the shipped stable release froze every later deploy
        # and had to keep naming a superseded prerelease instead.
        self.assertEqual(self.status({'draft': False, 'prerelease': False}, 'v1.0.0'), 'published')

    def test_a_stable_hold_is_not_opened_by_a_draft_or_a_prerelease(self):
        self.assertEqual(self.status({'draft': True, 'prerelease': False}, 'v1.0.0'), 'draft')
        self.assertEqual(self.status({'draft': False, 'prerelease': True}, 'v1.0.0'), 'prerelease')
        self.assertEqual(self.status({}, 'v1.0.0'), 'missing')
        self.assertEqual(self.status({'draft': False, 'prerelease': 1}, 'v1.0.0'), 'missing')

    def test_a_prerelease_hold_is_not_opened_by_a_stable_release(self):
        # 'release v1.0.0' must not satisfy a hold naming 'v1.0.0-rc11': the
        # numeric prefix is not the release.
        self.assertEqual(self.status({'draft': False, 'prerelease': False}, 'v1.0.0-rc11'), 'not-prerelease')
        self.assertEqual(self.status({'draft': True, 'prerelease': True}, 'v1.0.0-rc11'), 'draft')
        self.assertEqual(self.status({'draft': False, 'prerelease': True}, 'v1.0.0-rc11'), 'published')


class DecideDeployTests(unittest.TestCase):
    def setUp(self):
        self.mod = load_module()

    def test_no_hold_deploys(self):
        deploy, reason = self.mod.decide_deploy(has_hold=False, hold_tag=None, status='missing', force=False)
        self.assertTrue(deploy)
        self.assertIn('no deploy hold marker', reason)

    def test_unpublished_release_holds_the_deployment(self):
        for status in ('missing', 'draft', 'not-prerelease'):
            deploy, reason = self.mod.decide_deploy(has_hold=True, hold_tag='v1.0.0-dev5', status=status, force=False)
            self.assertFalse(deploy, status)
            self.assertIn('v1.0.0-dev5', reason)
            self.assertIn('held', reason)

    def test_a_stable_hold_waits_for_its_own_channel(self):
        deploy, reason = self.mod.decide_deploy(has_hold=True, hold_tag='v1.0.0',
                                                status='prerelease', force=False)
        self.assertFalse(deploy)
        self.assertIn('v1.0.0', reason)
        deploy, reason = self.mod.decide_deploy(has_hold=True, hold_tag='v1.0.0',
                                                status='published', force=False)
        self.assertTrue(deploy)
        self.assertIn('published', reason)

    def test_published_release_opens_the_gate_for_all_later_pushes(self):
        deploy, reason = self.mod.decide_deploy(has_hold=True, hold_tag='v1.0.0-dev5', status='published', force=False)
        self.assertTrue(deploy)
        self.assertIn('published', reason)

    def test_unreadable_marker_holds(self):
        deploy, reason = self.mod.decide_deploy(has_hold=True, hold_tag=None, status='published', force=False)
        self.assertFalse(deploy)
        self.assertIn('unreadable', reason)

    def test_missing_repository_is_reported_as_a_configuration_gap(self):
        # Before rc3 a local run (no --repo, no GITHUB_REPOSITORY) printed
        # "release v1.0.0-rc2 is missing" even though the release was published:
        # the gate had simply not asked GitHub. Holding is right (fail closed);
        # blaming the release is not, because it sends a maintainer to the wrong
        # place. The reason must name the missing input instead.
        deploy, reason = self.mod.decide_deploy(has_hold=True, hold_tag='v1.0.0-dev5',
                                                status='missing', force=False, repo='')
        self.assertFalse(deploy)
        self.assertIn('no repository was supplied', reason)
        self.assertNotIn('is missing;', reason)

    def test_unknown_repository_still_holds_and_says_so(self):
        deploy, reason = self.mod.decide_deploy(has_hold=True, hold_tag='v1.0.0-dev5',
                                                status='missing', force=False, repo='owner/repo')
        self.assertFalse(deploy)
        self.assertIn('is missing; deployment held', reason)

    def test_force_overrides_the_hold_for_maintainer_dispatch(self):
        deploy, reason = self.mod.decide_deploy(has_hold=True, hold_tag='v1.0.0-dev5', status='missing', force=True)
        self.assertTrue(deploy)
        self.assertIn('forced', reason)


class HoldMarkerLifecycleTests(unittest.TestCase):
    def test_hold_names_a_release_the_gate_can_actually_open_on(self):
        # History: while v1.0.0 was an unpublished candidate, the marker named
        # the published prerelease v1.0.0-rc11 so deploy_gate stayed open while
        # app_release_gate held Pages. After v1.0.0 shipped the marker went stale
        # but could not be advanced, because release_status() reported every
        # stable release as 'not-prerelease' — a stable hold was closed forever.
        # The gate is now channel-aware, so the marker can name the release that
        # is actually current, and this test pins the pairing rather than a
        # literal: whatever the marker names must be openable in its own
        # channel, and must still be refused in the other channel.
        path = ROOT / 'DEPLOY_HOLD'
        self.assertTrue(path.exists(), 'DEPLOY_HOLD must protect the release sequence')
        text = path.read_text(encoding='utf-8')
        tags = [line.strip() for line in text.splitlines()
                if line.strip() and not line.strip().startswith('#')]
        self.assertTrue(tags, 'the marker names a release tag')
        hold = tags[0]
        self.assertRegex(hold, r'^v\d+\.\d+\.\d+(?:-(?:dev|beta|rc)\d+)?$',
                         'the marker names a release tag, not a branch or a range')
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        live = re.search(r"APP_VERSION = '([^']+)'", html)
        self.assertIsNotNone(live, 'the shipped file declares its version')
        version = live.group(1)
        # Derived, never typed: the page must carry the identity the sources declare,
        # so a forgotten `scripts/build_app.py` run fails here instead of a literal
        # needing an edit at release time (tests/helpers/release_version.cjs).
        declared = re.search(r"^export const APP_VERSION = '([^']+)';$",
                             (ROOT / 'src' / 'app' / 'core' / 'constants.js').read_text(encoding='utf-8'),
                             re.MULTILINE)
        self.assertIsNotNone(declared, 'src/app/core/constants.js declares APP_VERSION')
        self.assertEqual(declared.group(1), version,
                         'the shipped page must carry the identity the sources declare')
        if '-' in version:
            # A prerelease identity is never tagged, released or deployed (DP-30), so
            # a marker naming it could never be satisfied: Pages would stay held until
            # someone edited DEPLOY_HOLD under pressure. The marker stays pinned to the
            # last published stable release while a dev build is what the tree carries.
            self.assertRegex(hold, r'^v\d+\.\d+\.\d+$',
                             'while the build is a prerelease the marker must name a stable release')
            self.assertNotEqual(hold, version,
                                'a prerelease build must not be the release the deploy gate waits for')
        else:
            self.assertEqual(hold, version,
                             'once the stable release is published the marker names it')
        # The hold must be openable exactly in the channel its tag names, and
        # must not be openable in the other one.
        mod = load_module()
        deploy, reason = mod.decide_deploy(has_hold=True, hold_tag=hold,
                                           status='published', force=False, repo='owner/repo')
        self.assertTrue(deploy, f'a published release opens its own hold: {reason}')
        other = 'prerelease' if '-' not in hold else 'not-prerelease'
        deploy, reason = mod.decide_deploy(has_hold=True, hold_tag=hold,
                                           status=other, force=False, repo='owner/repo')
        self.assertFalse(deploy, f'a release published only in the other channel must hold: {reason}')


class ReleasePublishedDispatchWorkflowContractTests(unittest.TestCase):
    def test_published_prerelease_dispatches_gated_main_workflow_with_minimal_permissions(self):
        path = ROOT / '.github' / 'workflows' / 'release-published-dispatch.yml'
        text = path.read_text(encoding='utf-8')
        self.assertIn('release:', text)
        self.assertIn('types: [published]', text)
        self.assertIn('if: github.event.release.prerelease == true', text)
        self.assertIn('actions: write', text)
        self.assertIn('contents: read', text)
        self.assertIn('/actions/workflows/deploy.yml/dispatches', text)
        self.assertIn("--data '{\"ref\":\"main\"}'", text)
        self.assertNotIn('pages: write', text)
        self.assertNotIn('environment:', text)


class DeployWorkflowContractTests(unittest.TestCase):
    def test_deploy_job_runs_tests_but_gates_every_publish_step(self):
        text = (ROOT / '.github' / 'workflows' / 'deploy.yml').read_text(encoding='utf-8')
        self.assertIn('scripts/deploy_gate.py', text)
        self.assertIn('id: gate', text)
        checkout = text.index('- name: Checkout')
        self.assertIn('ref: main', text[checkout:checkout + 180],
                      'release-triggered dispatches must deploy main, not an older tag ref')
        self.assertIn("if: steps.gate.outputs.deploy == 'true'", text)
        for step in ('Stage the Pages site for the release channels', 'Configure Pages',
                     'Upload Pages artifact', 'Deploy'):
            marker = f'- name: {step}'
            index = text.index(marker)
            self.assertIn("if: steps.gate.outputs.deploy == 'true'", text[index:index + 400],
                          f'the "{step}" step must be gated')
            # The preview channel may publish only under the same hold gate, never beside it.
            self.assertIn("steps.app_release.outputs.preview == 'true'", text[index:index + 400],
                          f'the "{step}" step must also honour the preview authorisation')
        self.assertIn('force_deploy', text)
        self.assertNotIn('types: [published]', text,
                         'release tags must dispatch the deploy workflow on main through a separate workflow')
        self.assertIn("github.event_name == 'workflow_dispatch'", text)
        self.assertIn('DEPLOY_HOLD', text)
        self.assertIn('scripts/deploy_gate.py', text)
        # Tests run before the gate can skip publishing, so a held merge still verifies content.
        self.assertLess(text.index('Run Python unit tests'), text.index('Stage the Pages site for the release channels'))

    def test_pages_artifact_contains_the_complete_pwa_support_set(self):
        text = (ROOT / '.github' / 'workflows' / 'deploy.yml').read_text(encoding='utf-8')
        stage = text.split('- name: Stage the Pages site for the release channels', 1)[1].split('- name: Configure Pages', 1)[0]
        # The file list itself moved into scripts/stage_pages_site.py (it needs byte-level verification
        # against the stable tag), so the workflow contract is: the tested script runs in both modes,
        # and the step still counts the staged files independently.
        self.assertIn('scripts/stage_pages_site.py --site _site --mode app', stage)
        self.assertIn('--mode preview', stage)
        # The preview branch no longer asserts a total of 8. That number was this build's file set
        # multiplied by two — the same category of mistake as a checklist numerator copied from a
        # declaration — and the published stable it has to re-stage is `v1.0.0`, tagged 2026-11-30
        # without manifest.webmanifest, service-worker.js or assets/pwa-icon.svg (verified with
        # `git cat-file -e v1.0.0:service-worker.js`: absent). The root's count is therefore a property
        # of that release, not of this build. What stays asserted independently of the script is the
        # part that IS a property of this build: four files under /preview/, and a non-empty root.
        self.assertIn('-ne 4', stage, 'the single-build site must still stage exactly four files')
        self.assertIn('find _site/preview -type f', stage,
                      'a preview publish must stage exactly this build\'s runtime files under /preview/')
        self.assertIn('find _site -maxdepth 1 -type f', stage,
                      'the root must hold the published stable application, whatever else that release shipped')
        self.assertIn('find _site -type f', stage, 'staging fails if a runtime file is missing or added silently')
        listing = (ROOT / 'scripts' / 'stage_pages_site.py').read_text(encoding='utf-8')
        for required in ('index.html', 'manifest.webmanifest', 'service-worker.js', 'assets/pwa-icon.svg'):
            self.assertIn(required, listing, f'the Pages artifact includes {required}')

    def test_the_release_channel_check_can_ask_github_what_is_published(self):
        # `--against-github` is the half that catches a constant claiming a stable that was never
        # published. It is a `gh api` query, so the step needs the runtime token exported: without it
        # the query returns nothing and the step reports "no published stable release", which sends
        # the reader to the release process instead of to the workflow.
        text = (ROOT / '.github' / 'workflows' / 'ci.yml').read_text(encoding='utf-8')
        step = text.split('- name: Verify the declared release channels', 1)[1].split('- name: ', 1)[0]
        self.assertIn('GH_TOKEN: ${{ github.token }}', step)
        self.assertIn('GITHUB_REPOSITORY: ${{ github.repository }}', step)
        self.assertIn('scripts/validate_release_channels.py --against-github', step)

    def test_static_checks_cover_the_release_and_gate_scripts(self):
        text = (ROOT / '.github' / 'workflows' / 'ci.yml').read_text(encoding='utf-8')
        self.assertIn('scripts/release_artifacts.py', text)
        self.assertIn('scripts/deploy_gate.py', text)
        self.assertIn('DEPLOY_HOLD', text)
        self.assertIn('.github/workflows/release-artifacts.yml', text)
        self.assertIn('.github/workflows/release-published-dispatch.yml', text)
        # The requirement is that *both* triggers cover the dispatcher, not that the
        # path is typed twice: Round 9 replaced the duplicated `push:` list with an
        # alias of the `pull_request` list (`paths: *ci-paths`), so the path is now
        # written once and both triggers share it. Asserting a count of two would
        # force the duplication back — the drift this alias removes.
        count = text.count('.github/workflows/release-published-dispatch.yml')
        shared = 'paths: *ci-paths' in text
        # Both supported representations must pass: one shared aliased filter
        # (path written once), or equivalent explicit lists under both triggers
        # (path written twice). The exact-once assertion used to run first and
        # rejected the explicit-lists alternative before this condition could
        # accept it (CodeRabbit, PR #86).
        if shared:
            self.assertEqual(count, 1,
                             'with the shared alias the dispatcher path must be listed exactly once')
        else:
            self.assertEqual(count, 2,
                             'without the alias both pull_request and push filters must list the dispatcher path')




class ReleaseStatusFailureModesTests(unittest.TestCase):
    """RC2 remediation (RT-05/RT-06): every `gh` failure mode must resolve to
    'missing', and the call itself must be bounded by an internal timeout."""

    def setUp(self):
        self.mod = load_module()

    @staticmethod
    def result(returncode=0, stdout='{}'):
        return type('Result', (), {'returncode': returncode, 'stdout': stdout})()

    def test_nonzero_exit_counts_as_missing(self):
        with patch.object(self.mod.subprocess, 'run', return_value=self.result(returncode=1, stdout='{}')):
            self.assertEqual(self.mod.release_status('v1.0.0-rc2', 'owner/repo'), 'missing')

    def test_unparseable_output_counts_as_missing(self):
        with patch.object(self.mod.subprocess, 'run', return_value=self.result(stdout='<html>rate limited</html>')):
            self.assertEqual(self.mod.release_status('v1.0.0-rc2', 'owner/repo'), 'missing')

    def test_gh_is_called_with_a_bounded_internal_timeout(self):
        with patch.object(self.mod.subprocess, 'run', return_value=self.result(stdout=json.dumps(
                {'draft': False, 'prerelease': True}))) as run:
            self.assertEqual(self.mod.release_status('v1.0.0-rc2', 'owner/repo'), 'published')
            _, kwargs = run.call_args
            self.assertIn('timeout', kwargs, 'the gh lookup must carry an internal timeout')
            self.assertEqual(kwargs['timeout'], self.mod.RELEASE_STATUS_TIMEOUT_SEC,
                             "the call uses the gate's own bounded timeout")
            self.assertGreaterEqual(self.mod.RELEASE_STATUS_TIMEOUT_SEC, 5)
            self.assertLessEqual(self.mod.RELEASE_STATUS_TIMEOUT_SEC, 60)

    def test_timeout_expired_counts_as_missing(self):
        expired = self.mod.subprocess.TimeoutExpired(cmd='gh', timeout=self.mod.RELEASE_STATUS_TIMEOUT_SEC)
        with patch.object(self.mod.subprocess, 'run', side_effect=expired):
            self.assertEqual(self.mod.release_status('v1.0.0-rc2', 'owner/repo'), 'missing',
                             'a hung gh fails closed: the deploy stays held')

    def test_unlaunchable_gh_counts_as_missing(self):
        with patch.object(self.mod.subprocess, 'run', side_effect=OSError('gh missing')):
            self.assertEqual(self.mod.release_status('v1.0.0-rc2', 'owner/repo'), 'missing')


class ReadHoldFailureModeTests(unittest.TestCase):
    def test_unreadable_marker_file_holds(self):
        mod = load_module()
        with tempfile.TemporaryDirectory(prefix='hold-unreadable-') as tmp:
            root = pathlib.Path(tmp)
            (root / mod.HOLD_FILE).write_text('v1.0.0-rc2\n', encoding='utf-8')
            with patch.object(pathlib.Path, 'read_text', side_effect=OSError('permission denied')):
                self.assertEqual(mod.read_hold(root), (True, None),
                                 'an unreadable marker must hold, never deploy')


class GateMainOutputTests(unittest.TestCase):
    """The wiring itself: what `main()` writes to GITHUB_OUTPUT decides whether
    the publish steps run, so each decision shape must be observable here."""

    def run_main(self, prepare=None, argv_extra=()):
        mod = load_module()
        with tempfile.TemporaryDirectory(prefix='gate-main-') as tmp:
            root = pathlib.Path(tmp)
            if prepare:
                prepare(mod, root)
            out = root / 'gh-output.txt'
            env = {k: v for k, v in os.environ.items()
                   if k not in ('FORCE_DEPLOY', 'GITHUB_REPOSITORY')}
            env['GITHUB_OUTPUT'] = str(out)
            argv = ['deploy_gate.py', '--root', str(root), *argv_extra]
            with open(os.devnull, 'w', encoding='utf-8') as devnull, \
                    patch.dict(os.environ, env, clear=True), \
                    patch.object(sys, 'argv', argv), \
                    patch.object(sys, 'stdout', new=devnull):
                mod.main()
            return out.read_text(encoding='utf-8')

    def test_missing_marker_deploys_with_an_explicit_reason(self):
        output = self.run_main()
        self.assertIn('deploy=true', output)
        self.assertIn('reason=no deploy hold marker', output)

    def test_unreadable_marker_holds_through_the_output_file(self):
        def prepare(mod, root):
            (root / mod.HOLD_FILE).write_text('', encoding='utf-8')
        output = self.run_main(prepare=prepare)
        self.assertIn('deploy=false', output,
                      'the output file must carry the held decision, not a hard-coded true')
        self.assertIn('unreadable', output)

    def test_force_is_off_by_default_for_the_cli(self):
        def prepare(mod, root):
            (root / mod.HOLD_FILE).write_text('v1.0.0-rc2\n', encoding='utf-8')
        output = self.run_main(prepare=prepare)
        self.assertIn('deploy=false', output)
        self.assertIn('held', output)
        self.assertNotIn('forced', output)


class WorkflowTimeoutAndHoldPathsContractTests(unittest.TestCase):
    """RC2 remediation (RT-05): the workflow properties the earlier suite did
    not pin — the deploy job's own timeout, the gate step's token, and the
    DEPLOY_HOLD entries inside every paths filter (not just somewhere)."""

    @staticmethod
    def paths_blocks(text):
        """Every `paths:` filter, including an aliased one.

        A block written as `paths: *ci-paths` is a filter like any other: it just
        takes its entries from the anchor. It used to be skipped entirely, because
        the scan only understood the inline `- "…"` form, so aliasing a list made
        this test stop checking the most important filter in the file.
        """
        blocks = []
        lines = text.splitlines()
        index = 0
        while index < len(lines):
            stripped = lines[index].strip()
            alias = re.match(r'paths:\s*\*([\w-]+)\s*$', stripped)
            if alias:
                name = alias.group(1)
                start = next((i for i, line in enumerate(lines)
                              if line.strip().startswith(f'paths: &{name}')), None)
                if start is not None:
                    block = []
                    for line in lines[start + 1:]:
                        if line.strip() == '' or line.strip().startswith('#'):
                            continue
                        if line.startswith('      - '):
                            block.append(line)
                        else:
                            break
                    blocks.append('\n'.join(block))
                index += 1
                continue
            if stripped.endswith('paths:'):
                index += 1
                block = []
                while index < len(lines) and (
                        lines[index].startswith('      - ')
                        or not lines[index].strip()
                        or lines[index].strip().startswith('#')):
                    block.append(lines[index])
                    index += 1
                blocks.append('\n'.join(block))
            else:
                index += 1
        return blocks

    def test_deploy_job_declares_its_own_timeout(self):
        text = (ROOT / '.github' / 'workflows' / 'deploy.yml').read_text(encoding='utf-8')
        head = text[:text.index('steps:')]
        self.assertRegex(head, r'timeout-minutes:\s*\d+',
                         'the deploy job must bound itself, including a hung gate step')

    def test_every_paths_filter_mentions_the_hold_marker(self):
        for workflow in ('deploy.yml', 'ci.yml'):
            text = (ROOT / '.github' / 'workflows' / workflow).read_text(encoding='utf-8')
            blocks = self.paths_blocks(text)
            self.assertGreaterEqual(len(blocks), 1, workflow)
            for number, block in enumerate(blocks, start=1):
                self.assertIn('- "DEPLOY_HOLD"', block,
                              f'{workflow} paths block #{number} must trigger on hold-marker changes')

    def test_gate_step_keeps_its_gh_token(self):
        text = (ROOT / '.github' / 'workflows' / 'deploy.yml').read_text(encoding='utf-8')
        start = text.index('- name: Evaluate deploy hold')
        step = text[start:start + 400]
        self.assertIn('GH_TOKEN', step,
                      'the release lookup must run authenticated or it degrades to constant failures')

    @staticmethod
    def run_steps(text: str) -> list[dict]:
        """Each `- run:` step in a workflow: its name, its shell body, and its whole block.

        The body is what matters. Comments and `env:` lines mention `gh` all the time; the step that
        invokes it — directly or through a script that does — is the one that needs a credential.
        """
        steps = []
        starts = [match.start() for match in re.finditer(r"^      - (?:name|uses|run):", text, re.M)]
        for index, start in enumerate(starts):
            block = text[start:starts[index + 1]] if index + 1 < len(starts) else text[start:]
            name = re.search(r"^      - name:\s*(.+)$", block, re.M)
            # Two spellings of a step body exist in this repository, and a parser that only reads the
            # block form misses every single-line one — which is how the two gate steps in deploy.yml
            # (`run: python3 scripts/deploy_gate.py`) sat outside the guard that is supposed to catch
            # exactly that class of omission.
            block_run = re.search(r"^        run:\s*[|>]?-?\s*$", block, re.M)
            if block_run:
                body_lines = []
                for line in block[block_run.end():].splitlines():
                    if re.match(r"^        \S", line):
                        break
                    body_lines.append(line)
                body = "\n".join(body_lines)
            else:
                inline = re.search(r"^        run:\s*(\S.*)$", block, re.M)
                if not inline:
                    continue
                body = inline.group(1)
            steps.append({"name": (name.group(1).strip().strip('"\'') if name else "?"),
                          "body": body, "block": block})
        return steps

    @staticmethod
    def gh_calling_scripts() -> set[str]:
        """Scripts that shell out to the GitHub CLI, found by reading them rather than by a list.

        A hard-coded list would go stale the moment a new script starts calling `gh api` — which is
        exactly how `stage_pages_site.py` reached a `gh`-calling step with no token: the workflows name
        the script, and nothing connected the script's needs to the step's environment.
        """
        names = set()
        for script in (ROOT / "scripts").glob("*.py"):
            text = script.read_text(encoding="utf-8")
            if re.search(r"['\"]gh['\"]\s*,\s*['\"]api|\bgh\s+api", text):
                names.add(script.name)
        return names

    def test_every_step_that_reaches_github_maps_a_token(self) -> None:
        """Every workflow step that runs `gh`, directly or through one of these scripts, must map
        GH_TOKEN. This is the general form of `test_gate_step_keeps_its_gh_token`, which covered one
        step while two others were unauthenticated and invisible: the Pages staging step sits behind
        DEPLOY_HOLD so it never runs in CI, and the served-version lookup is `skipped` on every
        pull_request run (measured on hosted run 49983299562, steps 3, 4, 5 and 7 all skipped).

        Premise measured on this box: with GH_TOKEN, GITHUB_TOKEN and the gh configuration all removed,
        `gh api user` answers "please run: gh auth login". Actions does not place the token in a step
        environment by itself, which is why these workflows map it by hand everywhere else.
        """
        scripts = self.gh_calling_scripts()
        self.assertGreaterEqual(len(scripts), 4,
                                f"the script scan should find the gh callers; found {sorted(scripts)}")
        checked = 0
        for workflow in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
            text = workflow.read_text(encoding="utf-8")
            for step in self.run_steps(text):
                direct = re.search(r"(?m)^\s*[^#\n]*\bgh\s+\w", step["body"])
                via_script = next((name for name in sorted(scripts) if name in step["body"]), None)
                if not direct and not via_script:
                    continue
                checked += 1
                self.assertIn("GH_TOKEN", step["block"],
                              f"{workflow.name}: step {step['name']!r} reaches GitHub"
                              + (f" through {via_script}" if via_script and not direct else "")
                              + " without mapping GH_TOKEN")
        self.assertGreaterEqual(checked, 8,
                                "this guard must keep finding the steps that reach GitHub; a parser "
                                f"or scan that returns too few silently deletes the rule (found {checked})")

    def test_all_workflows_pin_immutable_node24_action_shas_and_three_browser_matrix(self):
        workflow_dir = ROOT / '.github' / 'workflows'
        uses_re = re.compile(r'^\s*(?:-\s*)?uses:\s*(\S+)(.*)$')
        sha_re = re.compile(r'^[a-z0-9-]+/[a-z0-9-]+@[0-9a-f]{40}$')
        found = 0
        for wf in sorted(workflow_dir.glob('*.yml')):
            for lineno, line in enumerate(wf.read_text(encoding='utf-8').splitlines(), start=1):
                match = uses_re.match(line)
                if not match:
                    continue
                found += 1
                ref, comment = match.group(1), match.group(2)
                self.assertRegex(ref, sha_re, f'{wf.name}:{lineno} must pin a 40-char commit SHA: {line}')
                self.assertNotIn('v4', comment, f'{wf.name}:{lineno} must not use deprecated Node 20 v4 actions')
        self.assertGreaterEqual(found, 19)
        ci_text = (workflow_dir / 'ci.yml').read_text(encoding='utf-8')
        self.assertIn('browser: [chromium, firefox, webkit]', ci_text)
        self.assertIn('--trace-deprecation', ci_text)


if __name__ == '__main__':
    unittest.main()
