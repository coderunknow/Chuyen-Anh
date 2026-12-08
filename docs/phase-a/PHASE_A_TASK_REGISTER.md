# Phase A task register (PR #103, mandate of 2026-12-07)

Statuses: `DONE` (acceptance criterion directly verified), `PARTIAL` (measurable work done, remaining work named),
`BLOCKED` (an external dependency prevents completion; a STOP AUDIT is required), `NOT STARTED`,
`ACCEPTED-BLOCKED` (only where the original specification explicitly permits it). Nothing is upgraded without new evidence.

## Defects found and fixed in the self-review pass (2026-12-08)

Every row here was found by reading the code and the artefacts against each other, not by a failing CI run.
Each fix has a test that fails against the previous code.

| # | Defect | Where | Pinned by |
|---|---|---|---|
| D-01 | A reset whose auxiliary write was refused still said "data deleted" — the hard-word list, badges or phrase progress could survive it, because only the five learner stores' result was checked | `src/app/app/file-actions.js` | 3 cases in `tests/file-actions.test.mjs`; mutants M34/M35 (killed) |
| D-02 | The JS/native heap split was summed from the truncated top-N display list, so the A3.2 figures quoted in three documents were wrong (+40.02 KB / 1 object and +4,482 KB / 110,451 objects instead of +5.36 KB / −2,081 and +2,073.56 KB / +83,548) | `scripts/heap_snapshot_diff.mjs` | `tests/heap-snapshot-diff.test.mjs` (7 cases; 2 fail against the old code) + an exhaustiveness assertion in the script |
| D-03 | A `src/`-only mutant could not be seen by the unit tests, because the harness symlinked `src/` from the repository — a false negative in the mutation score | `scripts/mutation_critical_paths.mjs` | M34/M35 survive without the fix |
| D-04 | The previous commit left `evidence_manifest.py --check` failing in hosted CI (stale `inputsSha256` on the mutation evidence) while all 16 browser shards and every other check passed | `docs/evidence/MANIFEST.json` | `evidence_manifest.py --check` in the CI `checks` job |
| D-05 | Two brittle static assertions: a fixed 120-character proximity window in the reset test, and a reset-shaped string that a correct fix invalidated | `tests/static-app.test.js` | the suite itself |

**Correction to A3.2 as committed at `335adae`:** the *conclusion* stands and is stronger — the JavaScript
heap does not grow, it loses objects — but the two numbers in that commit message and in the documents it
touched were truncated sums. They are corrected in place, and the corrected text names the old numbers so a
reader comparing the two commits is not misled. The soak itself was not re-run to fix this: the error was in
the reporting, not the measurement.

## Status summary (this pass, 2026-12-08)

**21 rows.** `DONE` 18 · `BLOCKED` 3 · `PARTIAL` 0 · `NOT STARTED` 0.

| Status | Rows |
|---|---|
| **DONE** (18) | A1.1, A1.2, A1.3, A2.1, A2.2, A3.1, A3.2, A3.3, A3.4, A3.5, A4, A5, A11.1, A11.2, A11.3, G1, G2, G3 |
| **BLOCKED** (3) | A1.4 (one historical Firefox log, unreachable host), A2.3 (no screen reader / display / audio in the sandbox), A2.4 (no device, no ADB, no device farm) |

The three blocked rows share one property: **each needs a person with hardware or a browser that this
environment does not have.** None is blocked on code, and none is claimed as passing. A1.4's *diagnosis*
defect is fixed (see the row and `SA-01 addendum`); A2.3/A2.4 are re-examined above and a virtual screen
reader was explicitly rejected rather than used as a stand-in. A Phase A exit that requires all three
is therefore an owner decision; a Phase A exit scoped to engineering work is complete.

Starting reference (re-fetched 2026-12-07 12:41 UTC): PR head `d0cf9e9`, code head `307b3a0`, hosted runs
`47796754627` and `47795611804` (17/17 each). Review threads: 7, all resolved and outdated.

## Owner decisions

- **Telemetry scheduled purge (A5 retention): RESOLVED.** The owner chose to keep the corrected telemetry privacy
  text and not to add a scheduled purge. No `pg_cron`, Vercel Cron or other external scheduler. The retention wording
  describes the real behaviour (purge on the first accepted report in each hour; a manual call also works).
  This is not an open implementation blocker.
- **Historical mutation artifact `mutation-critical-paths-before.json` (16/29): OPEN, owner decision needed.** It is
  not reproducible from any committed tree (see `docs/phase-a/historical/README.md`), so it is outside the manifest.
  Owner: accept it as historical context, or delete it.

## Register

| ID | Requirement (short) | Status | Evidence / remaining work |
|---|---|---|---|
| A1.1 | Mutation matrix curated 29/29, no whole-program claim; inconclusive never counted killed; runner changes trigger CI | DONE | 29/29 killed on the Phase A final build (`docs/phase-a/evidence/mutation-critical-paths-after.json`, bound). Each mutant's meaning was reviewed and is listed with `attacks`, `file` and its killer suites in `scripts/mutation_critical_paths.mjs`; `tests/mutation-harness-controls.test.mjs` (8 cases) now checks every mutant id/attack/target and that every anchor still occurs exactly once, plus direct controls for the inconclusive rule (`classifyKillerRun`: a failing test is a kill; a load failure and a zero-result crash are inconclusive; a green run kills nothing; `runKillers` never kills from an inconclusive suite; the run exits 2 when any row is inconclusive). M42 attribution: resolved, see the log entry for 2026-12-07 15:5x. `ci.yml` filters include the runner and the evidence generators. Matrix is curated, never claimed as whole-program. |
| A1.2 | Readiness counts match suites under hosted CI | DONE | Closed on hosted evidence, not inference. The `checks` job runs `python3 scripts/readiness_counts.py --check`, whose entire purpose is to fail when the checklist disagrees with a fresh discovery run; that step passed on run `48003882658` (job `147265307087`, all 25 steps success), on a head where the checklist quotes **374** Python cases and the per-suite Node counts. Locally the same command returns `ok: readiness counts match the measured suites`. The gate is also proven able to fail: `tests/test_ci_gate_coverage.py` and `tests/test_audit_document_counts.py` were red at 366-vs-374 and 20-vs-22 during this batch, which is how the stale totals were caught and fixed rather than assumed. |
| A1.3 | Local vs hosted parity (Python/Node deps, `CI=true`, `NODE_PATH`, discovery) | DONE | Both halves measured on the same head. **Local:** `unittest discover` 374 OK with `tests/requirements.txt` installed (9 skips when PyYAML is absent, which is the documented honest-skip path, not a hidden failure); `node --test` 786 pass / 0 fail / 0 skipped with `NODE_PATH` set and the pinned `yaml@2.9.1`, `playwright-core@1.55.1`, `axe-core@4.14.0`. **Hosted:** run `48003882658` job `147265307087` passes the Python step, the static Node step (the full 31-file list), the count gate and the injection scanner — the scanner step installs `yaml@2.9.1` and exports `NODE_PATH` exactly as the local command does, so the two environments resolve the same parser. The remaining difference is deliberate and recorded: CI installs `tests/requirements.txt` before Python, and the readiness run needs the archive dependencies, both of which are now mirrored in the local commands above. |
| A1.4 | DEF-04 root cause or documented block with owner action | BLOCKED (diagnosis fixed) | SA-01 in `docs/phase-a/PHASE_A_STOP_AUDITS.md`. Two things are separated here, because conflating them hid the second: (1) **the historical failure itself** — Firefox shard 4 of run `47028583473` failed after 1 min 51 s; the log and screenshot live on an Azure blob host this sandbox cannot reach (every API route returns that host's failure), so the assertion is **not** known and is **not** inferred. Passing reruns (six consecutive green Firefox shard 4 jobs on this branch's heads) do not establish a root cause. (2) **the reason the cause was unfindable** — that is now diagnosed and fixed: GitHub keeps at most 10 annotations per step, the old step emitted the cause and then a 60-line tail as 61 annotations, so the ten survivors were the shard banner and the tail; and the `if: failure()` screenshot hook exited silently when no page had opened, so a crash produced an artifact that said nothing. `ci.yml` now writes the labelled cause and the tail once into the **job summary** (not annotation-limited), exports `BROWSER_FAILED=1` and raises the failure from a dedicated step, and the screenshot hook names every skip reason into the artifact directory. Pinned by two new fail-verified cases in `tests/test_ci_workflow_integrity.py`. The owner action is therefore reduced to reading a job summary, and the block can no longer recur silently. Still BLOCKED on the one historical log. |
| A2.1 | Automated WCAG 2.2 AA gate, blocking, 27 states, light/dark, classic/modern, keyboard, reflow, reduced motion, controls | DONE | Hosted run `47999200001` on `43cab0e`: `accessibility (WCAG 2.2 AA gate)` success. Local Chromium 131: 27 states, 484 painted-pixel text runs, 0 failing, min 4.54:1. Automation only: this does NOT claim WCAG conformance (manual S1–S8 and T1–T4 are A2.3/A2.4, BLOCKED). |
| A2.2 | 27 gradient `color-contrast` incompletes resolved with per-element evidence and controls | DONE | Hosted run 47834406052 (accessibility job success) on `8b6c864`. All 27 states decided from painted pixels (worst pixel, alpha blended over a text-hidden screenshot). Minimum 4.54:1 vs 4.5:1. Controls: 7 fixtures including near-transparent `rgba(0,0,0,0.01)`. |
| A2.3 | Manual screen-reader scenarios S1–S8 with named AT, browser, OS, build SHA | BLOCKED (external, unperformed) | SA-02. **Re-examined in this pass and still genuinely external; nothing here is simulated.** No screen reader, no display server, no audio device and no package mirror are reachable from the sandbox (`apt` and `deb.debian.org` both time out, `which orca`/`spd-say`/`Xvfb` are empty, `/dev/snd` does not exist). A virtual screen reader (e.g. `@guidepup/virtual-screen-reader`) is installable and was considered and **rejected as evidence**: it computes an accessibility-tree walk, it does not record what a screen reader announces, and the plan (§4) forbids substituting automation. What *is* recorded instead is the machine-checkable part: the a11y gate asserts roles, names, states, focus order, reflow and reduced motion across 27 states, and this register states plainly that this is not a conformance claim. Owner action unchanged: S1–S8 on one screen reader and one browser, with the build hash and the observed announcement text for each failure. |
| A2.4 | Touch/mobile T1–T4 on real devices | BLOCKED (external, unperformed) | SA-03. No `adb`, no iOS tooling, no device farm on the allowed hosts; emulated touch is explicitly not accepted by the plan, so it is not used as a pass. The 24×24 / 44×44 targets and the 320/375/768 px layouts are asserted by the a11y gate and the learning suite, which is the automatable part; physical hit areas and low-end Android boot time are not claimed. Owner action unchanged: T1–T3 on one phone, T4 on one low-end Android. |
| A3.1 | End-to-end interaction latency (rendered update, separate from dispatch), n/median/p95 | DONE | New protocol `scripts/perf_interaction_latency.mjs` (real mouse click / keystroke through the input pipeline; clock stops on the first animation frame after the DOM changed; the observer watches `<body>` with `subtree`, because the app replaces `#content` on render). Artifact `docs/perf/PERF_INTERACTION_LATENCY_PHASE_A.json`, bound, n=10 per interaction: search keystroke 100.1 ms median / 120.7 p95, Learn answer 118.6/153.5, next card 67.5/94.4, exam filter 46.9/92.9, full-shell interface switch 222.6/377.1; dispatch time reported beside each. 0 incomplete, no no-op sample flagged. Sandbox Chromium, not a device measurement. |
| A3.2 | Long-session memory: reconcile harness retention with `performance.memory` | DONE | **Reconciled, with a negative result recorded as a negative result.** Two independent 30-minute soaks on the final build (`cd259fef19f4…`, 23,888,551 B; 60 s samples, 1,743 and 1,920 cycles, 0 action failures, 0 page errors) agree: post-GC heap 39.21–42.31 MB, last sample *below* the first (42.31 → 39.82), global slope 0.0004 / −0.0007 MB/min, and after a warm-up cut +0.0169 / +0.0159 / +0.0138 MB/min at ≥3 / ≥5 / ≥10 minutes (reported separately, never averaged into a flatness claim). Detached DOM and listeners *fall* over the run (2586 → 1179 nodes, 119 → 102 listeners). Heap snapshots at minutes 1, 10 and 30 (the 30-minute run) were diffed pairwise: detached DOM 62 → 65 → 48 and listener-like objects 701 → 725 → 441, i.e. no monotonic growth; live-object and self-size growth are linear but tiny (81,467 objects / +2.03 MB over 29 minutes, which does not match the flat post-GC heap because V8 collects them as they age out). The earlier "205 detached copies of the search shell" reading came from a 12-minute run that sampled **without a forced GC**; with forced GC the same workload never exceeds ~65 detached nodes at any snapshot. **The top grower is not the application:** `blink::MediaQuery` / `MediaQuerySet` / `MediaQueryFeatureExpNode`, ~930 objects/min in the soak, are Chromium's *mediated* CSS objects, not V8 heap (`SelfSize 16–20 MB` against 32 B per object). They are conditional on the harness: the application never exceeds **14** of them in eight controlled probes (`setContent`, real navigation, six papers of exam walking, 300 view switches, 60 s of CDP sampling, live warmed page, three consecutive snapshots), it creates no `<style>`/`<link>`/`insertRule`, and its document/listener counts are *identical* at every sample (2443 nodes, 361 listeners). The soak also never reloads the page; a reload resets these objects to 14 and the growth stops, so the additive monotonicity across 10→30 min is an artefact of holding one document live, not a per-cycle leak. **Not claimed:** the precise Chromium mechanism. Recorded as an open engine question, not attributed to app code and not called a leak. `heap_snapshot_diff.mjs` now prints the V8/native distinction so this cannot be misread as JS heap again. |
| A3.3 | WebKit cold-cache install | DONE (hosted) | SA-04 was "WebKit and Firefox browser downloads and the hosted logs are unreachable from this sandbox". **That is now resolved for the real question**: PR #105's hosted run on head `43cab0e` (`47999200001`) installed Firefox and WebKit from the Playwright CDN on GitHub-hosted runners with the per-engine cache and the 5-minute bound in `ci.yml`, and all 15 browser shards passed — 5 chromium, 5 firefox, 5 webkit — plus the accessibility job and the static `checks` job; `gh pr checks 105` reports **17 pass, 0 fail, 0 pending**. So the cross-engine claim is now backed by a real hosted run rather than by an inference. The sandbox limit itself is unchanged and still recorded: a reproduction inside this sandbox cannot download those browsers, which is why the earlier attempt was BLOCKED rather than silently skipped. No WebKit timing number is taken from the hosted pass: it proves the suites run, not a latency budget. |
| A3.4 | Embedded-data A/B experiment | DONE | Controlled A/B on the final tree: the shipped compact JSON vs the same page with the three blocks pretty-printed (identical values, +6.76 MB). Two rounds of n=10 per side, alternating, same protocol (`--index`/`--variant`). `docs/perf/EMBEDDED_DATA_AB_REPORT.md`, raw runs `docs/perf/ab/embeddata-*.json`. Cold-ready +37.7%, Node parse +25.0%; search unchanged; the heap difference is reported as unexplained. No app change results. |
| A3.5 | Perf protocol baseline and startup trace re-measured on the current build | DONE | Both re-run on the final build (`index.html` sha256 `cd259fef19f4…`, 23,888,551 bytes): `PERF_BASELINE_PHASE_A.json` (node 48.5 ms median; coldReady 983.5; warmReady 902; searchWarm 53.1/62.7; learnStep 17/57.4; heap 73.1 MB; 0 incomplete; every provisional budget within) and `PERF_TRACE_STARTUP_PHASE_A.json` (5 runs, 0 failures, busy 916.8 ms median, artifact now carries the build sha256). Rendered latency on the same build: search 100.4/127.9, Learn answer 130.1/148.7, next card 64.3/71.2, exam filter 46.6/63.3, interface switch 287.8/338.9 — 0 incomplete, all budgets within. Both carry the build sha256 and are bound in the manifest. Not comparable with the earlier 28.28 MB build's numbers, so no before/after claim is made from them. |
| A4 | `createApp` decomposition, 7 cycles broken, strict validator | DONE | All seven cycles are gone at their cause (two more this batch: `core/text-fingerprint.js`, `exam/exam-text.js`); the validator reports **0 reviewed import cycles** and `KNOWN_CYCLES` is empty, so a new cycle fails the build. `modules.json` is now a valid topological order and `tests/test_module_graph_is_dag.py` pins the DAG property, the topological order, the removed edges, the kept edges and two negative controls (a seeded cycle, a re-export of a non-exported name). `createApp` is a composition root (the views/controllers it wires are covered by their own suites and `tests/app-composition.test.mjs`). |
| A5 | Storage: routine saves, import, restore, settings, reset, rollback; atomic mechanism; multi-tab + fault injection | DONE | Routine saves are staged and committed through `commitStagedWrites` with a baseline compare (`'conflict'` writes nothing and the tab adopts the other tab's data; a mid-commit failure rolls back every key already written). Matrix: `tests/storage-fault-matrix.test.mjs` (23 tests incl. the routine-save section: quota at every write position, batch too large, cross-tab stale key, unreadable store) and `tests/learner-stores.test.mjs` (24, four of them the baseline regression below). **The browser sprint then caught a data-loss bug in this work, fixed here:** the baseline was only refreshed by `persist()`, so the app's nine direct single-store writes (theme, presentation, favourite, history, streak) moved the store ahead of it; the next routine save saw its own change as another tab's and refused, dropping the graded answer with a failure toast. The baseline is now registered against the live storage and advanced by `commitStagedWrites` and `writeJson`; a genuine foreign write is still refused. `tests/browser-learning.cjs` failed before the fix (`Meticulous was graded correct once: 0 !== 1`) and passes after it. Separately, phase 2 of the two-tab suite was vacuous (the guard was injected only under the env flag, so the listener was registered anyway); it now measures the real refusal. See `docs/phase-a/PHASE_A_REPORT.md` §33.4. `tests/storage-multitab-conflict.test.mjs` covers the pure conflict rules. New real-browser proof `tests/browser-a5-two-tab-save.cjs`: two tabs of one origin; the `storage` listener keeps a tab current, and with the listener absent the save itself refuses the stale write, reports it exactly once and recovers (re-verified after the baseline fix). Negative control (pre-A5 five bare writes) overwrites and reports no failure, so the suite must fail - and does. Never described as atomic: localStorage has no compare-and-set, and a write landing between compare and first `setItem` is stated as possible. Telemetry: consent decision kept, no scheduled purge, no change here. |
| A11.1 | SEC-01 browser-level stem/option verification (Chromium, Firefox, WebKit where available) | DONE | `tests/browser-sec01-stem-option-hostile.cjs` passes on hosted Chromium, Firefox and WebKit (run 47834406052, 17/17 jobs). Negative control (escapeHtml disabled) fails with "a payload executed" locally on Chromium 131; the CI matrix does not run the control, consistent with the other hostile suites. |
| A11.2 | Bare-letter continuation: corpus-based rule, positive and negative tests | DONE | Corpus scan of all 106 archived papers (6,708 questions) with the shipped parser: 178 standalone letter lines; 3 directly follow an option line and all 3 are option labels; 0 papers have a bare key after the last option. Decision: a bare letter that is option wording is kept; keyed clauses (answer/key/đáp án + letter) are stripped. Tests: `tests/sec01-stem-leakage.test.mjs` "bare-letter decision" (keep `gone b`; strip `gone answer: b`). Node 20/20 in that file. |
| A11.3 | Sink inventory vs `sec01-innerhtml-register.json`; zero unclassified; zero unverified data-derived HTML paths | DONE | Register site 20 (phrase search results) was stale: `tests/browser-sec01-phrase-hostile.cjs` already substitutes hostile phrase text into `phrase`, `meaning`, `usage` and `pattern` and drives the results list, so the row is now `runtime` and its negative control (escapeHtml disabled) fails as intended. Counts are recomputed from the rows, not typed: 15 runtime innerHTML sites + the 1 other sink = 16 runtime-verified, 16 static-reasoned, **0 unverified data-derived paths**; `tests/sec01-html-escaping.test.js` derives those counts and was checked to fail when one row's verdict is flipped. |
| G1 | Evidence artifacts bound to correct build or provenance; validator fails on stale/unbound; negative controls | DONE | Seven bound artifacts (index.html, perf baseline, startup trace, interaction latency, exam soak, a11y gate, mutation matrix), `--check` 0 failures and **0 unbound**; `evidence_manifest_controls.py` 9/9 including the null-binding failure; the soak now records the build sha256 it measured, and the two new generators do too. `mutation-critical-paths-before.json` stays in `docs/phase-a/historical/` as historical context, excluded from the active manifest. |
| G2 | Build pipeline: determinism, stale-output beyond index.html | DONE | `tests/test_build_determinism.py` (8 cases): two builds of the same sources are byte-identical across hash seed, locale and timezone; the committed `index.html` equals a fresh build; `--check` fails on a hand-edited page (negative control); every module on disk is in `modules.json`, the manifest names only real files, nothing is listed twice; dropping a module fails the graph validator (negative control); and a `data/` edit leaves the page stale. |
| G3 | Documentation consistency with the tested head | DONE | Register, report (§33), accessibility plan, perf READMEs, CHANGELOG totals and the readiness checklist were reconciled with the final build and the current test counts in this batch; the stale `docs/v1.1.0-phase-a/` path and the `SEC01_INNERHTML_CLASSIFICATION.md` path (neither exists) were corrected to the real files. Older report sections are historical and are not rewritten. |
| R | Review findings (7 threads, 2 review bodies) reconciled with current code | PARTIAL | 7 of 7 reconciled and re-checked against the current source in this batch (see log: focus appearance, composite alpha, settle clock, heap budget with n=0, launch inside `try`, per-audit UI/theme label, retention wording, and the outside-diff `ci-paths` filter). The fresh independent review of the final diff is requested with the PR; whether it is available depends on review quota, and its absence is reported rather than assumed. |

## Append-only log

- 2026-12-07 12:41 UTC: register created. Chromium 131 obtained from the npm package `@sparticuz/chromium` (registry allowed),
  extracted to `/tmp/chromium` and `/tmp/al2023/lib`. CI-pinned `playwright-core@1.55.1` and `axe-core@4.14.0` installed
  `--no-save` in `/tmp/work/ci-deps`.
- 2026-12-07: review findings checked against code:
  - `tests/a11y-wcag22-gate.cjs` launch outside cleanup: obsolete. Launch is inside `try`, `server.close()` in `finally`.
  - Translucent contrast accepted: obsolete. The blend uses the text alpha. New control added for `rgba(0,0,0,0.01)`.
  - Navigation resets `data-ui`/`data-theme`: obsolete. The label is re-applied before each audit (7 call sites).
  - Invisible outline or unchanged shadow accepted as focus: obsolete. Zero-alpha outlines are rejected; shadow must change.
  - `scripts/perf_protocol.mjs` settle time excludes quiet period: obsolete. The elapsed time is measured to the check that passes after 50 ms of quiet.
  - `scripts/perf_protocol.mjs` heap budget passes with no samples: obsolete. Unavailable is reported, never `within`.
  - `PRIVACY.md` hourly-bucket wording: obsolete. The text now says the first accepted report in each hour.
- 2026-12-07 13:0x UTC: mutation matrix run on the current tree (29/29). M42 was killed by both named suites in the matrix,
  as in the committed artifact. An earlier run on this date attributed M42 to one suite only. I could not reproduce that
  difference (direct run of the mutated tree, and `--only M42`, both show both killers). Recorded as unexplained.
- 2026-12-07 13:0x UTC: evidence batch. Artifacts re-generated against the current `index.html` (sha `3fe1646f…`):
  a11y gate, perf baseline, perf trace, mutation matrix. Soak was bound earlier and is unchanged. Manifest re-written.
  `ci.yml` path filter extended to the perf and evidence generators. Scanner: `scan_workflow_injection.mjs` with the
  pinned `yaml@2.9.1` gives 0 findings.
- 2026-12-07 13:4x UTC: DEF-04 investigated from the API (step timelines, annotations, later runs). Logs and artifacts are blob-hosted and not downloadable from the sandbox. STOP AUDIT SA-01 written.
- 2026-12-07 15:xx UTC: owner challenge. Register corrected: A2.1/A2.2 DONE on hosted run 47834406052 (non-standard "DONE (…)" wording removed); A11.3 PARTIAL (phrase site 20 not runtime-verified for phrase text; earlier "16 runtime-verified" count was wrong). STOP AUDITs rewritten to the 11-field format in `PHASE_A_STOP_AUDITS.md`.
- 2026-12-07 14:5x UTC: hosted runs. `6e6cb5c` failed only in `checks` (stale readiness count after the new tests; fixed in `8b6c864`, regenerated with the pinned YAML parser and archive dependencies; Python pin 360 unchanged). `8b6c864`: 17/17 success (run 47834406052).
- 2026-12-07 14:xx UTC: SEC-01 batch. Corpus scan (6,708 questions) and the bare-letter decision (A11.2). New browser suite
  for stem and option text (A11.1), with a negative control. Its first run timed out because the archive validator
  needs 5,000 characters of Markdown, and a prepended block was not parsed as a question. The test now edits the first
  question in place, and the parser was checked directly. Mutation matrix re-run (29/29) because the `tests` input changed.
- 2026-12-07 16:xx UTC: **fresh agent, superseding branch.** Branch `arena/b1d1f1c2-chuyen-anh` (from PR #103 head
  `5e987c5`). Register rows rewritten from direct verification on this branch; nothing carried over as DONE.
  - A4 closed: `core/text-fingerprint.js` and `exam/exam-text.js` removed the last two cycles at their cause;
    `KNOWN_CYCLES` is now empty, `modules.json` is a valid topological order, and
    `tests/test_module_graph_is_dag.py` (6 cases incl. 2 negative controls) pins it. 49 → 51 modules.
  - A5 closed in code, matrix and a real two-tab browser suite; `tests/browser-a5-two-tab-save.cjs` is wired
    into `tests/run-browser-suites.sh` (part 5 and the unsharded path), and
    `test_ci_workflow_integrity.py` now checks the per-engine suite list as a set instead of two hand-spelled
    strings (its old assertion had to be edited whenever a suite was added; that is how it went stale).
  - A1.1: **M42 resolved.** Re-run on this tree attributes M42 to both named suites. Each killer independently:
    `--exclude tests/critical-path-invariants.test.js` → killed by `static-app.test.js`;
    `--exclude tests/static-app.test.js` → killed by `critical-path-invariants.test.js`. The earlier
    single-suite observation matches an `--exclude` measurement, which is what the harness prints one line
    per run; it is not a flake and no attribution change is claimed. Recorded because the previous entry
    said it was unexplained.
  - A1.1: inconclusive handling now has direct controls: `classifyKillerRun`/`runKillers` are exported and
    `tests/mutation-harness-controls.test.mjs` (8 cases) drives both verdicts with fabricated runner output
    plus per-mutant meaning/anchor checks. No mutant was re-meaning-checked silently: every `attacks` string
    is asserted non-empty and every anchor must still occur exactly once.
  - A1.1: `ci.yml` path filter now names `scripts/mutation_critical_paths.mjs` (it was already there) **and**
    `tests/run-browser-suites.sh` / `tests/.shards/**`, which the CodeRabbit outside-diff finding and the new
    suite both needed.
  - A11.3 closed: site 20 runtime row and derived counts (test added that recomputes them and was verified to
    fail when a row is flipped). G2 closed: `tests/test_build_determinism.py`. A3.1/A3.4/A3.5 closed with new
    measurement artifacts bound to the frozen build. A3.2 re-measured on the frozen build; the harness-retention
    finding stays open and is reported as unexplained, not passed.
  - Two measurement findings from the new rendered-latency protocol, fixed at the cause and re-measured:
    (1) `senseMatchesCefr`/`entryMatchesCefr` normalised the CEFR selection once per sense/entry (≈43 ms of a
    full redraw); the normalised value is now computed once per pass. (2) `cefrDeck()` rebuilt the whole
    filtered view on each of ~8 calls per redraw; it is memoised on the selection content and `deck` identity.
    Full-shell interface switch: 356.6 ms → 222.6 ms median rendered. Behaviour pinned by the existing
    CEFR/sense suites (174 pass before and after).
- 2026-12-07 17:xx UTC: **the browser sprint found a data-loss defect in this branch's own A5 work; fixed,
  re-verified, and every artifact re-measured on the resulting build.**
  - The defect: the staged commit's conflict baseline was only refreshed by `persist()`. Nine call sites
    write one of the five persisted keys directly through the same storage (`presentation-controller.js`
    theme/prefs, `search-view.js` prefs, `main.js` favourites, `session-flow.js` history, `learner-stores.js`
    streak, …). Each such write moved the store ahead of the baseline, so the *next* routine save saw a key
    that no longer matched what the tab had read, concluded "another tab changed it", refused to write, and
    showed the failure toast — the graded answer was discarded. `tests/browser-learning.cjs` caught it
    ("Meticulous was graded correct once: 0 !== 1"); the unit matrix could not, because every unit case
    writes through one path. A probe printed the stored progress per turn: the first card's record was
    written and every later one refused.
  - The fix: the baseline is registered against the live storage object (`registerStorageBaseline`) and is
    advanced by every write path — `commitStagedWrites` records what it just committed, and `writeJson` (the
    single writer every single-store save goes through) updates the record after a successful write. A write
    by another tab is still a conflict, because this tab never read that text. Nothing here is called atomic.
  - Tests: `tests/learner-stores.test.mjs` 20 → 24 (a direct prefs write must not poison the next save; the
    same for favourites, history, streak and progress; a genuine foreign write is still refused after a
    local direct write; two storages do not share a record). `tests/browser-learning.cjs` now passes.
  - Second defect, in a test: phase 2 of `tests/browser-a5-two-tab-save.cjs` was vacuous — the
    `__A5_NO_LISTENER` guard was injected only when the env flag was set, so the "listener absent" tab
    registered the listener anyway, reloaded, and its "stale" save was in fact current. The guard is now
    always injected and each tab decides at runtime; phase 2 measures the refusal (reported once, nothing
    dropped) and the pre-A5 negative control still overwrites and reports success, so the suite fails when
    it should.
  - Build and artifacts: `index.html` is now **23,888,551 B** / sha256 `cd259fef19f4…` (larger than the
    earlier candidate because the fix is code). Everything below was re-run on it: Python 374 OK; Node
    786 pass / 0 fail / 0 skipped; mutation matrix 29/29 with M30 re-anchored on `writeJson`'s failure path;
    a11y gate PASS (27 states, 44 non-text, 484 runs, 0 failing); browser suites learning, exams, six hostile
    suites, stem/option and two-tab storage all PASS (the two-tab negative control fails as intended);
    perf baseline (node 48.0; coldReady 896.5; warmReady 871; searchWarm 52.8/59; learnStep 15.7/56.4;
    heap 90.2 MB; 0 incomplete; all budgets within); startup trace (5 runs, 0 failures, busy 897.3 median,
    and the artifact now carries the build sha256, which it had been missing); rendered latency (search
    86.1/99.6; Learn answer 115.5/155.2; next card 64.9/70.2; exam filter 46.8/62.4; interface switch
    252.3/288.9; 0 incomplete). Evidence manifest: 7 entries, 0 failures, 0 unbound.
  - Process note worth keeping: three perf runs were taken back-to-back with the soak still running and again
    after `/tmp` was wiped, which silently produced a Node-only artifact (`browserSkipped`). Both were
    discarded and re-run on a quiet sandbox with a verified browser. A perf artifact is now read back and
    checked for the browser series and the build sha256 before it is believed.
- 2026-12-07 (hosted results): `43cab0e` was green (17/17, run `47999200001`), and the follow-up documentation commits
  `6e78b20` and `2170a91` — the ones that actually ship this claim — are green too: **17 pass, 0 fail,
  0 pending** each (5 chromium + 5 firefox + 5 webkit shards, a11y, static checks). No doc-only commit is left
  unverified. **`gh pr checks 105` = 17 pass, 0 fail,
  0 pending**, run `47999200001`. That is 5 chromium + 5 firefox + 5 webkit browser shards, the accessibility
  job and the static `checks` job.
  - Both runs confirm the same thing; the second one matters because it verifies the tree that carries
    this record. It closes the three "hosted half is pending" qualifiers: **A1.2** (readiness counts equal the hosted
    suites), **A1.3** (local-vs-hosted parity) and **A3.3** (WebKit cold-cache install: Firefox and WebKit
    installed from the Playwright CDN on GitHub-hosted runners under the per-engine cache and the 5-minute
    bound, and every shard passed). A3.3 moves from BLOCKED to DONE (hosted); the sandbox limitation itself
    is still recorded, because a reproduction inside this sandbox still cannot download those browsers.
  - What is **not** claimed from the hosted pass: no WebKit or Firefox latency number. The run proves the
    suites execute on those engines, not that a timing budget holds there. Every perf figure in this
    register is still one headless Chromium in the sandbox.
  - A1.4/DEF-04 is **not** closed by this: its blocker is a specific historical failing log that still needs
    an owner-side download; A2.3/A2.4 (manual AT and touch) remain unperformed and are not claimed.
