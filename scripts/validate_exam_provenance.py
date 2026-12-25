#!/usr/bin/env python3
"""C1: build and validate the exam-content provenance / verification / copyright registry.

Roadmap task (``docs/v1.1.0/ROADMAP_V1.1.0.md``, phase C, item C1): record three
*separate* properties for every exam paper, so that none of them can be implied by
another.

======================  ============================================================
provenance              where the item came from: source URL, publisher, year,
                        region, retrieval date, reliability
verification            whether the answer key is trustworthy
copyright               whether the item may be redistributed
======================  ============================================================

Grounded in ``docs/v1.1.0/CONTENT_QUALITY_PLAN.md`` sections 3 and 10:

* ``repost`` describes provenance only. It never grants redistribution permission,
  and a repost appearing in the repository is not evidence of official status.
* Nothing is inferred. A missing publisher, year, source or licence stays missing
  and is never filled in by guesswork; the conservative value is recorded instead.
* ``copyrightStatus`` is recorded for every paper and none is assumed cleared.
  Only ``cleared`` passes the distribution gate; ``unknown`` and ``pending`` do not.
* Curated answer keys stay SHA-256 bound: a paper may only claim
  ``curated_verified`` when ``data/exam-curated-keys.json`` actually covers its
  scorable questions and every one of those entries carries a well-formed
  ``promptSha256`` and ``optionsSha256``.
* ``school`` is an optional proposal (DP-26). It is never required and this script
  never writes it.

Usage::

    python3 scripts/validate_exam_provenance.py --write   # regenerate the registry
    python3 scripts/validate_exam_provenance.py --check   # validate what is committed

``--check`` is the gate: it exits non-zero when the committed registry disagrees
with the schema, with the cross-field rules, or with its own inputs. It runs from
``tests/test_exam_provenance.py`` as part of the ordinary Python suite, so no new
CI step or workflow edit is required. There is no third-party dependency.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT_PATH = ROOT / "docs" / "exam-provenance-audit.json"
CURATED_PATH = ROOT / "data" / "exam-curated-keys.json"
SCHEMA_PATH = ROOT / "docs" / "v1.1.0" / "exam-provenance.schema.json"
REGISTRY_PATH = ROOT / "docs" / "v1.1.0" / "exam-provenance-registry.json"

GENERATED_BY = "scripts/validate_exam_provenance.py"
SCHEMA_VERSION = "1.0.0"

# Enumerations. tests/test_exam_provenance.py asserts these equal the schema file's
# enums, so the two definitions cannot drift apart silently.
SOURCE_RELIABILITY = ("official", "repost", "unknown")
MODIFICATIONS = ("none", "whitespace normalized", "unknown")
VERIFICATION_STATUS = (
    "source_transcription_unverified",
    "curated_verified",
    "curated_domain_verified",
    "ambiguous_review",
    "incomplete_stimulus",
    "invalid_key",
    "exempt_open_ended",
)
COPYRIGHT_STATUS = ("cleared", "not-cleared", "pending", "unknown")

DOCUMENT_KEYS = ("schemaVersion", "generatedBy", "generatedFrom", "summary", "records")
GENERATED_FROM_KEYS = (
    "provenanceAudit",
    "provenanceAuditSha256",
    "curatedKeys",
    "curatedKeysSha256",
)
SUMMARY_KEYS = (
    "papers",
    "sourceReliability",
    "verificationStatus",
    "copyrightStatus",
    "clearableForRedistribution",
    "papersWithSchool",
)
RECORD_KEYS = ("id", "provenance", "verification", "copyright")
# `school` is deliberately absent from the required set: optional proposal only (DP-26).
PROVENANCE_KEYS = (
    "source",
    "publisher",
    "year",
    "region",
    "retrievalDate",
    "sourceReliability",
    "modifications",
)
PROVENANCE_OPTIONAL = ("school",)
VERIFICATION_KEYS = ("verificationStatus",)
COPYRIGHT_KEYS = ("copyrightStatus",)
COPYRIGHT_OPTIONAL = ("evidence",)

SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
URL_RE = re.compile(r"^https://\S+$")

# Exemption categories that mean the stimulus is incomplete rather than open-ended.
INCOMPLETE_CATEGORIES = ("structural_transcription_defect", "missing_stimulus")
OPEN_ENDED_CATEGORIES = ("open_ended_writing_or_speaking",)

# The archive prefix in `docs/exam-provenance-audit.json` `papers[].path`.
ARCHIVE_PREFIX = "De-chuyen-Anh-vao-10/"


def sha256_file(path: Path) -> str:
    """Lowercase hex digest of a file, read once in binary."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_json(path: Path):
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def exam_id_for(paper: dict) -> str:
    """`De-chuyen-Anh-vao-10/2022/an-giang/so.md` -> `2022/an-giang/so`.

    Returns an empty string when the path does not have the expected shape, which
    the caller treats as "no curated entries", never as "assume verified".
    """
    path = paper.get("path") or ""
    if not path.startswith(ARCHIVE_PREFIX) or not path.endswith(".md"):
        return ""
    return path[len(ARCHIVE_PREFIX):-3]


def rollup_verification_status(entries: list) -> str:
    """Paper-level answer-key status derived only from the curated key file.

    * no entries at all -> `source_transcription_unverified`: nothing curated backs
      this paper, so nothing may be called verified.
    * entries but no scorable question -> the whole paper is exempt. Structural or
      missing stimulus reads as `incomplete_stimulus`; open-ended reads as
      `exempt_open_ended`. Anything unrecognised is `incomplete_stimulus`, because
      an unknown exemption must not be reported as a usable key.
    * every scorable entry carries candidates -> `curated_verified`.
    * otherwise -> `source_transcription_unverified`.

    The source audit's own `crossCheckStatus` is deliberately not consulted: a
    cross-checked secondary source is provenance evidence, not a curated key, and
    section 3.2 keeps the two apart. `curated_domain_verified` never occurs today
    because no curated entry records a confidence; it stays in the enum because
    `scripts/exams/verify_curated_keys.mjs` accepts one.
    """
    if not entries:
        return "source_transcription_unverified"
    scorable = [e for e in entries if e.get("scorable")]
    if not scorable:
        categories = {e.get("exemptionCategory") for e in entries}
        if categories & set(INCOMPLETE_CATEGORIES):
            return "incomplete_stimulus"
        if categories & set(OPEN_ENDED_CATEGORIES):
            return "exempt_open_ended"
        return "incomplete_stimulus"
    if all(e.get("candidates") for e in scorable):
        return "curated_verified"
    return "source_transcription_unverified"


def derive_reliability(paper: dict) -> str:
    """`sourceReliability` from the provenance audit's own verdict.

    `scripts/audit_exam_provenance.py` marks a paper `verified-primary` only when it
    found an official original; every other paper came from a republisher or from
    somewhere untraceable. So:

    * `verified-primary` -> `official`
    * a recorded source URL and host -> `repost` (a copy, provenance only)
    * otherwise -> `unknown`

    The audit currently reports `verifiedPrimary: 0` and a single republishing host
    across all 106 papers, so nothing is `official` today and nothing is invented to
    make it look otherwise.
    """
    if paper.get("verification") == "verified-primary":
        return "official"
    if paper.get("sourceUrl") and paper.get("sourceHost"):
        return "repost"
    return "unknown"


def derive_record(paper: dict, entries: list) -> dict:
    """One registry record, derived from measured inputs only.

    Nothing here is defaulted into a stronger state than the evidence supports:
    `copyrightStatus` is `unknown` until a rights record exists, `modifications` is
    `unknown` because the pipeline does not track them, and `school` is not written.
    """
    source = paper.get("sourceUrl") or None
    reliability = derive_reliability(paper)
    return {
        "id": paper["id"],
        "provenance": {
            "source": source,
            "publisher": paper.get("unit") or None,
            "year": paper.get("year"),
            "region": paper.get("province") or None,
            "retrievalDate": paper["accessed"],
            "sourceReliability": reliability,
            "modifications": "unknown",
        },
        "verification": {
            "verificationStatus": rollup_verification_status(entries),
        },
        "copyright": {
            "copyrightStatus": "unknown",
        },
    }


def build_registry(audit: dict, curated: dict) -> dict:
    """Assemble the whole document from the two inputs."""
    by_exam: dict = {}
    for entry in curated.get("entries", []):
        by_exam.setdefault(entry.get("examId"), []).append(entry)

    records = [
        derive_record(paper, by_exam.get(exam_id_for(paper), []))
        for paper in audit["papers"]
    ]

    source_counts = {name: 0 for name in SOURCE_RELIABILITY}
    verification_counts = {name: 0 for name in VERIFICATION_STATUS}
    copyright_counts = {name: 0 for name in COPYRIGHT_STATUS}
    for record in records:
        source_counts[record["provenance"]["sourceReliability"]] += 1
        verification_counts[record["verification"]["verificationStatus"]] += 1
        copyright_counts[record["copyright"]["copyrightStatus"]] += 1

    return {
        "schemaVersion": SCHEMA_VERSION,
        "generatedBy": GENERATED_BY,
        "generatedFrom": {
            "provenanceAudit": "docs/exam-provenance-audit.json",
            "provenanceAuditSha256": sha256_file(AUDIT_PATH),
            "curatedKeys": "data/exam-curated-keys.json",
            "curatedKeysSha256": sha256_file(CURATED_PATH),
        },
        "summary": {
            "papers": len(records),
            "sourceReliability": source_counts,
            "verificationStatus": verification_counts,
            "copyrightStatus": copyright_counts,
            "clearableForRedistribution": copyright_counts["cleared"],
            "papersWithSchool": sum(
                1 for r in records if "school" in r["provenance"]
            ),
        },
        "records": records,
    }


def render_registry(document: dict) -> str:
    """Deterministic serialisation: same inputs, byte-identical file."""
    return json.dumps(document, ensure_ascii=False, indent=2, sort_keys=False) + "\n"


def _check_keys(errors: list, where: str, obj: dict, required, optional=()) -> None:
    """Unknown keys fail; missing required keys fail; optional keys are allowed."""
    allowed = set(required) | set(optional)
    for key in obj:
        if key not in allowed:
            errors.append(f"{where}: unexpected field `{key}`")
    for key in required:
        if key not in obj:
            errors.append(f"{where}: missing required field `{key}`")


def _check_string(errors: list, where: str, value, pattern=None, allow_null=False) -> None:
    if value is None and allow_null:
        return
    if not isinstance(value, str) or not value:
        errors.append(f"{where}: expected a non-empty string, got {value!r}")
        return
    if pattern is not None and not pattern.match(value):
        errors.append(f"{where}: {value!r} does not match {pattern.pattern}")


def check_schema_shape(document: dict, errors: list) -> None:
    """Structural validation against `docs/v1.1.0/exam-provenance.schema.json`.

    Hand-rolled on purpose: the test suite must run on a bare interpreter, so the
    committed gate carries no third-party dependency. The enums and required sets
    are asserted equal to the schema file by tests/test_exam_provenance.py, and
    the file itself is additionally validated with a real JSON Schema draft 2020-12
    implementation whenever one is importable.
    """
    if not isinstance(document, dict):
        errors.append("document: expected an object")
        return
    _check_keys(errors, "document", document, DOCUMENT_KEYS)

    if document.get("schemaVersion") != SCHEMA_VERSION:
        errors.append(
            f"document.schemaVersion: expected {SCHEMA_VERSION!r}, "
            f"got {document.get('schemaVersion')!r}"
        )
    if document.get("generatedBy") != GENERATED_BY:
        errors.append(
            f"document.generatedBy: expected {GENERATED_BY!r}, "
            f"got {document.get('generatedBy')!r}"
        )

    source = document.get("generatedFrom")
    if not isinstance(source, dict):
        errors.append("document.generatedFrom: expected an object")
    else:
        _check_keys(errors, "document.generatedFrom", source, GENERATED_FROM_KEYS)
        if source.get("provenanceAudit") != "docs/exam-provenance-audit.json":
            errors.append("document.generatedFrom.provenanceAudit: wrong input file")
        if source.get("curatedKeys") != "data/exam-curated-keys.json":
            errors.append("document.generatedFrom.curatedKeys: wrong input file")
        for key in ("provenanceAuditSha256", "curatedKeysSha256"):
            _check_string(errors, f"document.generatedFrom.{key}", source.get(key), SHA256_RE)

    summary = document.get("summary")
    if not isinstance(summary, dict):
        errors.append("document.summary: expected an object")
    else:
        _check_keys(errors, "document.summary", summary, SUMMARY_KEYS)
        for key in ("papers", "clearableForRedistribution", "papersWithSchool"):
            value = summary.get(key)
            if not isinstance(value, int) or isinstance(value, bool) or value < 0:
                errors.append(f"document.summary.{key}: expected a non-negative integer")
        for key, names in (
            ("sourceReliability", SOURCE_RELIABILITY),
            ("verificationStatus", VERIFICATION_STATUS),
            ("copyrightStatus", COPYRIGHT_STATUS),
        ):
            counts = summary.get(key)
            if not isinstance(counts, dict):
                errors.append(f"document.summary.{key}: expected an object of counts")
                continue
            _check_keys(errors, f"document.summary.{key}", counts, names)
            for name in names:
                value = counts.get(name)
                if not isinstance(value, int) or isinstance(value, bool) or value < 0:
                    errors.append(
                        f"document.summary.{key}.{name}: expected a non-negative integer"
                    )

    records = document.get("records")
    if not isinstance(records, list) or not records:
        errors.append("document.records: expected a non-empty array")
        return

    seen = set()
    for index, record in enumerate(records):
        where = f"records[{index}]"
        if not isinstance(record, dict):
            errors.append(f"{where}: expected an object")
            continue
        _check_keys(errors, where, record, RECORD_KEYS)
        rid = record.get("id")
        if not isinstance(rid, str) or not rid:
            errors.append(f"{where}.id: expected a non-empty string")
        elif rid in seen:
            errors.append(f"{where}.id: duplicate id `{rid}`")
        else:
            seen.add(rid)

        provenance = record.get("provenance")
        if not isinstance(provenance, dict):
            errors.append(f"{where}.provenance: expected an object")
        else:
            _check_keys(errors, f"{where}.provenance", provenance,
                        PROVENANCE_KEYS, PROVENANCE_OPTIONAL)
            _check_string(errors, f"{where}.provenance.source",
                          provenance.get("source"), URL_RE, allow_null=True)
            _check_string(errors, f"{where}.provenance.publisher",
                          provenance.get("publisher"), allow_null=True)
            _check_string(errors, f"{where}.provenance.region",
                          provenance.get("region"), allow_null=True)
            _check_string(errors, f"{where}.provenance.retrievalDate",
                          provenance.get("retrievalDate"), ISO_DATE_RE)
            year = provenance.get("year")
            if year is not None and (
                not isinstance(year, int) or isinstance(year, bool)
                or year < 1900 or year > 2100
            ):
                errors.append(f"{where}.provenance.year: expected null or 1900..2100")
            if provenance.get("sourceReliability") not in SOURCE_RELIABILITY:
                errors.append(
                    f"{where}.provenance.sourceReliability: expected one of "
                    f"{', '.join(SOURCE_RELIABILITY)}"
                )
            if provenance.get("modifications") not in MODIFICATIONS:
                errors.append(
                    f"{where}.provenance.modifications: expected one of "
                    f"{', '.join(MODIFICATIONS)}"
                )
            if "school" in provenance:
                school = provenance["school"]
                if not isinstance(school, str) or not school:
                    errors.append(f"{where}.provenance.school: expected a non-empty string")

        verification = record.get("verification")
        if not isinstance(verification, dict):
            errors.append(f"{where}.verification: expected an object")
        else:
            _check_keys(errors, f"{where}.verification", verification, VERIFICATION_KEYS)
            if verification.get("verificationStatus") not in VERIFICATION_STATUS:
                errors.append(
                    f"{where}.verification.verificationStatus: expected one of "
                    f"{', '.join(VERIFICATION_STATUS)}"
                )

        copyright_block = record.get("copyright")
        if not isinstance(copyright_block, dict):
            errors.append(f"{where}.copyright: expected an object")
        else:
            _check_keys(errors, f"{where}.copyright", copyright_block,
                        COPYRIGHT_KEYS, COPYRIGHT_OPTIONAL)
            status = copyright_block.get("copyrightStatus")
            if status not in COPYRIGHT_STATUS:
                errors.append(
                    f"{where}.copyright.copyrightStatus: expected one of "
                    f"{', '.join(COPYRIGHT_STATUS)}"
                )
            if "evidence" in copyright_block:
                _check_string(errors, f"{where}.copyright.evidence",
                              copyright_block.get("evidence"))


def check_cross_field_rules(document: dict, audit: dict, errors: list) -> None:
    """Rules a shape check cannot express: the ones that keep the three properties apart."""
    records = document.get("records")
    if not isinstance(records, list):
        return
    for index, record in enumerate(records):
        if not isinstance(record, dict):
            continue
        where = f"records[{index}]"
        provenance = record.get("provenance") if isinstance(record.get("provenance"), dict) else {}
        # `check_schema_shape` already reports a non-object `verification`; here it only has to
        # stop being a crash, so the validator can keep listing every other problem it can see.
        verification_raw = record.get("verification")
        verification = verification_raw if isinstance(verification_raw, dict) else {}
        copyright_block = record.get("copyright") if isinstance(record.get("copyright"), dict) else {}

        source = provenance.get("source")
        # The audit, not the record, decides what this paper is: `derive_reliability` is the same
        # function that generated the field, so a hand-edited registry cannot talk its way into
        # `official` (or hide a `repost`) by asserting a value the evidence does not carry.
        paper = audit.get("papers_by_id", {}).get(record.get("id"), {})
        derived = derive_reliability(paper)
        claimed = provenance.get("sourceReliability")
        # Strictly additive: R1-R3 below still test whatever the record *claims*, so a bad claim
        # keeps its own specific message. What is new is that a claim the audit does not support
        # is itself an error -- the record no longer gets to be the authority on its own paper.
        if claimed != derived:
            errors.append(
                f"{where}.provenance.sourceReliability: {claimed!r} but the provenance audit "
                f"derives {derived!r}"
            )
        reliability = claimed
        status = copyright_block.get("copyrightStatus")
        evidence = copyright_block.get("evidence")
        key_status = verification.get("verificationStatus")

        # R1: a known reliability implies a known source. You cannot claim a copy
        # came from somewhere without saying where.
        if reliability in ("official", "repost") and not source:
            errors.append(
                f"{where}: sourceReliability `{reliability}` needs a source URL; "
                "record `unknown` instead of guessing"
            )
        # R2: `official` is a strong claim and needs a primary https source.
        if reliability == "official" and not (isinstance(source, str) and URL_RE.match(source or "")):
            errors.append(f"{where}: `official` requires an https source URL")
        # R3: permission needs evidence, and evidence never sits behind `unknown`.
        # The message names the repost case because that is the one section 3.1
        # calls out: a repost is provenance, never permission, so marking one
        # `cleared` without a rights record is exactly the inference forbidden.
        if status in ("cleared", "not-cleared") and not (
            isinstance(evidence, str) and evidence.strip()
        ):
            detail = "; a repost is provenance only, never permission" \
                if reliability == "repost" else ""
            errors.append(
                f"{where}: copyrightStatus `{status}` requires recorded `evidence`{detail}"
            )
        if status == "unknown" and evidence:
            errors.append(
                f"{where}: copyrightStatus `unknown` must not carry `evidence`; "
                "either the evidence exists and the status is known, or neither is"
            )
        # R5: curated verification is a claim about SHA-256-bound keys; it is
        # re-checked against the key file by check_input_agreement below.
        if key_status in ("curated_verified", "curated_domain_verified") and status not in COPYRIGHT_STATUS:
            errors.append(f"{where}: invalid copyright status alongside a curated key claim")


def check_input_agreement(document: dict, audit: dict, curated: dict, errors: list) -> None:
    """The registry may not say anything its inputs do not say.

    This is the anti-fabrication layer: the record set must be exactly the audit's
    paper set, every provenance field must equal the audit's value, and any
    `curated_verified` claim must be backed by well-formed SHA-256 key material.
    """
    records = document.get("records")
    if not isinstance(records, list):
        return

    audit_papers = {p["id"]: p for p in audit.get("papers", [])}
    registry_ids = [r.get("id") for r in records if isinstance(r, dict)]
    if registry_ids != [p["id"] for p in audit.get("papers", [])]:
        extra = sorted(set(registry_ids) - set(audit_papers))
        missing = sorted(set(audit_papers) - set(registry_ids))
        if extra:
            errors.append(
                f"records: {len(extra)} paper(s) not present in the provenance audit "
                f"(first: {extra[0]}) — content may not be invented"
            )
        if missing:
            errors.append(
                f"records: {len(missing)} audited paper(s) dropped from the registry "
                f"(first: {missing[0]}) — every paper must carry a rights status"
            )
        if not extra and not missing:
            errors.append("records: paper order differs from the provenance audit")

    by_exam: dict = {}
    for entry in curated.get("entries", []):
        by_exam.setdefault(entry.get("examId"), []).append(entry)

    for index, record in enumerate(records):
        if not isinstance(record, dict) or record.get("id") not in audit_papers:
            continue
        where = f"records[{index}]"
        paper = audit_papers[record["id"]]
        provenance = record.get("provenance") if isinstance(record.get("provenance"), dict) else {}
        expected = {
            "source": paper.get("sourceUrl") or None,
            "publisher": paper.get("unit") or None,
            "year": paper.get("year"),
            "region": paper.get("province") or None,
            "retrievalDate": paper.get("accessed"),
        }
        for field, value in expected.items():
            if provenance.get(field) != value:
                errors.append(
                    f"{where}.provenance.{field}: {provenance.get(field)!r} does not "
                    f"match the provenance audit's {value!r}"
                )

        entries = by_exam.get(exam_id_for(paper), [])
        want_status = rollup_verification_status(entries)
        verification_block = record.get("verification")
        if not isinstance(verification_block, dict):
            verification_block = {}
        got_status = verification_block.get("verificationStatus")
        if got_status != want_status:
            errors.append(
                f"{where}.verification.verificationStatus: {got_status!r} but the "
                f"curated key file derives {want_status!r}"
            )
        if got_status in ("curated_verified", "curated_domain_verified"):
            scorable = [e for e in entries if e.get("scorable")]
            for entry in scorable:
                for field in ("promptSha256", "optionsSha256"):
                    value = entry.get(field)
                    if not isinstance(value, str) or not SHA256_RE.match(value):
                        errors.append(
                            f"{where}: `curated_verified` claimed for `{record.get('id')}` "
                            f"but {entry.get('questionId')} has no well-formed {field}"
                        )
                        break


def check_summary_agreement(document: dict, errors: list) -> None:
    """The summary is derived, never typed: recount it from the records."""
    summary = document.get("summary")
    records = document.get("records")
    if not isinstance(summary, dict) or not isinstance(records, list):
        return
    counts = {
        "sourceReliability": {name: 0 for name in SOURCE_RELIABILITY},
        "verificationStatus": {name: 0 for name in VERIFICATION_STATUS},
        "copyrightStatus": {name: 0 for name in COPYRIGHT_STATUS},
    }
    school = 0
    for record in records:
        if not isinstance(record, dict):
            continue
        provenance = record.get("provenance") if isinstance(record.get("provenance"), dict) else {}
        # `check_schema_shape` already reports a non-object `verification`; here it only has to
        # stop being a crash, so the validator can keep listing every other problem it can see.
        verification_raw = record.get("verification")
        verification = verification_raw if isinstance(verification_raw, dict) else {}
        copyright_block = record.get("copyright") if isinstance(record.get("copyright"), dict) else {}
        reliability = provenance.get("sourceReliability")
        key_status = verification.get("verificationStatus")
        status = copyright_block.get("copyrightStatus")
        if reliability in counts["sourceReliability"]:
            counts["sourceReliability"][reliability] += 1
        if key_status in counts["verificationStatus"]:
            counts["verificationStatus"][key_status] += 1
        if status in counts["copyrightStatus"]:
            counts["copyrightStatus"][status] += 1
        if "school" in provenance:
            school += 1
    if summary.get("papers") != len(records):
        errors.append(
            f"summary.papers: says {summary.get('papers')!r}, records hold {len(records)}"
        )
    for key, actual in counts.items():
        if summary.get(key) != actual:
            errors.append(f"summary.{key}: {summary.get(key)!r} but the records say {actual!r}")
    clearable = counts["copyrightStatus"]["cleared"]
    if summary.get("clearableForRedistribution") != clearable:
        errors.append(
            f"summary.clearableForRedistribution: says "
            f"{summary.get('clearableForRedistribution')!r}, records say {clearable}"
        )
    if summary.get("papersWithSchool") != school:
        errors.append(
            f"summary.papersWithSchool: says {summary.get('papersWithSchool')!r}, "
            f"records say {school}"
        )


def check_input_hashes(document: dict, errors: list) -> None:
    """`generatedFrom` must name the inputs the committed registry was built from."""
    source = document.get("generatedFrom") if isinstance(document.get("generatedFrom"), dict) else {}
    expected = {
        "provenanceAuditSha256": sha256_file(AUDIT_PATH),
        "curatedKeysSha256": sha256_file(CURATED_PATH),
    }
    for key, digest in expected.items():
        if source.get(key) != digest:
            errors.append(
                f"document.generatedFrom.{key}: stale — the registry was built from a "
                "different input. Re-run "
                "`python3 scripts/validate_exam_provenance.py --write`."
            )


def check_schema_file(errors: list) -> None:
    """The script's enums and required sets must equal the schema file's."""
    try:
        schema = load_json(SCHEMA_PATH)
    except (OSError, ValueError) as exc:  # pragma: no cover - only on a damaged tree
        errors.append(f"schema: cannot read {SCHEMA_PATH.name}: {exc}")
        return
    defs = schema.get("$defs", {})
    expected_enums = {
        "provenance.sourceReliability": SOURCE_RELIABILITY,
        "provenance.modifications": MODIFICATIONS,
        "verification.verificationStatus": VERIFICATION_STATUS,
        "copyright.copyrightStatus": COPYRIGHT_STATUS,
    }
    locations = {
        "provenance.sourceReliability": defs.get("provenance", {}).get("properties", {}).get("sourceReliability", {}).get("enum"),
        "provenance.modifications": defs.get("provenance", {}).get("properties", {}).get("modifications", {}).get("enum"),
        "verification.verificationStatus": defs.get("verification", {}).get("properties", {}).get("verificationStatus", {}).get("enum"),
        "copyright.copyrightStatus": defs.get("copyright", {}).get("properties", {}).get("copyrightStatus", {}).get("enum"),
    }
    for name, wanted in expected_enums.items():
        found = locations.get(name)
        if tuple(found or ()) != tuple(wanted):
            errors.append(
                f"schema: `{name}` enum {found!r} disagrees with the validator's {list(wanted)!r}"
            )
    required_record = defs.get("record", {}).get("required")
    if tuple(required_record or ()) != RECORD_KEYS:
        errors.append(f"schema: record.required {required_record!r} != {list(RECORD_KEYS)!r}")
    required_prov = defs.get("provenance", {}).get("required")
    if tuple(required_prov or ()) != PROVENANCE_KEYS:
        errors.append(
            f"schema: provenance.required {required_prov!r} != {list(PROVENANCE_KEYS)!r}"
        )
    prov_props = set(defs.get("provenance", {}).get("properties", {}))
    allowed_prov = set(PROVENANCE_KEYS) | set(PROVENANCE_OPTIONAL)
    if prov_props != allowed_prov:
        errors.append(
            f"schema: provenance properties {sorted(prov_props)} != {sorted(allowed_prov)}"
        )


def validate(document: dict, audit: dict, curated: dict) -> list:
    """Every check, in one list of human-readable failures."""
    # Index the audit once so the cross-field rules can derive `sourceReliability` per record
    # without re-scanning 106 papers for each of them.
    if isinstance(audit, dict) and not audit.get("papers_by_id"):
        audit = dict(audit)
        audit["papers_by_id"] = {
            p.get("id"): p for p in audit.get("papers", []) if isinstance(p, dict)
        }
    errors: list = []
    check_schema_file(errors)
    check_schema_shape(document, errors)
    check_cross_field_rules(document, audit, errors)
    check_input_agreement(document, audit, curated, errors)
    check_summary_agreement(document, errors)
    check_input_hashes(document, errors)
    return errors


def summarise(document: dict) -> str:
    """One line for the CLI, built from the document rather than from assertions."""
    summary = document.get("summary") if isinstance(document.get("summary"), dict) else {}
    reliability = summary.get("sourceReliability") or {}
    verification = summary.get("verificationStatus") or {}
    copyright_counts = summary.get("copyrightStatus") or {}
    return (
        f"{summary.get('papers', 0)} papers | "
        f"reliability official {reliability.get('official', 0)} / "
        f"repost {reliability.get('repost', 0)} / unknown {reliability.get('unknown', 0)} | "
        f"curated_verified {verification.get('curated_verified', 0)} / "
        f"source_transcription_unverified "
        f"{verification.get('source_transcription_unverified', 0)} / "
        f"incomplete_stimulus {verification.get('incomplete_stimulus', 0)} | "
        f"copyright cleared {copyright_counts.get('cleared', 0)} / "
        f"unknown {copyright_counts.get('unknown', 0)} | "
        f"clearable {summary.get('clearableForRedistribution', 0)}"
    )


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true",
                        help="regenerate docs/v1.1.0/exam-provenance-registry.json")
    parser.add_argument("--check", action="store_true",
                        help="validate the committed registry (default)")
    args = parser.parse_args(argv)

    audit = load_json(AUDIT_PATH)
    curated = load_json(CURATED_PATH)

    if args.write:
        document = build_registry(audit, curated)
        REGISTRY_PATH.parent.mkdir(parents=True, exist_ok=True)
        REGISTRY_PATH.write_text(render_registry(document), encoding="utf-8")
        # A freshly written file must still satisfy every rule; a generator that
        # writes something its own gate rejects is a bug, not a pass.
        errors = validate(document, audit, curated)
        if errors:
            for error in errors:
                print(f"ERROR: {error}", file=sys.stderr)
            return 1
        print(f"wrote {REGISTRY_PATH.relative_to(ROOT)}: {summarise(document)}")
        return 0

    if not REGISTRY_PATH.exists():
        print(f"ERROR: {REGISTRY_PATH.relative_to(ROOT)} is missing; run --write",
              file=sys.stderr)
        return 1
    document = load_json(REGISTRY_PATH)
    errors = validate(document, audit, curated)
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        print(f"{len(errors)} error(s) in {REGISTRY_PATH.relative_to(ROOT)}", file=sys.stderr)
        return 1
    print(f"exam provenance registry ok: {summarise(document)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
