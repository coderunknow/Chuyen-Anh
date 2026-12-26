#!/usr/bin/env python3
"""Bind generated evidence files to their bytes, their generator and the build.

Manifest: docs/evidence/MANIFEST.json. For every generated artifact it records
  - sha256 and byte count of the artifact,
  - the generator path and the sha256 of that generator,
  - sha256 of the declared inputs (sorted, hashed as one stream),
  - the build the artifact was produced against (buildSha256 / buildBytes of
    index.html), or null when that is not known.

Usage:
  python3 scripts/evidence_manifest.py --write   # (re)record the manifest
  python3 scripts/evidence_manifest.py --check   # verify; exit 1 on any mismatch

--check FAILS on:
  - an artifact whose sha256 or byte count differs from the manifest,
  - a generator or declared input that is missing,
  - a build-bound artifact whose recorded build differs from the current index.html.
  - an artifact with buildSha256 null. Every artifact in ARTIFACTS depends on index.html, so a
    null binding is stale provenance and fails. It used to be reported as "unbound" and pass;
    that let stale evidence through silently.
Historical artifacts that cannot be reproduced from any committed tree are not listed in
ARTIFACTS. They are kept out of the manifest rather than bound to a tree that did not produce them.
"""
from __future__ import annotations

import argparse
import hashlib
import subprocess
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "docs" / "evidence" / "MANIFEST.json"
BUILD = "index.html"

# Generated artifacts that have no --check of their own, and their generators.
# `inputs` are files or directories (directories hash every file beneath them).
ARTIFACTS = [
    # The stripper is an input of the build: the module the page ships is the
    # source module with the comments removed, so a change to the rules is a
    # change to the artifact, and the manifest has to see it.
    {"path": "index.html", "generator": "scripts/build_app.py",
     "inputs": ["src", "scripts/build_app.py", "scripts/strip_js_comments.py"], "bound": True},
    {"path": "docs/perf/PERF_BASELINE_PHASE_A.json", "generator": "scripts/perf_protocol.mjs",
     "inputs": ["scripts/perf_protocol.mjs"], "bound": True},
    {"path": "docs/perf/PERF_TRACE_STARTUP_PHASE_A.json", "generator": "scripts/perf_trace_startup.mjs",
     "inputs": ["scripts/perf_trace_startup.mjs"], "bound": True},
    # A3.1: rendered end-to-end interaction latency (real input, frame after the DOM changed).
    {"path": "docs/perf/PERF_INTERACTION_LATENCY_PHASE_A.json", "generator": "scripts/perf_interaction_latency.mjs",
     "inputs": ["scripts/perf_interaction_latency.mjs"], "bound": True},
    # Bound: re-run for 30 minutes against the build recorded here. Re-bind after any src/ or
    # index.html change: re-run the soak, then `evidence_manifest.py --write`. Do not re-record a
    # binding for an artifact not re-run. (The size is in the record itself; a size written into this
    # comment went stale twice, so it is no longer repeated here.)
    {"path": "docs/perf/PERF_EXAM_SOAK_PHASE_A.json", "generator": "scripts/perf_exam_soak.mjs",
     "inputs": ["scripts/perf_exam_soak.mjs", "scripts/heap_snapshot_diff.mjs"], "bound": True},
    # A/B on the Node parse+evaluate path. Compares two builds, so it has no single buildSha256 input
    # beyond the shipped page: the compared build is index.html (bound above) and the base build hash
    # is recorded inside the artifact.
    {"path": "docs/perf/PERF_AB_NODE_PARSE_PHASE_A.json", "generator": "scripts/perf_ab_node_parse.mjs",
     "inputs": ["scripts/perf_ab_node_parse.mjs"], "bound": True},
    # The page-level A/B: extraction, JSON.parse of all three data blocks, and boot. Same shape as the
    # node-parse artefact; its baseline and candidate hashes are recorded inside the artifact.
    {"path": "docs/perf/PERF_AB_PAGE_BOOT_PHASE_A.json", "generator": "scripts/perf_ab_page_boot.mjs",
     "inputs": ["scripts/perf_ab_page_boot.mjs"], "bound": True},
    # The exam-tab A/B: extraction, JSON.parse, archive load and retained heap, measured through the
    # build's own loader. Same shape as the other A/B artifacts; both hashes are inside the file.
    {"path": "docs/perf/PERF_AB_EXAM_OPEN_PHASE_A.json", "generator": "scripts/perf_ab_exam_open.mjs",
     "inputs": ["scripts/perf_ab_exam_open.mjs"], "bound": True},
    {"path": "docs/phase-a/evidence/a11y-wcag22-chromium.json", "generator": "tests/a11y-wcag22-gate.cjs",
     "inputs": ["tests/a11y-wcag22-gate.cjs", "tests/a11y-rendered-contrast.cjs"], "bound": True},
    # The matrix's results depend on the mutated files (index.html, bound above) and on the
    # tests and API code that kill them, so those are inputs too.
    # Rendered interaction latency, measured as alternating rounds of the two builds (the candidate
    # against the build it replaces). Sequential one-invocation-per-build comparison is invalid on this
    # host -- see scripts/perf_ab_node_parse.mjs -- and the harness records the round spread that every
    # shift was judged against, so a 3% wobble cannot be read as an improvement.
    # Recall, not latency, is the headline here: the artifact records the contiguous-vs-term-wise
    # comparison the search change was accepted on. It is bound to index.html because the generator reads
    # the shipped page's embedded payload, so it measures the population learners actually search.
    {"path": "docs/perf/SEARCH_RECALL_AB_2026-12-16.json", "generator": "scripts/bench_search_recall.mjs",
     "inputs": ["scripts/bench_search_recall.mjs", "src/app/domain/search.js", "src/app/domain/search-text.js",
                 "src/app/core/state-and-storage.js"], "bound": True},
    {"path": "docs/perf/PERF_AB_RENDER_LATENCY_2026-12-11.json", "generator": "scripts/perf_ab_render_latency.mjs",
     "inputs": ["scripts/perf_ab_render_latency.mjs", "scripts/perf_interaction_latency.mjs"], "bound": True},
    {"path": "docs/phase-a/evidence/mutation-critical-paths-after.json", "generator": "scripts/mutation_critical_paths.mjs",
     "inputs": ["scripts/mutation_critical_paths.mjs", "tests", "api"], "bound": True},
    # The Learn-home redraw A/B: the pure domain work of one redraw (group buckets, priority
    # selection, exercise plan, sprint queue, availability chips, XP, CEFR counts, pool stats),
    # measured cold in a child process per sample with the two source trees alternated. It
    # compares two TREES, not two builds, so the build it was measured against is the shipped
    # page and both tree paths and the data file are recorded inside the artifact.
    {"path": "docs/perf/PERF_AB_REDRAW_PATH_2026-12-12.json", "generator": "scripts/perf_ab_redraw_path.mjs",
     "inputs": ["scripts/perf_ab_redraw_path.mjs", "data/vocabulary.json"], "bound": True},
    # The P3 deferred-item A/B (rows 21/24/25/26/28): the committed evidence behind those
    # dispositions. It reads the exam payload from the shipped page (index.html, bound above).
    # Inputs are the generator's FULL imported closure (direct and transitive), recomputed
    # from the import graph: an incomplete declaration would let a timed module change
    # without moving this entry's inputs hash.
    {"path": "docs/perf/P3_AB_2026-12-26.json", "generator": "scripts/perf_p3_ab.mjs",
     "inputs": ["scripts/perf_p3_ab.mjs", "scripts/ab-stats.mjs",
                "src/app/app/redraw-caches.js", "src/app/core/constants.js",
                "src/app/core/sha256.js", "src/app/core/state-and-storage.js",
                "src/app/domain/study-activity.js", "src/app/domain/study-config.js",
                "src/app/domain/study-goal.js", "src/app/domain/study-signals.js",
                "src/app/domain/timer-and-progress.js", "src/app/exam/answer-keys.js",
                "src/app/exam/archive.js", "src/app/exam/exam-clock.js",
                "src/app/exam/exam-text.js", "src/app/exam/mock-composition.js",
                "src/app/exam/mock-screen.js", "src/app/exam/profiles.js",
                "src/app/exam/rubric-grading.js"], "bound": True},
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def tracked_ignored(root: Path) -> set[str]:
    """Repository-relative paths git ignores under root, so a digest never hashes them.

    Why: the digest used to include every file under an input directory, including build products
    that are gitignored (tests/.shards/ is generated by scripts/shard_browser_suite.mjs). A tree
    where those had been generated locally then hashed differently from a clean checkout, so
    `evidence_manifest.py --check` passed on the machine that recorded the artifact and failed in
    CI - twice, and both times the failure looked like a stale artifact rather than a bad digest.
    An input digest must describe files that git will deliver, not whatever is lying in the
    working directory.
    """
    try:
        out = subprocess.run(["git", "ls-files", "-z", "--others", "--ignored", "--exclude-standard",
                              "--directory", "--", "."], cwd=root, capture_output=True, check=True)
    except (OSError, subprocess.CalledProcessError):
        # No git (an exported tarball): nothing can be identified as ignored, so hash everything.
        return set()
    ignored: set[str] = set()
    for raw in out.stdout.split(b"\0"):
        if not raw:
            continue
        rel = raw.decode("utf-8", "surrogateescape").rstrip("/")
        target = root / rel
        if target.is_dir():
            ignored.update(p.relative_to(root).as_posix() for p in target.rglob("*") if p.is_file())
        else:
            ignored.add(rel)
    return ignored


def inputs_digest(paths: list[str], root: Path = ROOT) -> str | None:
    files: list[Path] = []
    ignored = tracked_ignored(root)
    for rel in paths:
        target = root / rel
        if not target.exists():
            return None
        if target.is_dir():
            files.extend(sorted(p for p in target.rglob("*") if p.is_file()
                                and "__pycache__" not in p.parts and ".pyc" not in p.name
                                and p.relative_to(root).as_posix() not in ignored))
        else:
            files.append(target)
    h = hashlib.sha256()
    for f in sorted(files):
        h.update(f.relative_to(root).as_posix().encode())
        h.update(b"\0")
        h.update(sha256_file(f).encode())
        h.update(b"\n")
    return h.hexdigest()


def build_identity() -> dict:
    build = ROOT / BUILD
    return {"buildSha256": sha256_file(build), "buildBytes": build.stat().st_size}


def record(artifact: dict, build: dict) -> dict:
    path = ROOT / artifact["path"]
    if not path.exists():
        raise SystemExit(f"artifact missing: {artifact['path']}")
    generator = ROOT / artifact["generator"]
    if not generator.exists():
        raise SystemExit(f"generator missing: {artifact['generator']}")
    entry = {
        "path": artifact["path"],
        "sha256": sha256_file(path),
        "bytes": path.stat().st_size,
        "generator": artifact["generator"],
        "generatorSha256": sha256_file(generator),
        "inputs": artifact["inputs"],
        "inputsSha256": inputs_digest(artifact["inputs"]),
        # Only artifacts regenerated against the current build may claim it.
        "buildSha256": build["buildSha256"] if artifact["bound"] else None,
        "buildBytes": build["buildBytes"] if artifact["bound"] else None,
    }
    if entry["inputsSha256"] is None:
        raise SystemExit(f"declared input missing for {artifact['path']}")
    return entry


def write() -> int:
    build = build_identity()
    entries = [record(a, build) for a in ARTIFACTS]
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps({"schema": 1, "build": BUILD, **build, "entries": entries},
                                   indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {MANIFEST.relative_to(ROOT)} ({len(entries)} entries)")
    return 0


def check(manifest_path: Path = MANIFEST, root: Path = ROOT) -> tuple[list[str], list[str]]:
    """Return (failures, unbound). Pure function so tests can drive it on copies."""
    failures: list[str] = []
    unbound: list[str] = []
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    current_build = None
    build_file = root / BUILD
    if build_file.exists():
        current_build = {"buildSha256": sha256_file(build_file), "buildBytes": build_file.stat().st_size}
    for entry in data["entries"]:
        rel = entry["path"]
        path = root / rel
        if not path.exists():
            failures.append(f"{rel}: artifact missing")
            continue
        if sha256_file(path) != entry["sha256"] or path.stat().st_size != entry["bytes"]:
            failures.append(f"{rel}: bytes or sha256 differ from the manifest (stale or edited)")
        gen = root / entry["generator"]
        if not gen.exists():
            failures.append(f"{rel}: generator {entry['generator']} is missing")
        elif sha256_file(gen) != entry["generatorSha256"]:
            failures.append(f"{rel}: generator {entry['generator']} changed since the artifact was recorded")
        digest = inputs_digest(entry["inputs"], root)
        if digest is None:
            failures.append(f"{rel}: a declared input is missing")
        elif digest != entry["inputsSha256"]:
            failures.append(f"{rel}: declared inputs changed since the artifact was recorded")
        if entry.get("buildSha256") is None:
            # Every artifact listed here reads or mutates index.html (see ARTIFACTS). A null
            # binding is stale provenance, so it FAILS until the artifact is regenerated against
            # the current build. It is never reported as a passing or merely "unbound" artifact.
            failures.append(f"{rel}: no build binding; regenerate it against the current index.html, then --write")
        elif current_build and entry["buildSha256"] != current_build["buildSha256"]:
            failures.append(f"{rel}: built against a different index.html (stale; regenerate)")
    return failures, unbound


def run_check() -> int:
    if not MANIFEST.exists():
        print(f"{MANIFEST.relative_to(ROOT)} is missing; run --write", file=sys.stderr)
        return 1
    failures, unbound = check()
    for line in failures:
        print(f"FAIL {line}")
    for rel in unbound:
        print(f"UNBOUND {rel}: no build identity recorded (evidence gap, not a pass)")
    print(f"evidence manifest: {len(failures)} failure(s), {len(unbound)} unbound artifact(s)")
    return 1 if failures else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    return write() if args.write else run_check()


if __name__ == "__main__":
    sys.exit(main())
