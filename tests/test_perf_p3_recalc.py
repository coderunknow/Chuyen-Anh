"""The committed P3 artifact must survive independent recalculation.

scripts/recalc_p3_ab.py recomputes every published summary in
docs/perf/P3_AB_2026-12-26.json from its retained raw samples with a separate
implementation. These tests pin both directions: the committed artifact
recalculates clean, and a tampered copy is rejected (the negative control that
keeps the recalculation honest).
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "recalc_p3_ab.py"
ARTIFACT = ROOT / "docs" / "perf" / "P3_AB_2026-12-26.json"


def run_recalc(path: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(SCRIPT), str(path)],
        cwd=ROOT, capture_output=True, text=True, timeout=120, check=False,
    )


class PerfP3RecalculationTests(unittest.TestCase):
    def test_committed_artifact_recalculates_with_zero_mismatches(self) -> None:
        result = run_recalc(ARTIFACT)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("mismatches=0", result.stdout)

    def test_tampered_artifact_is_rejected(self) -> None:
        data = json.loads(ARTIFACT.read_text(encoding="utf-8"))
        data["runs"][0]["results"][0]["pairedMedianDeltaMs"] += 1
        with tempfile.TemporaryDirectory() as tmp:
            tampered = Path(tmp) / "tampered.json"
            tampered.write_text(json.dumps(data), encoding="utf-8")
            result = run_recalc(tampered)
        self.assertNotEqual(result.returncode, 0, "a shifted paired median must fail recalculation")
        self.assertIn("mismatches=", result.stdout)


if __name__ == "__main__":
    unittest.main()
