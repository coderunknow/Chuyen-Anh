#!/usr/bin/env python3
"""Independent recalculation of docs/perf/P3_AB_2026-12-26.json from its raw samples.

This is a second implementation, written against the artifact format rather than
sharing code with scripts/perf_p3_ab.mjs or scripts/ab-stats.mjs: it recomputes
every published summary (arm and paired medians/p95, paired deltas, faster-pair
counts, phase medians, the cross-run repeatability bound) from the retained raw
samples and fails (exit 1) on any mismatch. Stored summaries are rounded to two
decimals by the harness, so recomputation allows half a cent of rounding slack;
raw-sample identities (delta == b - a, counts, ordering) are checked exactly.

Usage: python3 scripts/recalc_p3_ab.py [artifact-path]
Default path: docs/perf/P3_AB_2026-12-26.json relative to the repository root.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ARTIFACT = ROOT / "docs" / "perf" / "P3_AB_2026-12-26.json"
ROUND_TOLERANCE = 0.0051  # stored summaries are rounded to 2 decimal places


def median(values):
    ordered = sorted(values)
    n = len(ordered)
    mid = n // 2
    return ordered[mid] if n % 2 else (ordered[mid - 1] + ordered[mid]) / 2


def repo_p95(values):
    """The repository quantile (scripts/ab-stats.mjs): index round(0.95*(n-1)), half-up."""
    ordered = sorted(values)
    index = math.floor(0.95 * (len(ordered) - 1) + 0.5)
    return ordered[index]


def close(stored, recomputed):
    return stored is not None and recomputed is not None and abs(stored - recomputed) <= ROUND_TOLERANCE


def heap_key(obj):
    if isinstance(obj, dict):
        for key, value in obj.items():
            if "heap" in key.lower():
                return key
            found = heap_key(value)
            if found:
                return found
    elif isinstance(obj, list):
        for value in obj:
            found = heap_key(value)
            if found:
                return found
    return None


def recalculate(path: Path) -> tuple[int, list[str]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    checks = 0
    failures: list[str] = []

    def check(condition, message):
        nonlocal checks
        checks += 1
        if not condition:
            failures.append(message)

    check(data.get("schema") == "p3-ab-v3", f"schema is {data.get('schema')!r}, expected 'p3-ab-v3'")
    runs = data.get("runs") or []
    check(len(runs) >= 1, "artifact carries no runs")
    pids = [(run.get("environment") or {}).get("pid") for run in runs]
    check(all(isinstance(pid, int) for pid in pids), f"every run records an integer pid, got {pids}")
    check(len(set(pids)) == len(pids), f"run pids are not distinct: {pids}")
    check(heap_key(data) is None, f"heap key present in artifact: {heap_key(data)}")

    # The method string must describe exactly the repeatability record present.
    if len(runs) >= 2:
        check("compares the independent runs" in data.get("method", ""),
              "multi-run method does not describe the repeatability record")
        check(bool(data.get("repeatability")), "multi-run artifact lacks a repeatability record")
    elif len(runs) == 1:
        check("Repeatability: unavailable" in data.get("method", ""),
              "single-run method does not state repeatability is unavailable")
        check(data.get("repeatability") is None, "single-run artifact carries a repeatability record")

    phase_fields = (
        "payloadLoadMs", "questionKeyParseMs", "payloadAndQuestionKeyParseMs",
        "poolBuildFromParsedMs", "reparseLifecycleMs",
    )
    for run in runs:
        run_no = run.get("run")
        rd = ((run.get("sections") or {}).get("row21Decomposition") or {})
        for field in phase_fields:
            summary = rd.get(field) or {}
            samples = rd.get(field + "SamplesMs")
            check("ci95Ms" not in summary, f"run{run_no} phase {field} publishes ci95Ms")
            if samples:
                check(close(summary.get("medianMs"), median(samples)),
                      f"run{run_no} phase {field} median {summary.get('medianMs')} != recomputed {median(samples)}")
                check(summary.get("n") == len(samples), f"run{run_no} phase {field} n mismatch")
        build = (((run.get("sections") or {}).get("row28Amortization") or {}).get("indexBuildMs") or {})
        check("ci95Ms" not in build, f"run{run_no} row28 indexBuildMs publishes ci95Ms")

        for result in run.get("results") or []:
            item = result.get("item")
            a, b, deltas = result.get("aSamplesMs") or [], result.get("bSamplesMs") or [], result.get("pairedDeltasMs") or []
            samples = result.get("samples")
            check(len(a) == len(b) == len(deltas) == samples, f"run{run_no} {item}: sample counts disagree")
            check(close((result.get("a") or {}).get("medianMs"), median(a)), f"run{run_no} {item}: a median mismatch")
            check(close((result.get("b") or {}).get("medianMs"), median(b)), f"run{run_no} {item}: b median mismatch")
            check(close(result.get("pairedMedianDeltaMs"), median(deltas)), f"run{run_no} {item}: paired median mismatch")
            check(close((result.get("a") or {}).get("p95Ms"), repo_p95(a)), f"run{run_no} {item}: a p95 mismatch")
            check(close(result.get("pairedP95DeltaMs"), repo_p95(deltas)), f"run{run_no} {item}: paired p95 mismatch")
            check(all(abs((y - x) - d) < 1e-9 for x, y, d in zip(a, b, deltas)),
                  f"run{run_no} {item}: pairedDeltasMs is not b-a")
            check(result.get("pairedMedianDeltaMs") == (result.get("paired") or {}).get("medianMs"),
                  f"run{run_no} {item}: pairedMedianDeltaMs != paired.medianMs")
            check(result.get("bFasterPairs") == sum(1 for d in deltas if d < 0),
                  f"run{run_no} {item}: bFasterPairs mismatch")
            check(result.get("bSlowerPairs") == sum(1 for d in deltas if d > 0),
                  f"run{run_no} {item}: bSlowerPairs mismatch")
            check(result.get("parity") == "equal" and result.get("parityChecks") == samples,
                  f"run{run_no} {item}: parity record mismatch")
            orders = result.get("orders") or []
            check(all(o == ("AB" if i % 2 == 0 else "BA") for i, o in enumerate(orders)) and len(orders) == samples,
                  f"run{run_no} {item}: orders do not alternate AB/BA")
            check("ci95Ms" in (result.get("paired") or {}) or "pairedCi95Ms" in result,
                  f"run{run_no} {item}: paired interval missing")

    repeatability = data.get("repeatability")
    if repeatability:
        items = [x.get("item") for x in runs[0].get("results") or []]
        worst = 0.0
        for item in items:
            for field in ("a", "b"):
                vals = [next(x for x in r["results"] if x["item"] == item)[field]["medianMs"] for r in runs]
                worst = max(worst, abs(vals[0] - vals[1]))
            vals = [next(x for x in r["results"] if x["item"] == item)["pairedMedianDeltaMs"] for r in runs]
            worst = max(worst, abs(vals[0] - vals[1]))
        check(close(repeatability.get("maxAbsMedianDeltaMs"), worst),
              f"repeatability max {repeatability.get('maxAbsMedianDeltaMs')} != recomputed {worst}")
        check(repeatability.get("runs") == len(runs), "repeatability.runs != artifact runs")

    return checks, failures


def main(argv: list[str]) -> int:
    path = Path(argv[1]) if len(argv) > 1 else DEFAULT_ARTIFACT
    checks, failures = recalculate(path)
    for failure in failures:
        print(f"MISMATCH: {failure}")
    print(f"checks={checks} mismatches={len(failures)} artifact={path}")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
