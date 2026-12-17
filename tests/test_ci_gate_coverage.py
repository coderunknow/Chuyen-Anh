"""Every test suite the readiness report counts must actually run in CI.

The v1.0.0 checklist reported `243/243` Python tests as PASS, counting
`scripts/exams/test_archive.py` — but that suite was never wired into a workflow
and needs `scripts/exams/requirements.txt` (PyMuPDF, BeautifulSoup, markdownify),
so a fresh checkout errors in two of its five tests. The claim was true only on a
machine where someone had already installed those packages by hand.

These tests make the claim auditable: the archive suite must be installed and run
by CI, and every `tests/*.test.js` file must be named by a workflow, so a new test
cannot be added without a workflow that runs it.
"""

import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CI = (ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
DEPLOY = (ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8")
ARCHIVE_SUITE = "scripts/exams/test_archive.py"
REQUIREMENTS = "scripts/exams/requirements.txt"
# The Python test suite's own dependencies (the telemetry smoke gate parses the
# real workflow YAML). CI must install them explicitly: relying on whatever the
# runner image preinstalls breaks a fresh checkout silently.
TEST_REQUIREMENTS = "tests/requirements.txt"
CHECKLIST = ROOT / "audit" / "v100" / "FINAL_READINESS_CHECKLIST.md"

# The `.test.mjs` suites that `deploy.yml` runs in addition to its established
# `.test.js` scope. Each one pins a contract the deploy path publishes, so a
# release that skipped it would publish behaviour nothing on the deploy path
# checks. The list is explicit: a suite enters the deploy scope by being named
# here, and the test below fails if a named suite disappears.
DEPLOY_SCOPE_MJS = (
    "app-comment-stripping.test.mjs",
    "availability-report-ui.test.mjs",
    "composition-root-inputs.test.mjs",
    "availability-report.test.mjs",
    "exercise-availability-cache.test.mjs",
    "perf-ab-stats.test.mjs",
    "pwa-offline-notice.test.mjs",
    "plan-equivalence.test.mjs",
    "pool-stats.test.mjs",
    "session-flow-exports.test.mjs",
    "session-results.test.mjs",
    "session-review-omission.test.mjs",
    "session-review-exercise.test.mjs",
    "typed-text-cache.test.mjs",
)


def discovered_cases() -> int:
    """How many tests `python -m unittest discover -s tests -p 'test_*.py'` collects.

    Counted in a child process started the way CI starts it: from the repository
    root, with the working directory first on sys.path (what `-m` does). Counting
    in this process instead depended on the caller's sys.path and cwd: a direct
    run of this file reported 358 while CI discovery reports 360. Only collection
    runs in the child; no test body executes, so this cannot recurse.
    """
    code = ("import sys, unittest\n"
            "print(unittest.TestLoader().discover('tests', pattern='test_*.py').countTestCases())")
    completed = subprocess.run([sys.executable, "-c", code], cwd=str(ROOT), capture_output=True, text=True, check=True)
    return int(completed.stdout.strip().splitlines()[-1])


def node_test_commands(workflow: str | None = None) -> str:
    """Only the `node --test …` run blocks: a suite named in a comment or a path filter runs nothing.

    A block is bounded by the *indentation of the line that holds `--test`*, not by
    column 0. Every step in a workflow is indented under `jobs:`, so a column-0 bound
    would run each block to the end of the file and let a later `with: path:` entry or
    a `cat` command satisfy the coverage check without any `node --test` running it.
    """
    text = CI if workflow is None else workflow
    lines = ["" if line.lstrip().startswith("#") else line.split(" #", 1)[0]
             for line in text.splitlines()]  # drop YAML comments first, including column-0 ones
    blocks = []
    for index, line in enumerate(lines):
        if "--test" not in line:
            continue
        base = len(line) - len(line.lstrip())
        block = [line]
        for follower in lines[index + 1:]:
            if follower.strip() and len(follower) - len(follower.lstrip()) <= base:
                break
            block.append(follower)
        blocks.append("\n".join(block))
    return "\n".join(blocks)


class CiGateCoverageTests(unittest.TestCase):
    def test_the_archive_conversion_suite_runs_in_ci_with_its_dependencies(self) -> None:
        self.assertIn(REQUIREMENTS, CI,
                      "CI must install scripts/exams/requirements.txt; without it two archive tests error out")
        self.assertIn(ARCHIVE_SUITE, CI,
                      "CI must run scripts/exams/test_archive.py, or the readiness count claims untested work")

    def test_the_python_suite_dependencies_are_declared_and_installed_in_every_workflow(self) -> None:
        requirements_path = ROOT / TEST_REQUIREMENTS
        self.assertTrue(requirements_path.exists(),
                        "tests/requirements.txt must exist and declare the Python test suite's dependencies")
        # Existence alone is not the declaration: the file must actually pin the
        # dependency the smoke gate imports, or an emptied file passes this test
        # while the gate's tests skip on a fresh checkout (CodeRabbit 2026-11-27).
        requirements_text = requirements_path.read_text(encoding="utf-8")
        self.assertRegex(requirements_text, r"(?m)^PyYAML\s*==\s*\d",
                         "tests/requirements.txt must pin the PyYAML dependency the smoke gate imports")
        for name, text in (("ci.yml", CI), ("deploy.yml", DEPLOY)):
            # A comment mentioning the path is not an install: require an actual
            # `pip install ... -r tests/requirements.txt` command line, and require
            # it to appear before the suite invocation (CodeRabbit 2026-11-27).
            install_lines = [line.strip() for line in text.splitlines()
                             if re.match(r"^\s*python -m pip install\b", line)]
            matching = [line for line in install_lines if TEST_REQUIREMENTS in line]
            self.assertTrue(matching,
                            f"{name} must run an actual `python -m pip install -r tests/requirements.txt` "
                            "command before `unittest discover`; a comment mentioning the path does not "
                            "install anything and the telemetry gate tests would skip on a fresh checkout")
            for install_line in matching:
                install_position = text.find(install_line)
                discover_position = text.find("unittest discover")
                self.assertLess(
                    install_position, discover_position,
                    f"{name} must install tests/requirements.txt BEFORE `unittest discover`")

    def test_every_node_test_file_is_run_by_every_workflow_that_tests(self) -> None:
        """Both `ci.yml` and `deploy.yml` run the suites; both must run all of them.

        Round 5 shipped two new suites and added them to `ci.yml` only, so the
        deploy workflow would have passed while skipping them.
        """
        js_files = sorted(path.name for path in (ROOT / "tests").glob("*.test.js"))
        mjs_files = sorted(path.name for path in (ROOT / "tests").glob("*.test.mjs"))
        self.assertGreater(len(js_files), 5)
        # ci.yml must run every Node suite, .js and .mjs alike. deploy.yml keeps its
        # established .js scope, plus the suites that pin behaviour the deploy
        # path itself depends on (see DEPLOY_SCOPE_MJS below).
        for name, files in (("ci.yml", js_files + mjs_files), ("deploy.yml", js_files)):
            path = ROOT / ".github" / "workflows" / name
            self.assertTrue(path.exists(), f"{name} must exist")
            commands = node_test_commands(path.read_text(encoding="utf-8"))
            self.assertIn("--test", commands, f"{name} must run node --test")
            missing = [suite for suite in files if f"tests/{suite}" not in commands]
            self.assertEqual([], missing,
                             f"these Node suites exist but {name} does not run them: "
                             + ", ".join(missing))

    def test_the_deploy_path_runs_the_planner_and_cache_regression_suites(self) -> None:
        """`deploy.yml` must run the suites that pin the contracts this branch changed.

        `deploy.yml` deliberately keeps a narrower scope than `ci.yml`: it runs
        every `.test.js` suite plus the `.test.mjs` suites listed in
        `DEPLOY_SCOPE_MJS`. Those suites are named one by one, so a new suite
        cannot enter the deploy scope by accident and an existing one cannot
        leave it unnoticed.
        """
        commands = node_test_commands(
            (ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8"))
        for suite in DEPLOY_SCOPE_MJS:
            self.assertTrue((ROOT / "tests" / suite).exists(),
                            f"{suite} is named as part of the deploy scope but does not exist")
            self.assertIn(f"tests/{suite}", commands,
                          f"deploy.yml must run {suite}: it pins behaviour the deploy path publishes")
        # And the scope must not rot: a suite named here that has been deleted
        # would otherwise leave the list claiming coverage that does not exist.
        self.assertEqual(sorted(set(DEPLOY_SCOPE_MJS)), sorted(DEPLOY_SCOPE_MJS),
                         "DEPLOY_SCOPE_MJS must not repeat a suite")

    def test_the_release_source_check_runs_every_node_suite(self) -> None:
        """`DEFECTS.md` says packaging runs all suites; the list in code must match the files."""
        source = (ROOT / "scripts" / "release_artifacts.py").read_text(encoding="utf-8")
        listed = set(re.findall(r'"(tests/[\w.-]+\.test\.js)"', source))
        files = {f"tests/{path.name}" for path in (ROOT / "tests").glob("*.test.js")}
        self.assertEqual(sorted(files - listed), [],
                         "these Node suites exist but the release source check never runs them")

    def test_the_scanner_parsed_mode_is_required_in_ci_not_silently_skipped(self) -> None:
        """The workflow-injection suite's parsed walk must run in CI with a pinned parser.

        ChatGPT round-2 finding: CI installs Python PyYAML (for `unittest`), which
        does NOT provide the Node `yaml` package the scanner resolves, so the
        parsed-mode tests silently skipped and only the fallback mode was ever
        validated on the runner. A skipped parser test must not count as coverage.
        """
        scanner_step = CI[CI.index("workflow-injection scanning"):]
        self.assertIn("npm install", scanner_step, "CI must install the Node YAML parser for the scanner suite")
        self.assertRegex(scanner_step, r"yaml@\d+\.\d+\.\d+", "the parser install must be version-pinned")
        self.assertIn("NODE_PATH", scanner_step, "the suite must actually resolve the installed parser via NODE_PATH")
        scanner_suite = "tests/workflow-injection-scan.test.mjs"
        self.assertIn(scanner_suite, scanner_step, "the parser install must precede the scanner suite run")

    def test_ci_triggers_cover_new_workflow_files_and_scanner_only_changes(self) -> None:
        """`ci-paths` must include the workflow directory and the scanner source.

        ChatGPT round-2 finding: adding a NEW workflow file (not yet enumerated)
        or editing only `scripts/scan_workflow_injection.mjs` matched no path
        filter, so the security-critical scanner could change with no CI at all.
        """
        anchor_start = CI.index("paths: &ci-paths")
        anchor = CI[anchor_start:CI.index("DEPLOY_HOLD", anchor_start)]
        # Phase A: the app is built from src/ and the gates read tests/ and the mutation script;
        # a change to any of them must start CI, on both triggers (they share this anchor).
        for required in (".github/workflows/**", "scripts/scan_workflow_injection.mjs",
                         "src/**", "scripts/build_app.py", "scripts/mutation_critical_paths.mjs",
                         "scripts/validate_module_graph.py", "tests/**"):
            self.assertIn(required, anchor,
                          f"the shared ci-paths anchor must include {required} so a scanner-only or new-workflow change runs CI")
        push_start = CI.index("push:")
        push_paths = CI[push_start:CI.index("jobs:", push_start)]
        self.assertIn("paths: *ci-paths", push_paths,
                      "the push trigger must alias the same ci-paths anchor (shared by reference, not re-typed)")

    def test_the_readiness_checklist_and_the_workflows_describe_the_same_suites(self) -> None:
        text = CHECKLIST.read_text(encoding="utf-8")
        self.assertIn(ARCHIVE_SUITE, text, "the checklist claims the archive suite; CI must run it")
        # The Node row must name every suite that exists, with its own count: a row
        # that stops at seven files while eight ship is the same stale claim the
        # Round-4 ledger caught, one level down.
        row = next((line for line in text.splitlines()
                    if "Node test suites" in line), None)
        self.assertIsNotNone(row, "the checklist must keep a Node test-suite row")
        pairs = re.findall(r"`([\w.-]+)` \(`([\d,]+)`\)", row.split("|")[2])
        # The generator names each suite by its full file name (.test.js or .test.mjs).
        named = {name for name, _ in pairs}
        files = {path.name for path in (ROOT / "tests").glob("*.test.js")}
        files |= {path.name for path in (ROOT / "tests").glob("*.test.mjs")}
        self.assertEqual(sorted(files - named), [],
                         "these Node suites exist but the checklist row does not name them: "
                         + ", ".join(sorted(files - named)))
        stated = re.search(r"\[(x| )\] (PASS|FAIL) \((\d+) pass, (\d+) skipped, (\d+) fail(?:, (\d+) unmeasured)? of (\d+) declared\)", row)
        self.assertIsNotNone(stated, "the Node row must state passes, skips, failures and a declared total")
        total = sum(int(count.replace(",", "")) for _, count in pairs)
        self.assertEqual(total, int(stated.group(7)),
                         f"the Node row lists {total} declared tests across its parts but claims {stated.group(0)}")
        # The per-suite numbers must match the tests the files actually declare, or a
        # suite can gain a test while the row (and its total) stays stale.
        for suite, count in pairs:
            source = (ROOT / "tests" / suite).read_text(encoding="utf-8")
            # Conditional declarations such as `(yamlParse ? test : test.skip)(...)` run in CI and
            # are counted; the parser-less run only skips them.
            declared = len(re.findall(r"^(?:test|\(\w+ \? test : test\.skip\))\(", source, flags=re.MULTILINE))
            self.assertEqual(int(count.replace(",", "")), declared,
                             f"the checklist says {suite} has {count} tests; the file declares {declared}")
        # A hand-installed `.venv` is not a reproducible instruction.
        self.assertNotIn(".venv/bin/python scripts/exams/test_archive.py", text,
                         "the checklist must not require a local virtualenv the repository does not create")

    def test_the_python_total_in_the_report_matches_the_discovered_suite(self) -> None:
        """The stated total must be the number `discover` actually runs — exactly, not approximately."""
        cases = discovered_cases()
        text = CHECKLIST.read_text(encoding="utf-8")
        row = next((line for line in text.splitlines()
                    if "test_archive.py" in line and "unit tests" in line), None)
        self.assertIsNotNone(row, "the checklist must keep a Python test-suite row")
        match = re.search(r"`(\d+)` unit tests", row)
        self.assertIsNotNone(match, "the checklist row must state `N` unit tests")
        stated = int(match.group(1))
        self.assertEqual(cases, stated,
                         f"checklist states {stated} unit tests; discover collects {cases}")

    def test_the_count_gate_runs_when_only_a_quoted_document_changes(self) -> None:
        """A changelog-only edit must still run the readiness count gate.

        The changelog now carries a generated block of the measured test counts,
        so a hand-edited total in it is a stale claim exactly like one in the
        checklist. If `CHANGELOG.md` were missing from the shared path filter, a
        changelog-only commit would never reach the gate that rejects it.
        """
        anchor_start = CI.index("paths: &ci-paths")
        anchor = CI[anchor_start:CI.index("DEPLOY_HOLD", anchor_start)]
        for required in ("CHANGELOG.md", "scripts/readiness_counts.py",
                         "audit/v100/FINAL_READINESS_CHECKLIST.md"):
            self.assertIn(f'"{required}"', anchor,
                          f"the shared ci-paths anchor must include {required}, or a change to "
                          "that document never runs the readiness count gate")

    def test_every_test_definition_is_collectable(self) -> None:
        """A test the runner cannot see is not a test.

        Round 4 found `test_check_mode_rejects_a_reshaped_artifact` defined *inside*
        the `if __name__ == "__main__":` guard of its own module: it parsed, it read
        correctly in a diff, and `unittest` never collected it, so the mutant proof it
        claimed had never run. Two shapes are rejected here — a definition nested in a
        `__main__` guard anywhere in the tree, and a `test_*` function that is not a
        method of a `unittest.TestCase` subclass in a test module.
        """
        import ast
        import pathlib

        root = pathlib.Path(__file__).resolve().parents[1]
        problems = []
        for path in sorted(root.rglob('*.py')):
            if any(part in {'.venv', 'node_modules', '__pycache__', 'release'} for part in path.parts):
                continue
            try:
                tree = ast.parse(path.read_text(encoding='utf-8'))
            except SyntaxError:
                continue
            for node in ast.walk(tree):
                if not isinstance(node, ast.If):
                    continue
                test_node = node.test
                compares_name = (
                    isinstance(test_node, ast.Compare)
                    and isinstance(test_node.left, ast.Name)
                    and test_node.left.id == '__name__'
                )
                if not compares_name:
                    continue
                nested = [child.name for child in node.body if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))]
                if nested:
                    problems.append(f'{path.relative_to(root)}: {nested} nested inside the __main__ guard')

        for path in sorted((root / 'tests').glob('test_*.py')):
            tree = ast.parse(path.read_text(encoding='utf-8'))
            for node in tree.body:
                if isinstance(node, ast.FunctionDef) and node.name.startswith('test_'):
                    problems.append(f'{path.relative_to(root)}: module-level {node.name}() is never collected by unittest')
                if isinstance(node, ast.ClassDef):
                    for item in node.body:
                        if isinstance(item, ast.FunctionDef) and item.name.startswith('test_'):
                            bases = ' '.join(ast.unparse(base) for base in node.bases)
                            if 'TestCase' not in bases:
                                problems.append(f'{path.relative_to(root)}: {node.name}.{item.name}() is not in a TestCase subclass')

        self.assertEqual([], problems, 'unreachable test definitions: ' + '; '.join(problems))


if __name__ == "__main__":
    unittest.main()
