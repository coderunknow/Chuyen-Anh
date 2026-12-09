"""Negative controls for scripts/evidence_manifest.py: each tamper must fail --check.

Deliberately NOT named test_*.py: the Python discovery total is pinned at 360
(CHANGELOG PR #86, checklist). CI runs this file as its own explicit step:
  python3 tests/evidence_manifest_controls.py
It runs on temporary copies, never on the repository, so a failing control cannot
change the committed evidence.
"""
import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("evidence_manifest", ROOT / "scripts" / "evidence_manifest.py")
em = importlib.util.module_from_spec(spec)
spec.loader.exec_module(em)


class EvidenceManifestControls(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        (self.tmp / "index.html").write_text("<html>build</html>", encoding="utf-8")
        (self.tmp / "gen.py").write_text("print('gen')", encoding="utf-8")
        (self.tmp / "src").mkdir()
        (self.tmp / "src" / "a.js").write_text("export const a = 1;", encoding="utf-8")
        (self.tmp / "out.json").write_text('{"v": 1}', encoding="utf-8")
        self.manifest = self.tmp / "MANIFEST.json"
        build = {"buildSha256": em.sha256_file(self.tmp / "index.html"),
                 "buildBytes": (self.tmp / "index.html").stat().st_size}
        entry = {"path": "out.json", "sha256": em.sha256_file(self.tmp / "out.json"),
                 "bytes": (self.tmp / "out.json").stat().st_size, "generator": "gen.py",
                 "generatorSha256": em.sha256_file(self.tmp / "gen.py"), "inputs": ["src"],
                 "inputsSha256": em.inputs_digest(["src"], self.tmp), "buildSha256": build["buildSha256"],
                 "buildBytes": build["buildBytes"]}
        self.manifest.write_text(json.dumps({"schema": 1, "entries": [entry]}), encoding="utf-8")

    def test_an_ignored_build_product_does_not_change_the_inputs_digest(self):
        """Regression: the digest used to hash gitignored files, so it could never match in CI.

        tests/.shards/ is a gitignored build product. A working tree where shards had been
        generated hashed differently from a clean checkout, so --check passed on the machine that
        recorded the manifest and failed in CI - and the failure read as a stale artifact rather
        than as a bad digest. An input digest must describe what git delivers.
        """
        import subprocess
        # A git repository whose .gitignore hides the generated directory under the input.
        repo = Path(tempfile.mkdtemp())
        (repo / "src").mkdir()
        (repo / "src" / "a.js").write_text("export const a = 1;", encoding="utf-8")
        (repo / ".gitignore").write_text("src/generated/\n", encoding="utf-8")
        subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
        clean = em.inputs_digest(["src"], repo)

        # Now generate the ignored artifact, exactly as the shard generator would.
        (repo / "src" / "generated").mkdir()
        (repo / "src" / "generated" / "part1.cjs").write_text("// generated", encoding="utf-8")
        after = em.inputs_digest(["src"], repo)
        self.assertEqual(clean, after, "a gitignored file must not enter the inputs digest")

        # A tracked file added inside the same directory must still be hashed.
        (repo / "src" / "b.js").write_text("export const b = 2;", encoding="utf-8")
        self.assertNotEqual(clean, em.inputs_digest(["src"], repo),
                            "a tracked file must still change the digest")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_check(self):
        return em.check(self.manifest, self.tmp)

    def test_untouched_copy_passes(self):
        failures, unbound = self.run_check()
        self.assertEqual(failures, [])
        self.assertEqual(unbound, [])

    def test_edited_artifact_fails(self):
        (self.tmp / "out.json").write_text('{"v": 2}', encoding="utf-8")
        failures, _ = self.run_check()
        self.assertTrue(any("bytes or sha256 differ" in f for f in failures), failures)

    def test_changed_generator_fails(self):
        (self.tmp / "gen.py").write_text("print('changed')", encoding="utf-8")
        failures, _ = self.run_check()
        self.assertTrue(any("generator gen.py changed" in f for f in failures), failures)

    def test_missing_generator_fails(self):
        (self.tmp / "gen.py").unlink()
        failures, _ = self.run_check()
        self.assertTrue(any("generator gen.py is missing" in f for f in failures), failures)

    def test_changed_declared_input_fails(self):
        (self.tmp / "src" / "a.js").write_text("export const a = 2;", encoding="utf-8")
        failures, _ = self.run_check()
        self.assertTrue(any("declared inputs changed" in f for f in failures), failures)

    def test_build_change_makes_bound_artifact_stale(self):
        (self.tmp / "index.html").write_text("<html>new build</html>", encoding="utf-8")
        failures, _ = self.run_check()
        self.assertTrue(any("built against a different index.html" in f for f in failures), failures)

    def test_unbound_build_dependent_artifact_fails(self):
        # Stale provenance (no build binding) must fail, not pass as "unbound".
        data = json.loads(self.manifest.read_text(encoding="utf-8"))
        data["entries"][0]["buildSha256"] = None
        self.manifest.write_text(json.dumps(data), encoding="utf-8")
        failures, unbound = self.run_check()
        self.assertTrue(any("no build binding" in f for f in failures), failures)
        self.assertEqual(unbound, [])

    def test_build_binding_to_a_different_build_fails(self):
        data = json.loads(self.manifest.read_text(encoding="utf-8"))
        data["entries"][0]["buildSha256"] = "0" * 64
        self.manifest.write_text(json.dumps(data), encoding="utf-8")
        failures, _ = self.run_check()
        self.assertTrue(any("built against a different index.html" in f for f in failures), failures)

    def test_committed_manifest_is_current(self):
        failures, _ = em.check()
        self.assertEqual(failures, [], "committed evidence manifest must match the repository")


if __name__ == "__main__":
    unittest.main(verbosity=2)
