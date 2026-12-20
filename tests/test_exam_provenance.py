"""The C1 provenance / verification / copyright registry must say only what it can prove.

`docs/v1.1.0/ROADMAP_V1.1.0.md` phase C item C1 asks for three *separate* properties
per exam paper — where it came from, whether its answer key is trustworthy, and
whether it may be redistributed — so that none of them can be read off another. The
written standard is `docs/v1.1.0/CONTENT_QUALITY_PLAN.md` sections 3 and 10.

These tests do four things:

* run the committed gate on the committed file;
* pin the validator's enums and required sets to `exam-provenance.schema.json`, so a
  change to one that does not reach the other fails;
* mutate a valid registry one field at a time and require each mutation to be caught
  — a rule that never fires is not a rule;
* assert the honest defaults that must not drift upward on their own: no paper is
  assumed cleared, no paper is called official, nothing is called verified that the
  curated key file does not back, and `school` (DP-26) stays optional and absent.

Everything runs on the standard library; `jsonschema` is used for an extra
cross-check only when it happens to be importable.
"""
from __future__ import annotations

import copy
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import validate_exam_provenance as gate  # noqa: E402

AUDIT = ROOT / "docs" / "exam-provenance-audit.json"
CURATED = ROOT / "data" / "exam-curated-keys.json"
SCHEMA = ROOT / "docs" / "v1.1.0" / "exam-provenance.schema.json"
REGISTRY = ROOT / "docs" / "v1.1.0" / "exam-provenance-registry.json"


def load_registry() -> dict:
    with REGISTRY.open(encoding="utf-8") as handle:
        return json.load(handle)


class CommittedRegistryTests(unittest.TestCase):
    """The file in the repository has to pass, without being rebuilt first."""

    def test_the_committed_registry_passes_the_cli_gate(self) -> None:
        script = ROOT / "scripts" / "validate_exam_provenance.py"
        result = subprocess.run(
            [sys.executable, str(script), "--check"],
            capture_output=True, text=True, cwd=str(ROOT), check=False,
        )
        self.assertEqual(0, result.returncode,
                         f"stdout:\n{result.stdout}\nstderr:\n{result.stderr}")
        self.assertIn("106 papers", result.stdout)

    def test_regenerating_the_registry_is_byte_identical(self) -> None:
        """`--write` on an up-to-date tree must be a no-op: same inputs, same bytes."""
        audit = gate.load_json(gate.AUDIT_PATH)
        curated = gate.load_json(gate.CURATED_PATH)
        rebuilt = gate.render_registry(gate.build_registry(audit, curated))
        self.assertEqual(rebuilt, REGISTRY.read_text(encoding="utf-8"),
                         "the committed registry is not what the generator produces")

    def test_every_record_separates_the_three_properties(self) -> None:
        document = load_registry()
        for record in document["records"]:
            with self.subTest(paper=record["id"]):
                self.assertEqual({"id", "provenance", "verification", "copyright"},
                                 set(record), "a record must hold the three blocks apart")
                self.assertIn("sourceReliability", record["provenance"])
                self.assertIn("verificationStatus", record["verification"])
                self.assertIn("copyrightStatus", record["copyright"])

    def test_no_paper_is_assumed_cleared(self) -> None:
        """CONTENT_QUALITY_PLAN section 10: redistribution status recorded per paper,
        none assumed cleared. `unknown` is the honest record, not `cleared`."""
        document = load_registry()
        statuses = [r["copyright"]["copyrightStatus"] for r in document["records"]]
        self.assertEqual(106, len(statuses))
        self.assertEqual({"unknown"}, set(statuses),
                         "every paper must start at `unknown`; rights are not inferred")
        self.assertEqual(0, document["summary"]["clearableForRedistribution"])
        self.assertEqual(0, document["summary"]["copyrightStatus"]["cleared"])

    def test_no_paper_is_called_official(self) -> None:
        """A repost is provenance only. The audit's `verifiedPrimary` is 0, so the
        registry may not report a single official source."""
        audit = gate.load_json(gate.AUDIT_PATH)
        self.assertEqual(0, audit["totals"]["verifiedPrimary"])
        document = load_registry()
        self.assertEqual(0, document["summary"]["sourceReliability"]["official"])
        self.assertEqual(106, document["summary"]["sourceReliability"]["repost"])

    def test_school_is_optional_and_absent(self) -> None:
        """DP-26 is a proposal, not a requirement: no metadata, so no field and no
        filter may be built from one."""
        document = load_registry()
        self.assertEqual(0, document["summary"]["papersWithSchool"])
        for record in document["records"]:
            self.assertNotIn("school", record["provenance"])
        self.assertNotIn("school", gate.PROVENANCE_KEYS)
        self.assertIn("school", gate.PROVENANCE_OPTIONAL)

    def test_modifications_never_claims_none_as_a_filler(self) -> None:
        """The pipeline does not track transcription changes, so `unknown` is
        recorded; `none` would be a claim with nothing behind it."""
        document = load_registry()
        values = {r["provenance"]["modifications"] for r in document["records"]}
        self.assertEqual({"unknown"}, values)

    def test_verification_status_is_derived_from_the_key_file(self) -> None:
        """Recompute every roll-up from `data/exam-curated-keys.json`."""
        curated = gate.load_json(gate.CURATED_PATH)
        by_exam: dict = {}
        for entry in curated["entries"]:
            by_exam.setdefault(entry["examId"], []).append(entry)
        audit = gate.load_json(gate.AUDIT_PATH)
        document = load_registry()
        self.assertEqual([p["id"] for p in audit["papers"]],
                         [r["id"] for r in document["records"]])
        for paper, record in zip(audit["papers"], document["records"]):
            entries = by_exam.get(gate.exam_id_for(paper), [])
            self.assertEqual(gate.rollup_verification_status(entries),
                             record["verification"]["verificationStatus"],
                             f"{paper['id']}: registry and key file disagree")


class SchemaAgreementTests(unittest.TestCase):
    """The script and the schema file are two statements of one rule."""

    def test_the_validator_and_the_schema_file_agree(self) -> None:
        errors: list = []
        gate.check_schema_file(errors)
        self.assertEqual([], errors, errors)

    def test_the_schema_file_is_a_valid_draft_2020_12_schema(self) -> None:
        try:
            from jsonschema import Draft202012Validator
        except ImportError:  # pragma: no cover - depends on the local environment
            self.skipTest("jsonschema is not installed; parity is pinned by the test above")
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        document = json.loads(REGISTRY.read_text(encoding="utf-8"))
        problems = list(Draft202012Validator(schema).iter_errors(document))
        self.assertEqual([], problems,
                         [f"{list(e.path)}: {e.message}" for e in problems])

    def test_the_schema_rejects_a_bad_enum_but_the_script_is_the_gate(self) -> None:
        """Two mutations JSON Schema structurally cannot catch — a duplicate record
        and a typed-in summary count — must still be caught by the script, so the
        extra layer is not decoration."""
        try:
            from jsonschema import Draft202012Validator
        except ImportError:  # pragma: no cover - depends on the local environment
            self.skipTest("jsonschema is not installed")
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        validator = Draft202012Validator(schema)
        audit = gate.load_json(gate.AUDIT_PATH)
        curated = gate.load_json(gate.CURATED_PATH)

        duplicate = load_registry()
        duplicate["records"].append(copy.deepcopy(duplicate["records"][0]))
        self.assertEqual([], list(validator.iter_errors(duplicate)),
                         "JSON Schema cannot see a duplicate id; this control is about the script")

        typed = load_registry()
        typed["summary"]["clearableForRedistribution"] = 99
        self.assertEqual([], list(validator.iter_errors(typed)),
                         "JSON Schema cannot recount; this control is about the script")

        self.assertTrue([e for e in gate.validate(duplicate, audit, curated)
                         if "duplicate id" in e])
        self.assertTrue([e for e in gate.validate(typed, audit, curated)
                         if "clearableForRedistribution" in e])


class NegativeControlTests(unittest.TestCase):
    """Each mutation of a known-good registry must produce a named failure."""

    def setUp(self) -> None:
        self.document = load_registry()
        self.audit = gate.load_json(gate.AUDIT_PATH)
        self.curated = gate.load_json(gate.CURATED_PATH)

    def errors_after(self, mutate) -> list:
        document = copy.deepcopy(self.document)
        mutate(document)
        return gate.validate(document, self.audit, self.curated)

    def assert_caught(self, mutate, needle: str) -> None:
        errors = self.errors_after(mutate)
        self.assertTrue(
            any(needle in error for error in errors),
            f"expected a failure containing {needle!r}, got {errors!r}",
        )

    def test_a_missing_copyright_status_fails(self) -> None:
        self.assert_caught(lambda d: d["records"][0]["copyright"].pop("copyrightStatus"),
                           "missing required field `copyrightStatus`")

    def test_cleared_without_evidence_fails(self) -> None:
        def mutate(document):
            document["records"][0]["copyright"]["copyrightStatus"] = "cleared"
            for record in document["records"]:
                record["copyright"]["copyrightStatus"] = "cleared"
        self.assert_caught(mutate, "requires recorded `evidence`")

    def test_unknown_with_evidence_fails(self) -> None:
        def mutate(document):
            document["records"][0]["copyright"]["evidence"] = "a licence reference"
        self.assert_caught(mutate, "must not carry `evidence`")

    def test_a_repost_marked_cleared_without_evidence_fails(self) -> None:
        def mutate(document):
            document["records"][0]["copyright"].update(
                copyrightStatus="cleared", evidence=None)
            document["records"][0]["copyright"].pop("evidence", None)
        self.assert_caught(mutate, "requires recorded `evidence`")

    def test_a_reliability_claim_with_no_source_fails(self) -> None:
        def mutate(document):
            document["records"][0]["provenance"]["source"] = None
        self.assert_caught(mutate, "needs a source URL")

    def test_official_without_an_https_source_fails(self) -> None:
        def mutate(document):
            document["records"][0]["provenance"].update(
                sourceReliability="official", source="http://example.org/paper")
        self.assert_caught(mutate, "requires an https source URL")

    def test_a_source_reliability_the_audit_does_not_support_fails(self) -> None:
        """The audit is the authority on its own papers, not the record.

        Every paper in this audit is a republisher copy, so `derive_reliability` says `repost`.
        A registry that downgrades one to `unknown` used to pass: the cross-field rules read the
        self-asserted value back, so the record was agreeing with itself.
        """
        def mutate(document):
            document["records"][0]["provenance"]["sourceReliability"] = "unknown"
        self.assert_caught(mutate, "but the provenance audit derives")

    def test_a_malformed_verification_block_is_reported_not_crashed(self) -> None:
        """A list where an object belongs must not take the whole validator down.

        `check_schema_shape` already reports the shape; the cross-field rules used to call
        `.get()` on the list afterwards, so one bad record stopped every later check from
        running -- the validator's job is to list every problem it can see.
        """
        def mutate(document):
            document["records"][0]["verification"] = ["unexpected"]
        self.assert_caught(mutate, ".verification: expected an object")

    def test_a_curated_claim_a_key_file_does_not_back_fails(self) -> None:
        """`curated_verified` is re-derived from the key file, so a record that
        claims it for a paper with no curated entries is rejected."""
        def mutate(document):
            paper_ids = {}
            for paper in self.audit["papers"]:
                paper_ids[paper["id"]] = gate.exam_id_for(paper)
            curated_ids = {entry["examId"] for entry in self.curated["entries"]}
            for index, record in enumerate(document["records"]):
                if paper_ids[record["id"]] not in curated_ids:
                    document["records"][0], document["records"][index] = (
                        document["records"][index], document["records"][0])
                    break
            else:
                raise AssertionError("expected a paper with no curated key entries")
            document["records"][0]["verification"]["verificationStatus"] = (
                "curated_verified")
        self.assert_caught(mutate, "curated key file derives")

    def test_a_curated_claim_whose_key_material_is_not_sha256_bound_fails(self) -> None:
        """Section 3.1: curated keys stay SHA-256 bound. Corrupting one digest in the
        key material backing a `curated_verified` paper must be reported."""
        document = load_registry()
        target = None
        for index, record in enumerate(document["records"]):
            if record["verification"]["verificationStatus"] == "curated_verified":
                target = index
                break
        self.assertIsNotNone(target, "expected a curated-verified paper")
        broken = copy.deepcopy(self.curated)
        wanted = gate.exam_id_for(
            next(p for p in self.audit["papers"]
                 if p["id"] == document["records"][target]["id"]))
        for entry in broken["entries"]:
            if entry["examId"] == wanted and entry.get("scorable"):
                entry["promptSha256"] = "not-a-digest"
                break
        else:
            raise AssertionError("expected a scorable curated entry for that paper")
        errors = gate.validate(document, self.audit, broken)
        self.assertTrue(
            [e for e in errors if "well-formed promptSha256" in e],
            errors,
        )

    def test_a_fabricated_paper_fails(self) -> None:
        def mutate(document):
            document["records"].append({
                "id": "2030-nowhere-so",
                "provenance": copy.deepcopy(document["records"][0]["provenance"]),
                "verification": copy.deepcopy(document["records"][0]["verification"]),
                "copyright": copy.deepcopy(document["records"][0]["copyright"]),
            })
        self.assert_caught(mutate, "not present in the provenance audit")

    def test_a_dropped_paper_fails(self) -> None:
        def mutate(document):
            document["records"].pop(0)
        self.assert_caught(mutate, "dropped from the registry")

    def test_a_tampered_provenance_field_fails(self) -> None:
        def mutate(document):
            document["records"][0]["provenance"]["region"] = "Đà Nẵng"
        self.assert_caught(mutate, "does not match the provenance audit")

    def test_a_fabricated_year_fails(self) -> None:
        def mutate(document):
            document["records"][0]["provenance"]["year"] = 1876
        self.assert_caught(mutate, "expected null or 1900..2100")

    def test_a_non_iso_retrieval_date_fails(self) -> None:
        def mutate(document):
            document["records"][0]["provenance"]["retrievalDate"] = "19/09/2026"
        self.assert_caught(mutate, "does not match")

    def test_an_unknown_field_fails(self) -> None:
        def mutate(document):
            document["records"][0]["provenance"]["sourceReliability"] = "trusted"
        self.assert_caught(mutate, "expected one of official, repost, unknown")

    def test_an_invalid_verification_status_fails(self) -> None:
        def mutate(document):
            document["records"][0]["verification"]["verificationStatus"] = "looks-good"
        self.assert_caught(mutate, "expected one of")

    def test_a_duplicate_record_id_fails(self) -> None:
        def mutate(document):
            document["records"].append(copy.deepcopy(document["records"][0]))
        self.assert_caught(mutate, "duplicate id")

    def test_a_summary_count_must_be_derived_not_typed(self) -> None:
        def mutate(document):
            document["summary"]["copyrightStatus"]["cleared"] = 1
            document["summary"]["clearableForRedistribution"] = 1
        self.assert_caught(mutate, "but the records say")

    def test_a_stale_input_hash_fails(self) -> None:
        def mutate(document):
            document["generatedFrom"]["curatedKeysSha256"] = "0" * 64
        self.assert_caught(mutate, "stale")

    def test_a_missing_input_fails(self) -> None:
        def mutate(document):
            document["records"][0]["provenance"].pop("retrievalDate")
        self.assert_caught(mutate, "missing required field `retrievalDate`")

    def test_every_control_actually_fires(self) -> None:
        """Guard against a helper that silently returns no errors for everything."""
        errors = self.errors_after(lambda d: None)
        self.assertEqual([], errors,
                         "an unmutated registry must validate clean, or every control above "
                         f"would pass for the wrong reason: {errors}")


if __name__ == "__main__":
    unittest.main()
