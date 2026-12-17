"""Every document must state the same default-selection deck count as the data.

`DEFECTS.md` D6 recorded the re-pinned totals as "3,032 default B2+C1 eligible"
while `GATES.md` S9, `FINAL_READINESS.md` and `README.md` all said `3,020`
headwords / `3,043` senses, and the shipped data agrees with `3,020`. A stale pin
inside the defect ledger is the failure O6 itself describes — a number that no
longer matches what the suite measures.

The count is recomputed here from `data/vocabulary.json` with the same rule the
app uses (headwords, not family rows, not curated-archived, at least one sense in
`B2`/`C1`), cross-checked by the JavaScript suites that pin `3,020` / `3,043`.
"""

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SELECTION = {"B2", "C1"}


def is_archived(tags) -> bool:
    """The app hides a row only when its tags contain the exact `curation:archived` tag."""
    return "curation:archived" in (tags or [])


def normalized(number: str) -> int:
    return int(number.replace(",", "").replace(".", ""))


def measured():
    rows = json.loads((ROOT / "data" / "vocabulary.json").read_text(encoding="utf-8"))
    headwords = [row for row in rows if not row.get("familyHead")]
    active = [row for row in headwords if not is_archived(row.get("tags"))]
    eligible = [row for row in active
                if {sense.get("cefr") for sense in row.get("senses") or []} & SELECTION]
    senses = sum(len([sense for sense in row.get("senses") or [] if sense.get("cefr") in SELECTION])
                 for row in eligible)
    return len(headwords), len(active), len(eligible), senses


# Each pattern states where a document claims the default-selection size. A
# missing claim fails too: the report is supposed to say how big the deck is.
CLAIMS = {
    # D6 keeps the figure it recorded on 2026-11-08; the current value is stated
    # by its dated correction row (D27), which is what this guard must check.
    "audit/v100/DEFECTS.md": r"Corrected to `([\d,]+)` / `([\d,]+)`",
    "audit/v100/GATES.md": r"active focus deck = \*\*`([\d,]+)` headwords \(`([\d,]+)` senses\)\*\*",
    "audit/v100/FINAL_READINESS.md": r"default `B2\+C1` focus selection: `([\d,]+)` headwords / `([\d,]+)` senses",
    "README.md": r"mặc định chọn B2\+C1 \(([\d.]+) từ trọng tâm / ([\d.]+) nghĩa\)",
}


class AuditDocumentCountTests(unittest.TestCase):
    def setUp(self) -> None:
        self.headwords, self.active, self.eligible, self.senses = measured()

    def test_the_measured_deck_matches_the_javascript_pins(self) -> None:
        # tests/static-app.test.js and tests/v100-senses.test.js pin these values.
        self.assertEqual(self.headwords, 8112)
        self.assertEqual(self.active, 6841)
        self.assertEqual(self.eligible, 3020)
        self.assertEqual(self.senses, 3043)

    def test_every_document_states_the_measured_default_selection(self) -> None:
        problems = []
        for name, pattern in CLAIMS.items():
            text = (ROOT / name).read_text(encoding="utf-8")
            found = re.findall(pattern, text)
            if not found:
                problems.append(f"{name}: no default-selection claim matches {pattern!r}")
                continue
            for match in found:
                numbers = match if isinstance(match, tuple) else (match,)
                stated_headwords = normalized(numbers[0])
                if stated_headwords != self.eligible:
                    problems.append(f"{name}: states {stated_headwords} headwords, "
                                    f"the data has {self.eligible}")
                if len(numbers) > 1 and normalized(numbers[1]) != self.senses:
                    problems.append(f"{name}: states {normalized(numbers[1])} senses, "
                                    f"the data has {self.senses}")
        self.assertEqual([], problems, "stale default-selection counts:\n  " + "\n  ".join(problems))

    def test_the_historical_ledger_rows_keep_what_they_recorded(self) -> None:
        """A ledger records what was believed then; corrections are appended, not substituted."""
        text = (ROOT / "audit" / "v100" / "DEFECTS.md").read_text(encoding="utf-8")
        rows = {line.split("|")[1].strip(): line for line in text.splitlines()
                if line.startswith("| D") and line.count("|") > 2}
        self.assertIn("3,032", rows.get("D6", ""),
                      "D6 must keep the figure it recorded; the correction belongs in its own dated row")
        self.assertIn("157", rows.get("D25", ""),
                      "D25 must keep the figure it recorded; the correction belongs in its own dated row")
        self.assertIn("3,020", rows.get("D27 (new, 2026-11-09)", ""),
                      "the dated correction must state the current headword count")
        self.assertIn("158", rows.get("D28 (new, 2026-11-09)", ""),
                      "the dated correction must state the current open-ended count")

    def test_the_checklist_pass_totals_match_their_own_components(self) -> None:
        """A `PASS (n/n)` that no longer equals its parts is a stale claim, not a result.

        Round 5 left the Python row at `259/259` after the suite reached `261`, and the
        Node row at `221/221` after it reached `234`; the changelog check compared the
        two documents to each other, so neither went stale alone.
        """
        checklist = (ROOT / "audit" / "v100" / "FINAL_READINESS_CHECKLIST.md").read_text(encoding="utf-8")
        python_row = next((line for line in checklist.splitlines()
                           if "test_archive.py" in line and "unit tests" in line), None)
        self.assertIsNotNone(python_row, "the checklist must keep a Python test-suite row")
        unit = int(re.search(r"`(\d+)` unit tests", python_row).group(1))
        archive = int(re.search(r"`(\d+)` conversion/archive tests", python_row).group(1))
        # Read the status word and the counts, whatever the status is. Matching only
        # `PASS (n/n)` made this test impossible to recover from: a genuine failure wrote
        # `FAIL (381/383)` into the checklist and the regex then found nothing, so the audit
        # test errored on its own document instead of reporting the real state. The counts are
        # checkable either way, and the assertion below is about arithmetic, not about green.
        status = re.search(r"\[(x| )\] (PASS|FAIL) \((\d+) pass, (\d+) skipped, (\d+) fail(?:, (\d+) unmeasured)? of (\d+) declared\)", python_row)
        self.assertIsNotNone(status, "the Python row must name passes, skips, failures and the declared total")
        python_pass, python_skipped, python_fail = (int(status.group(i)) for i in (3, 4, 5))
        python_unmeasured = int(status.group(6) or 0)
        python_denominator = int(status.group(7))
        self.assertEqual(unit + archive, python_denominator,
                         "the Python row's declared total must be unit tests plus archive tests")
        self.assertEqual(python_denominator, python_pass + python_skipped + python_fail + python_unmeasured,
                         "every declared Python test must be accounted for as pass, skip, fail or unmeasured")
        self.assertEqual("x" if status.group(2) == "PASS" else " ", status.group(1),
                         "a checked box next to FAIL claims readiness the numbers deny")
        node_row = next((line for line in checklist.splitlines() if "Node test suites" in line), None)
        self.assertIsNotNone(node_row, "the checklist must keep a Node test-suite row")
        counts = [int(c.replace(",", "")) for c in re.findall(r"`[\w.-]+` \(`([\d,]+)`\)", node_row)]
        self.assertGreater(len(counts), 5, "the Node row must list each suite's count")
        node_status = re.search(r"\[(x| )\] (PASS|FAIL) \((\d+) pass, (\d+) skipped, (\d+) fail(?:, (\d+) unmeasured)? of (\d+) declared\)", node_row)
        self.assertIsNotNone(node_status, "the Node row must name passes, skips, failures and the declared total")
        self.assertEqual(sum(counts), int(node_status.group(7)),
                         "the Node row's declared total must be the sum of its per-suite counts")
        self.assertEqual(int(node_status.group(7)),
                         int(node_status.group(3)) + int(node_status.group(4)) + int(node_status.group(5))
                         + int(node_status.group(6) or 0),
                         "the Node row must account for every declared test it states")

    def test_the_changelog_totals_agree_with_the_checklist_and_their_own_parts(self) -> None:
        """Read the PR #86 follow-up block, not a later unrelated total in the changelog.

        Searching the whole unreleased section let the stale Round 9 figures pass
        because the test found a matching count in a later entry instead.
        """
        text = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
        current = text.split("\n## v1.0.0-rc10", 1)[0]
        follow_up_heading = "### PR #86 follow-up — exact-once learning-suite sharding (candidate only)"
        self.assertIn(follow_up_heading, current, "the current PR #86 verification section must exist")
        follow_up = current.split(follow_up_heading, 1)[1].split("\n### Round 8 —", 1)[0]
        checklist = (ROOT / "audit" / "v100" / "FINAL_READINESS_CHECKLIST.md").read_text(encoding="utf-8")
        row = next((line for line in checklist.splitlines()
                    if "test_archive.py" in line and "unit tests" in line), None)
        self.assertIsNotNone(row, "the checklist must keep a Python test-suite row")
        expected_python = int(re.search(r"`(\d+)` unit tests", row).group(1))
        self.assertNotIn("`unittest` **FAILED", follow_up,
                        "the measured Python run is red, so the generated block states a failure; the drift "
                        "check below compares numbers and would otherwise report a historical total")
        stated_python = re.search(r"`unittest` \*\*(\d+) OK\*\*", follow_up)
        self.assertIsNotNone(stated_python, "the PR #86 follow-up section must state the Python total")
        self.assertEqual(expected_python, int(stated_python.group(1)),
                         "the PR #86 changelog states a Python total the checklist does not")
        node_line = next((line for line in follow_up.splitlines()
                          if " skipped, " in line and "Node" in line), None)
        self.assertIsNotNone(node_line, "the PR #86 follow-up section must state the Node total")
        stated = re.search(r"\*\*(\d+) pass, (\d+) skipped, (\d+) fail\*\* \((\d+) declared", node_line)
        self.assertIsNotNone(stated, "the changelog's Node line must separate passes from skips")
        stated_pass, stated_skipped, stated_fail, stated_declared = (int(stated.group(i)) for i in (1, 2, 3, 4))
        parts = [int(number.replace(",", "")) for number in re.findall(r"`([\d,]+)`", node_line)]
        self.assertGreater(len(parts), 5, "the changelog must list each Node suite's count")
        self.assertEqual(sum(parts), stated_declared,
                         f"the changelog's per-suite numbers sum to {sum(parts)}, it declares {stated_declared}")
        self.assertEqual(stated_declared, stated_pass + stated_skipped + stated_fail,
                         "the changelog's Node line must account for every test it declares")


    def test_the_sense_source_records_state_the_verified_numbers_consistently(self) -> None:
        """Round-11 CodeRabbit finding: the final report wrote `4,844/4,084` for
        `audit_sense_sources.py --check` while the readiness records wrote
        `4,844/4,844`. Ground truth: the check verifies 100% of the 4,844
        SOURCE-LOCATOR-BACKED senses (exit 0); the remaining 4,084 senses are
        not assessed for this evidence class. Every record must state the same
        verified fraction (whitespace-normalised) and never the split-as-fraction."""
        documents = [
            ROOT / "audit" / "v100" / "FINAL_READINESS_CHECKLIST.md",
            ROOT / "audit" / "v100" / "stable-rebuild" / "FINAL_READINESS.md",
            ROOT / "audit" / "v100" / "stable-rebuild" / "FINAL_READINESS_CHECKLIST.md",
            ROOT / "audit" / "v100" / "stable-rebuild" / "evidence" / "session-2026-11-27" / "ROUND10-FINAL-REPORT.md",
        ]
        for document in documents:
            compact = document.read_text(encoding="utf-8").replace(" ", "")
            self.assertIn("4,844/4,844", compact,
                          f"{document.name} must state the verified sense-source fraction 4,844/4,844")
            self.assertNotIn("4,844/4,084", compact,
                             f"{document.name} must not present the assessed/not-assessed split as a fraction")


if __name__ == "__main__":
    unittest.main()
