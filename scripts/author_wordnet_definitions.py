#!/usr/bin/env python3
"""C2: author simple English definitions for vocabulary senses from WordNet 3.1.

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
fabrication wearing an `editorial_estimate` label. The WordNet database files (the
`wordnet-db` package describes them as WordNet 3.1; that package ships the WordNet 3.0
licence text) are an actual dictionary database with a permissive licence that permits
redistribution provided the copyright notice and disclaimer travel with the copies;
`docs/v1.1.0/WORDNET_NOTICE.md` carries them.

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
PROVENANCE = ROOT / "docs" / "v1.1.0" / "evidence" / "c2-definition-provenance.json"

#: Identity of the database these definitions were read from. `wordnet-db` describes its files as
#: WordNet 3.1 while shipping the WordNet 3.0 licence text, and both facts are recorded because the
#: notice has to travel with copies and a reader must not have to guess which is which.
WORDNET_PACKAGE = "wordnet-db"
WORDNET_PACKAGE_VERSION = "3.1.14"
WORDNET_DATABASE = "WordNet 3.1"
WORDNET_LICENCE_TEXT = "WordNet Release 3.0"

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


def sense_identity_is_provable(row: dict, table: dict) -> tuple[tuple[str, str] | None, str]:
    """The only case where WordNet establishes which sense a record means.

    Returns ``(match, reason)``. ``match`` is the unique ``(offset, gloss)`` when sense
    identity follows from the database itself, otherwise ``None`` with the reason it
    could not be established.

    Three conditions, all required:

    1. the record carries **exactly one** sense -- a multi-sense record needs a mapping
       between two independent orderings, which nothing here can supply;
    2. the record's part of speech resolves to **exactly one** WordNet file -- a
       composite like ``v/adj`` could be either, and falling back across all four files
       is a guess;
    3. that file holds **exactly one** synset for the lemma.

    When all three hold there is a single candidate, so taking it is not a preference
    for WordNet's frequency order -- there is nothing to prefer. The moment any condition
    fails we would be choosing a sense on frequency alone, which is what made ``bank``
    mean "sloping land" and ``sanction`` mean "formal approval" for a record glossed
    "biện pháp trừng phạt". POS + lemma + frequency order do not establish sense
    identity, so those definitions are removed rather than kept.
    """
    lemma = str(row.get("word") or "").strip().lower()
    if not lemma:
        return None, "empty headword"
    senses = row.get("senses") or []
    if len(senses) != 1:
        return None, f"record has {len(senses)} senses (no safe mapping)"
    files = pos_candidates(str(row.get("pos") or ""))
    if len(files) != 1:
        return None, f"part of speech {row.get('pos')!r} resolves to {len(files)} WordNet files"
    entries = table.get(files[0], {}).get(lemma)
    if not entries:
        return None, "no WordNet lemma"
    if len(entries) != 1:
        return None, f"lemma has {len(entries)} synsets in {files[0]} (sense identity not proven)"
    return entries[0], ""


def author(rows: list, table: dict) -> tuple[int, int, int, list[str]]:
    """Return (senses defined this pass, senses cleared this pass, records touched, notes).

    Clearing is as much part of the job as writing: a definition authored under a weaker
    rule stays wrong after the rule tightens, so ``--write`` removes every definition that
    the current rule cannot prove rather than leaving it in place to be trusted later.
    """
    defined = 0
    cleared = 0
    touched = 0
    notes: list[str] = []
    for row in rows:
        match, reason = sense_identity_is_provable(row, table)
        senses = row.get("senses") or []

        if match is None:
            for sense in senses:
                if str(sense.get("definition") or "").strip():
                    for field in ("definition", "definitionSource", "definitionLocator"):
                        sense.pop(field, None)
                    cleared += 1
            if senses:
                notes.append(
                    f"{row.get('word')!r} ({row.get('pos')}): {reason}; definition left absent"
                )
            continue

        primary = senses[0]
        offset, gloss = match
        text = clean_gloss(gloss)
        if not text:
            continue
        if sense_needs_definition(primary):
            primary["definition"] = text
            primary["definitionSource"] = SOURCE
            primary["definitionLocator"] = offset
            defined += 1
            touched += 1
        elif (
            primary.get("definition") != text
            or primary.get("definitionSource") != SOURCE
            or str(primary.get("definitionLocator") or "") != offset
        ):
            # Present but not what the database says: correct it rather than keep a
            # definition that no longer matches its own locator.
            primary["definition"] = text
            primary["definitionSource"] = SOURCE
            primary["definitionLocator"] = offset
            touched += 1
            notes.append(f"{row.get('word')!r}: definition re-synchronised with {offset}")
    return defined, cleared, touched, notes


def definitions_digest(rows: list) -> tuple[str, int]:
    """SHA-256 over every defined sense's (senseId, definition, locator).

    One digest over the whole set, so a definition can be replaced with arbitrary text
    while keeping `definitionSource` and an eight-digit locator and still change the
    answer. The audit compares this against the value recorded here at authoring time;
    without it, provenance checking would only ever be checking shape.
    """
    import hashlib

    lines = []
    for row in rows:
        for sense in row.get("senses") or []:
            definition = sense.get("definition")
            if not isinstance(definition, str) or not definition.strip():
                continue
            lines.append(
                "\0".join([
                    str(sense.get("senseId") or ""),
                    definition,
                    str(sense.get("definitionLocator") or ""),
                ])
            )
    lines.sort()
    digest = hashlib.sha256(("\n".join(lines) + "\n").encode("utf-8")).hexdigest()
    return digest, len(lines)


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
                # A non-string definition is a named failure, not an exception: `{"definition": 42}`
                # must come back through the error list, and every later comparison is guarded so
                # it cannot raise before the list is returned.
                errors.append(
                    f"{word}: definition is {type(definition).__name__}, not a non-empty string"
                )
                continue
            if sense.get("definitionSource") != SOURCE:
                errors.append(f"{word}: definition without definitionSource={SOURCE!r}")
            locator = str(sense.get("definitionLocator") or "")
            if not LOCATOR_RE.match(locator):
                errors.append(f"{word}: definitionLocator {locator!r} is not an 8-digit synset offset")
            if definition.strip().lower() == str(word).lower().strip():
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
        # The digest is what makes provenance more than a shape check: a definition swapped for
        # arbitrary text keeps its source and its eight-digit locator, so only a comparison against
        # the value recorded at authoring time can notice.
        digest, count = definitions_digest(rows)
        if not PROVENANCE.exists():
            errors.append(f"missing {PROVENANCE.relative_to(ROOT)} (run --write to record it)")
        else:
            recorded = json.loads(PROVENANCE.read_text(encoding="utf-8"))
            if recorded.get("definitionsDigest") != digest:
                errors.append(
                    "definitions digest does not match the recorded one: a definition changed "
                    "since it was authored (source and locator alone do not prove the text)"
                )
            if recorded.get("definitionCount") != count:
                errors.append(
                    f"definition count {count} does not match the recorded "
                    f"{recorded.get('definitionCount')}"
                )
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
    defined, cleared, touched, notes = author(rows, table)
    VOCABULARY.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    after = sum(1 for r in rows for s in r.get("senses") or [] if s.get("definition"))
    total = sum(len(r.get("senses") or []) for r in rows)
    print(f"records touched: {touched}; definitions written this pass: {defined}")
    print(f"definitions cleared this pass: {cleared}")
    print(f"definitions total: {before} -> {after} of {total} senses "
          f"({100 * after / max(1, total):.1f}%)")
    reasons: dict[str, int] = {}
    for note in notes:
        if "; definition left absent" not in note:
            continue
        reason = note.split(": ", 1)[-1].split("; definition left absent", 1)[0]
        reasons[reason] = reasons.get(reason, 0) + 1
    print("why a definition was not written or was cleared:")
    for reason, count in sorted(reasons.items(), key=lambda kv: -kv[1]):
        print(f"  {count:5d}  {reason}")
    for note in notes[:10]:
        print(f"  note: {note}")

    digest, count = definitions_digest(rows)
    PROVENANCE.parent.mkdir(parents=True, exist_ok=True)
    PROVENANCE.write_text(json.dumps({
        "schema": "c2-definition-provenance/1",
        "generatedBy": "scripts/author_wordnet_definitions.py",
        "source": SOURCE,
        "wordnet": {
            "package": WORDNET_PACKAGE,
            "packageVersion": WORDNET_PACKAGE_VERSION,
            "database": WORDNET_DATABASE,
            "licenceText": WORDNET_LICENCE_TEXT,
            "notice": "docs/v1.1.0/WORDNET_NOTICE.md",
        },
        "definitionCount": count,
        "digestAlgorithm": "sha256",
        "definitionsDigest": digest,
        "senseIdentityRule": (
            "author only when the record has exactly one sense, its part of speech resolves to "
            "exactly one WordNet file, and that file holds exactly one synset for the lemma; "
            "otherwise the definition is absent rather than chosen by frequency order"
        ),
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {PROVENANCE.relative_to(ROOT)}: {count} definitions, digest {digest[:16]}...")

    errors = check(rows)
    for error in errors[:40]:
        print(f"FAIL {error}", file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
