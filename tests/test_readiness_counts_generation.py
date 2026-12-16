"""The changelog's test totals must be generated, not typed by hand.

`scripts/readiness_counts.py` owns the readiness checklist's counts (DEF-05). The
changelog quoted the same figures by hand, and the two drifted: the checklist
advanced to 388 Python tests while the changelog stayed at 383, and the
cross-document invariant (`tests/test_audit_document_counts.py`) failed the
hosted run. Two documents that quote one measurement cannot both be
authoritative, so the generator now owns both, and `--check` fails when either
block is stale.

These tests pin that ownership:

  * both documents carry a delimited generated block;
  * the changelog's block is exactly what the generator writes for the counts
    the checklist states, so the two cannot drift apart again;
  * a hand-edited number, and a missing marker pair, are both rejected;
  * the `--check` command itself exits non-zero when the changelog is stale.

The figures quoted are declared totals, not observed pass/skip splits: a case
that skips for want of an optional dependency is still a test, and it runs in
CI, which installs those dependencies. A split that depended on which packages
a machine happened to have would fail the gate in CI for a commit that was
never broken.
"""

import importlib.util
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHECKLIST = ROOT / "audit" / "v100" / "FINAL_READINESS_CHECKLIST.md"
CHANGELOG = ROOT / "CHANGELOG.md"


def _load_generator():
    """Import `scripts/readiness_counts.py` without running its suites."""
    path = ROOT / "scripts" / "readiness_counts.py"
    spec = importlib.util.spec_from_file_location("readiness_counts", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


generator = _load_generator()


def _generated_block(text: str, begin: str, end: str) -> str:
    """The delimited block, exactly as the generator wrote it."""
    return text[text.index(begin): text.index(end) + len(end)]


def _counts_from_the_checklist(text: str) -> dict:
    """Rebuild the measurement the checklist's generated block states.

    The checklist's block is itself generated, so the numbers it carries are
    the measured ones. Reading them back turns "the two documents agree" into
    a checkable statement instead of a comparison of two hand-typed strings.
    """
    block = _generated_block(text, generator.BEGIN, generator.END)
    python_row = next(line for line in block.splitlines() if "test_archive.py" in line)
    unit = int(re.search(r"`(\d+)` unit tests", python_row).group(1))
    archive = int(re.search(r"`(\d+)` conversion/archive tests", python_row).group(1))
    unit_files = int(re.search(r"`discover`, (\d+) `test_\*\.py` files", python_row).group(1))
    node_row = next(line for line in block.splitlines() if "Node test suites" in line)
    pairs = re.findall(r"`([\w.-]+)` \(`([\d,]+)`\)", node_row)
    if len(pairs) <= 5:
        raise AssertionError("the checklist's Node row must list each suite's count")
    node = {}
    for name, count in pairs:
        total = int(count.replace(",", ""))
        node[name] = {"pass": total, "skipped": 0, "fail": 0, "total": total, "exit": 0}
    declared = sum(entry["total"] for entry in node.values())
    return {
        "node": node,
        "node_total": {"pass": declared, "declared": declared, "fail": 0, "all_ok": True,
                       "exit": {name: 0 for name in node}},
        "python": {
            "unit": {"collected": unit, "pass": unit, "fail": 0, "skipped": 0, "exit": 0},
            "archive": {"ran": archive, "pass": archive, "fail": 0, "skipped": 0, "exit": 0},
            "unit_files": unit_files,
        },
    }


class ReadinessCountsGenerationTests(unittest.TestCase):
    """The generator owns both documents; neither is written by hand."""

    def test_both_documents_carry_a_delimited_generated_block(self) -> None:
        """A block without its markers cannot be regenerated, so its absence fails."""
        checklist = CHECKLIST.read_text(encoding="utf-8")
        changelog = CHANGELOG.read_text(encoding="utf-8")
        for name, text, begin, end in (
            (CHECKLIST.name, checklist, generator.BEGIN, generator.END),
            (CHANGELOG.name, changelog, generator.CHANGELOG_BEGIN, generator.CHANGELOG_END),
        ):
            self.assertIn(begin, text, f"{name} must carry the generated block's begin marker")
            self.assertIn(end, text, f"{name} must carry the generated block's end marker")
            self.assertLess(text.index(begin), text.index(end),
                            f"{name}'s begin marker must come before its end marker")

    def test_the_changelog_block_is_exactly_what_the_generator_writes_for_the_checklist_counts(self) -> None:
        """The two documents cannot disagree: one renders the other's numbers."""
        counts = _counts_from_the_checklist(CHECKLIST.read_text(encoding="utf-8"))
        changelog = CHANGELOG.read_text(encoding="utf-8")
        block = _generated_block(changelog, generator.CHANGELOG_BEGIN, generator.CHANGELOG_END)
        self.assertEqual(
            generator.render_changelog(counts), block,
            "the changelog's generated block must be the generator's output for the counts "
            "the checklist states; regenerate it with `python3 scripts/readiness_counts.py --write`")

    def test_a_hand_edited_changelog_number_is_rejected(self) -> None:
        """The whole point: typing a number into the changelog must not stick."""
        counts = _counts_from_the_checklist(CHECKLIST.read_text(encoding="utf-8"))
        unit_total = counts["python"]["unit"]["collected"]
        changelog = CHANGELOG.read_text(encoding="utf-8")
        edited = changelog.replace(f"`unittest` **{unit_total} OK**",
                                   f"`unittest` **{unit_total + 1} OK**")
        self.assertNotEqual(changelog, edited,
                            "the changelog must state the Python total the checklist states")
        problems = generator.changelog_problems(edited, counts)
        self.assertTrue(any("stale" in problem for problem in problems),
                        f"a hand-edited changelog total must be reported as stale, got {problems}")

    def test_a_changelog_without_the_generated_markers_is_rejected(self) -> None:
        """Deleting the markers is how a block would silently stop being generated."""
        counts = _counts_from_the_checklist(CHECKLIST.read_text(encoding="utf-8"))
        changelog = CHANGELOG.read_text(encoding="utf-8")
        stripped = changelog.replace(generator.CHANGELOG_BEGIN, "").replace(generator.CHANGELOG_END, "")
        problems = generator.changelog_problems(stripped, counts)
        self.assertTrue(any("markers are missing" in problem for problem in problems),
                        f"a changelog without the markers must be reported, got {problems}")

    def test_the_check_command_rejects_a_stale_changelog_block(self) -> None:
        """End to end: the gate CI runs must fail on a stale changelog.

        The counts come from a file, so this exercises the real command without
        running every suite. They deliberately differ from the documents' own
        figures, so the gate has something to reject.
        """
        counts = {
            "node": {"only.test.mjs": {"pass": 1, "skipped": 0, "fail": 0, "total": 1, "exit": 0}},
            "node_total": {"pass": 1, "declared": 1, "fail": 0, "all_ok": True,
                           "exit": {"only.test.mjs": 0}},
            "python": {
                "unit": {"collected": 1, "pass": 1, "fail": 0, "skipped": 0, "exit": 0},
                "archive": {"ran": 1, "pass": 1, "fail": 0, "skipped": 0, "exit": 0},
                "unit_files": 1,
            },
        }
        with tempfile.TemporaryDirectory() as directory:
            recorded = Path(directory) / "counts.json"
            recorded.write_text(json.dumps(counts), encoding="utf-8")
            completed = subprocess.run(
                [sys.executable, "scripts/readiness_counts.py", "--check", "--from-json", str(recorded)],
                cwd=str(ROOT), capture_output=True, text=True, timeout=900)
        self.assertNotEqual(0, completed.returncode,
                            "the count gate must fail when a document's block is stale")
        self.assertIn("CHANGELOG.md", completed.stderr,
                      f"the gate must name the stale changelog, got: {completed.stderr}")



class PythonStatusRowTests(unittest.TestCase):
    """`PASS` must mean "the declared tests were measured and none failed", never "nothing failed".

    `parse_unittest_output` returns no `ran` key, so the denominator used to fall back to the archive suite's
    OBSERVED pass count. Run while a browser suite competed for the machine, the archive suite measured 5 of
    7, and the checklist rendered `PASS (455/455)` — a row that quietly deleted two unmeasured tests from its
    own denominator and still claimed success. `test_ci_gate_coverage` counts with `discover` (457) and
    rejected the document, which is the only reason this was caught at all: a self-consistent lie.
    """

    @staticmethod
    def _counts(unit, archive):
        return {"python": {"unit": unit, "archive": archive}}

    def test_a_full_green_run_reports_the_declared_total(self) -> None:
        status, numerator, denominator = generator.python_status(self._counts(
            {"collected": 450, "pass": 450, "fail": 0, "exit": 0},
            {"collected": 7, "pass": 7, "fail": 0, "exit": 0}))
        self.assertEqual(("PASS", 457, 457), (status, numerator, denominator))

    def test_a_short_run_can_never_render_as_pass(self) -> None:
        # No failures, exit 0 — every condition the old code checked. Two tests simply were not measured.
        status, numerator, denominator = generator.python_status(self._counts(
            {"collected": 450, "pass": 450, "fail": 0, "exit": 0},
            {"collected": 7, "pass": 5, "fail": 0, "exit": 0}))
        self.assertEqual("FAIL", status, "an unmeasured remainder is not a pass")
        self.assertEqual((455, 457), (numerator, denominator),
                         "the denominator must stay the declaration, so the shortfall is visible")

    def test_the_denominator_does_not_move_with_the_environment(self) -> None:
        # The whole point of using `collected`: the same commit must render the same row on a machine that
        # skipped optional dependencies and on one that did not.
        rows = [generator.python_status(self._counts(
            {"collected": 450, "pass": 450, "fail": 0, "exit": 0},
            {"collected": 7, "pass": observed, "fail": 0, "exit": 0}))[2] for observed in (7, 5, 2)]
        self.assertEqual([457, 457, 457], rows, "the declared total is a property of the suite, not the box")

    def test_a_failing_run_still_reports_the_real_pass_count(self) -> None:
        status, numerator, denominator = generator.python_status(self._counts(
            {"collected": 450, "pass": 447, "fail": 3, "exit": 1},
            {"collected": 7, "pass": 7, "fail": 0, "exit": 0}))
        self.assertEqual("FAIL", status)
        self.assertEqual((454, 457), (numerator, denominator),
                         "the original bug this guard replaces was a row reading FAIL (n/n)")


if __name__ == "__main__":
    unittest.main()
