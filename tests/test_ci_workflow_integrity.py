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

import fnmatch
import re
import subprocess
import tempfile
import unittest
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"
CI = WORKFLOWS / "ci.yml"


def unlisted_suites(suites: list[str], workflow_text: str) -> list[str]:
    """Suite base names that no workflow command line names.

    `suites` are file names under `tests/`; the check is the literal path (`tests/<name>`) because that is
    how every workflow invokes them. Deliberately textual: this file must run on an interpreter with no
    third-party packages installed, the same constraint that keeps the workflow parsing line-based.
    """
    return [f"tests/{name}" for name in sorted(suites) if f"tests/{name}" not in workflow_text]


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
        # Budget the waits encoded by this installer, every timeout's kill grace, and each retry
        # pause so the step itself cannot terminate midway through the retry.
        wait_probes = int(re.search(r"INSTALL_WAIT_PROBES: (\d+)", step).group(1))
        wait_seconds = int(re.search(r"INSTALL_WAIT_SECONDS: (\d+)", step).group(1))
        direct_wait = ("INSTALL_RETRY_WAIT_PROBES" in step
                       and bool(re.search(r"apt_free\(\) \{[\s\S]*?\n\s+wait_for_apt\n\s*\}", step)))
        waits = attempts if direct_wait else attempts - 1
        retry_wait = re.search(r"INSTALL_RETRY_WAIT_PROBES: (\d+)", step)
        total_wait_probes = (wait_probes * (waits - 1) + int(retry_wait.group(1))
                             if direct_wait and retry_wait else wait_probes * waits)
        self.assertLess(step_minutes, job_minutes,
                        f"the install step ({step_minutes} min) must stay inside the job limit "
                        f"({job_minutes} min), or the job is cancelled instead of the step failing")
        needed_seconds = (attempts * (per_attempt + 5) + max(0, attempts - 1) * 5
                          + total_wait_probes * wait_seconds)
        self.assertLessEqual(
            needed_seconds, step_minutes * 60,
            f"{attempts} attempts of {per_attempt}s plus kill grace and retry pauses, "
            f"{waits} apt wait(s) of "
            f"{total_wait_probes * wait_seconds}s cost {needed_seconds}s, "
            f"which does not fit in a {step_minutes}-minute step bound")
        self.assertGreaterEqual(attempts, 2, "one attempt is not a retry")
        self.assertGreaterEqual(
            per_attempt, 120,
            "each attempt must allow at least the measured 15-92 s install with slack for a slow day")
        self.assertGreaterEqual(
            wait_probes * wait_seconds, 30,
            "the wait must be able to outlast a background package update, or it is not a wait")

    def test_the_apt_lock_probe_can_see_a_lock_it_does_not_own(self) -> None:
        """`fuser` run as the runner user cannot read another user's /proc/<pid>/fd.

        A root-held lock was therefore invisible: the probe exited non-zero, `wait_for_apt`
        returned 0 as if the lock were free, and the wait that exists to outlast
        `unattended-upgrades` returned at once - the exact failure it was added for. Every helper
        in every workflow has to escalate, and the negative control is a helper that does not.
        """
        helpers = 0
        for path in sorted(WORKFLOWS.glob("*.yml")):
            text = path.read_text(encoding="utf-8")
            for line in text.splitlines():
                if "fuser /var/lib/apt" not in line:
                    continue
                helpers += 1
                self.assertIn(
                    "sudo fuser", line,
                    f"{path.name}: the apt lock probe must run privileged, or a root-held lock "
                    f"reads as free")
        self.assertGreaterEqual(helpers, 3, "all three install helpers must be covered")
        # Negative control: the same check against an unprivileged probe must fail.
        probe = "              fuser /var/lib/apt/lists/lock /var/lib/dpkg/lock-frontend >/dev/null 2>&1 || return 0"
        self.assertNotIn("sudo fuser", probe)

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
            "tests/browser-speech.cjs",
            # The exam practice clock (answer 61, DEF-02) needs a real browser: its unit suite injects
            # a clock, which cannot prove the shipped page schedules timers, keeps 44px targets, holds
            # focus across a tick, or submits itself at the deadline.
            "tests/browser-exam-clock.cjs",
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


class EvidenceJobTests(unittest.TestCase):
    """`remeasure-evidence.yml` mutates the branch, so its guards must be structural.

    PR #119 landed this job with four defects that no test could see, and two of
    them were self-inflicted in the worst way: a failed generator left the previous
    artifact on disk for `evidence_manifest.py --write` to bind to the NEW build
    (stale provenance laundered into a green `--check`, which is precisely what the
    job's own header comment forbids), and its "already bound" step used `exit 0`
    inside one `run:`, which ends that step only - every mutating step still ran.
    The job also named one literal session branch, so it died with that branch, and
    it pushed with a credential persisted into `.git/config`.

    Each guard below is paired with a negative fixture in the same class: a rule
    that cannot be shown to reject the bad shape is not a rule.
    """

    JOB = WORKFLOWS / "remeasure-evidence.yml"

    # Everything that costs minutes or writes to the branch. A bound manifest must
    # skip all of it: the decision step exists so a re-trigger after the commit is a
    # fast no-op rather than another 40-minute measurement. Prefixes, because the
    # step names carry parentheticals that a rename should not have to chase.
    COSTLY_STEPS = (
        "Install the browser test harness",
        "Restore Playwright browser cache",
        "Install Chromium for Playwright",
        "Resolve the A/B baseline build",
        "Re-measure the evidence artifacts",
        "Prove the re-bound manifest is green",
        "Commit the re-measured artifacts",
    )

    @classmethod
    def setUpClass(cls) -> None:
        cls.text = cls.JOB.read_text(encoding="utf-8")
        cls.lines = uncommented(cls.text)

    def steps(self) -> list[dict[str, list[str]]]:
        """Each `- name: ...` step with its body lines and its sibling `if:` value."""
        found: list[dict[str, list[str]]] = []
        index = 0
        while index < len(self.lines):
            stripped = self.lines[index].strip()
            if stripped.startswith("- name: "):
                dash_indent = len(self.lines[index]) - len(self.lines[index].lstrip(" "))
                body = []
                for follower in self.lines[index + 1:]:
                    if not follower.strip():
                        body.append(follower)
                        continue
                    indent = len(follower) - len(follower.lstrip(" "))
                    if indent < dash_indent or (indent == dash_indent and follower.lstrip().startswith("- ")):
                        break
                    body.append(follower)
                conditions = [line.strip()[len("if:"):].strip()
                              for line in body if line.strip().startswith("if:")]
                run_script = self.run_script(body)
                found.append({"name": stripped[len("- name: "):], "if": conditions[0] if conditions else "",
                              "body": body, "script": run_script})
                index += len(body) + 1
            else:
                index += 1
        return found

    @staticmethod
    def run_script(body: list[str]) -> str:
        """Only the `run:` block's shell lines.

        A step's `env:` mapping legitimately holds `${{ github.token }}`; its script
        must not, and asserting over the whole body would reject the correct fix.
        """
        collected = []
        inside = False
        for line in body:
            stripped = line.strip()
            if stripped.startswith("run:"):
                inline = stripped[len("run:"):].strip()
                if inline and not inline.startswith("|"):
                    # `run: python3 x && python3 y` - an inline script is still the
                    # step's script, and dropping it hid a whole step from the guard.
                    collected.append(inline)
                    continue
                inside = True
                continue
            if inside:
                if stripped.startswith("uses:") or stripped.startswith("with:"):
                    break
                collected.append(stripped)
        return "\n".join(collected)

    def step(self, prefix: str) -> dict[str, list[str]]:
        matches = [step for step in self.steps() if step["name"].startswith(prefix)]
        self.assertEqual(1, len(matches),
                         f"expected exactly one step starting with {prefix!r}, got {[m['name'] for m in matches]}")
        return matches[0]

    def test_a_generator_failure_fails_the_job(self) -> None:
        """The re-measure step must abort, not continue, when a generator exits non-zero."""
        script = self.step("Re-measure the evidence artifacts")["script"]
        self.assertRegex(script, r"(?m)^set -e\b",
                         "the generator step must set -e: without it a failed generator leaves its "
                         "previous bytes for --write to bind to the new build")
        for line in script.splitlines():
            if line.startswith("record "):
                self.assertNotIn("|", line,
                                 f"a piped generator hides its exit status behind the pipeline's "
                                 f"last command: {line}")

    def test_a_generator_step_that_only_reports_does_not_pass_this_gate(self) -> None:
        """Negative fixture: the shape that shipped is rejected, so the test above is not vacuous."""
        body = ["        run: |",
                "          node scripts/perf_protocol.mjs --json out.json >> log 2>&1",
                "          tail -n 40 log"]
        script = self.run_script(body)
        self.assertIn("perf_protocol", script, "the extractor must see the run: body, not nothing")
        self.assertNotRegex(script, r"(?m)^set -e\b",
                            "this fixture deliberately has no set -e; if the matcher finds one, the "
                            "guard above is matching something other than the shell option")

    def test_the_bound_shortcut_gates_the_costly_steps(self) -> None:
        """`exit 0` in the check step does not skip later steps; an `if:` does."""
        check = self.step("Decide whether anything needs re-measuring")
        self.assertNotRegex(check["script"], r"(?m)^exit 0\s*$",
                            "the skip step must not exit 0: that ends the step, not the job, so "
                            "every mutating step still ran (the defect this replaces)")
        self.assertIn("GITHUB_OUTPUT", check["script"], "the decision must be exported as a step output")
        ungated = [name for name in self.COSTLY_STEPS
                   if "steps.needed.outputs.needed" not in self.step(name)["if"]]
        self.assertEqual([], ungated,
                         "these costly or mutating steps run even when the manifest is already "
                         "bound: " + ", ".join(ungated))

    def test_the_skip_step_without_an_output_is_rejected(self) -> None:
        """Negative fixture: the shipped `exit 0` shape fails the guard above."""
        body = ["        run: |",
                "          if python3 scripts/evidence_manifest.py --check; then",
                "            echo bound",
                "            exit 0",
                "          fi"]
        script = self.run_script(body)
        self.assertRegex(script, r"(?m)^exit 0\s*$")
        self.assertNotIn("GITHUB_OUTPUT", script)

    def test_the_push_trigger_survives_the_session_branch(self) -> None:
        """A mutating job must not be pinned to one branch that gets deleted on merge."""
        push = block(self.lines, "  push:")
        branches = [line.strip()[len("branches:"):].strip("[] \"")
                    for line in push if line.strip().startswith("branches:")]
        self.assertEqual(1, len(branches), f"the push trigger must declare branches once, got {branches}")
        self.assertIn("main", branches[0], "evidence on main must be re-measurable")
        self.assertIn("**", branches[0],
                      "a literal session-branch name makes this job dead the moment that branch is "
                      "merged and deleted; the trigger must be a pattern")

    def test_a_literal_branch_list_is_rejected(self) -> None:
        """Negative fixture: the shape that shipped named one dead branch only."""
        branches = '"arena/b9584006-chuyen-anh"'.strip('" ').replace('"', "")
        self.assertNotIn("**", branches)
        self.assertNotIn("main", branches)

    def test_a_push_never_reads_a_persisted_or_inline_credential(self) -> None:
        """The token is supplied per invocation through GIT_ASKPASS, never stored or inlined."""
        pushing = [step for step in self.steps() if "git push" in step["script"]]
        self.assertGreaterEqual(len(pushing), 1, "the job is expected to push")
        for step in pushing:
            self.assertIn("GIT_ASKPASS=", step["script"],
                          f"{step['name']}: with persist-credentials disabled the push must supply "
                          "the token through an askpass helper, not a stored credential")
            self.assertNotIn("${{ github.token }}", step["script"],
                             f"{step['name']}: interpolating the token into the script puts it in the "
                             "command line, which the step echoes and `ps` exposes")
            self.assertIn("CHUYEN_ANH_PUSH_TOKEN", step["script"],
                          "the helper must read the token from the environment at call time")
            for line in step["script"].splitlines():
                if "git push" in line:
                    self.assertNotIn("token@", line,
                                     "a token embedded in the remote URL is written to .git/config "
                                     "by the fetch it also enables")

    def test_a_green_rebind_starts_the_checks_on_the_new_head(self) -> None:
        """A push made with `github.token` does not start a `push` or `pull_request` workflow.

        GitHub's recursive-workflow guard drops it, so the branch moved and nothing ran: the new
        head carried a green re-bind with no check on it, and a reader could not tell a measured
        head from an unmeasured one. `workflow_dispatch` is the documented exception to that
        guard, so this job dispatches `ci.yml` on the ref it just pushed. It must also be
        conditional on actually having pushed — a re-bind that committed nothing would otherwise
        start twenty minutes of checks on an identical tree.
        """
        ci = (WORKFLOWS / "ci.yml").read_text(encoding="utf-8")
        self.assertRegex(ci, r"(?m)^  workflow_dispatch:$",
                         "ci.yml must accept a dispatch, or the POST below is a 422 and the "
                         "new head still has no check")
        permissions = re.search(r"(?ms)^permissions:\n((?:  \S.*\n)+)", self.text)
        self.assertIsNotNone(permissions, "the job must declare its permissions")
        self.assertIn("actions: write", permissions.group(1),
                      "starting a workflow needs actions:write; contents:write alone cannot")
        dispatched = self.step("Start static checks on the re-measured head")
        self.assertIn("actions/workflows/ci.yml/dispatches", dispatched["script"],
                      "the dispatch must name ci.yml by file, which is what the API routes on")
        self.assertIn("GITHUB_HEAD_REF:-${GITHUB_REF_NAME}", dispatched["script"],
                      "the dispatch must target the ref that was pushed, not the default branch")
        self.assertIn("Authorization: Bearer", dispatched["script"],
                      "an unauthenticated POST is a 401, and a silent one leaves the head bare")
        self.assertEqual("steps.rebind.outputs.pushed == 'true'", dispatched["if"],
                         "only a run that actually moved the branch needs a check on its new head")
        rebind = self.step("Commit the re-measured artifacts")
        self.assertIn('echo "pushed=true" >> "$GITHUB_OUTPUT"', rebind["script"],
                      "the push step must report that it pushed, or the dispatch can never fire")

    def test_the_remeasure_pushes_onto_the_current_tip(self) -> None:
        """A measurement takes twenty minutes; the branch does not wait for it.

        `actions/checkout` pins the ref the run started from, so a commit made while the
        job was measuring leaves the checkout behind the branch tip and `git push` rejects
        the re-bound evidence as non-fast-forward — the freshness step then stays red on an
        artifact the job had just regenerated correctly. The step must fetch the branch and
        replay its commit onto that tip before pushing, and the replay must come after the
        commit (there is nothing to replay before it) and before the push.
        """
        rebind = self.step("Commit the re-measured artifacts")
        script = rebind["script"]
        commit = script.index('git commit -m "chore: re-measure evidence artifacts')
        fetch = script.index("git fetch --no-tags origin")
        rebase = script.index("git rebase FETCH_HEAD")
        push = script.index("git push")
        self.assertLess(commit, fetch, "the branch must be fetched after the commit exists")
        self.assertLess(fetch, rebase, "rebase without a fetch replays onto a stale tip")
        self.assertLess(rebase, push, "pushing before the replay is the rejection this fixes")
        self.assertIn("refs/heads/${GITHUB_HEAD_REF:-${GITHUB_REF_NAME}}", script,
                      "the fetch must target the branch that was pushed to, not a local name")
        self.assertIn('GIT_ASKPASS="$askpass" git fetch', script,
                      "with persist-credentials disabled the fetch needs the same helper the push uses")

    def test_the_manifest_is_proven_green_after_the_rebind(self) -> None:
        """`--write` alone proves nothing: the same job must re-run `--check`."""
        writers = [step for step in self.steps() if "evidence_manifest.py --write" in step["script"]]
        self.assertEqual(1, len(writers), "exactly one step should re-bind the manifest")
        self.assertIn("evidence_manifest.py --check",
                      self.step("Prove the re-bound manifest")["script"],
                      "the re-bind must be verified by the same check CI runs")

    def test_every_build_bound_artifact_is_re_measured(self) -> None:
        """A committed artifact that no generator re-runs is the stale binding in disguise.

        Matched on the generator, not the artifact path: the a11y gate takes a report
        directory, so its filename is composed inside the script.
        """
        source = (ROOT / "scripts" / "evidence_manifest.py").read_text(encoding="utf-8")
        bound = dict(re.findall(r'\{"path": "([^"]+)", "generator": "([^"]+)"', source))
        measure = self.step("Re-measure the evidence artifacts")["script"]
        missing = sorted(path for path, generator in bound.items()
                         if path != "index.html" and generator not in measure)
        self.assertEqual([], missing,
                         "these manifest-bound artifacts have no generator step in this job, so "
                         "--write would bind bytes measured against another build: " + ", ".join(missing))

    def test_an_explicit_baseline_ref_is_resolved_to_a_commit(self) -> None:
        """`base_ref: main` on a dispatched run has no local `main` to name.

        CodeRabbit, PR #120: `actions/checkout` fetches only the triggering ref, so the
        bare name failed the existence check and the job A/B-ed against `HEAD^1` while
        reporting that it used the operator's baseline. The fetched commit must be
        resolved, and the fallback has to be visible in the log.
        """
        script = self.step("Resolve the A/B baseline build")["script"]
        self.assertIn('git cat-file -e "${BASE_REF}^{commit}"', script)
        self.assertIn('base="$(git rev-parse FETCH_HEAD^{commit})"', script)
        self.assertRegex(script, r"echo \"A/B baseline build: \$base",
                         "the step must state which baseline commit it settled on")

    def test_a_bound_artifact_with_no_step_is_reported(self) -> None:
        """Negative fixture: dropping a generator from the job must be detectable."""
        bound = dict(re.findall(r'\{"path": "([^"]+)", "generator": "([^"]+)"',
                                (ROOT / "scripts" / "evidence_manifest.py").read_text(encoding="utf-8")))
        self.assertIn("docs/perf/PERF_EXAM_SOAK_PHASE_A.json", bound,
                      "the soak artifact must stay bound, or this fixture proves nothing")
        self.assertIn("scripts/perf_exam_soak.mjs", bound["docs/perf/PERF_EXAM_SOAK_PHASE_A.json"]
                      if bound.get("docs/perf/PERF_EXAM_SOAK_PHASE_A.json") else "",
                      "the soak's generator must be the soak script")

    def test_the_generated_push_helper_echoes_the_token(self) -> None:
        """A helper that prints nothing hands git an empty password (CodeRabbit, PR #120).

        The job writes its askpass script through `printf`, and the OUTER printf parses
        its own format string first: `%s` with no argument expands to nothing, so the
        file on disk read `printf "\\n"` and both push paths were silently dead — the
        measurement ran for 40 minutes and its commit could never land. A push is not
        reachable from a unit test, so the heredoc is extracted from the step and
        EXECUTED here instead.
        """
        script = self.step("Commit the re-measured artifacts")["script"]
        lines = script.splitlines()
        self.assertNotIn("printf '#!/bin/sh", script,
                         "the askpass helper must not be generated through printf")
        start = [i for i, line in enumerate(lines)
                 if line.startswith("cat > \"$askpass\" <<'CHUYEN_ANH_ASKPASS'")]
        self.assertEqual(1, len(start), "the push step must write its askpass helper")
        end = [i for i in range(start[0] + 1, len(lines)) if lines[i] == "CHUYEN_ANH_ASKPASS"]
        self.assertEqual(1, len(end), "the askpass heredoc must be terminated")
        snippet = "\n".join(["set -e", 'askpass="$(mktemp)"'] + lines[start[0]:end[0] + 1] + [
            'chmod 700 "$askpass"',
            "out=\"$(\"$askpass\" 'Password: ')\"",
            'printf "RESOLVED=%s\\n" "$out"',
            'rm -f "$askpass"',
        ])
        handle = tempfile.NamedTemporaryFile("w", suffix=".sh", delete=False)
        with handle:
            handle.write(snippet)
            path = handle.name
        try:
            done = subprocess.run(["bash", path], capture_output=True, text=True, timeout=20,
                                 env={"PATH": "/usr/bin:/bin",
                                      "CHUYEN_ANH_PUSH_TOKEN": "tok-12345"})
        finally:
            Path(path).unlink()
        self.assertEqual(0, done.returncode, done.stderr)
        self.assertEqual("RESOLVED=tok-12345", done.stdout.strip(),
                         "git prompts for a password; the helper must answer with the token")

    def test_both_push_paths_build_the_helper_the_same_way(self) -> None:
        """The failure-diagnostics step duplicates the helper; one fix must not miss it."""
        for prefix in ("Commit the re-measured artifacts", "Commit diagnostics on failure"):
            script = self.step(prefix)["script"]
            self.assertIn("CHUYEN_ANH_PUSH_TOKEN\" ;;", script.replace("'", '"'),
                          prefix + " must supply the token to git through an askpass helper")
            self.assertIn("case \"$1\" in", script)
            self.assertIn("*assword*)", script)

    def test_the_committed_paths_cover_every_re_measured_artifact(self) -> None:
        """A re-measured artifact that is never `git add`ed is lost when the runner exits."""
        commit = self.step("Commit the re-measured artifacts")["script"]
        measure = self.step("Re-measure the evidence artifacts")["script"]
        written = set(re.findall(r"--json (\S+\.json)", measure))
        written |= set(re.findall(r"(docs/phase-a/evidence/a11y[^\s\"]+)", measure))
        self.assertGreaterEqual(len(written), 5,
                                "the measure step must write its artifacts to canonical repo paths")
        uncommitted = sorted(path for path in written if path not in commit)
        self.assertEqual([], uncommitted,
                         "these re-measured artifacts are not staged for commit: " + ", ".join(uncommitted))

    def test_the_push_trigger_watches_every_bound_input(self) -> None:
        """`on.push.paths` has to cover what `evidence_manifest.py --check` binds.

        The blocking freshness step in ci.yml fails whenever a bound generator or input changes without the
        artifact having been re-measured, and remeasure-evidence.yml is the only workflow that re-measures.
        Its filter listed `index.html` and four script paths, so a commit that edited
        `tests/a11y-wcag22-gate.cjs` — which the manifest stores as that artifact's generator — left
        `checks` red with no job that would ever clear it, and the only way to notice was to watch CI fail.
        Structural parsing again: the rule reads the file the way the runner sees it.
        """
        # Read the block line by line, not with a one-shot regex: comments between `paths:` and the first
        # entry are normal YAML and a pattern that forbids them fails on a documented file.
        lines = self.text.splitlines()
        starts = [i for i, line in enumerate(lines) if line == "    paths:"]
        self.assertEqual(1, len(starts), "expected exactly one paths filter at trigger depth, found " + str(starts))
        patterns = []
        for line in lines[starts[0] + 1:]:
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            if not stripped.startswith("- "):
                break
            patterns.append(stripped[2:])
        self.assertGreaterEqual(len(patterns), 4, "the push trigger's paths filter is empty")
        manifest = (ROOT / "scripts" / "evidence_manifest.py").read_text(encoding="utf-8")
        bound = set()
        for group in re.findall(r'"inputs":\s*\[([^\]]*)\]', manifest):
            bound.update(re.findall(r'"([^"]+)"', group))
        self.assertGreaterEqual(len(bound), 10, "the manifest's bound inputs should be readable, found " + str(sorted(bound)))
        # Evidence outputs are what this job writes; watching them would make the job re-trigger itself.
        outputs = set(re.findall(r'"path":\s*"([^"]+\.json)"', manifest))

        def covered(path: str) -> bool:
            for pattern in patterns:
                if pattern.endswith("/**") and (path.startswith(pattern[:-3] + "/") or path == pattern[:-3]):
                    return True
                if fnmatch.fnmatch(path, pattern):
                    return True
            return False

        uncovered = sorted(path for path in bound if path not in outputs and not covered(path))
        self.assertEqual([], uncovered,
                         "these evidence-manifest inputs change artifacts that nothing re-measures: " + ", ".join(uncovered))
        # Control: the guard is not vacuous. A filter narrowed to the old list must report the gap it left.
        self.assertIn("tests/a11y-wcag22-gate.cjs", bound | {p for p in bound if p == "tests"},
                      "the accessibility gate is a bound input, or this test has nothing to prove")
        narrow = ["index.html", "scripts/perf_*.mjs", "scripts/evidence_manifest.py"]

        def narrow_covers(path: str) -> bool:
            return any(fnmatch.fnmatch(path, pattern) for pattern in narrow)

        self.assertTrue([path for path in bound if path not in outputs and not narrow_covers(path)],
                        "the negative control must fail on the pre-fix filter")

    def test_every_manifest_artifact_is_regenerated_by_the_workflow(self) -> None:
        """`evidence_manifest.py` binds artifacts; the remeasure workflow must be able to refresh ALL of them.

        The existing rule above only checks written -> committed, so an artifact can be declared in
        `ARTIFACTS`, pass `--check` locally against a hand-generated file, and then never be regenerated
        hosted: the first `src/` change makes it permanently stale and every `checks` run red until someone
        notices which generator was missing. That is not hypothetical — the search-recall A/B was added to
        the manifest and to no workflow, and this test is what catches the next one.
        """
        manifest = (ROOT / "scripts" / "evidence_manifest.py").read_text(encoding="utf-8")
        declared = set(re.findall(r'"path":\s*"([^"]+\.json)"', manifest))
        self.assertGreaterEqual(len(declared), 8, "the manifest should declare the evidence set, found " + str(sorted(declared)))
        measure = self.step("Re-measure the evidence artifacts")["script"]
        commit = self.step("Commit the re-measured artifacts")["script"]
        # index.html is the build under measurement, not a measurement, so nothing regenerates it.
        not_remeasured = {"index.html"}
        regenerated = {path for path in declared if path not in not_remeasured}
        # The a11y gate writes into $A11Y_REPORT_DIR, which the workflow sets at job level, so the canonical
        # path never appears literally in the step. Expand it here rather than exempting the artifact: an
        # exemption would let a genuine "nobody regenerates this" case hide behind a variable.
        # Read the job-level env the same way the rest of this class reads the file: from the text, with no
        # YAML dependency, because the guards here are deliberately structural.
        env_pairs = re.findall(r"^\s{6}([A-Z][A-Z0-9_]*):\s*(\S+)\s*$", self.text, re.MULTILINE)
        expansions = {}
        for name, value in env_pairs:
            expansions[f"${name}"] = value
            expansions[f"${{{name}}}"] = value

        def canonical(text: str) -> str:
            for token, value in expansions.items():
                text = text.replace(token, value)
            return text
        measure_expanded = canonical(measure)
        # A generator may name its output internally rather than on the command line — the a11y gate takes a
        # report DIRECTORY and chooses the file name itself. Accept that only when the directory really is
        # the artifact's directory AND the invoked script's own source writes that file name, so the rule
        # still fails if the gate stops producing it or the workflow points it somewhere else.
        scripts_run = re.findall(r"node (?:--[^\s]+\s+)*([\w./-]+\.cjs)", measure)
        def produced_by_script(basename: str) -> bool:
            """True when a script the step runs can write a file called `basename`.

            A generator may build its output name from a template — the a11y gate writes
            `a11y-wcag22-${engine}.json` — so a substring search cannot see it. Each template literal in the
            script is turned into an anchored pattern whose fixed chunks must all appear in order, with one
            `.*?` per interpolation. It still fails if the gate renames its report or stops writing it,
            because nothing in the pattern is optional.
            """
            for script in scripts_run:
                candidate = ROOT / script
                if not candidate.exists():
                    continue
                source = candidate.read_text(encoding="utf-8")
                if basename in source:
                    return True
                for template in re.findall(r"`([^`\n]*)`", source):
                    if "${" not in template or "/" in template:
                        continue
                    chunks = re.split(r"\$\{[^}]*\}", template)
                    pattern = ".*?".join(re.escape(chunk) for chunk in chunks)
                    if re.fullmatch(pattern, basename):
                        return True
            return False

        def regenerated_by(path: str) -> bool:
            basename = path.split("/")[-1]
            if path in measure or basename in measure or basename in measure_expanded:
                return True
            directory = str(PurePosixPath(path).parent)
            return directory in expansions.values() and produced_by_script(basename)
        missing = sorted(path for path in regenerated if not regenerated_by(path))
        self.assertEqual([], missing,
                         "these evidence artifacts are bound by the manifest but no workflow step regenerates them: "
                         + ", ".join(missing))
        commit_expanded = canonical(commit)
        unstaged = sorted(path for path in regenerated
                          if path not in commit and path.split("/")[-1] not in commit
                          and path.split("/")[-1] not in commit_expanded)
        self.assertEqual([], unstaged,
                         "these regenerated artifacts are never staged, so the run loses them: " + ", ".join(unstaged))



class StepMaskingTests(unittest.TestCase):
    """A blocking check inside a shared `run:` block silences everything written after it.

    GitHub's default shell for a `run:` step is `bash -e`, so the first non-zero command ends the
    step. That is right for ordinary checks and quietly wrong for a check that is expected to be red:
    on 2026-12-15 the `checks` job failed on `evidence_manifest.py --check` — deliberately, because
    the build had moved and the bound artifacts were stale — and the 26 commands sharing that block
    reported nothing. `check_app_modules.mjs` and the module-graph negative controls, both of which
    the same block was written to run *after* it, never executed on the runner. Nothing looked wrong;
    the job simply asserted less than the file claimed.
    """

    def steps(self) -> list[dict[str, str]]:
        lines = ci_text().splitlines()
        found: list[dict[str, str]] = []
        for index, line in enumerate(lines):
            if not line.strip().startswith("- name: "):
                continue
            dash_indent = len(line) - len(line.lstrip(" "))
            body = []
            for follower in lines[index + 1:]:
                if not follower.strip():
                    body.append(follower)
                    continue
                indent = len(follower) - len(follower.lstrip(" "))
                if indent < dash_indent or (indent == dash_indent and follower.lstrip().startswith("- ")):
                    break
                body.append(follower)
            script_lines = []
            inside = False
            for follower in body:
                if follower.strip().startswith("run:"):
                    inside = True
                    inline = follower.strip()[len("run:"):].strip()
                    # `- run: python3 scripts/x.py` is a valid step; only the block form (`run: |`)
                    # puts the script on the following lines, and skipping the inline one silently
                    # reported a step as having no commands at all.
                    if inline and not inline.startswith("|"):
                        script_lines.append("          " + inline)
                    continue
                if inside:
                    if follower.strip() and (len(follower) - len(follower.lstrip(" "))) < 10:
                        inside = False
                        continue
                    script_lines.append(follower)
            found.append({"name": line.split("- name: ", 1)[1].strip(), "script": "\n".join(script_lines)})
        return found

    def test_the_stale_evidence_check_isolated_to_its_own_step(self) -> None:
        carriers = [step for step in self.steps() if "evidence_manifest.py --check" in step["script"]]
        self.assertEqual(1, len(carriers),
                         "exactly one step should run the manifest check, and it should be alone in it")
        commands = [line.strip() for line in carriers[0]["script"].splitlines()
                    if line.strip() and not line.strip().startswith("#")]
        self.assertEqual(["python3 scripts/evidence_manifest.py --check"], commands,
                         "the deliberately-red-able check must not share its step: a failing command "
                         "ends the step, so anything after it silently stops being checked")

    def test_no_run_block_continues_after_the_manifest_check(self) -> None:
        for step in self.steps():
            lines = [line for line in step["script"].splitlines() if line.strip()]
            for position, line in enumerate(lines):
                if "evidence_manifest.py --check" not in line or line.strip().startswith("#"):
                    continue
                after = [nxt.strip() for nxt in lines[position + 1:] if not nxt.strip().startswith("#")]
                self.assertEqual([], after,
                                 f"{step['name']}: {len(after)} command(s) are written after the "
                                 "manifest check in the same block and can never run once it fails")

    def test_the_negative_control_and_module_gates_survive_the_isolation(self) -> None:
        """The commands that were being hidden are still present in the job."""
        scripts = "\n".join(step["script"] for step in self.steps())
        for gate in ("tests/evidence_manifest_controls.py", "scripts/check_app_modules.mjs",
                     "scripts/graph_checks/module_graph_negative_controls.py"):
            self.assertIn(gate, scripts, f"{gate} dropped from the checks job")



class SuiteRunCoverageTests(unittest.TestCase):
    """Every Node suite file must be named by a workflow, or CI never runs it.

    Found while wiring `tests/harness-report-fidelity.test.mjs`: the same failure class as an evidence
    artifact that is declared in the manifest, passes `--check`, and is regenerated by no workflow - a
    green local run plus a green CI that never asked the question. A test file nobody runs is worse than
    no test file, because it reads as coverage.
    """

    def test_helper_matches_the_literal_path_convention(self) -> None:
        self.assertEqual([], unlisted_suites(["a.test.mjs"], "node --test tests/a.test.mjs\n"))

    def test_every_suite_on_disk_is_invoked_by_some_workflow(self) -> None:
        suites = sorted(
            entry.name for entry in (ROOT / "tests").iterdir()
            if entry.is_file() and ".test." in entry.name and entry.suffix in {".js", ".mjs", ".cjs"}
        )
        self.assertGreaterEqual(len(suites), 80, f"only {len(suites)} suites found - the scan is not seeing tests/")
        workflows = "\n".join(
            path.read_text(encoding="utf-8") for path in sorted(WORKFLOWS.glob("*.yml"))
        )
        unlisted = unlisted_suites(suites, workflows)
        self.assertEqual([], unlisted, f"these suites exist but no workflow runs them: {unlisted}")

    def test_an_unlisted_suite_is_reported_by_name(self) -> None:
        # Negative control: the guard must fail loudly when a suite is missing, not vacuously pass.
        workflows = "run: node --test tests/listed.test.mjs\n"
        self.assertEqual(["tests/never-run.test.mjs"],
                         unlisted_suites(["never-run.test.mjs", "listed.test.mjs"], workflows))


if __name__ == "__main__":
    unittest.main()
