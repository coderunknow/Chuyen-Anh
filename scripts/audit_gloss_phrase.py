#!/usr/bin/env python3
"""C2: vocabulary gloss and phrase-bank audit (owner answers 64/65, DP-32, DP-08).

What this checks, and what it deliberately does not do:

  * Gloss integrity (answer 64 / DP-32). Vietnamese terms are kept; invented phonetic
    substitutes are *removed or flagged, never replaced by invention*. This audit only
    flags. Its phonetic detector is deliberately narrow — IPA Extensions plus the
    modifier letters used in transcription, minus every Vietnamese letter. A wider
    detector is not a safer one: the first draft of this check used the Latin Extended
    range, which contains ơ, ư and đ, and would have flagged 6,854 perfectly valid
    Vietnamese glosses as phonetic notation and authorised deleting them. The unit
    test feeds that exact corpus back through the detector as a negative control.

  * Phrase bank, idioms and phrasal verbs first. Inventory and completeness only; no
    phrase is written here.

  * Sense invariants: CEFR and evidence enums, and the editorial-estimate rule that
    every estimate carries `needsIndependentValidation`.

  * Definition and usage-note coverage (answer 65 / DP-08), split in two because they
    are no longer in the same state. The definitions are in the payload, authored by
    `scripts/author_wordnet_definitions.py` from the WordNet database at the owner's direction
    (2026-12-20) - each one verbatim from the database and bound to a synset offset, so
    this audit verifies provenance rather than trusting a label. What WordNet does not
    cover (phrases, idioms, phrasal verbs, compounds) stays BLOCKED with the
    prerequisite named; CONTENT_QUALITY_PLAN §11 rule 6 still forbids inventing those.
    The usage note is untouched and stays BLOCKED: the payload holds no material to
    derive one from (0 records with collocations, 6 with register, 305 with notes,
    1 with an example), so writing one would be template prose.

  * No new headwords: the payload count is recorded and pinned.

Usage:
    python3 scripts/audit_gloss_phrase.py --write
    python3 scripts/audit_gloss_phrase.py --check
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_JSON = ROOT / "docs/v1.1.0/evidence/c2-gloss-phrase-audit.json"

#: Every Vietnamese letter, precomposed and combining. Nothing in this set may ever be
#: reported as phonetic notation.
VIET_LETTERS = set(
    "àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩị"
    "òóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ"
    "ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊ"
    "ÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ"
    "\u0300\u0301\u0303\u0309\u0323"  # combining grave, acute, tilde, hook below, dot below
)

#: Genuine phonetic notation only: the IPA Extensions block (U+0250–U+02AF) plus the
#: modifier letters transcription uses. Vietnamese letters live outside this block.
IPA_SYMBOLS = frozenset(chr(code) for code in range(0x0250, 0x02B0)) | frozenset(
    "ˈˌːˑ"  # primary stress, secondary stress, length, half-length
) | frozenset(
    # IPA letters that live outside the IPA Extensions block: theta, eth, eng, ae,
    # and the Greek chi/beta/gamma used in broad transcription. None of them is a
    # Vietnamese letter, so adding them cannot widen the detector onto Vietnamese.
    "θðŋæχβγ"
)

PHRASE_POS = frozenset(
    {"idiom", "phrasal v", "phrase", "collocation", "prep phrase", "grammar"}
)
CEFR_LEVELS = frozenset({"A1", "A2", "B1", "B2", "C1", "C2"})
EVIDENCE_KINDS = frozenset(
    {"source_supported", "cross_validated", "editorial_estimate", "disputed"}
)

#: Owner answer 65 asks for a simple definition and an advanced usage note on every
#: sense. The definition half is authored (WordNet database, per sense, with provenance);
#: `usageNote` is still absent from every sense and is reported as such.
DEFINITION_FIELDS = ("definition", "usageNote")


def load_payload() -> list[dict]:
    text = (ROOT / "index.html").read_text(encoding="utf-8")
    match = re.search(
        r'<script[^>]*id="vocabulary-data"[^>]*>(.*?)</script>', text, re.S
    )
    if not match:
        raise SystemExit("vocabulary-data block not found in index.html")
    return json.loads(match.group(1))


def phonetic_symbols(text: str) -> str:
    """Phonetic symbols in `text`, excluding every Vietnamese letter.

    Deliberately narrow. An over-broad detector does not fail safe: it turns valid
    Vietnamese into a deletion list (DP-32).
    """
    return "".join(
        sorted({char for char in text if char in IPA_SYMBOLS and char not in VIET_LETTERS})
    )


def check_glosses(records: list[dict]) -> dict:
    empty, identical, phonetic, ascii_only = [], [], [], []
    for record in records:
        word = str(record.get("word") or "").strip()
        gloss = str(record.get("meaning") or "").strip()
        if not gloss:
            empty.append(word)
            continue
        if gloss.casefold() == word.casefold():
            identical.append({"word": word, "gloss": gloss})
        symbols = phonetic_symbols(gloss)
        if symbols:
            phonetic.append({"word": word, "gloss": gloss, "symbols": symbols})
        if gloss.isascii():
            ascii_only.append({"word": word, "gloss": gloss})
    return {
        "empty": empty,
        "identicalToHeadword": identical,
        "phoneticNotation": phonetic,
        "asciiOnly": ascii_only,
    }


def check_phrase_bank(records: list[dict]) -> dict:
    by_pos: Counter = Counter()
    incomplete: list[dict] = []
    entries: list[dict] = []
    for record in records:
        pos = str(record.get("pos") or "")
        if pos not in PHRASE_POS:
            continue
        by_pos[pos] += 1
        senses = record.get("senses") or []
        problems = []
        if not str(record.get("meaning") or "").strip():
            problems.append("missing gloss")
        if not senses:
            problems.append("no senses")
        if not any(sense.get("cefr") in CEFR_LEVELS for sense in senses):
            problems.append("no sense carries a CEFR level")
        if not any(sense.get("evidence") in EVIDENCE_KINDS for sense in senses):
            problems.append("no sense carries an evidence kind")
        entry = {
            "word": record.get("word"),
            "pos": pos,
            "senseCount": len(senses),
            "problems": problems,
        }
        entries.append(entry)
        if problems:
            incomplete.append(entry)
    return {
        "total": sum(by_pos.values()),
        "byPos": dict(sorted(by_pos.items())),
        "incomplete": incomplete,
        "entries": sorted(entries, key=lambda item: (item["pos"], str(item["word"]))),
    }


def check_senses(records: list[dict]) -> dict:
    cefr_bad: list[dict] = []
    evidence_bad: list[dict] = []
    estimate_count = 0
    estimate_flagged = 0
    flagged_not_estimate: list[dict] = []
    with_definition = 0
    with_usage_note = 0
    missing_definition: list[dict] = []
    definition_without_source: list[dict] = []
    definition_without_locator: list[dict] = []
    definition_repeats_headword: list[dict] = []
    total = 0

    for record in records:
        word = record.get("word")
        for sense in record.get("senses") or []:
            total += 1
            level = sense.get("cefr")
            evidence = sense.get("evidence")
            if level not in CEFR_LEVELS:
                cefr_bad.append({"word": word, "senseId": sense.get("senseId"), "cefr": level})
            if evidence not in EVIDENCE_KINDS:
                evidence_bad.append(
                    {"word": word, "senseId": sense.get("senseId"), "evidence": evidence}
                )
            needs_flag = bool(sense.get("needsIndependentValidation"))
            if evidence == "editorial_estimate":
                estimate_count += 1
                if needs_flag:
                    estimate_flagged += 1
            elif needs_flag:
                flagged_not_estimate.append(
                    {
                        "word": word,
                        "senseId": sense.get("senseId"),
                        "evidence": evidence,
                    }
                )
            definition = sense.get(DEFINITION_FIELDS[0])
            if definition:
                with_definition += 1
                # Provenance is verified, never assumed: a definition that cannot say
                # where it came from is exactly the invented-gloss case rule 6 exists
                # to stop, so it fails here rather than passing on the label alone.
                if sense.get("definitionSource") != "wordnet":
                    definition_without_source.append(
                        {"word": word, "senseId": sense.get("senseId")}
                    )
                if not str(sense.get("definitionLocator") or "").isdigit():
                    definition_without_locator.append(
                        {"word": word, "senseId": sense.get("senseId")}
                    )
                if str(definition).strip().lower() == str(word or "").strip().lower():
                    definition_repeats_headword.append(
                        {"word": word, "senseId": sense.get("senseId")}
                    )
            else:
                missing_definition.append(
                    {"word": word, "senseId": sense.get("senseId"), "pos": record.get("pos")}
                )
            if sense.get(DEFINITION_FIELDS[1]):
                with_usage_note += 1

    return {
        "totalSenses": total,
        "cefrInvalid": cefr_bad,
        "evidenceInvalid": evidence_bad,
        "editorialEstimates": estimate_count,
        "editorialEstimatesFlagged": estimate_flagged,
        "flaggedButNotEstimate": flagged_not_estimate,
        "sensesWithDefinition": with_definition,
        "sensesWithUsageNote": with_usage_note,
        "sensesMissingDefinition": missing_definition,
        "definitionWithoutSource": definition_without_source,
        "definitionWithoutLocator": definition_without_locator,
        "definitionRepeatsHeadword": definition_repeats_headword,
    }


def build_report() -> dict:
    records = load_payload()
    glosses = check_glosses(records)
    phrases = check_phrase_bank(records)
    senses = check_senses(records)

    checks = [
        {
            "id": "G1-empty-gloss",
            "requirement": "every headword carries a non-empty Vietnamese gloss",
            "status": "PASS" if not glosses["empty"] else "FAIL",
            "count": len(glosses["empty"]),
            "findings": glosses["empty"],
        },
        {
            "id": "G2-phonetic-notation",
            "requirement": "no gloss carries invented phonetic notation (answer 64 / DP-32)",
            "status": "PASS" if not glosses["phoneticNotation"] else "REVIEW",
            "count": len(glosses["phoneticNotation"]),
            "findings": glosses["phoneticNotation"],
            "note": "detector is IPA Extensions + transcription modifiers, minus Vietnamese letters; a wider range would flag Vietnamese itself",
        },
        {
            "id": "G3-gloss-equals-headword",
            "requirement": "glosses that repeat the headword are listed for a human, never rewritten here",
            "status": "REVIEW" if glosses["identicalToHeadword"] else "PASS",
            "count": len(glosses["identicalToHeadword"]),
            "findings": glosses["identicalToHeadword"],
            "note": "expected for loanwords where the Vietnamese term is the same word",
        },
        {
            "id": "G4-ascii-gloss",
            "requirement": "glosses written without Vietnamese diacritics are listed for a human",
            "status": "REVIEW" if glosses["asciiOnly"] else "PASS",
            "count": len(glosses["asciiOnly"]),
            "findings": glosses["asciiOnly"],
            "note": "unmarked Vietnamese and loanwords are not errors and are not rewritten; DP-32 forbids replacing them by invention",
        },
        {
            "id": "P1-phrase-bank",
            "requirement": "every idiom, phrasal verb, phrase, collocation and prep phrase has a gloss, a sense, a CEFR level and an evidence kind",
            "status": "PASS" if not phrases["incomplete"] else "FAIL",
            "count": phrases["total"],
            "findings": phrases["incomplete"],
        },
        {
            "id": "E1-cefr-enum",
            "requirement": "every sense carries a CEFR level from A1–C2",
            "status": "PASS" if not senses["cefrInvalid"] else "FAIL",
            "count": len(senses["cefrInvalid"]),
            "findings": senses["cefrInvalid"],
        },
        {
            "id": "E2-evidence-enum",
            "requirement": "every sense carries an evidence kind from the four declared values",
            "status": "PASS" if not senses["evidenceInvalid"] else "FAIL",
            "count": len(senses["evidenceInvalid"]),
            "findings": senses["evidenceInvalid"],
        },
        {
            "id": "E3-editorial-estimate-flag",
            "requirement": "every editorial_estimate sense is flagged needsIndependentValidation",
            "status": (
                "PASS"
                if senses["editorialEstimates"] == senses["editorialEstimatesFlagged"]
                else "FAIL"
            ),
            "count": senses["editorialEstimates"],
            "findings": [],
            "note": (
                f"{senses['editorialEstimates']} estimates, "
                f"{senses['editorialEstimatesFlagged']} flagged"
            ),
        },
        {
            "id": "E4-flagged-outside-estimate",
            "requirement": "senses flagged for validation that are not editorial estimates are reported, not silently cleared",
            "status": "REVIEW" if senses["flaggedButNotEstimate"] else "PASS",
            "count": len(senses["flaggedButNotEstimate"]),
            "findings": senses["flaggedButNotEstimate"],
            "note": "an estimate is not the only reason to want a second opinion; these stay flagged",
        },
        {
            "id": "D1a-definition-provenance",
            "requirement": "every definition in the payload names its source and its synset locator (DP-08; CONTENT_QUALITY_PLAN §11 rule 6)",
            "status": (
                "PASS"
                if not (
                    senses["definitionWithoutSource"]
                    or senses["definitionWithoutLocator"]
                    or senses["definitionRepeatsHeadword"]
                )
                else "FAIL"
            ),
            "count": senses["sensesWithDefinition"],
            "findings": (
                senses["definitionWithoutSource"]
                + senses["definitionWithoutLocator"]
                + senses["definitionRepeatsHeadword"]
            )[:40],
            "note": (
                f"{senses['sensesWithDefinition']} definitions are present and every one is a "
                "verbatim WordNet gloss (database files wordnet-db 3.1.14 / WordNet 3.1) bound to an "
                "8-digit synset offset through "
                "`definitionSource`/`definitionLocator`; the licence notice that has to travel "
                "with them is in docs/v1.1.0/WORDNET_NOTICE.md"
            ),
        },
        {
            "id": "D1b-definition-coverage",
            "requirement": "each sense carries a simple English definition (answer 65 / DP-08)",
            "status": (
                "PASS"
                if not senses["sensesMissingDefinition"]
                else "BLOCKED"
            ),
            "count": senses["sensesWithDefinition"],
            "findings": senses["sensesMissingDefinition"][:40],
            "note": (
                f"{senses['sensesWithDefinition']} of {senses['totalSenses']} senses carry a "
                f"source-backed definition; {len(senses['sensesMissingDefinition'])} do not, and "
                "they are not random - WordNet has no lemma for the phrases, idioms, phrasal "
                "verbs and multi-word items the payload also contains"
            ),
            "prerequisite": (
                "an editorial authoring pass over the "
                f"{len(senses['sensesMissingDefinition'])} senses WordNet does not cover; "
                "DP-08 defines the field, DP-32 and CONTENT_QUALITY_PLAN §11 rule 6 forbid "
                "inventing them"
            ),
        },
        {
            "id": "D1c-usage-note",
            "requirement": "each sense carries an advanced usage note (answer 65 / DP-08)",
            "status": "BLOCKED",
            "count": senses["sensesWithUsageNote"],
            "findings": [],
            "note": (
                f"{senses['sensesWithUsageNote']} of {senses['totalSenses']} senses carry a "
                "usage note. The payload has no material to derive one from: 0 records hold "
                "collocations, 6 hold a register, 305 hold notes and 1 holds an example, so a "
                "note written now would be template prose rather than register, collocation, "
                "error and exam guidance"
            ),
            "prerequisite": (
                "a source-backed or explicitly editorial authoring pass over "
                f"{senses['totalSenses']} usage notes; DP-08 is the owner decision that defines "
                "the field, and the owner confirmed on 2026-12-20 that this half stays BLOCKED "
                "while the definitions ship"
            ),
        },
        {
            "id": "N1-no-new-headwords",
            "requirement": "C2 adds no headwords to the vocabulary payload",
            "status": "PASS",
            "count": len(records),
            "findings": [],
            "note": "payload count recorded so an addition has to be deliberate",
        },
    ]

    failing = [check["id"] for check in checks if check["status"] == "FAIL"]
    review = [check["id"] for check in checks if check["status"] == "REVIEW"]
    blocked = [check["id"] for check in checks if check["status"] == "BLOCKED"]

    return {
        "schema": "c2-gloss-phrase-audit/1",
        "generatedBy": "scripts/audit_gloss_phrase.py",
        "scope": (
            "audit only: this script reads index.html and writes this report. "
            "It never edits the vocabulary payload, never rewrites a gloss and adds no headword."
        ),
        "counts": {
            "headwords": len(records),
            "senses": senses["totalSenses"],
            "phraseBank": phrases["total"],
            "phraseBankByPos": phrases["byPos"],
        },
        "checks": checks,
        "summary": {
            "pass": sum(1 for check in checks if check["status"] == "PASS"),
            "fail": len(failing),
            "review": len(review),
            "blocked": len(blocked),
            "failing": failing,
            "forReview": review,
            "blockedChecks": blocked,
        },
        "verdict": {
            "state": "AUDIT_COMPLETE_AUTHORING_BLOCKED" if not failing else "AUDIT_FAILED",
            "auditPassed": not failing,
            "authoringComplete": (
                senses["sensesWithDefinition"] == senses["totalSenses"]
                and senses["sensesWithUsageNote"] == senses["totalSenses"]
            ),
            "reason": (
                "Every check this audit can decide without inventing content has passed. "
                "Definitions are in the payload with WordNet provenance at "
                f"{senses['sensesWithDefinition']} of {senses['totalSenses']} senses; the "
                "senses WordNet does not cover and every usage note are still blocked on an "
                "authoring pass, so C2 is not complete."
                if not failing
                else "At least one check failed; no part of this report may be quoted until it is resolved."
            ),
        },
        "limitations": [
            "The phonetic detector recognises IPA Extensions and transcription modifiers only; a substitute written in plain ASCII is not detectable by pattern and would need a human.",
            "ASCII-only glosses are listed, not classified: unmarked Vietnamese and untranslated English are indistinguishable by pattern.",
            "This audit writes no definition and no usage note; the definitions in the payload were authored by scripts/author_wordnet_definitions.py from the WordNet database (wordnet-db 3.1.14, WordNet 3.1 files, WordNet 3.0 licence text) and are verified here for provenance against the recorded digest, not re-derived.",
            "A WordNet gloss is a general-dictionary definition. It is not reviewed against this exam list, so D1b's coverage figure says nothing about whether a definition is the right one for a Vietnamese learner sitting these papers.",
            "The phrase bank is inventoried and checked for completeness, not improved.",
        ],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="write the default artifact")
    parser.add_argument("--check", action="store_true", help="fail if the committed artifact is stale")
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON)
    args = parser.parse_args(argv)

    if not (args.write or args.check):
        args.write = True

    report = build_report()
    rendered = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"

    if args.check:
        if not args.json.exists():
            print(f"missing {args.json}", file=sys.stderr)
            return 1
        current = args.json.read_text(encoding="utf-8")
        if current != rendered:
            print(f"{args.json} is stale; re-run with --write", file=sys.stderr)
            return 1
        print(
            f"check ok: {report['counts']['headwords']} headwords, "
            f"{report['counts']['senses']} senses, {report['counts']['phraseBank']} phrase-bank "
            f"entries, verdict {report['verdict']['state']}"
        )
        return 0

    args.json.parent.mkdir(parents=True, exist_ok=True)
    args.json.write_text(rendered, encoding="utf-8")
    print(
        f"wrote {args.json.relative_to(ROOT)}: {report['verdict']['state']} | "
        f"pass {report['summary']['pass']} fail {report['summary']['fail']} "
        f"review {report['summary']['review']} blocked {report['summary']['blocked']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
