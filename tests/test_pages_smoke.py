"""Contract tests for tests/pages_smoke.py.

The Pages probe is the only check that reads what GitHub Pages actually serves,
so its own rules are pinned here with a local HTTP server: a page that declares
the held version and carries the rc5 controls passes, and the rc4-shaped page
fails for the reasons rc5 exists.
"""

from __future__ import annotations

import http.server
import importlib.util
import io
import os
import pathlib
import sys
import threading
import unittest
import urllib.error
import urllib.request
from contextlib import redirect_stdout

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROBE = ROOT / "tests" / "pages_smoke.py"
HOLD = ROOT / "DEPLOY_HOLD"


def load_probe():
    spec = importlib.util.spec_from_file_location("pages_smoke_under_test", PROBE)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def held_version() -> str:
    import re

    match = re.search(r"v\d+\.\d+\.\d+(?:-[a-z]+\d+)?", HOLD.read_text(encoding="utf-8"))
    assert match, "DEPLOY_HOLD must name a tag"
    return match.group(0)


def modern_page(version: str) -> str:
    return (
        "<!doctype html><html><head><meta charset=\"utf-8\"><link rel=\"manifest\" href=\"./manifest.webmanifest\"></head><body>"
        '<script id="vocabulary-data" type="application/json">[]</script>'
        '<script id="phrase-data" type="application/json">[]</script>'
        '<script id="exam-data" type="application/json">[]</script>'
        "<div id=\"start-quiz\"></div>"
        '<div class="vocab-list--no-gloss">'
        '<button data-meanings="show"></button><button data-meanings="hide"></button></div>'
        "<button id=\"telemetry-send\"></button>"
        "<button id=\"exam-history-export\"></button>"
        "<div class=\"exam-ocr-warning\"></div>"
        "<span>Trọng tâm phiên học</span>"
        "<script>const EXAM_SCORING_RULE_VERSION = \"rc9-scorable-only-v1\"; const answerKeySchemaVersion = 1;"
        " const answeredScorable = 1; const completionPercentage = 100; const partialMultiSelectReason = 'partial-multi-select 1/2';"
        " const curatedStatus = 'curated_domain_verified'; const exemptStatus = 'exempt_open_ended';"
        # rc11 markers (PR #85): the probe checks these for an rc11 page, so the
        # "modern page" fixture has to actually be one.
        " function examCorrectionPaperKeys() {} function examCorrectionAcceptedInput() {}"
        " function importExamResultHistory() {} function inspectExamResultStore() {}"
        " function clearExamResultHistory() {}"
        "</script>"
        "<div id=\"exam-exemption-breakdown\"></div>"
        "<span>Bộ lọc CEFR</span>"
        f"<script type=\"module\" id=\"app-script\">const APP_VERSION = '{version}';"
        "function previewStageVisible() { return true; } function maskAnswerInPrompt() {} function usableClozeExample() {} function handOffForDisplay() {} function gradeExamEssayRubric() {} function extractExamTranscript() {} function gradeExamQuestion() {} function phraseMatchesCefrSelection() {}</script>"
        "</body></html>"
    )


def masked_page(version: str) -> str:
    """What rc4 served: the mask, no preference controls, an older version."""
    return (
        "<!doctype html><html><head><meta charset=\"utf-8\"></head><body>"
        '<script id="vocabulary-data" type="application/json">[]</script>'
        '<script id="phrase-data" type="application/json">[]</script>'
        '<script id="exam-data" type="application/json">[]</script>'
        "<span class=\"meaning-masked\">\u2022\u2022\u2022\u2022\u2022</span>"
        "<script>const MASKED_MEANING = '\u2022\u2022\u2022\u2022\u2022'; const revealedMeanings = new Set();</script>"
        "<script type=\"module\" id=\"app-script\">const APP_VERSION = 'v1.0.0-rc4';</script>"
        "</body></html>"
    )


class Fixture:
    def __init__(self, body: str):
        payload = body.encode("utf-8")
        assets = {
            "/manifest.webmanifest": (b'{"scope": "./"}', "application/manifest+json"),
            "/service-worker.js": (b"OFFLINE_UPDATE_READY", "text/javascript"),
            "/assets/pwa-icon.svg": (b"<svg></svg>", "image/svg+xml"),
        }

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):  # noqa: N802 - http.server API
                from urllib.parse import urlsplit
                request_path = urlsplit(self.path).path
                if request_path == "/redirect":
                    self.send_response(302)
                    self.send_header("Location", "/preview/index.html")
                    self.end_headers()
                    return
                if request_path in ("/", "/index.html", "/preview/", "/preview/index.html"):
                    response, content_type = payload, "text/html; charset=utf-8"
                else:
                    asset_path = request_path[len("/preview"):] if request_path.startswith("/preview/") else request_path
                    asset = assets.get(asset_path)
                    if asset is None:
                        self.send_response(404)
                        self.end_headers()
                        return
                    response, content_type = asset
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(response)))
                self.end_headers()
                self.wfile.write(response)

            def log_message(self, *args):  # keep the test output clean
                return

        self.server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    def __enter__(self) -> str:
        self.thread.start()
        host, port = self.server.server_address
        return f"http://{host}:{port}/"

    def __exit__(self, *exc_info) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)


class PagesSmokeTest(unittest.TestCase):
    def run_probe(self, url: str) -> tuple[int, str]:
        previous = os.environ.get("PAGES_URL")
        os.environ["PAGES_URL"] = url
        try:
            module = load_probe()
            buffer = io.StringIO()
            with redirect_stdout(buffer):
                code = module.main()
            return code, buffer.getvalue()
        finally:
            if previous is None:
                os.environ.pop("PAGES_URL", None)
            else:
                os.environ["PAGES_URL"] = previous

    def test_a_page_that_matches_the_held_release_passes(self):
        with Fixture(modern_page(held_version())) as url:
            code, output = self.run_probe(url)
        self.assertEqual(code, 0, output)
        self.assertIn("pages probe passed", output)

    def test_pwa_asset_urls_resolve_from_file_page_and_redirect_final_url(self):
        with Fixture(modern_page(held_version())) as root:
            for url in (root + "preview/index.html", root + "redirect"):
                with self.subTest(url=url):
                    code, output = self.run_probe(url)
                    self.assertEqual(code, 0, output)
                    self.assertIn("PASS PWA asset: service-worker.js", output)

    def test_fixture_rejects_asset_paths_nested_under_html_or_redirect(self):
        with Fixture(modern_page(held_version())) as root:
            for relative in (
                "preview/index.html/manifest.webmanifest",
                "redirect/manifest.webmanifest",
            ):
                with self.subTest(path=relative), self.assertRaises(urllib.error.HTTPError) as caught:
                    urllib.request.urlopen(root + relative, timeout=5)
                self.assertEqual(caught.exception.code, 404)

    def test_the_rc4_page_fails_for_the_reasons_rc5_exists(self):
        with Fixture(masked_page(held_version())) as url:
            code, output = self.run_probe(url)
        self.assertEqual(code, 1, output)
        self.assertIn("still contains the rc4 five-dot mask", output)
        self.assertIn("still contains the mask constant", output)
        self.assertIn("does not declare version", output)
        self.assertIn("missing the meaning segmented control", output)
        self.assertIn("missing the diagnostics send button", output)

    def test_a_page_from_a_different_candidate_is_not_accepted(self):
        with Fixture(modern_page("v1.0.0-rc1")) as url:
            code, output = self.run_probe(url)
        self.assertEqual(code, 1, output)
        self.assertIn("does not declare version", output)

    def test_the_probe_refuses_to_guess_when_the_hold_file_has_no_tag(self):
        module = load_probe()
        previous = os.environ.get("DEPLOY_HOLD_FILE")
        empty = ROOT / "tests" / ".pages-hold-fixture"
        empty.write_text("no version here\n", encoding="utf-8")
        os.environ["DEPLOY_HOLD_FILE"] = str(empty)
        try:
            buffer = io.StringIO()
            with redirect_stdout(buffer):
                code = module.main()
        finally:
            os.environ.pop("DEPLOY_HOLD_FILE", None)
            empty.unlink()
            if previous is not None:
                os.environ["DEPLOY_HOLD_FILE"] = previous
        self.assertEqual(code, 1)
        self.assertIn("no version tag found", buffer.getvalue())


if __name__ == "__main__":
    unittest.main()


class ExpectedVersionTests(unittest.TestCase):
    def test_expected_version_override_is_validated_and_used(self):
        text = (ROOT / "tests" / "pages_smoke.py").read_text(encoding="utf-8")
        self.assertIn("EXPECTED_VERSION", text)
        self.assertIn("invalid EXPECTED_VERSION override", text)
        workflow = (ROOT / ".github" / "workflows" / "pages-smoke.yml").read_text(encoding="utf-8")
        self.assertIn("APP_VERSION declared in index.html", workflow)
        self.assertNotIn("gh release list", workflow)
        self.assertIn("timeout-minutes: 20", workflow)
        self.assertNotIn("\n  push:", workflow.split("jobs:")[0], "a push starts the probe before the deploy and races it")
        self.assertIn("EXPECTED_VERSION: ${{ steps.expected.outputs.expected || steps.deployed.outputs.expected }}", workflow)
        self.assertIn("Wait for the Pages deployment of a released commit", workflow)
        # N-11: a pull_request checkout names the branch's own APP_VERSION, but
        # Pages still serves main's build until the PR merges and deploys — so
        # demanding the branch version on a pull_request is a guaranteed failure
        # for every version-bumping PR (PR #88 exactly). The strict override is
        # computed only for the events that wait for a deployment; a pull_request
        # leaves it empty and takes the version from the deployed commit.
        step_region = workflow.split("Determine the version that should be served", 1)[1]
        step_region = step_region.split("Probe the published application", 1)[0]
        # The probe may be started by a release, a resolved dispatch of a
        # released tag, or a repository dispatch carrying one; a pull_request
        # must still never pin an override.
        self.assertIn(
            "github.event_name == 'release' || github.event_name == 'repository_dispatch' || "
            "(github.event_name == 'workflow_dispatch' && inputs.release_tag != '')",
            step_region,
            "the branch APP_VERSION must not be demanded against the pre-merge Pages build")
        self.assertIn("inputs.release_tag != ''", workflow,
                      "manual verification can exercise the same wait against an already deployed release without publishing one")
        # Every release event waits for its deployment: the stable release is
        # published before the authorized dispatch deploys it, so its probe must
        # wait exactly like a prerelease probe does (CodeRabbit, PR #86).
        released_tag_wait = (
            "github.event_name == 'release' || github.event_name == 'repository_dispatch' || "
            "(github.event_name == 'workflow_dispatch' && inputs.release_tag != '')")
        self.assertEqual(workflow.count(released_tag_wait), 3,
                         "each released-tag event must wait for its deployment")
        self.assertIn("Timed out waiting for the Pages deployment", workflow)

    def test_a_pull_request_takes_the_version_from_the_deployed_build(self):
        # The DEPLOY_HOLD fallback went stale the moment v1.0.0 was released and
        # deployed: the marker still said v1.0.0-rc11, so every PR touching this
        # workflow failed against a page that was simply newer (run 46571058733).
        # The expectation must come from the build Pages deployed.
        workflow = (ROOT / '.github' / 'workflows' / 'pages-smoke.yml').read_text(encoding='utf-8')
        step = workflow.split('Derive the version from the deployed commit', 1)[1]
        step = step.split('Probe the published application', 1)[0]
        self.assertIn("if: github.event_name == 'pull_request'", step)
        self.assertIn('deployments?environment=github-pages', step)
        self.assertIn('contents/index.html?ref=${sha}', step)
        self.assertIn('Accept: application/vnd.github.raw', step,
                      'the 28 MB index.html has no `content` field in the JSON payload')
        self.assertIn('does not declare exactly one valid APP_VERSION', step)
        self.assertIn('from scripts.app_release_gate import app_version', step,
                      'reuse the deploy gate validator instead of a second regex')
        # The expectation still comes from the deployed build, mapped through the same rule the deploy
        # gate uses: an unpublished prerelease means the root keeps stable and the beta is at /preview/.
        self.assertIn('echo "expected=${root:-$version}" >> "$GITHUB_OUTPUT"', step)
        self.assertIn('served_versions(sys.argv[1], sys.argv[2], sys.argv[3] or None)[0]', step)
        self.assertIn('served_versions(sys.argv[1], sys.argv[2], sys.argv[3] or None)[1]', step)
        # T50: the root identity must come from the build that was deployed, not from this
        # checkout and not from release state. A publication whose deployment has not completed
        # must not move the expectation: the constants file is fetched at the deployed SHA, and
        # the declared stable it carries is what the staging step used.
        self.assertIn('contents/src/app/core/constants.js?ref=${sha}', step,
                      'the declared stable has to be read from the deployed commit, not the checkout')
        self.assertIn('LATEST_STABLE_VERSION', step,
                      'the root identity of a prerelease deployment is the declared stable')
        self.assertNotIn('newest_published_stable', step,
                         'the newest published release is release state, not what the deployment staged')
        # Fails closed in the same shape the release-event step does: a prerelease whose declared
        # stable is not published has no root to probe, and falling back to the beta would assert
        # a page that is never served at the root.
        self.assertIn('the root expectation cannot be derived', step)
        self.assertNotIn('DEPLOY_HOLD', step.split('# The file is 28 MB')[0].split('id: deployed')[1],
                         'the marker is not the expectation source for a pull request')
        # The probe must prefer the released-tag override and fall back to it.
        self.assertIn(
            'EXPECTED_VERSION: ${{ steps.expected.outputs.expected || steps.deployed.outputs.expected }}',
            workflow)
        # And the version must never be read out of the DEPLOY_HOLD marker: that
        # is a release procedure's state, not a statement about what Pages serves.
        derive = workflow.split('Derive the version from the deployed commit', 1)[1]
        self.assertNotIn('DEPLOY_HOLD', derive.split('Probe the published application', 1)[0])

    def test_v100_stable_page_passes_with_expected_version_override(self):
        previous = os.environ.get("EXPECTED_VERSION")
        os.environ["EXPECTED_VERSION"] = "v1.0.0"
        try:
            with Fixture(modern_page("v1.0.0")) as url:
                module = load_probe()
                old_url = os.environ.get("PAGES_URL")
                os.environ["PAGES_URL"] = url
                try:
                    buffer = io.StringIO()
                    with redirect_stdout(buffer):
                        code = module.main()
                    output = buffer.getvalue()
                finally:
                    if old_url is None:
                        os.environ.pop("PAGES_URL", None)
                    else:
                        os.environ["PAGES_URL"] = old_url
        finally:
            if previous is None:
                os.environ.pop("EXPECTED_VERSION", None)
            else:
                os.environ["EXPECTED_VERSION"] = previous
        self.assertEqual(code, 0, output)
        self.assertIn("PASS the curated domain-verified source status", output)
        self.assertIn("PASS the open-ended essay exemption status", output)
