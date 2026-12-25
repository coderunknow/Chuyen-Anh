"""Deploy's inline Node suite list must be a subset of the PR CI inventory (review thread 32, PR #121).

deploy.yml keeps its own `node --test` list (it gates a release, so it runs a smaller set). The risk is not that
the subset is small; it is that the lists drift apart while the comments imply parity. This test pins the one
direction that must hold: every suite deploy runs is also run by ci.yml, so a release gate can never exercise a
test the PR gate would not. Suites that only PR CI runs are allowed; they are PR-only by design.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SUITE = re.compile(r"tests/[\w./-]+\.(?:mjs|js|cjs)")


def node_suites(workflow: Path) -> set[str]:
    found: set[str] = set()
    for line in workflow.read_text(encoding="utf-8").splitlines():
        if "node " in line and "--test" in line and "tests/" in line:
            found.update(SUITE.findall(line))
    return found


class DeployNodeInventoryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.ci = node_suites(ROOT / ".github" / "workflows" / "ci.yml")
        self.deploy = node_suites(ROOT / ".github" / "workflows" / "deploy.yml")

    def test_deploy_runs_only_suites_the_pr_gate_also_runs(self) -> None:
        extra = sorted(self.deploy - self.ci)
        self.assertEqual(extra, [], "deploy.yml runs suites that ci.yml does not: " + ", ".join(extra))

    def test_the_inventories_are_not_empty(self) -> None:
        # A parser that finds nothing would make the subset check vacuously true.
        self.assertGreater(len(self.ci), 80)
        self.assertGreater(len(self.deploy), 30)

    def test_negative_control_an_extra_deploy_suite_is_reported(self) -> None:
        planted = self.deploy | {"tests/not-in-ci.test.mjs"}
        self.assertEqual(sorted(planted - self.ci), ["tests/not-in-ci.test.mjs"])


if __name__ == "__main__":
    unittest.main()
