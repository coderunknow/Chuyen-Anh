"""C2: rebuilding the senses must not delete the definitions, and must not carry a bad one.

`scripts/build_senses.py` derives every sense from the bank row, which is the right
default — but the definitions were authored, not derived (WordNet 3.0, owner decision
2026-12-20). CI caught the collision the day it landed: the "Check vocabulary sources
and embedded HTML" step failed on `build_senses.py --check` because a rebuild discards
fields it does not know about.

Two things are pinned here, and they pull in opposite directions:

  1. a re-run must not silently delete 8,572 authored definitions;
  2. carrying them must not become a hole that lets a definition without a source, or
     with a locator that is not a synset offset, pass as verified.

The second one is the reason the carry validates instead of copying.
"""
from __future__ import annotations

import pathlib
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import build_senses  # noqa: E402

SCRIPT = ROOT / "scripts/build_senses.py"

AUTHORED = {
    "definition": "a state of misfortune or affliction",
    "definitionSource": "wordnet",
    "definitionLocator": "14499245",
}
BARE = {"senseId": "1-s1", "cefr": "B2", "evidence": "source_supported"}


class CarryAuthoredFieldsTests(unittest.TestCase):
    def test_an_authored_definition_survives_a_rebuild(self) -> None:
        rebuilt = build_senses.carry_authored_fields([dict(BARE)], [dict(BARE, **AUTHORED)])
        self.assertEqual(AUTHORED["definition"], rebuilt[0]["definition"])
        self.assertEqual("wordnet", rebuilt[0]["definitionSource"])
        self.assertEqual("14499245", rebuilt[0]["definitionLocator"])

    def test_a_definition_without_a_source_is_refused_not_written_back(self) -> None:
        # Negative control: the invented-gloss case. A rebuild that blindly copied
        # would re-emit it and the provenance audit would then be the only thing
        # standing between the payload and an unsourced definition.
        broken = dict(BARE, definition=AUTHORED["definition"])
        with self.assertRaises(ValueError) as caught:
            build_senses.carry_authored_fields([dict(BARE)], [broken])
        self.assertIn("definitionSource", str(caught.exception))

    def test_a_locator_that_is_not_a_synset_offset_is_refused(self) -> None:
        broken = dict(BARE, **AUTHORED)
        broken["definitionLocator"] = "somewhere-in-the-dict"
        with self.assertRaises(ValueError) as caught:
            build_senses.carry_authored_fields([dict(BARE)], [broken])
        self.assertIn("definitionLocator", str(caught.exception))

    def test_a_sense_that_no_longer_exists_does_not_inherit_a_definition(self) -> None:
        # Matching is by senseId, so a rebuilt sense list with different ids must not
        # pick up a neighbour's definition — that would be a wrong definition attached
        # to the wrong sense, which is worse than no definition at sense.
        rebuilt = build_senses.carry_authored_fields([{"senseId": "9-s9"}], [dict(BARE, **AUTHORED)])
        self.assertNotIn("definition", rebuilt[0])

    def test_a_sense_with_no_definition_is_left_alone(self) -> None:
        rebuilt = build_senses.carry_authored_fields([dict(BARE)], [dict(BARE)])
        self.assertNotIn("definition", rebuilt[0])
        self.assertNotIn("definitionSource", rebuilt[0])
        self.assertNotIn("definitionLocator", rebuilt[0])

    def test_nothing_is_invented_for_a_sense_the_payload_never_defined(self) -> None:
        # 356 senses have no WordNet lemma; a carry must not fill any of them in.
        rebuilt = build_senses.carry_authored_fields(
            [{"senseId": "1-s1"}, {"senseId": "1-s2"}],
            [dict(BARE, **AUTHORED), dict(BARE, senseId="1-s2")],
        )
        self.assertIn("definition", rebuilt[0])
        self.assertNotIn("definition", rebuilt[1])


class CommittedPayloadTests(unittest.TestCase):
    def test_the_committed_payload_is_in_sync_with_a_rebuild(self) -> None:
        """The gate CI runs. It failed the moment definitions were authored into the payload."""
        run = subprocess.run(
            [sys.executable, str(SCRIPT), "--check"],
            cwd=ROOT, text=True, capture_output=True,
        )
        self.assertEqual(0, run.returncode, run.stderr)
        self.assertIn("senses in sync", run.stdout)


if __name__ == "__main__":
    unittest.main()
