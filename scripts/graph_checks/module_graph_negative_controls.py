"""Negative controls for scripts/validate_module_graph.py.

Each test copies the real application tree to a temporary directory, seeds exactly one
defect, and requires the validator to reject it with the expected reason. The clean copy
must pass. Without these controls a validator that silently accepts everything would
still show a green build.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VALIDATOR = ROOT / "scripts" / "validate_module_graph.py"


class ModuleGraphNegativeControls(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        (self.root / "scripts").mkdir()
        shutil.copy(VALIDATOR, self.root / "scripts" / "validate_module_graph.py")
        shutil.copytree(ROOT / "src" / "app", self.root / "src" / "app")
        self.app = self.root / "src" / "app"

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def run_validator(self) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(self.root / "scripts" / "validate_module_graph.py")],
                              cwd=self.root, capture_output=True, text=True)

    def replace_in(self, rel: str, old: str, new: str) -> None:
        path = self.app / rel
        text = path.read_text(encoding="utf-8")
        self.assertEqual(text.count(old), 1, f"anchor for the seeded defect must be unique in {rel}")
        path.write_text(text.replace(old, new, 1), encoding="utf-8")

    def test_the_real_tree_passes(self) -> None:
        result = self.run_validator()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("module graph ok", result.stdout)

    def test_a_removed_import_is_rejected(self) -> None:
        # study-plan.js calls isDue, imported from scheduler.js. Without the import the
        # flattened build would still work, so only this check catches it.
        self.replace_in("domain/study-plan.js", "import { isDue } from './scheduler.js';\n", "")
        result = self.run_validator()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("'isDue' from domain/scheduler.js without importing it", result.stderr)

    def test_an_unexported_name_is_rejected(self) -> None:
        self.replace_in("domain/study-plan.js", "import { isDue } from './scheduler.js';",
                        "import { isDue, notAnExport } from './scheduler.js';")
        result = self.run_validator()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("'notAnExport' is not exported by domain/scheduler.js", result.stderr)

    def test_a_flattening_collision_is_rejected(self) -> None:
        path = self.app / "ui" / "format.js"
        path.write_text(path.read_text(encoding="utf-8") + "\nexport function escapeHtml(value) { return String(value); }\n",
                        encoding="utf-8")
        result = self.run_validator()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("'escapeHtml' is also declared in core/state-and-storage.js", result.stderr)

    def test_an_unlisted_module_is_rejected(self) -> None:
        (self.app / "ui" / "orphan.js").write_text("export const ORPHAN = 1;\n", encoding="utf-8")
        result = self.run_validator()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ui/orphan.js", result.stderr)

    def test_a_new_import_cycle_is_rejected_until_reviewed(self) -> None:
        # search.js and study-plan.js import each other: a cycle not in KNOWN_CYCLES.
        search = self.app / "domain" / "search.js"
        search.write_text(search.read_text(encoding="utf-8")
                          + "\nimport { meaningConcealed } from './study-plan.js';\nexport const probeSearch = meaningConcealed;\n",
                          encoding="utf-8")
        study = self.app / "domain" / "study-plan.js"
        study.write_text(study.read_text(encoding="utf-8")
                         + "\nimport { probeSearch } from './search.js';\nexport const probeStudy = probeSearch;\n",
                         encoding="utf-8")
        result = self.run_validator()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("new import cycle, not reviewed", result.stderr)


if __name__ == "__main__":
    unittest.main()
