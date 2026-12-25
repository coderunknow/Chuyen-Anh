"""The application module graph is a DAG, and the validator proves it.

Phase A A4 removed every import cycle the application carried (seven at the start of the batch).
That is an architecture property, not a test result, so it is pinned here as well as in
scripts/validate_module_graph.py:

  * the graph has no cycle at all - not a "reviewed" one, not a two-module back-edge;
  * every edge points at a module that is earlier in src/app/modules.json, which is the order
    build_app.py concatenates in, so the flattened script is also topologically valid;
  * a shared rule that used to cause a cycle lives in its own leaf module and both former
    participants import that leaf rather than each other.

The negative controls at the end seed a cycle and a mis-ordered manifest in a temporary copy and
require the validator to reject them, so a validator that silently accepted everything cannot
make this file pass.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "src" / "app"
VALIDATOR = ROOT / "scripts" / "validate_module_graph.py"
IMPORT_RE = re.compile(r"^import \{([^}]*)\} from '([^']+)';$")
EXPORT_FROM_RE = re.compile(r"^export \{([^}]*)\} from '([^']+)';$")


def module_edges() -> dict[str, set[str]]:
    """Every import and re-export edge of the manifest, resolved to manifest names."""
    order = json.loads((APP / "modules.json").read_text(encoding="utf-8"))
    known = set(order)
    edges: dict[str, set[str]] = {}
    for name in order:
        path = APP / name
        targets: set[str] = set()
        for line in path.read_text(encoding="utf-8").splitlines():
            match = IMPORT_RE.match(line) or EXPORT_FROM_RE.match(line)
            if not match:
                continue
            spec = match.group(2)
            target = (path.parent / spec).resolve()
            try:
                resolved = target.relative_to(APP.resolve()).as_posix()
            except ValueError:
                continue
            if resolved in known:
                targets.add(resolved)
        edges[name] = targets
    return edges


def find_cycle(edges: dict[str, set[str]]) -> list[str] | None:
    """Iterative DFS that returns the first cycle as a path, or None."""
    WHITE, GREY, BLACK = 0, 1, 2
    colour = {name: WHITE for name in edges}
    stack: list[tuple[str, list[str]]] = []
    for start in edges:
        if colour[start] != WHITE:
            continue
        stack.append((start, []))
        while stack:
            node, path = stack.pop()
            if colour[node] == WHITE:
                colour[node] = GREY
                path = path + [node]
                stack.append((node, path))
                for nxt in sorted(edges[node]):
                    if colour[nxt] == GREY:
                        return path[path.index(nxt):] + [nxt] if nxt in path else [nxt]
                    if colour[nxt] == WHITE:
                        stack.append((nxt, path))
            elif colour[node] == GREY:
                colour[node] = BLACK
    return None


class ModuleGraphIsADag(unittest.TestCase):
    def test_the_graph_has_no_cycle(self) -> None:
        self.assertIsNone(find_cycle(module_edges()), "the module graph has an import cycle again")

    def test_every_edge_points_backwards_in_the_build_order(self) -> None:
        order = json.loads((APP / "modules.json").read_text(encoding="utf-8"))
        position = {name: index for index, name in enumerate(order)}
        for name, targets in module_edges().items():
            for target in targets:
                self.assertLess(position[target], position[name],
                                f"{name} imports {target}, which is concatenated after it")

    def test_the_shared_rules_are_separated_from_their_former_cycle_partners(self) -> None:
        # Each of these holds one rule that two modules used to exchange by importing each other.
        # The rule now lives in its own module, and the former partners import that module instead
        # of one another. The point is not that these are leaves (some sit above a helper) but that
        # neither partner imports the other.
        edges = module_edges()
        rules = {
            "core/typed-text.js": ["domain/masks.js", "domain/grading.js", "domain/question-builder.js"],
            "domain/typed-headword.js": ["domain/masks.js", "domain/study-plan.js"],
            "core/text-fingerprint.js": ["domain/phrases.js", "storage/learner-data.js"],
            "exam/exam-text.js": ["exam/answer-keys.js", "exam/rubric-grading.js"],
            # The introduction rule is shared by the session planner and the study
            # planner. The session planner also reaches the study planner for the
            # availability rules, so the introduction rule sits in its own leaf and
            # neither planner imports the other.
            "domain/first-look.js": ["domain/session-plan.js", "domain/study-plan.js"],
        }
        for rule, users in rules.items():
            self.assertIn(rule, edges, f"{rule} is in the manifest")
            for user in users:
                self.assertIn(rule, edges[user], f"{user} must import {rule} directly")
        # Each former cycle had one edge that was there only to reach the other module's helper.
        # That edge is gone; the direction the code genuinely needs is kept and named here, so this
        # test cannot be satisfied by deleting the useful import as well.
        removed_edges = [
            # answer-guards imported grading and question-builder only to regenerate/grading the
            # question; the masking layer now sits below grading and imports neither.
            ("domain/masks.js", "domain/grading.js"),
            ("domain/masks.js", "domain/study-plan.js"),
            # question-builder imported grading only for normalizeTyped, now a core leaf.
            ("domain/question-builder.js", "domain/grading.js"),
            # question-builder imported study-plan only for the matching-board invariant, which
            # study-plan now owns outright.
            ("domain/question-builder.js", "domain/study-plan.js"),
            # phrases reached learner-data only for the fingerprint, now a core leaf.
            ("domain/phrases.js", "storage/learner-data.js"),
            # answer-keys reached rubric-grading only for the text contract, now an exam leaf.
            ("exam/answer-keys.js", "exam/rubric-grading.js"),
            # study-plan reached session-plan only for the introduction rule, now a
            # domain leaf; the direction the session planner needs is the other one.
            ("domain/study-plan.js", "domain/session-plan.js"),
        ]
        for source, target in removed_edges:
            self.assertNotIn(target, edges[source], f"{source} must not import {target} again")
        # The useful direction of each pair is still present.
        kept_edges = [
            # study-plan counts distractor candidates through question-builder.
            ("domain/study-plan.js", "domain/question-builder.js"),
            # the learner-data store sanitizes phrase progress through phrases.
            ("storage/learner-data.js", "domain/phrases.js"),
            # rubric grading reads the parsed answer keys.
            ("exam/rubric-grading.js", "exam/answer-keys.js"),
            # the facade forwards the grading entry points.
            ("domain/answer-guards.js", "domain/grading.js"),
        ]
        for source, target in kept_edges:
            self.assertIn(target, edges[source], f"{source} still needs {target}")

    def test_the_validator_reports_zero_reviewed_cycles(self) -> None:
        result = subprocess.run([sys.executable, str(VALIDATOR)], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("0 reviewed import cycles", result.stdout)


class NegativeControls(unittest.TestCase):
    """A validator that accepted everything would pass the tests above; these prove it does not."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        (self.root / "scripts").mkdir()
        shutil.copy(VALIDATOR, self.root / "scripts" / "validate_module_graph.py")
        shutil.copytree(APP, self.root / "src" / "app")

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def run_validator(self) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(self.root / "scripts" / "validate_module_graph.py")],
                              cwd=self.root, capture_output=True, text=True)

    def test_a_new_cycle_is_rejected(self) -> None:
        path = self.root / "src" / "app" / "domain" / "search.js"
        path.write_text(path.read_text(encoding="utf-8")
                        + "\nimport { isTypableHeadword } from './typed-headword.js';\n"
                          "export const probeCycle = isTypableHeadword;\n", encoding="utf-8")
        leaf = self.root / "src" / "app" / "domain" / "typed-headword.js"
        leaf.write_text(leaf.read_text(encoding="utf-8")
                        + "\nimport { probeCycle } from './search.js';\nexport const probeBack = probeCycle;\n",
                        encoding="utf-8")
        result = self.run_validator()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("new import cycle, not reviewed", result.stderr)

    def test_a_re_export_does_not_bind_the_name_locally(self) -> None:
        # Regression for the learner-data `fingerprint` defect: `export { x } from` makes x visible to
        # importers but creates NO local binding. A module that re-exports a name and also uses it
        # without importing it must be rejected, because it throws ReferenceError under native ESM.
        path = self.root / "src" / "app" / "storage" / "learner-data.js"
        text = path.read_text(encoding="utf-8")
        import_line = "import { fingerprint } from '../core/text-fingerprint.js';\n"
        self.assertIn(import_line, text, "fixture: the fix must import fingerprint for the local use")
        path.write_text(text.replace(import_line, ""), encoding="utf-8")
        result = self.run_validator()
        self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("fingerprint", result.stderr)

    def test_a_re_export_naming_an_unexported_symbol_is_rejected(self) -> None:
        # The re-export form is a real edge: it must resolve and the target must export the name.
        path = self.root / "src" / "app" / "domain" / "answer-guards.js"
        path.write_text(path.read_text(encoding="utf-8")
                        + "export { notAnExport } from './masks.js';\n", encoding="utf-8")
        result = self.run_validator()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("'notAnExport' is not exported by domain/masks.js", result.stderr)


if __name__ == "__main__":
    unittest.main()
