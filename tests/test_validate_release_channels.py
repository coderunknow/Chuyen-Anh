"""Negative controls for scripts/validate_release_channels.py.

The verifier exists because the app *declares* release versions instead of asking a server. A check
that cannot fail is worse than none: it converts a forgotten bump into a green tick. Each case below
mutates one declared value and asserts the exact finding comes back.
"""
from __future__ import annotations

import contextlib
import io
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

SPEC = importlib.util.spec_from_file_location('validate_release_channels', ROOT / 'scripts' / 'validate_release_channels.py')
vrc = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(vrc)

CONSTANTS = """export const APP_VERSION = 'v1.1.0-beta1';
export const LATEST_STABLE_VERSION = 'v1.0.0';
export const LATEST_PREVIEW_VERSION = 'v1.1.0-beta1';
export const PREVIEW_DIRECTORY = 'preview/';
"""


class OfflineTests(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.constants = self.tmp / 'constants.js'
        self.page = self.tmp / 'index.html'
        self.worker = self.tmp / 'service-worker.js'
        self.constants.write_text(CONSTANTS, encoding='utf-8')
        self.page.write_text(CONSTANTS, encoding='utf-8')
        # The worker mirrors what ships: the version it caches and the channel segment that keeps a
        # preview build from deleting the stable channel's offline cache (DP-36).
        self.worker.write_text("const APP_VERSION = 'v1.1.0-beta1';\n"
                               "const CHANNELS = { root: 'root-', preview: 'preview-' };\n", encoding='utf-8')
        patcher = mock.patch.multiple(vrc, CONSTANTS=self.constants, PAGE=self.page, WORKER=self.worker)
        patcher.start()
        self.addCleanup(patcher.stop)

    def findings(self):
        return vrc.offline_checks()

    def test_the_shipped_sources_pass(self):
        self.assertEqual(self.findings(), [])

    def test_a_preview_that_is_not_this_build_is_a_finding(self):
        self.constants.write_text(CONSTANTS.replace("LATEST_PREVIEW_VERSION = 'v1.1.0-beta1'",
                                                   "LATEST_PREVIEW_VERSION = 'v1.2.0-beta9'"), encoding='utf-8')
        self.assertTrue(any('LATEST_PREVIEW_VERSION' in f and 'must equal APP_VERSION' in f for f in self.findings()))

    def test_a_stable_constant_with_a_prerelease_suffix_is_a_finding(self):
        self.constants.write_text(CONSTANTS.replace("LATEST_STABLE_VERSION = 'v1.0.0'",
                                                   "LATEST_STABLE_VERSION = 'v1.0.0-rc1'"), encoding='utf-8')
        self.assertTrue(any('must be a stable tag' in f for f in self.findings()))

    def test_a_prerelease_claiming_to_be_stable_is_a_finding(self):
        self.constants.write_text(CONSTANTS.replace("LATEST_STABLE_VERSION = 'v1.0.0'",
                                                   "LATEST_STABLE_VERSION = 'v1.1.0-beta1'"), encoding='utf-8')
        self.assertTrue(any('must not claim to be stable' in f for f in self.findings()))

    def test_a_promoted_stable_pair_is_not_a_finding(self):
        # APP_VERSION == LATEST_STABLE_VERSION is the state a stable promotion is FOR: the app is
        # built at the stable tag and the declaration names that same newest published stable. The
        # equality check exists to stop a PRERELEASE claiming to be stable, so it has to be gated on
        # the prerelease form — otherwise this blocking check fails the release it validates.
        promoted = (CONSTANTS
                    .replace("APP_VERSION = 'v1.1.0-beta1'", "APP_VERSION = 'v1.0.0'")
                    .replace("LATEST_PREVIEW_VERSION = 'v1.1.0-beta1'",
                             "LATEST_PREVIEW_VERSION = 'v1.0.0'"))
        self.constants.write_text(promoted, encoding='utf-8')
        self.page.write_text(promoted, encoding='utf-8')
        self.worker.write_text("const APP_VERSION = 'v1.0.0';\n"
                               "const CHANNELS = { root: 'root-', preview: 'preview-' };\n", encoding='utf-8')
        findings = self.findings()
        self.assertFalse(any('must not claim to be stable' in f for f in findings), findings)
        self.assertEqual(findings, [], findings)

    def test_an_absolute_preview_directory_is_a_finding(self):
        self.constants.write_text(CONSTANTS.replace("PREVIEW_DIRECTORY = 'preview/'",
                                                   "PREVIEW_DIRECTORY = '/preview/'"), encoding='utf-8')
        self.assertTrue(any('PREVIEW_DIRECTORY' in f for f in self.findings()))

    def test_a_missing_or_duplicated_declaration_is_a_finding(self):
        self.constants.write_text(CONSTANTS.replace("export const PREVIEW_DIRECTORY = 'preview/';\n", ''), encoding='utf-8')
        self.assertTrue(any('PREVIEW_DIRECTORY must be declared exactly once' in f for f in self.findings()))
        self.constants.write_text(CONSTANTS + "export const PREVIEW_DIRECTORY = 'beta/';\n", encoding='utf-8')
        self.assertTrue(any('PREVIEW_DIRECTORY must be declared exactly once' in f for f in self.findings()))

    def test_a_page_that_was_not_rebuilt_is_a_finding(self):
        self.page.write_text(CONSTANTS.replace("APP_VERSION = 'v1.1.0-beta1'", "APP_VERSION = 'v1.0.0'"), encoding='utf-8')
        self.assertTrue(any('index.html does not declare APP_VERSION' in f for f in self.findings()))

    def test_a_service_worker_left_behind_is_a_finding(self):
        self.worker.write_text("const APP_VERSION = 'v1.1.0-dev1';\n", encoding='utf-8')
        findings = self.findings()
        self.assertTrue(any('offline cache would keep serving the previous build' in f for f in findings), findings)

    def test_a_duplicated_worker_declaration_is_a_finding(self):
        self.worker.write_text("const APP_VERSION = 'v1.1.0-beta1';\nconst APP_VERSION = 'v1.0.0';\n", encoding='utf-8')
        self.assertTrue(any('offline cache would keep serving' in f for f in self.findings()))


    def test_a_worker_that_does_not_know_the_preview_directory_is_a_finding(self):
        # Without this, a build served from /preview/ would treat itself as the site root and
        # delete the stable channel's offline caches on activation.
        self.worker.write_text("const APP_VERSION = 'v1.1.0-beta1';\n"
                               "const CHANNELS = { root: 'root-' };\n", encoding="utf-8")
        self.assertTrue(any('does not name the preview directory' in finding for finding in self.findings()),
                        self.findings())

    def test_a_worker_that_names_the_preview_directory_is_clean(self):
        # The token may be embedded in a longer value, as it is today.
        self.worker.write_text("const APP_VERSION = 'v1.1.0-beta1';\n"
                               "const CHANNELS = { root: 'root-', preview: 'preview-' };\n",
                               encoding="utf-8")
        self.assertFalse(any('preview directory' in finding for finding in self.findings()),
                        self.findings())


class GithubTests(unittest.TestCase):
    RELEASES = [
        {'tag_name': 'v1.1.0-beta1', 'draft': False, 'prerelease': True, 'published_at': '2026-12-20T00:00:00Z'},
        {'tag_name': 'v1.0.1', 'draft': False, 'prerelease': False, 'published_at': '2026-11-01T00:00:00Z'},
        {'tag_name': 'v1.0.0', 'draft': False, 'prerelease': False, 'published_at': '2026-11-30T00:00:00Z'},
        {'tag_name': 'v0.9.9', 'draft': True, 'prerelease': False, 'published_at': '2027-01-01T00:00:00Z'},
        {'tag_name': 'v1.0.2-rc1', 'draft': False, 'prerelease': False, 'published_at': '2027-02-01T00:00:00Z'},
    ]

    def test_newest_stable_is_chosen_by_published_at_not_by_name(self):
        # v1.0.1 published before v1.0.0: the date decides, drafts and non-stable forms are ignored.
        with mock.patch.object(vrc, 'gh_json', return_value=(self.RELEASES, None)):
            rows, reason = vrc.published_stables('o/r')
            self.assertIsNone(reason)
            self.assertEqual([tag for tag, _ in rows], ['v1.0.0', 'v1.0.1'])

    def test_a_mismatch_with_the_published_stable_is_a_finding(self):
        with mock.patch.object(vrc, 'gh_json', return_value=(self.RELEASES, None)):
            findings = vrc.github_checks('v0.9.0', 'o/r')
        self.assertTrue(any('newest published stable release is' in f for f in findings), findings)

    def test_the_matching_declaration_passes(self):
        with mock.patch.object(vrc, 'gh_json', return_value=(self.RELEASES, None)):
            self.assertEqual(vrc.github_checks('v1.0.0', 'o/r'), [])

    def test_no_queryable_releases_fails_closed(self):
        for payload in (None, [], 'not json', [{'tag_name': 'v1.0.0'}]):
            with mock.patch.object(vrc, 'gh_json', return_value=(payload, None)):
                self.assertTrue(vrc.github_checks('v1.0.0', 'o/r'), payload)

    def test_a_query_failure_is_not_reported_as_a_missing_release(self):
        # "GitHub answered and there is no stable" and "GitHub could not be asked" need different
        # fixes, and the annotation is the only thing a reader gets. Collapsing them sends the next
        # person to the release process when the problem is credentials.
        with mock.patch.object(vrc, 'gh_json', return_value=(None, 'gh api exited 1: Bad credentials')):
            findings = vrc.github_checks('v1.0.0', 'o/r')
        self.assertEqual(len(findings), 1, findings)
        self.assertIn('could not be read from GitHub', findings[0])
        self.assertIn('Bad credentials', findings[0])
        self.assertNotIn('no published stable release exists', findings[0])
        with mock.patch.object(vrc, 'gh_json', return_value=([], None)):
            findings = vrc.github_checks('v1.0.0', 'o/r')
        self.assertIn('no published stable release exists', findings[0])

    def test_a_paginated_release_list_is_read_across_every_page(self):
        """`--paginate` fetches page by page, so stdout is several JSON values concatenated.

        `json.loads` reads the first and reports "Extra data" on the second — on exactly the
        repositories large enough to paginate — and this script would then report an unreadable
        query instead of the releases. The newest stable here is deliberately on the second page,
        so the single-value parse this replaces cannot pass.
        """
        page1 = json.dumps([{'tag_name': 'v1.0.0', 'draft': False, 'prerelease': False,
                             'published_at': '2026-11-30T00:00:00Z'}])
        page2 = json.dumps([{'tag_name': 'v1.1.0', 'draft': False, 'prerelease': False,
                             'published_at': '2026-12-12T00:00:00Z'}])
        streamed = page1 + '\n' + page2
        completed = subprocess.CompletedProcess(['gh', 'api'], 0, streamed, '')
        with mock.patch.object(vrc.subprocess, 'run', return_value=completed):
            rows, reason = vrc.published_stables('o/r')
        self.assertIsNone(reason, reason)
        self.assertEqual([tag for tag, _ in rows], ['v1.1.0', 'v1.0.0'])
        # The premise, asserted rather than described.
        self.assertRaises(json.JSONDecodeError, json.loads, streamed)

    def test_a_paginated_response_that_is_not_a_list_fails_closed(self):
        """Pages of mixed shape mean the response is not the release list; refuse, do not merge."""
        streamed = json.dumps([{'tag_name': 'v1.0.0'}]) + '\n' + json.dumps({'tag_name': 'v1.1.0'})
        with self.assertRaises(ValueError) as caught:
            vrc.json_stream(streamed)
        self.assertIn('not all lists', str(caught.exception))
        # `gh_json` turns that into a reason an annotation can carry, never into a payload.
        completed = subprocess.CompletedProcess(['gh', 'api'], 0, streamed, '')
        with mock.patch.object(vrc.subprocess, 'run', return_value=completed):
            payload, reason = vrc.gh_json(['--paginate', 'repos/o/r/releases'])
        self.assertIsNone(payload)
        self.assertIn('not all lists', reason)
        with mock.patch.object(vrc, 'gh_json', return_value=(None, reason)):
            findings = vrc.github_checks('v1.0.0', 'o/r')
        self.assertTrue(any('could not be read from GitHub' in f for f in findings), findings)
        self.assertFalse(any('no published stable release exists' in f for f in findings), findings)

    def test_findings_reach_the_check_run_annotations(self):
        # Actions logs are unreachable from this workspace; the annotation stream is the only remote
        # diagnosis channel, so a finding that only prints to stdout is a finding nobody reads.
        buffer = io.StringIO()
        with mock.patch.object(vrc, 'offline_checks', return_value=['the declared stable is wrong']), \
                contextlib.redirect_stderr(buffer):
            code = vrc.main(['--check'])
        self.assertEqual(code, 1)
        self.assertIn('::error::the declared stable is wrong', buffer.getvalue())

    def test_an_unreadable_timestamp_fails_closed(self):
        rows = [{'tag_name': 'v1.0.0', 'draft': False, 'prerelease': False, 'published_at': 'yesterday'}]
        with mock.patch.object(vrc, 'gh_json', return_value=(rows, None)):
            self.assertTrue(vrc.github_checks('v1.0.0', 'o/r'))

    def test_a_missing_repository_identity_fails_closed(self):
        for repo in ('', 'nope', 'a/b/c'):
            with self.subTest(repo=repo):
                self.assertTrue(vrc.github_checks('v1.0.0', repo))


class RealRepositoryTests(unittest.TestCase):
    def test_the_shipped_tree_passes_offline_checks(self):
        with mock.patch.multiple(vrc, CONSTANTS=ROOT / 'src' / 'app' / 'core' / 'constants.js',
                                 PAGE=ROOT / 'index.html', WORKER=ROOT / 'service-worker.js'):
            self.assertEqual(vrc.offline_checks(), [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
