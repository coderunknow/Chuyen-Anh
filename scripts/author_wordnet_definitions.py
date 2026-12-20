#!/usr/bin/env python3
"""C2: author simple English definitions for vocabulary senses from WordNet 3.0.

Owner decisions
--------------
* DP-08 (answer 65): every sense carries a simple English definition and an advanced
  usage note. This script only ever writes the **definition** half; the usage note is
  deliberately left alone (see below).
* The owner chose WordNet as the source for the definitions on 2026-12-20, after the
  payload was measured and found to hold no English prose at all: `meaning` is Vietnamese
  in 8,737 of 8,852 records, `vocab-seed/*.tsv` glosses are Vietnamese too, and the
  record-level fields that could have supported an editorial note are empty (0 records
  with collocations, 6 with register, 305 with notes, 1 with an example).

Why WordNet and not invention
-----------------------------
CONTENT_QUALITY_PLAN section 11 rule 6 forbids invented glosses, and DP-32 forbids
replacing Vietnamese glosses by invention. A definition written from nothing would be
fabrication wearing an `editorial_estimate` label. WordNet 3.0 is an actual dictionary
database with a permissive licence that permits redistribution provided the copyright
notice and disclaimer travel with the copies; `docs/v11/WORDNET_NOTICE.md` carries them.

Provenance is recorded per sense, never implied:
    definition         the WordNet gloss, verbatim
    definitionSource   "wordnet"
    definitionLocator  the 8-digit synset offset in the WordNet data files

Usage notes
-----------
Nothing here writes `usageNote`. The payload has no material to derive one from, so the
audit keeps that half BLOCKED with the prerequisite named rather than filling it with
template prose.

Usage:
    python3 scripts/author_wordnet_definitions.py --wordnet /path/to/wordnet-db/dict --write
    python3 scripts/author_wordnet_definitions.py --check
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOCABULARY = ROOT / "data" / "vocabulary.json"

SOURCE = "wordnet"
LOCATOR_RE = re.compile(r"^\d{8}$")

#: payload part of speech -> the WordNet file that holds it. WordNet's adjective file
#: carries both `a` (attribute) and `s` (satellite) tags; both live in index.adj.
POS_FILE = {"n": "noun", "v": "verb", "adj": "adj", "adv": "adv"}
POS_TAG = {"n": "n", "v": "v", "adj": "a", "adv": "r"}

#: Order used when a record's part of speech is not one of the four WordNet classes
#: (`phrase`, `idiom`, `conj`, `prep`, `v/adj`, ...): try these files in turn and take
#: the first that knows the lemma. Recorded so the choice is not silent.
FALLBACK_ORDER = ("noun", "verb", "adj", "adv")


def load_index(dict_dir: Path, filename: str) -> dict[str, list[str]]:
    """lemma -> synset offsets, in the order WordNet lists them (frequency order)."""
    out: dict[str, list[str]] = {}
    path = dict_dir / f"index.{filename}"
    if not path.exists():
        raise SystemExit(f"author_wordnet_definitions: missing {path}")
    with path.open(encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if not line or line[0] == " ":
                continue  # header comment lines start with a space
            parts = line.split()
            if len(parts) < 6:
                continue
            lemma = parts[0]
            # Layout: lemma sense_cnt p_cnt [ptr...] tagsense_cnt synset_offset...
            # The offsets are the trailing 8-digit runs, so no field arithmetic is
            # needed and a malformed line cannot shift the parse.
            offsets = [p for p in parts if len(p) == 8 and p.isdigit()]
            if offsets:
                out.setdefault(lemma, []).extend(offsets)
    return out


def load_glosses(dict_dir: Path, filename: str) -> dict[str, str]:
    """synset offset -> gloss (the text after the first `|`)."""
    out: dict[str, str] = {}
    path = dict_dir / f"data.{filename}"
    if not path.exists():
        raise SystemExit(f"author_wordnet_definitions: missing {path}")
    with path.open(encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if not line or line[0] == " ":
                continue
            offset = line[:8]
            if not offset.isdigit():
                continue
            if "|" not in line:
                continue
            gloss = line.split("|", 1)[1].strip()
            out[offset] = gloss
    return out


def pos_candidates(payload_pos: str) -> list[str]:
    """WordNet file names to try, most likely first."""
    raw = (payload_pos or "").strip().lower()
    if raw in POS_FILE:
        return [POS_FILE[raw]]
    # `v/adj`, `adj/n/v`, `phrasal v`, ...: split on the separators the payload uses.
    parts = [p for p in re.split(r"[/\s]+", raw) if p]
    files: list[str] = []
    for part in parts:
        name = POS_FILE.get(part)
        if name and name not in files:
            files.append(name)
    if files:
        return files
    return list(FALLBACK_ORDER)


def clean_gloss(gloss: str) -> str:
    """WordNet glosses carry a trailing example in quotes; keep the definition part."""
    if ";" in gloss:
        head, tail = gloss.split(";", 1)
        # Only strip when what follows looks like an example, not a second clause.
        if tail.strip().startswith('"'):
            gloss = head.strip()
    return re.sub(r"\s+", " ", gloss).strip()


def build_lookup(dict_dir: Path) -> dict[str, dict[str, list[tuple[str, str]]]]:
    """file name -> lemma -> [(offset, gloss), ...] in frequency order."""
    table: dict[str, dict[str, list[tuple[str, str]]]] = {}
    for filename in FALLBACK_ORDER:
        index = load_index(dict_dir, filename)
        glosses = load_glosses(dict_dir, filename)
        table[filename] = {
            lemma: [(off, glosses[off]) for off in offsets if off in glosses]
            for lemma, offsets in index.items()
        }
    return table


def sense_needs_definition(sense: dict) -> bool:
    return not str(sense.get("definition") or "").strip()


def author(rows: list, table: dict) -> tuple[int, int, list[str]]:
    """Return (senses defined this pass, records touched, notes about skipped work)."""
    defined = 0
    touched = 0
    notes: list[str] = []
    for row in rows:
        lemma = str(row.get("word") or "").strip().lower()
        if not lemma:
            continue
        senses = row.get("senses") or []
        if not senses:
            continue
        primary = senses[0]
        if not sense_needs_definition(primary):
            continue

        match: tuple[str, str] | None = None
        for filename in pos_candidates(str(row.get("pos") or "")):
            entries = table.get(filename, {}).get(lemma)
            if entries:
                match = entries[0]  # WordNet's first listing is its most frequent sense
                break
        if match is None:
            notes.append(f"no WordNet lemma for {row.get('word')!r} ({row.get('pos')})")
            continue

        offset, gloss = match
        text = clean_gloss(gloss)
        if not text:
            continue
        primary["definition"] = text
        primary["definitionSource"] = SOURCE
        primary["definitionLocator"] = offset
        defined += 1
        touched += 1

        # Multi-sense records are deliberately NOT guessed at. Mapping WordNet's second
        # synset onto this record's second sense would be an assumption about two
        # independent orderings, and an assumption here is exactly what DP-32 forbids.
        for extra in senses[1:]:
            if sense_needs_definition(extra):
                notes.append(
                    f"multi-sense record {row.get('word')!r}: sense "
                    f"{extra.get('senseId')!r} left undefined (no safe mapping)"
                )
    return defined, touched, notes


def check(rows: list) -> list[str]:
    """Structure and provenance only - WordNet is not needed to verify the result."""
    errors: list[str] = []
    total_senses = 0
    with_definition = 0
    for row in rows:
        word = row.get("word")
        for sense in row.get("senses") or []:
            total_senses += 1
            definition = sense.get("definition")
            if definition is None or definition == "":
                # Absence is allowed; a half-written definition is not.
                for key in ("definitionSource", "definitionLocator"):
                    if sense.get(key):
                        errors.append(f"{word}: {key} without a definition")
                continue
            with_definition += 1
            if not isinstance(definition, str) or not definition.strip():
                errors.append(f"{word}: empty definition")
            if sense.get("definitionSource") != SOURCE:
                errors.append(f"{word}: definition without definitionSource={SOURCE!r}")
            locator = str(sense.get("definitionLocator") or "")
            if not LOCATOR_RE.match(locator):
                errors.append(f"{word}: definitionLocator {locator!r} is not an 8-digit synset offset")
            if sense.get("definition", "").lower().strip() == str(word).lower().strip():
                errors.append(f"{word}: definition repeats the headword")
    if with_definition == 0:
        errors.append("no sense carries a definition")
    print(
        f"definitions: {with_definition} of {total_senses} senses "
        f"({100 * with_definition / max(1, total_senses):.1f}%)"
    )
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wordnet", help="path to the WordNet dict/ directory")
    parser.add_argument("--write", action="store_true", help="author definitions into data/vocabulary.json")
    parser.add_argument("--check", action="store_true", help="verify provenance without WordNet")
    args = parser.parse_args()

    rows = json.loads(VOCABULARY.read_text(encoding="utf-8"))

    if args.check:
        errors = check(rows)
        for error in errors[:40]:
            print(f"FAIL {error}", file=sys.stderr)
        print(f"author_wordnet_definitions: {'FAIL' if errors else 'ok'} ({len(errors)} problem(s))")
        return 1 if errors else 0

    if not args.write:
        parser.error("pass --write or --check")
    if not args.wordnet:
        parser.error("--write needs --wordnet pointing at the WordNet dict/ directory")

    dict_dir = Path(args.wordnet)
    table = build_lookup(dict_dir)
    before = sum(1 for r in rows for s in r.get("senses") or [] if s.get("definition"))
    defined, touched, notes = author(rows, table)
    VOCABULARY.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    after = sum(1 for r in rows for s in r.get("senses") or [] if s.get("definition"))
    print(f"records touched: {touched}; definitions written this pass: {defined}")
    print(f"definitions total: {before} -> {after} of {sum(len(r.get('senses') or []) for r in rows)} senses")
    multi = [n for n in notes if n.startswith("multi-sense")]
    missing = [n for n in notes if n.startswith("no WordNet lemma")]
    print(f"multi-sense senses deliberately left undefined: {len(multi)}")
    print(f"headwords with no WordNet lemma: {len(missing)}")
    for note in missing[:10]:
        print(f"  {note}")

    errors = check(rows)
    for error in errors[:40]:
        print(f"FAIL {error}", file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
