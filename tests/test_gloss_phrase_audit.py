"""C2: the gloss and phrase audit has to be right about Vietnamese before it may
flag anything, and it has to refuse to call answer 65 done.

Two groups:

  1. Detector correctness. The phonetic detector is the dangerous part of this
     audit: an over-broad one turns valid Vietnamese into a deletion list, and
     DP-32 says Vietnamese terms are kept while invented phonetic substitutes are
     removed or flagged — never replaced by invention. The first draft of the
     detector used the Latin Extended range, which contains ơ, ư and đ, and would
     have flagged 6,854 valid glosses. The negative control below feeds that exact
     corpus back through it.

  2. Restraint. No gloss is rewritten and no headword is added. The definition half
     of answer 65 now ships from WordNet with per-sense provenance, so this group
     verifies the provenance rather than trusting the label, and keeps the two parts
     that are genuinely unfinished - the senses WordNet has no lemma for, and every
     usage note - reported as BLOCKED with their prerequisite rather than as done.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import audit_gloss_phrase as audit  # noqa: E402

ARTIFACT = ROOT / "docs/v1.1.0/evidence/c2-gloss-phrase-audit.json"

# Glosses that a naive detector flagged as phonetic notation in the first draft.
VIETNAMESE_GLOSSES = [
    "tỉ mỉ, kỹ lưỡng",
    "nghịch cảnh",
    "sự mơ hồ, tính đa nghĩa",
    "làm trầm trọng thêm",
    "sự chênh lệch, bất nhất",
    "sự hạn chế, ràng buộc",
    "xem xét kỹ lưỡng",
    "hùng biện, diễn đạt lưu loát",
    "hợp lý, có vẻ đúng",
    "nhanh",
    "phim",
    "ca-lo",
    "vi-ta-min",
    "ghi danh",
    "bi quan",
    "tuabin",
    "ơư đ",
]

# Genuine phonetic notation that must be caught.
IPA_GLOSSES = [
    ("tỉ mỉ (ˈtiː mɪ)", "ˈ"),
    ("about (əˈbaʊt)", "ə"),
    ("thing (θɪŋ)", "θ"),
    ("cat (kæt)", "æ"),
    ("word (wɜːd)", "ɜ"),
    ("singer (ˈsɪŋə)", "ŋ"),
]


def load_payload() -> list[dict]:
    text = (ROOT / "index.html").read_text(encoding="utf-8")
    match = re.search(
        r'<script[^>]*id="vocabulary-data"[^>]*>(.*?)</script>', text, re.S
    )
    assert match, "vocabulary-data block missing"
    return json.loads(match.group(1))


class PhoneticDetectorTests(unittest.TestCase):
    def test_no_vietnamese_gloss_is_ever_reported_as_phonetic(self) -> None:
        # The negative control. A wider detector would fail this with thousands of hits.
        for gloss in VIETNAMESE_GLOSSES:
            self.assertEqual(
                "", audit.phonetic_symbols(gloss), f"Vietnamese gloss flagged: {gloss!r}"
            )

    def test_real_phonetic_notation_is_still_caught(self) -> None:
        # A detector that flags nothing at all would pass the control above and
        # prove nothing, so it has to catch the real thing too.
        for gloss, symbol in IPA_GLOSSES:
            found = audit.phonetic_symbols(gloss)
            self.assertIn(symbol, found, f"missed {symbol} in {gloss!r}")

    def test_vietnamese_letters_are_excluded_from_the_symbol_set(self) -> None:
        for letter in "ơưđáàảãạặưự":
            self.assertNotIn(letter, audit.IPA_SYMBOLS)
            self.assertIn(letter, audit.VIET_LETTERS)

    def test_ipa_block_does_not_overlap_vietnamese(self) -> None:
        overlap = audit.IPA_SYMBOLS & audit.VIET_LETTERS
        self.assertEqual(set(), overlap, f"overlap would flag Vietnamese: {sorted(overlap)}")

    def test_symbols_outside_the_ipa_block_are_included_without_touching_vietnamese(self) -> None:
        # theta, eth, eng and ae sit outside U+0250-U+02AF, so a range-only detector
        # misses them; adding them must not drag any Vietnamese letter in.
        for symbol in "θðŋæ":
            self.assertIn(symbol, audit.IPA_SYMBOLS)
            self.assertNotIn(symbol, audit.VIET_LETTERS)
        for gloss in VIETNAMESE_GLOSSES:
            self.assertEqual("", audit.phonetic_symbols(gloss), gloss)


class CheckBehaviourTests(unittest.TestCase):
    def test_empty_gloss_is_a_failure(self) -> None:
        records = [{"word": "alpha", "meaning": ""}, {"word": "beta", "meaning": "x"}]
        result = audit.check_glosses(records)
        self.assertEqual(["alpha"], result["empty"])

    def test_gloss_repeating_the_headword_is_a_review_item(self) -> None:
        records = [{"word": "internet", "meaning": "internet"}]
        result = audit.check_glosses(records)
        self.assertEqual(1, len(result["identicalToHeadword"]))
        self.assertEqual(0, len(result["empty"]))

    def test_phrase_bank_reports_an_incomplete_entry(self) -> None:
        records = [
            {"word": "give up", "pos": "phrasal v", "meaning": "bỏ cuộc",
             "senses": [{"senseId": "x", "cefr": "B1", "evidence": "source_supported"}]},
            {"word": "break the ice", "pos": "idiom", "meaning": "",
             "senses": [{"senseId": "y", "cefr": "B2", "evidence": "source_supported"}]},
        ]
        result = audit.check_phrase_bank(records)
        self.assertEqual(2, result["total"])
        self.assertEqual(1, len(result["incomplete"]))
        self.assertIn("missing gloss", result["incomplete"][0]["problems"])

    def test_a_sense_without_a_cefr_level_is_reported(self) -> None:
        records = [{"word": "alpha", "meaning": "a", "senses": [
            {"senseId": "a1", "cefr": "Z9", "evidence": "source_supported"}]}]
        result = audit.check_senses(records)
        self.assertEqual(1, len(result["cefrInvalid"]))

    def test_an_unflagged_editorial_estimate_fails_the_bijection(self) -> None:
        records = [{"word": "alpha", "meaning": "a", "senses": [
            {"senseId": "a1", "cefr": "B2", "evidence": "editorial_estimate",
             "needsIndependentValidation": False}]}]
        result = audit.check_senses(records)
        self.assertEqual(1, result["editorialEstimates"])
        self.assertEqual(0, result["editorialEstimatesFlagged"])


class ReportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.report = audit.build_report()
        cls.checks = {check["id"]: check for check in cls.report["checks"]}

    def test_every_check_declares_a_requirement_and_a_known_status(self) -> None:
        allowed = {"PASS", "FAIL", "REVIEW", "BLOCKED"}
        for check in self.report["checks"]:
            self.assertTrue(check["id"])
            self.assertGreater(len(check["requirement"]), 20, check["id"])
            self.assertIn(check["status"], allowed, check["id"])

    def test_no_check_fails_and_the_verdict_says_so(self) -> None:
        self.assertEqual([], self.report["summary"]["failing"])
        self.assertTrue(self.report["verdict"]["auditPassed"])
        self.assertEqual("AUDIT_COMPLETE_AUTHORING_BLOCKED", self.report["verdict"]["state"])

    def test_definition_provenance_is_verified_per_sense_not_assumed(self) -> None:
        # The definitions are in the payload. What makes them publishable is that each
        # one can say where it came from, so this check fails on a missing source or a
        # missing synset locator instead of passing on the presence of the text.
        check = self.checks["D1a-definition-provenance"]
        self.assertEqual("PASS", check["status"])
        self.assertEqual(2461, check["count"])
        self.assertEqual([], check["findings"])
        self.assertIn("WordNet 3.1", check["note"])
        self.assertIn("WORDNET_NOTICE.md", check["note"])

    def test_definition_coverage_is_blocked_on_what_wordnet_lacks(self) -> None:
        # Coverage is not completeness. WordNet has no lemma for the phrases, idioms
        # and phrasal verbs in the payload, so this stays BLOCKED with the count and
        # the rule that forbids filling the gap by invention.
        check = self.checks["D1b-definition-coverage"]
        self.assertEqual("BLOCKED", check["status"])
        self.assertEqual(2461, check["count"])
        # Findings are capped in the artifact, so the gap is asserted against the
        # report's own sense total rather than against the truncated list.
        self.assertEqual(6467, self.report["counts"]["senses"] - check["count"])
        missing = audit.check_senses(audit.load_payload())["sensesMissingDefinition"]
        self.assertEqual(6467, len(missing))
        self.assertTrue(all(item.get("senseId") for item in missing))
        self.assertTrue(all(item.get("word") for item in missing))
        self.assertIn("prerequisite", check)
        self.assertIn("forbid inventing", check["prerequisite"])
        self.assertIn("6467", check["prerequisite"])
        self.assertFalse(self.report["verdict"]["authoringComplete"])

    def test_a_polysemous_headword_gets_no_definition_at_all(self) -> None:
        # Regression controls for the three rows a review caught shipped with the wrong
        # sense: `bank` glossed as sloping land, `charge` as an impetuous rush, `sanction`
        # as formal approval for a record glossed "biện pháp trừng phạt". POS + lemma +
        # WordNet's frequency order do not establish sense identity, so those records must
        # carry no definition rather than a plausible-looking wrong one.
        rows = audit.load_payload()
        by_word = {r.get("word"): r for r in rows}
        for word in ("bank", "charge", "sanction"):
            for sense in by_word[word]["senses"]:
                self.assertNotIn(
                    "definition", sense,
                    f"{word} ({sense.get('senseId')}) must not carry a definition: "
                    "its sense identity is not provable from the database",
                )
        # The rule, not just the three examples: what survives is 2,461 definitions, and
        # every one of them sits on a record with exactly one sense.
        defined_records = [r for r in rows
                           if any(s.get("definition") for s in r.get("senses") or [])]
        self.assertEqual(2461, sum(len(r["senses"]) for r in defined_records))
        for record in defined_records:
            self.assertEqual(1, len(record["senses"]),
                             f"{record.get('word')} has a definition but "
                             f"{len(record['senses'])} senses; sense identity is not provable")

    def test_a_definition_cannot_be_swapped_while_keeping_its_source_and_locator(self) -> None:
        # The provenance check used to accept any digit-only locator and never compared the
        # text, so replacing a definition with invented prose while leaving `definitionSource`
        # and `definitionLocator` alone passed as verified. The recorded digest is what makes
        # that fail.
        import pathlib
        import sys
        root = pathlib.Path(__file__).resolve().parent.parent
        sys.path.insert(0, str(root / "scripts"))
        import author_wordnet_definitions as authoring

        original = json.loads((root / "data/vocabulary.json").read_text(encoding="utf-8"))
        mutated = json.loads(json.dumps(original))
        swapped = None
        for entry in mutated:
            for sense in entry.get("senses") or []:
                if sense.get("definition"):
                    swapped = (sense["definitionSource"], sense["definitionLocator"])
                    sense["definition"] = "a definition of my own invention"
                    break
            if swapped:
                break
        self.assertIsNotNone(swapped, "the payload must contain a definition to mutate")

        clean_digest, clean_count = authoring.definitions_digest(original)
        mutated_digest, mutated_count = authoring.definitions_digest(mutated)
        self.assertNotEqual(clean_digest, mutated_digest,
                            "swapping a definition must change the recorded digest")
        self.assertEqual(clean_count, mutated_count,
                         "the count alone cannot detect a swapped definition")
        # Source and locator are untouched by the mutation, so shape checks still pass --
        # which is exactly why only the digest can catch it.
        self.assertEqual(swapped[0], "wordnet")
        self.assertRegex(swapped[1], r"^\d{8}$")

        recorded = json.loads(
            (root / "docs/v1.1.0/evidence/c2-definition-provenance.json").read_text("utf-8"))
        self.assertEqual(clean_digest, recorded["definitionsDigest"],
                         "the committed digest must match the committed payload")
        self.assertEqual(clean_count, recorded["definitionCount"])

    def test_usage_note_stays_blocked_and_names_the_missing_material(self) -> None:
        # The payload genuinely cannot support a usage note: this is the measured
        # evidence, not a preference, and the report has to carry it.
        check = self.checks["D1c-usage-note"]
        self.assertEqual("BLOCKED", check["status"])
        self.assertEqual(0, check["count"])
        self.assertIn("prerequisite", check)
        self.assertIn("0 records hold", check["note"])
        self.assertIn("collocations", check["note"])
        self.assertIn("DP-08", check["prerequisite"])

    def test_a_definition_without_a_source_is_a_failure(self) -> None:
        # Negative control: the provenance check must reject a definition that cannot
        # say where it came from, which is the invented-gloss case rule 6 exists for.
        records = [{
            "word": "Adversity",
            "pos": "n",
            "senses": [{
                "senseId": "1-s1", "cefr": "B2", "evidence": "source_supported",
                "needsIndependentValidation": False,
                "definition": "a state of misfortune",
            }],
        }]
        result = audit.check_senses(records)
        self.assertEqual(1, result["sensesWithDefinition"])
        self.assertEqual(1, len(result["definitionWithoutSource"]))
        self.assertEqual(1, len(result["definitionWithoutLocator"]))

    def test_a_definition_that_repeats_the_headword_is_a_failure(self) -> None:
        records = [{
            "word": "Adversity",
            "pos": "n",
            "senses": [{
                "senseId": "1-s1", "cefr": "B2", "evidence": "source_supported",
                "needsIndependentValidation": False,
                "definition": "Adversity",
                "definitionSource": "wordnet",
                "definitionLocator": "14499245",
            }],
        }]
        result = audit.check_senses(records)
        self.assertEqual(1, len(result["definitionRepeatsHeadword"]))

    def test_a_sense_without_a_definition_carries_no_provenance(self) -> None:
        # Absence is the honest value for a headword WordNet does not know; it must
        # not arrive dressed as an empty source and an empty locator.
        records = [{
            "word": "Agree to disagree",
            "pos": "phrasal v",
            "senses": [{
                "senseId": "9-s1", "cefr": "B2", "evidence": "editorial_estimate",
                "needsIndependentValidation": True,
            }],
        }]
        result = audit.check_senses(records)
        self.assertEqual(0, result["sensesWithDefinition"])
        self.assertEqual([], result["definitionWithoutSource"])
        self.assertEqual([], result["definitionWithoutLocator"])
        self.assertEqual(1, len(result["sensesMissingDefinition"]))

    def test_every_editorial_estimate_is_flagged(self) -> None:
        check = self.checks["E3-editorial-estimate-flag"]
        self.assertEqual("PASS", check["status"])
        self.assertEqual(1846, check["count"])
        self.assertIn("1846 estimates, 1846 flagged", check["note"])

    def test_senses_flagged_outside_an_estimate_are_reported_not_cleared(self) -> None:
        check = self.checks["E4-flagged-outside-estimate"]
        self.assertEqual("REVIEW", check["status"])
        self.assertEqual(99, check["count"])
        evidence = {item["evidence"] for item in check["findings"]}
        self.assertEqual({"source_supported", "disputed"}, evidence)

    def test_no_gloss_is_phonetic_and_the_corpus_numbers_hold(self) -> None:
        self.assertEqual(0, self.checks["G2-phonetic-notation"]["count"])
        self.assertEqual(0, self.checks["G1-empty-gloss"]["count"])
        self.assertEqual(6, self.checks["G3-gloss-equals-headword"]["count"])
        self.assertEqual(115, self.checks["G4-ascii-gloss"]["count"])
        self.assertEqual("REVIEW", self.checks["G4-ascii-gloss"]["status"],
                         "unmarked Vietnamese must not be reported as a failure")

    def test_phrase_bank_is_inventoried_and_complete(self) -> None:
        counts = self.report["counts"]
        self.assertEqual(53, counts["phraseBank"])
        self.assertEqual(
            {"collocation": 9, "grammar": 2, "idiom": 24, "phrase": 3,
             "phrasal v": 13, "prep phrase": 2},
            counts["phraseBankByPos"],
        )
        self.assertEqual("PASS", self.checks["P1-phrase-bank"]["status"])

    def test_no_new_headwords_and_the_count_matches_the_payload(self) -> None:
        records = load_payload()
        self.assertEqual(8852, len(records),
                         "C2 adds no headwords; if one was added deliberately, update this pin")
        self.assertEqual(len(records), self.report["counts"]["headwords"])

    def test_scope_declares_that_nothing_was_rewritten(self) -> None:
        self.assertIn("never edits the vocabulary payload", self.report["scope"])
        self.assertIn("adds no headword", self.report["scope"])
        self.assertTrue(self.report["limitations"])

    def test_the_committed_artifact_matches_a_fresh_run(self) -> None:
        self.assertTrue(ARTIFACT.exists(), "run: python3 scripts/audit_gloss_phrase.py --write")
        self.assertEqual(
            ARTIFACT.read_text(encoding="utf-8"),
            json.dumps(self.report, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            "the committed audit is stale; re-run --write",
        )

    def test_the_script_never_writes_the_payload(self) -> None:
        source = (ROOT / "scripts/audit_gloss_phrase.py").read_text(encoding="utf-8")
        # index.html may only ever be opened for reading.
        for opener in re.findall(r"open\([^\n]*index\.html[^\n]*\)", source):
            self.assertNotIn('"w"', opener, f"payload opened for writing: {opener}")
        for statement in re.findall(r"\.write_text\([^\n]*\)", source):
            self.assertNotIn("index.html", statement, "the payload must never be written")
        for statement in re.findall(r"write_text\([^\n]*\)", source):
            self.assertNotIn("index.html", statement, "the payload must never be written")

    def test_check_mode_exits_zero_on_the_committed_artifact(self) -> None:
        result = subprocess.run(
            [sys.executable, str(ROOT / "scripts/audit_gloss_phrase.py"), "--check"],
            capture_output=True, text=True, cwd=ROOT, check=False,
        )
        self.assertEqual(0, result.returncode, result.stderr)


if __name__ == "__main__":
    unittest.main()
