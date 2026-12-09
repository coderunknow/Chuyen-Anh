# Phase A exit — 2026-12-09

Branch `arena/55bace8b-chuyen-anh`, base commit `51d49eb49fc7227382872abfe8868730f429204e`
(`main`, verified). Version unchanged (`1.0.0`). No release, no tag, no merge to `main`.

This record covers what was *executed* on this branch. Where a claim could not be verified in
this environment it is marked **BLOCKED** with the reason, never asserted.

## 1. Defects found and fixed

| ID | Defect | Fix | Regression proof |
|---|---|---|---|
| DEF-06 | A boot error between module start and `renderShell()` left the learner on the loading splash forever, with an empty `#app` and only a `console.error`. | Recovery panel outside `#app` + classic-script watcher (`error`, `unhandledrejection`, `chuyen-anh:boot-failed`, 15 s stall timer). No storage access, no user data in the panel. | `tests/boot-recovery.test.mjs`: 8 cases. **0/8 on the pre-fix build, 8/8 after**, no env vars. |
| DEF-07 | `runFreshWorldScenario` had no time bound; a stuck wait consumed the shard budget with no named cause (the shape of run `47028583473`'s 111 s shard 4). | `boundedScenario()` races each scenario against `FRESH_WORLD_DEADLINE_MS` (120 s), clears its timer, throws a named error. | 2 cases in `tests/shard-browser-suite.test.mjs` (5 pass / 2 fail before, 7/7 after). Shard 4 still passes at 139.3 s. |
| DEF-08 | `readiness_counts.py` named each Node suite by its *pass* count, not its declared size (20 vs 22 for `workflow-injection-scan.test.mjs`), and stated 368 Python tests where `discover` collects 378. `--check` was red on `main`. | Suite size = `pass + skipped + fail` (`total`); the Python row states the collected total and counts every collected test that did not fail. | `readiness_counts.py --check` green; `test_the_python_total_in_the_report_matches_the_discovered_suite` passes. |
| DEF-09 | `test_ci_workflow_integrity.py` pinned the *old* wrapper call — the one with no deadline — so the gate that exists to protect the wrapper had no behavioural assertion left. | Asserts the wrapper call shape, `boundedScenario`, `Promise.race` and the named constant. | The test itself, plus the pre-fix negative control above. |

Also fixed while validating: `tests/boot-recovery.test.mjs` declared four browser cases inside a
`for` loop, which the readiness generator counts at column zero and therefore could not see; they
are declared one by one and skip *with a reason* when no browser is available.

## 2. Firefox priority A — RT-04

**Status: root cause of the *unbounded wait* fixed; the failing assertion itself is BLOCKED.**

Established and recorded in `docs/phase-a/RT04_ROOT_CAUSE.md`:

- shard 4's line 628 is a *generated* file, not a committed one; it maps to source line 2760 at
  `d564141`, the RT-04 first-pass-streak scenario run through `runFreshWorldScenario`;
- 111 s for a shard whose passing time is 5 m 40 s is an **early exit**, not a crash;
- no per-scenario deadline existed anywhere in the suite (DEF-07).

Local Chromium shard 4 passes (149.5 s; RT-04 phase 32.2 s) and still passes with the deadline
in place (139.3 s instrumented). What cannot be done here: the failing *assertion* is in a job log
and artifact on hosts this sandbox cannot reach, and a real Firefox build cannot be downloaded
(`cdn.playwright.dev` TLS failure). No timeout was raised and no rerun is being offered as a fix;
the deadline makes the next occurrence name itself instead of vanishing.

## 3. Gates run on this branch (all green)

| Gate | Result |
|---|---|
| `python3 -m unittest discover -s tests -p 'test_*.py'` | **378 tests, OK** (9 skipped) |
| Node suites (`node --test` on all 48 files) | **866 pass, 0 fail, 2 skipped** |
| `scripts/build_app.py --check` | OK — 51 modules, 511 names, 0 cycles; index.html 15,447,491 B matches sources |
| `scripts/shard_browser_suite.mjs --check` | OK — every source line assigned exactly once |
| `scripts/readiness_counts.py --check` | **green** (was red on `main`) |
| `scripts/evidence_manifest.py --check` | **0 failures, 0 unbound** |
| `tests/evidence_manifest_controls.py` | 10 tests OK |
| Browser shard 4 (Chromium 133) | PASS 139.3 s |
| Mutation matrix | **33/33 killed, 0 survived, 0 inconclusive** |
| WCAG 2.2 AA axe gate | 27 states, 44 non-text contrast measurements, **486 painted-pixel text runs, 0 failing** |
| Planning package checker | 0 errors, 1 pre-existing warning |

## 4. Performance — frozen baseline and A/B

Baseline frozen **before** any edit, from `51d49eb`'s built page
(`sha256 adf3248236cb0dd42e3d1fc020fd8c11ea7c074fea46028f0f429b271b1bdd81`, 15,441,355 B);
record in `docs/v1.1.0/evidence/benchmarks/results/BASELINE_FROZEN_2026-12-09.md`, per-metric
reference values from `baseline_perf_protocol_51d49eb.json` (best verified value per metric).

**A/B against this branch's own base build** (cold process per sample, builds alternated from a
seeded coin, idle machine — the two builds differ only by the boot-recovery fix):

| Harness | Samples/side | before | after | shift | separated? |
|---|---|---|---|---|---|
| `perf_ab_page_boot` (extract+parse+boot) | 31 | 188.17 ms | 191.06 ms | **+1.54%** | no (CIs overlap) |
| `perf_ab_node_parse` (cold parse+evaluate) | 21 | 48.71 ms | 48.19 ms | **−1.07%** | no |
| `perf_ab_exam_open` (catalogue path, GC) | 31 | 64.44 ms | 64.08 ms | **−0.56%** | no |

**10-run protocol on an idle machine, twice** (the same two-vCPU sandbox varies by ±10% between
identical runs, so one run cannot separate a 3% change from the machine). Both clean runs are
reported; the artifact installed is run B.

| Metric (median) | frozen | run A | run B | reading |
|---|---:|---:|---:|---|
| `coldReady` | 847.0 | 815.0 (−3.8%) | 793.5 (−6.3%) | both better than reference |
| `warmReady` | 736.0 | 759.0 (+3.1%) | 812.0 (+10.3%) | **spread 3–10% — not evidence of a regression** |
| `searchCold` | 59.9 | 60.9 (+1.7%) | 61.6 (+2.8%) | within the machine's own noise |
| `searchWarm` | 52.4 | 52.6 (+0.4%) | 52.1 (−0.6%) | flat |
| `learnSessionOpen` | 36.1 | 28.2 (−21.9%) | 34.9 (−3.3%) | widely variable, both ≤ reference |
| `learnStep` | 14.0 | 14.1 (+0.7%) | 13.1 (−6.4%) | flat to better |
| `heapMb` | 57.5 | 59.3 (+3.1%) | 59.3 (+3.1%) | +1.8 MB, reproducible |
| `node` | 43.5 | 57.5 (+32.2%) | 50.8 (+16.8%) | **not comparable — see below** |

All nine budgets report `within` in both runs. What this supports, stated as narrowly as the data
allows: **the change costs 1.8 MB of heap (+3.1%, identical in both runs) and 745 bytes of page,
and it has no defensible effect on any timing metric** — the timing spread between two identical
runs is larger than the difference from the frozen reference. The `coldReady` improvement is
*observed*, not claimed: the fix adds an inert watcher and cannot make a page boot faster by
design, and a phone-class device cannot be measured here.

The `node` series is the one its own artifact documents as non-comparable across runs:
`perf_protocol.mjs` imports the module repeatedly in one process, so V8's JIT state carries
between samples (later samples ~1.7 ms against ~40 ms for the first). The cold-process harness
above is the measurement for that path, and it reads −1% to −4%.

Three perf runs were **discarded** for contaminated conditions, and are named so the record is
complete: one ran concurrently with the mutation matrix (+11.8% / +24.5% cold/warm), one ran while
the exam soak was driving a browser (+10.7% / +13.3%), and one overlapped a leftover test process
(+12.7% / +33.6% `learnStep`). Only the two idle-machine runs are reported. This is why the
evidence batch at the end of the session was sequenced strictly one job at a time.

## 5. Evidence regenerated (not merely re-bound)

`scripts/evidence_manifest.py` binds 9 artifacts to `index.html`'s exact sha256, so a 6,136-byte
shell change invalidated all of them at once. The manifest's own rule is that a binding may not
be re-recorded for an artifact that was not re-run, so every generator was executed again against
the new page: `perf_protocol`, `perf_trace_startup`, `perf_interaction_latency`, the three
`perf_ab_*` harnesses, `perf_exam_soak`, `tests/a11y-wcag22-gate.cjs` and
`scripts/mutation_critical_paths.mjs`. The manifest was written *after* those runs, and
`--check` plus the controls suite pass.

## 6. Blockers (not worked around, not claimed)

| Blocker | Reason | What was done instead |
|---|---|---|
| Real Firefox build | `cdn.playwright.dev` unreachable (TLS); `playwright-firefox` npm package is a stub | Chromium 133 shard 4 green; RT-04 assertion recorded BLOCKED; DEF-07 removes the unbounded-wait class |
| Hosted job log / artifact for run `47028583473` | log and blob hosts unreachable | Root cause of the *bound* proven locally; the assertion itself remains BLOCKED |
| Manual NVDA screen-reader session | Windows + NVDA not available in this Linux sandbox | Axe gate re-run green (27 states); NVDA scenarios remain **BLOCKED** and are not claimed |
| Android device testing | No device, no emulator image | **BLOCKED**, not simulated |
| Real network profile for architecture candidate D | Sandbox serves the page over localhost | B6 reports D's cold CI crossing zero and states the caveat |

## 7. Phase B status

- **B1 (adaptive exam setup, option D)** — the three prototypes and their measured task
  evidence exist (`docs/v1.1.0/evidence/prototypes/`, `benchmarks/prototype_tasks.mjs`): 0 axe
  violations each, all tasks keyboard-completable, 3 interactions per task for the stacked and
  two-column layouts against 6 for the stepper. **DP-17 is an owner decision and is not made**
  (`docs/v1.1.0/DECISIONS_PENDING.md` §DP-17: "NOT selected by owner"). B2 is therefore gated to
  tokens only. Recording that as a blocker rather than choosing for the owner is the point: the
  agent's recommendation (control-first stacked) is in the prototype record and is not a decision.
- **B6 (architecture/performance)** — **executed**, 15 samples/candidate, rotated order, equivalence
  fingerprint stable 15/15 for all four candidates and equal to A. Decision recorded in
  `docs/v1.1.0/evidence/ARCHITECTURE_DECISION.md`: keep candidate **A** (modular `src/app/` built
  to one module page), adopt candidate **C**'s PWA assets for B3, **reject B** (measurably slower,
  no byte win), **reject D for v1.1.0** (+27.5 MB heap, breaks the single-file contract, and
  localhost flatters its fetch), **TypeScript not adopted** (no measured-axis benefit against a
  51-module migration).
- **B2/B3** — not started in code. They are the next ordered items; nothing here claims them.
