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

The declared total is what a commit owns, so it does not move with the machine;
the observed split is what the run measured, so it is stated beside it rather
than folded into it. The row used to print `PASS (1288/1288)` while five cases
had been skipped for want of a browser - the count was a declaration wearing the
word "pass". Both numbers are in the cell now, and the round-trip test reads
them back.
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
    # Both cells are read, not assumed: the row states passes, skips, failures and the declared total
    # separately, and the reconstruction must carry the same split or the round-trip proves nothing.
    node_cell = _cell(node_row, "Node")
    python_cell = _cell(python_row, "Python")
    if node_cell[3] != declared:
        raise AssertionError(f"the checklist declares {declared} Node tests across its parts, the row says {node_cell[3]}")
    return {
        "node": node,
        "node_total": {"pass": node_cell[0], "declared": node_cell[3], "fail": node_cell[2],
                       "skipped": node_cell[1], "all_ok": node_cell[4] == "PASS",
                       "exit": {name: 0 for name in node}},
        "python": {
            "unit": {"collected": unit, "pass": python_cell[0], "fail": python_cell[2],
                     "skipped": python_cell[1], "exit": 0},
            "archive": {"collected": archive, "ran": archive, "pass": 0, "fail": 0, "skipped": 0, "exit": 0},
            "unit_files": unit_files,
        },
    }


CELL_RE = re.compile(
    r"\[(x| )\] (PASS|FAIL) \((\d+) pass, (\d+) skipped, (\d+) fail(?:, (\d+) unmeasured)? of (\d+) declared\)")


def _cell(row: str, label: str) -> tuple[int, int, int, int, str]:
    """`(pass, skipped, fail, declared, status)` from a generated checklist cell."""
    match = CELL_RE.search(row)
    if not match:
        raise AssertionError(f"the {label} row must state passes, skips, failures and a declared total")
    return (int(match.group(3)), int(match.group(4)), int(match.group(5)),
            int(match.group(7)), match.group(2))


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
        stated = f"`unittest` **{unit_total} OK**"
        self.assertIn(stated, changelog,
                      "the changelog must state the Python total the checklist states "
                      "(or, when the run is red, the FAILED clause the generator writes)")
        edited = changelog.replace(stated, f"`unittest` **{unit_total + 1} OK**")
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

    def test_a_stale_check_blames_the_environment_before_the_document(self) -> None:
        """Skip-honest suites mean a plain shell measures fewer passes, and that must be sayable.

        Twice in one session `--check` reported the generated counts stale in a shell without `NODE_PATH`,
        where the recorded numbers had been measured with it. Each time the file it recommended (`--write`)
        would have overwritten correct totals with degraded ones, because the difference was which optional
        dependencies the run could resolve. The gate cannot tell the two cases apart either, so it has to
        name its own environment on failure.
        """
        counts = {
            "node": {"only.test.mjs": {"pass": 1, "skipped": 0, "fail": 0, "total": 1, "exit": 0}},
            "node_total": {"pass": 1, "declared": 1, "fail": 0, "skipped": 0, "all_ok": True,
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
        self.assertNotEqual(0, completed.returncode, "the fixture counts are stale by construction")
        self.assertIn("this comparison ran with", completed.stderr,
                      f"a failing check must state its own measurement environment, got: {completed.stderr}")
        for axis in ("node=", "yaml=", "PyYAML="):
            self.assertIn(axis, completed.stderr, f"the environment note must name {axis}")
        self.assertIn("before running --write", completed.stderr,
                      "the note has to steer away from --write, which is the damage")

    def test_the_check_command_rejects_a_stale_changelog_block(self) -> None:
        """End to end: the gate CI runs must fail on a stale changelog.

        The counts come from a file, so this exercises the real command without
        running every suite. They deliberately differ from the documents' own
        figures, so the gate has something to reject.
        """
        counts = {
            "node": {"only.test.mjs": {"pass": 1, "skipped": 0, "fail": 0, "total": 1, "exit": 0}},
            "node_total": {"pass": 1, "declared": 1, "fail": 0, "skipped": 0, "all_ok": True,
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



class CountCellTests(unittest.TestCase):
    """`PASS` may not borrow the declared total as its numerator.

    The Node row read `PASS (1288/1288)` while the run had produced 1283 passes and 5 skips: five tests
    that did not run were reported as if they had. The Python row had the same shape with the opposite
    failure (item 27) and a checked box was printed next to `FAIL` regardless of the word beside it.
    """

    def _counts(self, node_total, python_pair=(464, 0, 0, 464)):
        unit, archive = python_pair[0] - 5, 5
        return {
            "node": {
                "a.test.mjs": {"pass": 1000, "skipped": 5, "fail": 0, "total": 1005, "exit": 0},
                "b.test.mjs": {"pass": 283, "skipped": 0, "fail": 0, "total": 283, "exit": 0},
            },
            "node_total": dict(node_total, all_ok=True, exit={"a.test.mjs": 0, "b.test.mjs": 0}),
            "python": {
                "unit": {"collected": unit, "pass": python_pair[0], "fail": python_pair[2],
                         "skipped": python_pair[1], "exit": 0},
                "archive": {"collected": archive, "pass": 0, "fail": 0, "skipped": 0, "exit": 0},
                "unit_files": 46,
            },
        }

    def test_skips_are_named_instead_of_being_reported_as_passes(self) -> None:
        text = generator.render(self._counts({"pass": 1283, "skipped": 5, "fail": 0, "declared": 1288}))
        self.assertIn("[x] PASS (1283 pass, 5 skipped, 0 fail of 1288 declared)", text)
        self.assertNotIn("(1288/1288)", text, "the declared total must not double as a pass count")

    def test_the_changelog_line_separates_passes_from_skips(self) -> None:
        text = generator.render_changelog(self._counts({"pass": 1283, "skipped": 5, "fail": 0, "declared": 1288}))
        self.assertIn("**1283 pass, 5 skipped, 0 fail** (1288 declared", text)
        self.assertNotIn("1288 pass", text)

    def test_a_shortfall_appears_as_unmeasured_and_unchecks_the_box(self) -> None:
        # The 5-tests-never-run case from item 27, seen through the cell: nothing failed, and the row is red.
        text = generator.render(self._counts({"pass": 1281, "skipped": 5, "fail": 0, "declared": 1288}))
        self.assertIn("[ ] FAIL (1281 pass, 5 skipped, 0 fail, 2 unmeasured of 1288 declared)", text)

    def test_a_failure_never_prints_a_checked_box(self) -> None:
        counts = self._counts({"pass": 1280, "skipped": 5, "fail": 3, "declared": 1288})
        counts["node"]["a.test.mjs"]["exit"] = 1
        text = generator.render(counts)
        self.assertIn("[ ] FAIL (1280 pass, 5 skipped, 3 fail", text)
        self.assertNotIn("[x] FAIL", text, "a checked box beside FAIL claims readiness the numbers deny")


class PythonRowBalanceTests(unittest.TestCase):
    """`pass + skipped + fail + unmeasured` must equal `declared` on a row that HAS skips.

    `unit['pass']` used to be `collected - fail`, which folds the skips into the pass count, and
    `count_cell` then subtracts them a second time: `unmeasured` went to -3 for a green run that had
    skipped three tests, the cell rendered `[ ] FAIL` beside a `python_status` of `PASS`, and the
    accounting identity `test_audit_document_counts` asserts held only because nothing had ever
    skipped. The generator now counts a skip as a skip on both rows, and this pair pins it from both
    sides: the balanced row, and the old numerator fed back in as a negative control.
    """

    @staticmethod
    def _counts(unit_pass: int, unit_skipped: int, unit_collected: int) -> dict:
        return {
            "node": {"a.test.mjs": {"pass": 10, "skipped": 0, "fail": 0, "total": 10, "exit": 0}},
            "node_total": {"pass": 10, "skipped": 0, "fail": 0, "declared": 10,
                           "all_ok": True, "exit": {"a.test.mjs": 0}},
            "python": {
                "unit": {"collected": unit_collected, "pass": unit_pass, "fail": 0,
                         "skipped": unit_skipped, "exit": 0},
                "archive": {"collected": 5, "ran": 5, "pass": 5, "fail": 0, "skipped": 0, "exit": 0},
                "unit_files": 46,
            },
        }

    @staticmethod
    def _python_row(counts: dict) -> str:
        return next(line for line in generator.render(counts).splitlines() if "test_archive.py" in line)

    def test_a_green_run_that_skipped_renders_a_checked_row_that_balances(self) -> None:
        counts = self._counts(unit_pass=495, unit_skipped=3, unit_collected=498)
        status, numerator, denominator = generator.python_status(counts)
        self.assertEqual(("PASS", 500, 503), (status, numerator, denominator),
                         "the numerator counts passes only: the three skips are added back by the cell, "
                         "and the denominator stays the declaration")
        row = self._python_row(counts)
        self.assertIn("[x] PASS (500 pass, 3 skipped, 0 fail of 503 declared)", row)
        match = CELL_RE.search(row)
        passed, skipped, failed = int(match.group(3)), int(match.group(4)), int(match.group(5))
        unmeasured = int(match.group(6) or 0)
        declared = int(match.group(7))
        self.assertEqual(declared, passed + skipped + failed + unmeasured,
                         "every declared test is a pass, a skip, a failure or unmeasured — nothing else")
        self.assertEqual(declared, 498 + 5, "the denominator is the declaration, skips included")

    def test_a_pass_count_that_includes_the_skips_is_rejected(self) -> None:
        # Negative control for the test above: the OLD numerator (`collected - fail`, i.e. 498 for a
        # 498-test suite that skipped 3) fed straight in. It counts the three skips a second time,
        # `unmeasured` goes negative, and the cell must go red. If this assertion ever flips to a
        # checked box, the double count is back.
        counts = self._counts(unit_pass=498, unit_skipped=3, unit_collected=498)
        row = self._python_row(counts)
        self.assertIn("[ ] FAIL (503 pass, 3 skipped, 0 fail of 503 declared)", row)
        self.assertNotIn("unmeasured", row,
                         "a negative remainder prints no tail; the unchecked box is the signal")


if __name__ == "__main__":
    unittest.main()
