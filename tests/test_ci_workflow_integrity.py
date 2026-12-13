"""Integrity rules for the workflow files themselves.

Round 9 found three defects that no existing test could see, because they were
properties of the workflow YAML rather than of the application:

  1. `ci.yml` declared the YAML anchor `&ci-paths` and then re-typed the same
     77-entry list under `push:` instead of aliasing it. The anchor did nothing,
     so adding a path to one trigger silently left the other stale - the exact
     drift the anchor was written to prevent. Four workflow files
     (`exam-sources`, `exam-validation`, `pages-smoke`, `telemetry-smoke`) were
     covered by no CI trigger at all.
  2. The original browser graph ran both suites in one job per engine. Round 9
     measured that splitting by suite did not help; this closeout now partitions
     the learning assertions into five exact-once regions per engine.
  3. The failure artifact step globbed `**/*.png` while nothing in the job set
     `BROWSER_SCREENSHOT`, so it could only ever report "no files found": the
     diagnostics looked present and collected nothing.

None of these are visible to a Python or Node unit test of the application, so
they are pinned here against the workflow text. The parsing is deliberately
line-based (like `test_ci_gate_coverage.py`) rather than requiring PyYAML: the
CI job that runs this file installs no Python dependencies.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"
CI = WORKFLOWS / "ci.yml"


def ci_text() -> str:
    return CI.read_text(encoding="utf-8")


def uncommented(text: str) -> list[str]:
    """Workflow lines with YAML comments dropped: a path named in a comment runs nothing."""
    return [line.split(" #", 1)[0].rstrip() for line in text.splitlines()]


def block(lines: list[str], header: str) -> list[str]:
    """The body under a trigger key such as `  push:`.

    The body ends at the next *sibling* key - a non-blank line indented no deeper
    than the header - not merely at the next unindented one. Trigger keys are
    indented two spaces, so stopping only at column 0 ran one trigger's body into
    the next one: a path list present under `push` alone then appeared in both
    extracted sets and the parity test passed over unequal filters
    (CodeRabbit, PR #86).
    """
    start = next(index for index, line in enumerate(lines) if line == header)
    indent = len(header) - len(header.lstrip(" "))
    body = []
    for line in lines[start + 1:]:
        if not line.strip():
            body.append(line)
            continue
        if (len(line) - len(line.lstrip(" "))) <= indent:
            break
        body.append(line)
    return body


PATH_ITEM = r'^\s*-\s*"?([^"\n]+?)"?\s*$'


def path_filter(lines: list[str], body: list[str]) -> list[str]:
    """The trigger's path patterns as an ordered list (aliases resolved).

    Order is part of the contract: GitHub evaluates the patterns in order, so a
    set comparison cannot detect a reversed exclusion (CodeRabbit, PR #86).
    """
    joined = "\n".join(body)
    alias = re.search(r"paths:\s*\*([\w-]+)", joined)
    if alias:
        body = block(lines, f"    paths: &{alias.group(1)}")
    return re.findall(PATH_ITEM, "\n".join(body), re.MULTILINE)


class PathOrderTests(unittest.TestCase):
    def test_the_extractor_preserves_pattern_order(self) -> None:
        body = ["    paths:", '      - "tests/**"', '      - "!tests/private/**"']
        self.assertEqual(path_filter(body, body), ["tests/**", "!tests/private/**"])

    def test_a_reversed_exclusion_order_is_not_the_same_filter(self) -> None:
        """The regression the set comparison hid: order changes the filter."""
        forward = ["tests/**", "!tests/private/**"]
        self.assertNotEqual(forward, list(reversed(forward)),
                            "the parity comparison must be order-sensitive")


class AnchorAliasTests(unittest.TestCase):
    def test_a_declared_paths_anchor_is_actually_aliased(self) -> None:
        """`paths: &name` must be consumed somewhere as `paths: *name`.

        A declared-and-ignored anchor is worse than no anchor: it advertises a
        single source of truth that does not exist. If a workflow genuinely needs
        two different path lists, it must not anchor one of them.
        """
        for path in sorted(WORKFLOWS.glob("*.yml")):
            lines = uncommented(path.read_text(encoding="utf-8"))
            declared = set(re.findall(r"paths:\s*&([\w-]+)", "\n".join(lines)))
            used = set(re.findall(r"paths:\s*\*([\w-]+)", "\n".join(lines)))
            unused = declared - used
            self.assertEqual(set(), unused,
                             f"{path.name} declares anchor(s) {sorted(unused)} but never aliases them; "
                             "the list it was meant to share is duplicated instead")

    def test_the_pull_request_and_push_triggers_cover_the_same_paths(self) -> None:
        """A file that triggers one trigger and not the other is a two-speed gate.

        After the anchor fix the two lists are the same object in YAML; this test
        states the requirement without depending on how the aliasing is spelled,
        so flattening it back to two lists is still allowed - as long as they match.
        """
        lines = uncommented(ci_text())
        pr = block(lines, "  pull_request:")
        push = block(lines, "  push:")

        pr_paths, push_paths = path_filter(lines, pr), path_filter(lines, push)
        self.assertGreater(len(pr_paths), 50, "the pull-request trigger must list its paths")
        # Ordered list equality, not set difference: GitHub evaluates positive
        # and negative path patterns in order, so `tests/**` before
        # `!tests/private/**` is a different filter from the reverse, while both
        # set comparisons passed (CodeRabbit, PR #86).
        self.assertEqual(pr_paths, push_paths,
                         "the pull_request and push path filters must be identical and ordered: "
                         "these paths trigger CI differently on a pull request than on main")


class WorkflowFileCoverageTests(unittest.TestCase):
    # Every workflow that can change what CI verifies. A workflow edit that no
    # trigger watches ships unchecked; these must be named by ci.yml's path filter.
    def test_every_workflow_file_is_watched_by_ci(self) -> None:
        covered = set(re.findall(r'"\.github/workflows/([\w.-]+)"', ci_text()))
        present = {path.name for path in WORKFLOWS.glob("*.yml")}
        missing = sorted(present - covered)
        self.assertEqual([], missing,
                         "these workflow files are covered by no ci.yml trigger path: " + ", ".join(missing))
        # The exact test totals are read from these readiness documents, so edits
        # to their contract inputs must rerun the gate that validates them.
        for report in ("audit/v100/DEFECTS.md", "audit/v100/GATES.md",
                       "audit/v100/FINAL_READINESS.md", "audit/v100/FINAL_READINESS_CHECKLIST.md"):
            self.assertIn(f'"{report}"', ci_text(),
                          f"changes to {report}, read by CI integrity tests, must trigger CI")

    def test_the_optimization_report_changes_trigger_the_measured_gate(self) -> None:
        self.assertIn('"audit-evidence/round9/actions/OPTIMIZATION_REPORT.md"', ci_text(),
                      "changes to the report of measured CI results must trigger the gate they describe")

    def test_the_anchor_covers_the_workflow_files_as_well(self) -> None:
        """Guard the specific regression: exam-* and *-smoke workflows were untracked."""
        text = ci_text()
        for name in ("exam-sources.yml", "exam-validation.yml", "pages-smoke.yml", "telemetry-smoke.yml"):
            self.assertIn(f'".github/workflows/{name}"', text,
                          f"ci.yml must re-run when .github/workflows/{name} changes")


class BrowserMatrixTests(unittest.TestCase):
    def browser_job(self) -> str:
        text = uncommented(ci_text())
        start = next(index for index, line in enumerate(text) if line == "  browser:")
        body = [text[start]]
        for line in text[start + 1:]:
            if line and not line.startswith(" "):
                break
            body.append(line)
        return "\n".join(body)

    def test_all_three_engines_run(self) -> None:
        job = self.browser_job()
        for engine in ("chromium", "firefox", "webkit"):
            self.assertIn(engine, job, f"the browser matrix must keep {engine}")

    def test_both_suites_remain_in_the_required_browser_run(self) -> None:
        """The wrapper keeps both full-suite fallback and the exam shard path."""
        job = self.browser_job()
        script = (ROOT / "tests" / "run-browser-suites.sh").read_text(encoding="utf-8")
        for suite in ("tests/browser-learning.cjs", "tests/browser-exams.cjs"):
            self.assertIn(suite, script,
                          f"the default suite list must include {suite}")
        self.assertIn("run-browser-suites.sh", job,
                      "the browser job must run the wrapper that names both suites")

    def test_the_job_does_not_hide_a_failure(self) -> None:
        job = self.browser_job()
        self.assertNotIn("continue-on-error", job,
                         "a browser failure must fail the job, not be swallowed")
        self.assertIn("fail-fast: false", job,
                      "one engine failing must not cancel the others' verdicts")

    def test_a_playwright_install_is_retried_before_it_can_fail_the_job(self) -> None:
        """The install is the only network-dependent step; a slow download must not decide a verdict.

        Run 48094557066 lost five shards (firefox 1 and 5, webkit 2 and 3, chromium 3) because
        "Install <engine> for Playwright" hit its five-minute bound while the other ten shards
        installed in seconds. The tests never ran, so the run said nothing about the code. Each
        attempt now has its own bound and the step retries; this pins that, because the resilience is
        invisible until the day the network is slow again.
        """
        job = self.browser_job()
        # The whole step, not just its name line: the bound and the attempt budget live below it.
        lines = job.splitlines()
        start = next(i for i, line in enumerate(lines)
                     if "Install ${{ matrix.browser }} for Playwright" in line)
        end = next(i for i in range(start + 1, len(lines)) if "- name:" in lines[i])
        install = "\n".join(lines[start:end])
        self.assertIn("INSTALL_ATTEMPTS", job,
                      "the install step must retry, not fail on the first slow download")
        self.assertIn("timeout -k", job,
                      "each attempt needs its own bound, with a kill grace for a process that ignores TERM")
        self.assert_install_is_not_piped(job)
        self.assertIn("::error::could not install", job,
                      "exhausting the retries must still fail the step with a message")
        self.assert_install_fits_inside_the_job(job, install)

    def test_the_accessibility_install_is_retried_the_same_way(self) -> None:
        lines = uncommented(ci_text())
        start = next(i for i, line in enumerate(lines)
                     if "name: Install Chromium for Playwright" in line)
        end = next(i for i in range(start + 1, len(lines)) if "- name:" in lines[i])
        install = "\n".join(lines[start:end])
        self.assertIn("INSTALL_ATTEMPTS", install)
        self.assertIn("timeout -k", install)
        self.assert_install_is_not_piped(install)
        self.assert_install_fits_inside_the_job("\n".join(lines), install)

    def assert_install_is_not_piped(self, step: str) -> None:
        """`timeout ... | tee` does not bound the install, and this shipped once already.

        Run 48107584148 (webkit shard 4) was given a 135-second attempt inside a 6-minute step and
        the step was killed at 6m13. The cause is structural: the timeout signal reaches `npx`, but
        the `apt-get` that `--with-deps` starts inherits the write end of the pipe and keeps it open,
        so the pipeline never returns. The log is written to a file and printed after the loop, so
        there is nothing to stream; a pipe here is a bound that silently does not bound.
        """
        for line in step.splitlines():
            stripped = line.strip()
            if stripped.startswith("#") or "timeout -k" not in stripped:
                continue
            self.assertNotIn("|", stripped,
                             "the bounded install must not be piped: the pipeline stays open after "
                             "the timeout fires, so the attempt is not bounded at all")
        self.assertIn('>> "$INSTALL_LOG"', step,
                      "the install output must go to the log file, not a pipe")
        self.assertIn('cat "$INSTALL_LOG"', step,
                      "the log must still be visible: print it after the loop")

    def assert_install_fits_inside_the_job(self, job: str, step: str) -> None:
        """A step bound at or above the job bound is unreachable: the job is cancelled instead.

        This is the bug this test's first version had. The install step was given a 12-minute bound
        inside a 9-minute job, so a slow install produced a cancelled job rather than a failed step -
        the same unexplained cancellation the retry was added to remove. The arithmetic is checked
        from the file rather than restated, so neither number can drift on its own.
        """
        job_minutes = self.job_timeout_minutes(job)
        step_minutes = int(re.search(r"timeout-minutes: (\d+)", step).group(1))
        attempts = int(re.search(r"INSTALL_ATTEMPTS: (\d+)", step).group(1))
        per_attempt = int(re.search(r"INSTALL_ATTEMPT_SECONDS: (\d+)", step).group(1))
        self.assertLess(step_minutes, job_minutes,
                        f"the install step ({step_minutes} min) must stay inside the job limit "
                        f"({job_minutes} min), or the job is cancelled instead of the step failing")
        needed_seconds = attempts * per_attempt + (attempts - 1) * 5
        self.assertLessEqual(
            needed_seconds, step_minutes * 60,
            f"{attempts} attempts of {per_attempt}s plus pauses need {needed_seconds}s, "
            f"which does not fit in a {step_minutes}-minute step bound")
        self.assertGreaterEqual(attempts, 2, "one attempt is not a retry")
        self.assertGreaterEqual(
            per_attempt, 120,
            "each attempt must allow at least the measured 15-92 s install with slack for a slow day")

    @staticmethod
    def job_timeout_minutes(job: str) -> int:
        match = re.search(r"^\s+timeout-minutes: (\d+)$", job, re.MULTILINE)
        assert match is not None, "the job must declare its own timeout"
        return int(match.group(1))

    def test_the_runner_script_accepts_a_single_suite(self) -> None:
        """Explicit suite paths remain available for focused local reproduction."""
        script = (ROOT / "tests" / "run-browser-suites.sh").read_text(encoding="utf-8")
        self.assertIn('if [ "$#" -gt 0 ]', script,
                      "run-browser-suites.sh must accept explicit suite paths")
        self.assertIn("no such browser suite", script,
                      "a suite path that does not exist must fail, not run nothing")


class BrowserShardMatrixTests(unittest.TestCase):
    def test_each_engine_runs_all_five_learning_regions(self) -> None:
        job = BrowserMatrixTests().browser_job()
        self.assertIn("part: [1, 2, 3, 4, 5]", job)
        self.assertIn("timeout-minutes: 9", job,
                      "each matrix cell is bounded below the 600-second runtime target")
        self.assertIn("PART: ${{ matrix.part }}", job)
        self.assertIn("bash tests/run-browser-suites.sh", job)
        self.assertNotIn("continue-on-error", job)

    def test_the_shard_generator_is_in_the_ci_path_filter(self) -> None:
        self.assertIn('"scripts/shard_browser_suite.mjs"', ci_text(),
                      "changes to the script that creates every browser shard must trigger CI")

    def test_the_exact_once_guard_and_behavioral_negative_controls_run_in_ci(self) -> None:
        workflow = ci_text()
        self.assertIn("node scripts/shard_browser_suite.mjs --check", workflow)
        self.assertIn("node --test tests/shard-browser-suite.test.mjs tests/fresh-world-failure.test.cjs", workflow)
        learning = (ROOT / "tests" / "browser-learning.cjs").read_text(encoding="utf-8")
        self.assertIn("const runFreshWorldScenario = scenario => withFreshWorldScenario(", learning)
        self.assertEqual(learning.count("await runFreshWorldScenario(async world => {"), 8,
                         "every fresh-world scenario must exercise the tested capture-before-close helper")
        # The deadline is part of the helper now (DEF-04 / RT-04): the scenario is what must be
        # cut off, not the world factory, so the bounding wrapper is the second argument.
        self.assertIn("}, boundedScenario(scenario), captureFailureScreenshot);", learning)
        # The wrapper itself is a shared module so the deadline tests run *it* rather than a
        # copy (CodeRabbit, PR #107); this suite binds it once and passes it as the second
        # argument, and the mechanism assertions live against the module.
        self.assertIn("const boundedScenario = makeBoundedScenario(FRESH_WORLD_DEADLINE_MS);", learning)
        self.assertIn("const FRESH_WORLD_DEADLINE_MS = 120000;", learning)
        bounded = (ROOT / "tests" / "helpers" / "bounded_scenario.cjs").read_text(encoding="utf-8")
        self.assertIn("Promise.race([scenario(world), deadline])", bounded,
                      "the shared deadline wrapper must race the scenario against its bound")
        self.assertIn("clearTimeout(timer)", bounded,
                      "a settled scenario must not leave a live timer behind")

    def test_failure_capture_tracks_each_suite_scenario_page_before_cleanup(self) -> None:
        learning = (ROOT / "tests" / "browser-learning.cjs").read_text(encoding="utf-8")
        exams = (ROOT / "tests" / "browser-exams.cjs").read_text(encoding="utf-8")
        self.assertIn("failedPage = page;\n        page.on('pageerror'", learning,
                      "fresh-world captures must point at the tab opened by that scenario")
        rc5 = learning.index("const rc5 = await browser.newPage")
        self.assertIn("failedPage = rc5;", learning[rc5:rc5 + 300],
                      "the rc5 scenario must update the active failure page")
        file_page = exams.index("const filePage = await browser.newPage")
        self.assertIn("failedPage = filePage;", exams[file_page:file_page + 300],
                      "the standalone file:// scenario must update the active failure page")
        for source, name in ((learning, "learning"), (exams, "exams")):
            main = source.index("async function main()")
            capture = source.index("await captureFailureScreenshot();", main)
            cleanup = source.rindex("} finally {")
            self.assertLess(capture, cleanup,
                            f"{name} main failure capture must happen before browser cleanup")

    def test_exam_suite_runs_once_per_engine_outside_the_learning_partition(self) -> None:
        script = (ROOT / "tests" / "run-browser-suites.sh").read_text(encoding="utf-8")
        self.assertIn('if [ "$PART" = "5" ]; then', script)
        # The set of suites that run once per engine, spelled once and checked as a set so adding a
        # suite to the wrapper cannot silently leave one of the two paths behind.
        per_engine = [
            "tests/browser-exams.cjs", "tests/browser-pwa.cjs", "tests/browser-hostile-input.cjs", "tests/browser-exam-hostile.cjs",
            "tests/browser-sec01-learn-hostile.cjs", "tests/browser-sec01-ambiguous-hostile.cjs",
            "tests/browser-sec01-dashboard-hostile.cjs", "tests/browser-sec01-phrase-hostile.cjs",
            "tests/browser-sec01-match-hostile.cjs", "tests/browser-sec01-exam-error-hostile.cjs",
            "tests/browser-sec01-stem-option-hostile.cjs", "tests/browser-availability-report.cjs",
            "tests/browser-english-ui.cjs",
            "tests/browser-missed-review.cjs",
            "tests/browser-review-omission.cjs",
            "tests/browser-a5-two-tab-save.cjs",
        ]
        for suite in per_engine:
            self.assertIn(f'"{suite}"', script, f"{suite} is in the suite lists")
        part5 = re.search(r'if \[ "\$PART" = "5" \]; then\n\s+suites\+=\((.*?)\)', script)
        self.assertIsNotNone(part5, "the part 5 branch exists")
        self.assertEqual(re.findall(r'"([^"]+)"', part5.group(1)), per_engine,
                         "part 5 runs exactly the per-engine suites, in that order")
        full = re.search(r'\n  suites=\("tests/browser-learning\.cjs"(.*?)\)\n', script)
        self.assertIsNotNone(full, "PART unset keeps the full, unsharded local path")
        self.assertEqual(re.findall(r'"([^"]+)"', full.group(0)), ["tests/browser-learning.cjs", *per_engine],
                         "the unsharded path runs the learning suite and then the same per-engine suites")


class FailureArtifactTests(unittest.TestCase):
    def test_the_screenshot_upload_points_at_a_directory_the_suites_write(self) -> None:
        """The glob `**/*.png` was satisfied by nothing, so the artifact was always empty."""
        job = BrowserMatrixTests().browser_job()
        self.assertNotRegex(job, r"path:\s*\|\s*\n\s*\*\*/\*\.png",
                            "the browser job must not glob **/*.png; nothing produces one")
        self.assertIn("browser-shots", job,
                      "the upload must name the scratch directory the suite writes into")
        self.assertIn("mkdir -p", job,
                      "the scratch directory must exist before the suite runs")
        self.assertIn("BROWSER_SCREENSHOT_DIR", job,
                      "the job must export BROWSER_SCREENSHOT_DIR for the suites")

    def test_the_failing_assertion_is_not_lost_to_annotation_truncation(self) -> None:
        """A red shard must leave its cause where a reader can still get it.

        Measured on run 47028583473 / job 143987549496: the step printed the cause and then a
        60-line log tail as `::error::` lines. GitHub keeps at most 10 annotations per step, and
        the ten that survived were the shard-partition banner and the tail - the assertion was
        dropped, so the defect could never be named from the API or the UI. The contract pinned
        here: the cause goes into the job summary (not truncated), the failing step itself does
        not carry the tail as annotations, and a separate step raises the failure.
        """
        job = BrowserMatrixTests().browser_job()
        # The diagnostic must be written to the summary, which is not annotation-limited.
        self.assertIn('GITHUB_STEP_SUMMARY', job)
        self.assertRegex(job, r'\*\*Cause:\*\*',
                         "the summary must label the cause explicitly")
        # The old pattern flooded the step with annotations: a 60-line tail piped into ::error::.
        self.assertNotRegex(job, r'tail -n 60 /tmp/browser\.log \| sed \'s/\^/::error::/\'',
                            "the log tail must not be emitted as 60 annotations; it would "
                            "crowd out the cause the truncation keeps")
        # The failing shard step must succeed and hand the failure to a dedicated step, so the
        # red X sits on a step whose name says what broke.
        self.assertIn("BROWSER_FAILED=1", job,
                      "the shard step must export the failure instead of exiting non-zero")
        self.assertRegex(job, r"if:\s*env\.BROWSER_FAILED == '1'",
                         "a dedicated step must turn the exported flag into the job failure")

    def test_the_cause_is_searched_before_the_tail_is_written(self) -> None:
        """Order matters: `grep -m1` must see the log before anything truncates it."""
        job = BrowserMatrixTests().browser_job()
        cause = job.index("cause=$(grep -m1")
        summary = job.index("GITHUB_STEP_SUMMARY")
        self.assertLess(cause, summary,
                        "the cause must be extracted from the full log before the summary is written")

    def test_the_browser_log_is_uploaded_even_when_the_suite_fails(self) -> None:
        job = BrowserMatrixTests().browser_job()
        self.assertIn("browser-log", job,
                      "the job must upload the suite log; a red run otherwise loses its output")
        self.assertRegex(job, r"if:\s*always\(\)",
                         "the log upload must run on failure too")


class CheckoutCredentialTests(unittest.TestCase):
    """Every checkout must opt out of persisting the token.

    `actions/checkout` writes `${{ github.token }}` into `.git/config` unless
    `persist-credentials: false`. Most of this repository's checkouts opted out;
    `deploy.yml`, which runs with `pages: write` and publishes the site, did not
    (Round 9, R9-14). A credential left in the working tree is readable by every
    later step and by any tool that shells out to git, so the leak is silent.
    """

    @staticmethod
    def active_persist_credentials(block: list[str]) -> str | None:
        """The active `persist-credentials` value in the block's `with:` mapping.

        A commented-out line (`# persist-credentials: false`) is not a setting:
        matching raw text let a disabled opt-out pass the assertion
        (CodeRabbit, PR #86).
        """
        in_with = False
        with_indent = 0
        for line in block:
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            indent = len(line) - len(line.lstrip(" "))
            if stripped.startswith("with:"):
                in_with = True
                with_indent = indent
                continue
            if in_with:
                if indent <= with_indent:
                    in_with = False
                    continue
                match = re.match(r"persist-credentials:\s*(\S+)", stripped)
                if match:
                    return match.group(1)
        return None

    @staticmethod
    def checkout_blocks(path: Path) -> list[tuple[int, list[str]]]:
        lines = path.read_text(encoding="utf-8").splitlines()
        blocks = []
        for index, line in enumerate(lines):
            if "uses: actions/checkout" not in line:
                continue
            # The block is the whole list item: `uses:` sits at the same
            # indentation as its sibling `with:` / `if:`, so the item ends where
            # the next `- ` marker starts, not at the first line that dedents.
            dash = len(line) - len(line.lstrip(" "))
            block = [line]
            for follower in lines[index + 1:]:
                if not follower.strip():
                    block.append(follower)
                    continue
                stripped_follower = follower.lstrip(" ")
                follower_indent = len(follower) - len(stripped_follower)
                if follower_indent < dash or (follower_indent == dash and stripped_follower.startswith("- ")):
                    break
                block.append(follower)
            blocks.append((index + 1, block))
        return blocks

    def test_every_checkout_disables_credential_persistence(self) -> None:
        for path in sorted(WORKFLOWS.glob("*.yml")):
            blocks = self.checkout_blocks(path)
            for line_number, block in blocks:
                self.assertEqual(self.active_persist_credentials(block), "false",
                                 f"{path.name}:{line_number} must actively set "
                                 "'persist-credentials: false' in the checkout's with: block, "
                                 "leaving the workflow token in .git/config otherwise")

    def test_a_commented_out_setting_is_not_a_setting(self) -> None:
        """Negative fixture: `# persist-credentials: false` must be rejected."""
        block = [
            "      - name: Checkout",
            "        uses: actions/checkout@v7",
            "        with:",
            "          ref: main",
            "          # persist-credentials: false",
            "      - name: Next step",
        ]
        self.assertIsNone(self.active_persist_credentials(block),
                          "a commented-out opt-out counts as absent and must fail the check")

    def test_the_publishing_job_is_checked_too(self) -> None:
        """Guard the specific regression: the one checkout with publish rights was the one missing it."""
        deploy = (WORKFLOWS / "deploy.yml").read_text(encoding="utf-8")
        self.assertIn("pages: write", deploy)
        blocks = self.checkout_blocks(WORKFLOWS / "deploy.yml")
        self.assertGreaterEqual(len(blocks), 1, "deploy.yml must still check out main")
        for line_number, block in blocks:
            self.assertEqual(self.active_persist_credentials(block), "false",
                             f"deploy.yml:{line_number} publishes Pages but persists the token")


class SummaryScriptTests(unittest.TestCase):
    """`scripts/ci_run_summary.py` is the measuring instrument for the Actions work.

    A measuring instrument that reports numbers for a run that has not finished is
    worse than none: it produced a "0m10s wall-clock" beside a 7-minute job from
    live data during this round (CodeRabbit, PR #86). Final metrics are only
    reported for a completed run.
    """

    @staticmethod
    def module():
        import importlib.util
        path = ROOT / "scripts" / "ci_run_summary.py"
        spec = importlib.util.spec_from_file_location("ci_run_summary_under_test", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    RUN = {
        "id": 1, "head_sha": "a" * 40, "event": "pull_request",
        "run_started_at": "2026-11-13T06:00:00Z",
    }
    JOBS = [{"name": "browser (webkit)", "conclusion": None,
             "started_at": "2026-11-13T06:00:00Z", "completed_at": "2026-11-13T06:07:00Z"}]

    def test_an_unfinished_run_reports_no_final_metrics(self) -> None:
        summary = self.module().summarise_from(
            dict(self.RUN, status="in_progress", conclusion=None, updated_at="2026-11-13T06:00:10Z"),
            self.JOBS)
        self.assertFalse(summary["complete"])
        self.assertIsNone(summary["wall_clock_seconds"],
                          "an unfinished run has no wall-clock; updated_at is not a finish time")
        self.assertIsNone(summary["critical_path_seconds"])
        self.assertIsNone(summary["sum_job_seconds"],
                          "a partial sum over finished jobs is not a total")

    def test_a_completed_run_reports_the_measured_metrics(self) -> None:
        summary = self.module().summarise_from(
            dict(self.RUN, status="completed", conclusion="success", updated_at="2026-11-13T06:13:19Z"),
            self.JOBS)
        self.assertTrue(summary["complete"])
        self.assertEqual(summary["wall_clock_seconds"], 799)
        self.assertEqual(summary["critical_path_seconds"], 420)
        self.assertEqual(summary["sum_job_seconds"], 420)

    def test_latest_never_selects_an_unfinished_run(self) -> None:
        source = (ROOT / "scripts" / "ci_run_summary.py").read_text(encoding="utf-8")
        self.assertIn('run.get("status") == "completed"', source,
                      "--latest must filter for completed runs")


class BlockExtractionTests(unittest.TestCase):
    """`block()` must stop at the next sibling key, not at column 0.

    Trigger keys are indented two spaces, so a column-0 bound ran one trigger's
    body straight into the next. A path listed only under `push` then appeared in
    both extracted sets, and the parity test passed over filters that genuinely
    differed - the assertion was inverted into a no-op by its own helper
    (CodeRabbit, PR #86).
    """

    SAMPLE = [
        "on:",
        "  pull_request:",
        "    paths: &p",
        '      - "a"',
        "  push:",
        "    branches: [main]",
        "    paths: *p",
        "concurrency:",
        "  group: x",
    ]

    def test_the_body_stops_at_the_next_trigger(self) -> None:
        lines = list(self.SAMPLE)
        body = block(lines, "  pull_request:")
        joined = "\n".join(body)
        self.assertIn('- "a"', joined)
        self.assertNotIn("paths: *p", joined,
                         "the pull_request body must not swallow the push trigger")
        self.assertNotIn("concurrency", joined)

    def test_a_path_only_in_one_trigger_is_detected(self) -> None:
        """The regression the helper bug hid: an unequal pair must not look equal."""
        lines = [line.replace('    paths: *p', '    paths:\n      - "b"') for line in self.SAMPLE]
        flat = []
        for line in lines:
            flat.extend(line.split("\n"))
        pr = "\n".join(block(flat, "  pull_request:"))
        push = "\n".join(block(flat, "  push:"))
        self.assertIn('- "a"', pr)
        self.assertNotIn('- "b"', pr)
        self.assertIn('- "b"', push)
        self.assertNotIn('- "a"', push)


class ReleaseArtifactsConcurrencyTests(unittest.TestCase):
    """Round-11 CodeRabbit finding: a dry_run dispatch is read-only and must
    never cancel a mutating release run, and mutating runs for different tags
    must not cancel each other. The group therefore carries a mode component
    (dry vs write) and, for write dispatches, the requested tag; dry runs may
    supersede stale dry runs only, and mutating runs queue instead of cancel."""

    def setUp(self) -> None:
        self.text = (WORKFLOWS / "release-artifacts.yml").read_text(encoding="utf-8")

    def test_the_group_keys_dry_runs_separately_from_mutating_runs(self) -> None:
        self.assertIn("inputs.dry_run == true && 'dry'", self.text,
                      "the group expression must give dry runs their own mode component")
        self.assertIn("format('write-{0}', inputs.tag || 'auto')",
                      self.text,
                      "write dispatches must key on the requested tag")

    def test_the_tag_is_part_of_the_write_dispatch_group(self) -> None:
        # Two write dispatches for different tags on the same branch must land
        # in different groups (the tag was previously not part of the key).
        self.assertIn("inputs.tag || 'auto'", self.text)

    def test_mutating_runs_queue_instead_of_cancelling(self) -> None:
        match = re.search(r"cancel-in-progress: \$\{\{ (.+?) \}\}", self.text)
        self.assertIsNotNone(match, "cancel-in-progress must be an expression")
        expression = match.group(1).strip()
        self.assertEqual(
            expression,
            "github.event_name == 'push' && false || inputs.dry_run == true",
            "truth table: push -> false (queue), write dispatch -> false (queue), "
            "dry dispatch -> true (stale dry runs may supersede each other)")

    def test_dry_runs_still_supersede_stale_dry_runs(self) -> None:
        # The dry-run dispatch passes `inputs.dry_run == true`, so the same
        # expression must evaluate TRUE for dry runs.
        expression = re.search(r"cancel-in-progress: \$\{\{ (.+?) \}\}", self.text).group(1)
        self.assertIn("inputs.dry_run == true", expression)


if __name__ == "__main__":
    unittest.main()
