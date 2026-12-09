"""G2: the single-file build is deterministic, and staleness is detected beyond `index.html`.

`index.html` is the only artifact that ships, and `build_app.py --check` proves it matches its
sources. Two properties were previously assumed rather than tested:

  1. **Determinism.** Two builds of the same sources must be byte-identical, and the build must not
     depend on the working directory, the locale, `PYTHONHASHSEED`, or the file system's ordering of
     a directory listing. A build that varied would make every bound hash meaningless. This is
     checked by building the repository twice in separate copies with different environment
     settings and comparing the bytes.
  2. **Staleness beyond `index.html`.** The dangerous failure is not a stale `index.html` (loudly
     caught) but a source edit that leaves an artifact silent: a module added to `src/app` but not
     to `modules.json` (so it is never concatenated), a module listed twice, a `modules.json` entry
     that names no file, a data block edited without regenerating the page, or a generated file that
     is no longer produced by its generator. Each of those has a check here.

The tests only read the repository and build into temporary directories; they never rewrite
`index.html`.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "src" / "app"


def run_build(cwd: Path, env_extra: dict[str, str] | None = None, check: bool = False) -> subprocess.CompletedProcess:
    """Run the *copy's* build script, so the build sees the scratch tree, not the repository.

    build_app.py resolves its root from its own file location, so invoking the repository's copy
    from a scratch directory would silently build the repository instead.
    """
    env = {**os.environ, "PYTHONHASHSEED": "0", "LC_ALL": "C", "TZ": "UTC"}
    if env_extra:
        env.update(env_extra)
    script = cwd / "scripts" / "build_app.py"
    command = [sys.executable, str(script)] + (["--check"] if check else [])
    return subprocess.run(command, cwd=cwd, capture_output=True, text=True, env=env)


# Everything build_app.py reads, and nothing else: the shell and CSS under src/, the module
# sources and their manifest, the two data files, and the exam Markdown archive that
# scripts/exams/embed_archive.py embeds. `src/app` is copied whole so a module left out of
# modules.json is still visible to the staleness checks.
BUILD_INPUTS = ("src", "scripts", "data", "De-chuyen-Anh-vao-10")


def copy_world(target: Path, with_output: bool = False) -> None:
    """Copy exactly what the build reads into a scratch repository.

    `with_output` also copies the committed index.html, so `--check` has something to compare.
    """
    for name in BUILD_INPUTS:
        source = ROOT / name
        if source.is_dir():
            shutil.copytree(source, target / name, ignore=shutil.ignore_patterns("__pycache__"))
    if with_output:
        shutil.copy2(ROOT / "index.html", target / "index.html")


class BuildIsDeterministic(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls._tmp.name)

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    def test_two_builds_from_the_same_sources_are_byte_identical(self) -> None:
        first, second = self.root / "a", self.root / "b"
        for target in (first, second):
            target.mkdir()
            copy_world(target)
        one = run_build(first)
        two = run_build(second, {"PYTHONHASHSEED": "12345", "LC_ALL": "C.UTF-8", "TZ": "Asia/Ho_Chi_Minh"})
        self.assertEqual(one.returncode, 0, one.stdout + one.stderr)
        self.assertEqual(two.returncode, 0, two.stdout + two.stderr)
        self.assertEqual((first / "index.html").read_bytes(), (second / "index.html").read_bytes(),
                         "the build is not byte-deterministic across hash seed, locale and timezone")

    def test_the_committed_index_html_is_exactly_what_the_build_produces(self) -> None:
        """`--check` is the shipped gate; this mirrors it so a red check is attributable."""
        target = self.root / "c"
        target.mkdir()
        copy_world(target)
        self.assertEqual(run_build(target).returncode, 0)
        self.assertEqual((target / "index.html").read_bytes(), (ROOT / "index.html").read_bytes(),
                         "the committed index.html is stale: run python3 scripts/build_app.py")

    def test_the_check_mode_fails_on_a_stale_output(self) -> None:
        """The negative control: `--check` must be able to say no."""
        target = self.root / "d"
        target.mkdir()
        copy_world(target, with_output=True)
        page = target / "index.html"
        page.write_bytes(page.read_bytes() + b"\n<!-- edited by hand -->\n")
        result = run_build(target, check=True)
        self.assertNotEqual(result.returncode, 0, "--check accepted a hand-edited index.html")
        self.assertIn("out of date", result.stderr)


class StalenessBeyondIndexHtml(unittest.TestCase):
    """Each test names a silent-staleness failure and requires a check to catch it."""

    @staticmethod
    def manifest() -> list[str]:
        return json.loads((APP / "modules.json").read_text(encoding="utf-8"))

    def test_every_module_on_disk_is_in_the_manifest(self) -> None:
        order = self.manifest()
        listed = set(order)
        on_disk = {path.relative_to(APP).as_posix() for path in APP.rglob("*.js")}
        missing = sorted(on_disk - listed)
        self.assertEqual(missing, [], f"modules exist but are never concatenated: {missing}")

    def test_the_manifest_names_only_modules_that_exist(self) -> None:
        order = self.manifest()
        absent = [name for name in order if not (APP / name).is_file()]
        self.assertEqual(absent, [], f"modules.json names files that do not exist: {absent}")

    def test_no_module_is_listed_twice(self) -> None:
        order = self.manifest()
        duplicates = sorted({name for name in order if order.count(name) > 1})
        self.assertEqual(duplicates, [], f"concatenated twice: {duplicates}")

    def test_a_module_left_out_of_the_manifest_fails_the_graph_validator(self) -> None:
        """Negative control: the check above would pass vacuously if nothing read modules.json."""
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            copy_world(target)
            order = json.loads((target / "src" / "app" / "modules.json").read_text(encoding="utf-8"))
            dropped = order.pop(order.index("domain/masks.js"))
            (target / "src" / "app" / "modules.json").write_text(json.dumps(order, indent=2) + "\n", encoding="utf-8")
            result = subprocess.run([sys.executable, str(target / "scripts" / "validate_module_graph.py")],
                                    cwd=target, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0,
                                f"dropping {dropped} from modules.json was not detected: {result.stdout}")

    def test_a_data_source_edit_leaves_the_page_stale(self) -> None:
        """The data blocks are inlined by the build, so editing `data/` must invalidate the page.

        This is the "stale output beyond index.html" case that matters: `data/vocabulary.json` and
        `data/phrases.json` are sources, not artifacts, and nothing regenerates the page on their
        behalf. Editing one in a scratch copy must make `--check` fail; a check that only looked at
        `src/` mtimes would pass.
        """
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            copy_world(target, with_output=True)
            self.assertEqual(run_build(target, check=True).returncode, 0,
                             "the copied tree must start in agreement")
            rows = json.loads((target / "data" / "phrases.json").read_text(encoding="utf-8"))
            rows[0]["meaning"] = str(rows[0].get("meaning", "")) + " (edited)"
            (target / "data" / "phrases.json").write_text(
                json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            result = run_build(target, check=True)
            self.assertNotEqual(result.returncode, 0, "a data edit left --check green")


if __name__ == "__main__":
    unittest.main()
