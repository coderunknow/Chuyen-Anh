# Phase A exit — 2026-12-09

Branch `arena/55bace8b-chuyen-anh`, base commit `51d49eb49fc7227382872abfe8868730f429204e`
(`main`, verified). Version unchanged (`1.0.0`). No release, no tag, no merge to `main`.

This record covers what was *executed* on this branch. Where a claim could not be verified in
this environment it is marked **BLOCKED** with the reason, never asserted.

## 1. Defects found and fixed

| ID | Defect | Fix | Regression proof |
|---|---|---|---|
| DEF-06 | A boot error between module start and `renderShell()` left the learner on the loading splash forever, with an empty `#app` and only a `console.error`. | Recovery panel outside `#app` + classic-script watcher (`error`, `unhandledrejection`, `chuyen-anh:boot-failed`, 15 s stall timer). No storage access, no user data in the panel. | `tests/boot-recovery.test.mjs`: **5 static + 5 browser cases (10)**. The historical **0/8 pre-fix → 8/8 after** is quoted at the 8-case revision it was measured on; the current file is 10 cases, 10/10 passing. |
| DEF-07 | `runFreshWorldScenario` had no time bound; a stuck wait consumed the shard budget with no named cause (the shape of run `47028583473`'s 111 s shard 4). | `boundedScenario()` races each scenario against `FRESH_WORLD_DEADLINE_MS` (120 s), clears its timer, throws a named error. | 2 cases in `tests/shard-browser-suite.test.mjs` (5 pass / 2 fail before, 7/7 after). Shard 4 still passes at 139.3 s. |
| DEF-08 | `readiness_counts.py` named each Node suite by its *pass* count, not its declared size (20 vs 22 for `workflow-injection-scan.test.mjs`), and stated 368 Python tests where `discover` collects 378. `--check` was red on `main`. | Suite size = `pass + skipped + fail` (`total`); the Python row states the collected total and counts every collected test that did not fail. | `readiness_counts.py --check` green; `test_the_python_total_in_the_report_matches_the_discovered_suite` passes. |
| DEF-09 | `test_ci_workflow_integrity.py` pinned the *old* wrapper call — the one with no deadline — so the gate that exists to protect the wrapper had no behavioural assertion left. | Asserts the wrapper call shape, `boundedScenario`, `Promise.race` and the named constant. | The test itself, plus the pre-fix negative control above. |
| DEF-10 | Five raw `getItem` probes in the boot path threw on a store that denies access, aborting the boot. | Guarded `probe()`; an unreadable store answers "no" and the app boots on documented defaults. | 3 cases in `tests/app-initial-state.test.mjs` (read/write/both throw) — fail before, pass after. |
| DEF-11 | The recovery panel's focus was a no-op (no `tabindex`), its only background was `color-mix()`, the spinner stayed announced behind it, and its hint lost to the body rule. | `tabindex="-1"`; opaque background fallback first; `aria-hidden` on the splash; hint out-specifies the body rule. | 5 assertions across the browser cases; each reverted individually and the suite fails (verified). |

### DEF-10 — A blocked storage handle aborted the boot (fixed)

Found by auditing the boot path rather than by a failing test. `buildInitialAppState` read its
versioned records through `readJson`, which catches, but five raw `getItem` probes that decide
whether a one-time repair write is needed sat directly in the boot path with no `try`. A browser
that denies site data entirely (Safari "Block All Cookies", a partitioned third-party frame,
`dom.storage.enabled=false`) throws on the *first* read, so the boot escaped before anything
rendered — the same permanent-splash class as DEF-06, one layer down, and it would have defeated
the shell's recovery panel only in the sense that it would have had to be shown for a fault that
is trivially survivable.

Fix: a single guarded `probe()` reads the three keys; an unreadable store answers "no" to every
repair question and the app boots on the documented defaults. Three tests in
`tests/app-initial-state.test.mjs` (throws on read, on write, on both) — **fail before, pass
after**.

### DEF-11 — The recovery panel's focus and contrast were claims, not facts (fixed)

Found by auditing this branch's own fix, and the reason the audit was worth doing:

- `focus()` was called on a plain `<div>`. Without `tabindex="-1"` that is a silent no-op, so the
  "keyboard reachable" comment described behaviour the code did not have. Fixed; the test now
  asserts `document.activeElement` **is** the panel.
- The overlay's only background was `color-mix()`. A browser that lacks it drops the declaration
  whole, leaving a transparent fixed overlay with the live spinner animating through the panel.
  An opaque fallback is declared first; a static test requires both declarations.
- The spinner stayed a live `role="status"` behind the panel, so a screen reader could keep
  announcing a load that would never finish. It is `aria-hidden` once the panel shows.
- While cleaning up an `!important` pair, the hint silently became identical to the body text
  (measured 14.4 px `rgb(15,27,51)` for both). It now out-specifies the body rule on purpose
  (13.12 px `rgb(77,91,117)`), and each browser case asserts the hint is smaller *and* lighter,
  with no horizontal overflow at 390 px.

Also fixed while validating: `tests/boot-recovery.test.mjs` declared four browser cases inside a
`for` loop, which the readiness generator counts at column zero and therefore could not see; they
are declared one by one and skip *with a reason* when no browser is available.

## 2. Firefox priority A — RT-04

**Status: root cause of the *unbounded wait* fixed; the failing assertion itself is BLOCKED.**

Established and recorded in `docs/phase-a/RT04_ROOT_CAUSE.md`:

- shard 4's line 628 is a *generated* file, not a committed one; it maps to source line 2760 at
  `d564141e8adef7698dc377add897a11071c1aed4`, the RT-04 first-pass-streak scenario run through `runFreshWorldScenario`;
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
| `python3 -m unittest discover -s tests -p 'test_*.py'` | **378 tests, OK** |
| `python3 scripts/exams/test_archive.py` | 5 tests OK (needs `scripts/exams/requirements.txt`) |
| Node suites (`node --test` on all `tests/*.test.mjs`) | **876 pass, 0 fail, 0 skipped** |
| `scripts/build_app.py --check` | OK — 51 modules, 515 names, 0 cycles; index.html **15,450,626 B** matches sources |
| `scripts/shard_browser_suite.mjs --check` | OK — every source line assigned exactly once |
| `scripts/readiness_counts.py --check` | **green** (was red on `main`) |
| `scripts/evidence_manifest.py --check` | **0 failures, 0 unbound** |
| `tests/evidence_manifest_controls.py` | 10 tests OK |
| Browser shard 4 (Chromium 133) | PASS 139.3 s |
| Mutation matrix | **33/33 killed, 0 survived, 0 inconclusive** |
| Paired boot A/B (25/side) | cold +43.1 ms (CI −29.8…+117.6), warm +31.3 ms (CI −22.6…+90.9) — **no measurable change** |
| Readiness counts | Python **383/383** (378 unit + 5 archive) and Node **876/876**, both regenerated from a measured run |
| Exam soak, 30 min (`perf_exam_soak`, 60 s samples) | **1,601 cycles, 0 action failures, 0 page errors**, heap 30.53–33.46 MB, fitted slope 0.00 MB/min, DOM 1,179–3,614, 31 samples |
| WCAG 2.2 AA axe gate | 27 states, 44 non-text contrast measurements, **486 painted-pixel text runs, 0 failing** |
| Planning package checker | 0 errors, 1 pre-existing warning |

## 4. Performance — frozen baseline and A/B

Baseline frozen **before** any edit, from `51d49eb`'s built page
(`sha256 adf3248236cb0dd42e3d1fc020fd8c11ea7c074fea46028f0f429b271b1bdd81`, 15,441,355 B);
record in `docs/v1.1.0/evidence/benchmarks/results/BASELINE_FROZEN_2026-12-09.md`, per-metric
reference values from `baseline_perf_protocol_51d49eb.json` (best verified value per metric).

**Paired boot A/B, 25 samples a side** (`benchmarks/boot_ab.mjs`, fresh browser per sample, the
two builds alternated from a seeded coin, paired bootstrap CI on the difference — the two builds
differ only by this branch's shell/storage change; 0 of 25 samples discarded):

| | before (median) | after (median) | median shift | paired mean diff | 95% CI (paired) | after faster in |
|---|---:|---:|---:|---:|---|---:|
| cold boot | 1203 ms | 1206 ms | +0.25% | +43.1 ms | **−29.8 … +117.6 ms** | 9/25 |
| warm reload | 1158 ms | 1191 ms | +2.85% | +31.3 ms | **−22.6 … +90.9 ms** | 10/25 |

Both intervals contain zero and the "after faster" counts are coin flips (9/25, 10/25). That is
the honest verdict: **this branch does not measurably change boot time in either direction.** It
costs 8,088 bytes of page and the change is a watcher that runs on failure, not on boot.

Two things about this run are worth stating rather than leaving to the JSON. First, the
alternation and the bootstrap use the same generator, and it is mulberry32 with `Math.imul`, not
`state * 1103515245 + 12345`: that product exceeds 2^53 for any state above about 8.2 million, so
JavaScript rounds the low bits away and the sequence repeats after roughly 15.8k values (measured).
A generator with a 15.8k cycle over a 25-sample space is not wrong enough to invert this verdict —
the interval it produced before the fix also contained zero — but it is not a sound basis for a
confidence interval, so the harness was corrected and this table is a fresh run on the corrected
code, not the old one relabelled (CodeRabbit, PR #107). Second, the absolute times are higher than
the previous run (1203 ms vs 1062 ms for the same baseline page): the sandbox was rebuilt between
runs and is a 2-vCPU/3940 MB container, so the *level* is not comparable across sessions. The paired
difference is, which is the whole point of measuring this way.

This harness exists because `perf_protocol.mjs` measures one build per run, and its `warmReady`
figure moved between −0.9% and +10.3% across four runs of the *same page* — larger than anything
this change could plausibly cause. The paired measurement is the one that answers the question.

**A/B against this branch's own base build** (cold process per sample, builds alternated from a
seeded coin, idle machine):

| Harness | Samples/side | before | after | shift | separated? |
|---|---|---|---|---|---|
| `perf_ab_page_boot` (extract+parse+boot) | 31 | 216.78 ms | 230.32 ms | **+6.25%** | no (CIs overlap) |
| `perf_ab_node_parse` (cold parse+evaluate) | 21 | 47.70 ms | 48.35 ms | **+1.36%** | no |
| `perf_ab_exam_open` (catalogue path, GC) | 31 | 65.98 ms | 71.48 ms | **+8.34%** | no |

None of the three separates. They are also not stable enough to read as a direction: an earlier run
of the same three harnesses on the same two pages gave −1.41 / +1.44 / −0.46 %, and this run gives
+1.36 / +6.25 / +8.34 % — **the sign changed for all three with no change to the code those paths
exercise**. They re-read a 15.4 MB file from disk in a fresh child process each sample, and on a
2-vCPU container that is worth several percent on its own. They are reported because the artifacts
are bound, not because they decide anything; the paired browser A/B above is the one that does.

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

## 5a. Review round: what the CodeRabbit pass found and what was fixed

The PR review raised two Major and twelve Minor findings. They are listed here with their
disposition, because the branch's own claim is that a gate is only evidence if it can fail.

**Major — data loss on an unreadable store (fixed, with a fail-before test).** The boot's
one-time repair treated "the read threw" as "the record is absent": `probe()` caught the error
and returned `null`, the same value a genuinely missing key returns. Where `getItem` throws but
`setItem` still works (a partitioned frame, a profile that lost storage access mid-session) that
turned the repair into a **write over the learner's saved hard-word list, CEFR selection and
presentation preference with the empty in-memory fallback** — silent, unrecoverable, and reported
nowhere. Two things were also wrong underneath it: there were *two* consecutive presentation
repair blocks, and the first compared through `readJson`, which reports an unreadable key as
`null` and therefore always considered the record different and always wrote. Fix: an
`UNREADABLE` sentinel distinct from `null`, `absent()`/`absentOrDifferent()` predicates that
refuse to write when the record could not be read, and one consolidated presentation block. The
regression test throws on read only and writes on `setItem`, then asserts the store is byte-identical
after boot — and it fails against the old behaviour (verified by reverting the catch to `return null`).

**Major — the paired sampler's generator was not sound (fixed, re-measured).** See §4: the
bootstrap used an LCG whose `state * 1103515245` exceeds 2^53, so it repeated after ~15.8k values.
It is now mulberry32 with `Math.imul`, and the A/B table in §4 is a fresh run on the corrected code.

**Minors, all fixed:**
- The boot-recovery **browser cases never ran in CI** — the `checks` job installs no playwright, so
  five of ten cases skipped there while the static half passed. They now run in the `accessibility`
  job, which already resolves a browser; verified 10/10 with 0 skipped in that environment.
- The `checks` failure itself was **manifest staleness**: eleven artifacts still bound the
  intermediate build. Rebound after the final rebuild (§5).
- `readiness_counts.py` put the **declared** total in the numerator, rendering `FAIL (10/11)` for
  9 passes and 1 failure. The node row now reports real passes over declared, and the audit test
  that parses it no longer matches only `PASS` — it could not recover once a genuine failure wrote
  `FAIL` into the checklist, which is how it errored here.
- The **reload button kept the `#content` fragment**, so from a deep link the "reload" was a
  same-document scroll and the panel stayed put. It now strips the fragment.
- The RT-04 document abbreviated the head commit to seven characters in two places; it now carries the full `d564141e8adef7698dc377add897a11071c1aed4` everywhere, as the other documents do.
- Several **overstated claims** were corrected rather than deleted: the deadline error carries the
  bound and elapsed time but *not* a scenario name or state dump; `BASELINE_FROZEN` said "8 vCPU /
  ~64 GB" where the harness records **2 vCPU / 3940 MB**; and B6's candidate A is the branch build,
  not the frozen merge-base page, which the byte and hash figures already contradicted.
- The **architecture benchmark's service-worker warm-up** waited only for `navigator.serviceWorker.ready`,
  which resolves before the page is necessarily *controlled* — so the reload that followed could be
  a network load with an active-but-not-yet-serving worker. It now waits for `controller` too.
- The A/B harness collected **page errors and never used them**; a build that threw during boot could
  still contribute a timing. Samples with uncaught errors are now discarded and counted, and the
  recorded run reports `pageErrors: []` and `samplesFailedToBoot: 0`.
- The boot-recovery **server leaked** when `launchBrowser()` threw before the `try`. The launch moved
  inside it; verified the suite now fails in ~1 s on a bad `BROWSER_EXECUTABLE` instead of hanging.
- The **deadline test exercised a copy** of the wrapper. The wrapper moved to
  `tests/helpers/bounded_scenario.cjs`; the suite and the tests both use that file, and the 19
  layout anchors in `shard_browser_suite.mjs` were recomputed (partition still exact: 3,171
  scenario lines, every source line assigned once).

## 5b. The soak: one failed run, then a clean one, and what that does and does not say

The first 30-minute soak on the final build **failed**:
`page.waitForTimeout: Target page, context or browser has been closed`, with the `soak` section
empty (the `soakError` field recorded the message) and `pageErrors: []`. That is a strange
combination — a page that was closed underneath the loop while nothing logged a page error — and
**its cause was never established**. No process was killed in that window (the only `pkill` in the
session ran before the soak started, and it matched its own command line rather than the soak),
the build was correct, and a second run on the same build completed. The honest statement is that
the failure occurred once, was not explained, and was not reproduced.

The re-run, on the build this document describes (`b3688ed6e7848d99`, 15,450,626 B), completed the
full 30 minutes: **1,601 cycles, 0 action failures, 0 page errors**, post-GC heap between
**30.53 and 33.46 MB** over 31 samples, fitted slope **0.00 MB/min**, DOM between 1,179 and 3,614
nodes, and a healthy click mix (534 search, 1,602 exam navigations, 872 answers, 533 learn
sessions, 532 exits). The heap being flat is the result that matters; it is also the same shape as
the refactored-build soak recorded earlier in the phase (39.1–39.7 MB, +0.016 MB/min), on a machine
that reports 2 vCPU and 3940 MB rather than the larger host an earlier draft described.

Because the first run failed, the artifact this branch binds is the **second** run, and both runs
are described here rather than only the one that passed (CodeRabbit, PR #107).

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
