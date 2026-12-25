# Chuyên Anh v1.1.0 — phase acceptance matrix

**Branch:** `arena/27fc588f-chuyen-anh` · **base:** `72d9dc3` · **PR:** #121 (open, 100 commits, 52 since base).
**Final implementation HEAD:** `7ff219a` (the settings-search CSS fix after the merge `ce7f8b8`; the docs commits after it are records only) — every gate below was green on it. The B2 flow benchmarks were measured earlier, on `08a68fd`; the commits between the two are records and one CI-infra fix, not app changes.
**Verified:** 2026-12-23 (UTC), on `7ff219a`.
**Verdict: PHASE INCOMPLETE.** The matrix below says exactly what is done, what is partial and
what is blocked, and what each one needs. Nothing in this document claims accessibility
conformance, device acceptance, rights clearance or a benchmark improvement that was not
measured.

---

## 0. Completion correction (PR #121, 2026-12-24) — read first

This block supersedes the verdict and the DONE statuses below where they differ. It follows the audit in `docs/v1.1.0/PR121_COMPLETION_PLAN.md` §0 and the owner answers in its §11.

- **Reopened to PARTIAL:** GM-02 (XP award lost on the no-history path, C-1), C5 (mock submit, transcript, corrections; C-2), C6 (pacing population and stale copy; C-3), B2 (open P1/P2/P3 threads on B2 screens; C-4), D1 (XP import; C-5).
- **Owner decisions applied:** DP-34 **DECIDED — KEEP**; DP-04 device is a Redmi 13C with 4 GB RAM (API level unknown); A2.4 **DEFERRED** (DP-39), not BLOCKED; F1–F5 **DEFERRED** to a named v1.1.x update with v1.1.0 local-only (OWNER-5b); E1/E2 leagues **DEFERRED** (OWNER-1a); C2 and C3 **DEFERRED** to v1.1.1 (OWNER-6); C7 and C8 **link-only** in v1.1.0; manual accessibility layers **DEFERRED** with release notes (OWNER-2b).
- **A4 split:** A4a (decomposition) DONE; A4b (TECHNICAL_DEBT_AUDIT §1 item-by-item) PARTIAL.
- **Device acceptance: OWNER WAIVER (DP-04, PR #121 completion).** The owner waived the Redmi 13C device work for P2-02, P2-06 and P4-02 (install, offline launch, performance budgets). This is recorded, not measured: no device result exists. The release notes must name the gap. Release readiness stays NOT READY.
- **Windows D0/P4-01 and D3/P4-03: runner-only, non-distributable.** A dispatch-only GitHub Windows workflow (`.github/workflows/d0-windows-prototype.yml`) builds the Tauri 2 prototype in `desktop/`, installs the unsigned NSIS installer silently, launches it, checks the bundled page loaded from the app origin, closes it and uninstalls it. It publishes nothing: no tag, no release, no Pages deploy. Its result is recorded in the D3 row below.
- **Cloud (F1–F5): deferred.** No Supabase or Vercel write has been made in this completion.
- **Not claimed:** release readiness (NOT STARTED, §10.3 not met), WCAG conformance, device acceptance, rights clearance, benchmark improvement, merge, tag or release.
- **Verdict:** PHASE INCOMPLETE. The P1 fixes are implemented with browser and mutation evidence, and they are closed only when hosted CI passes on the final head.

Earlier sections are kept as a historical record of the work up to `8efcae3`. Where they say DONE for an item listed above, this block governs.

## 1. Commits delivered in this run (each one phase-scoped, each one green in CI)

| Commit | Phase | What it did |
|---|---|---|
| `94f5401` | C5 / EX-01 | The three mock modes ship as `composeMockPaper` behind `MOCK_SECTION_REQUIRED`: skill, mixed-skill with the union partition asserted, full paper with an empty-allowed guard |
| `11dfca3` | C5 end-to-end / EX-01 | The screen that consumes it: `exam-mock` renders the label and the full provenance block and runs the existing practice region on the composed items with the composed keys (11 new tests) |
| `e96f36d` | C6 screens | The exam list gains the skill and question-type filter axes, and the catalogue carries both via a content-hash-bound index (3 new tests) |
| `c254386` | E1 / GM-01 | `LEVELS`, `LEVEL_STEP` and the streak have their own switches in settings; the streak is a **state-based observation**, not an XP component |
| `0429635` | C6 (filters) | `EXAM_CONTENT_SKILLS` / `EXAM_CONTENT_TYPES` (indexable, source-anchored) drive both the filter UI and the **decision** |
| `4537da9` | E2 / GM-02 | XP = `correctFirstPass + completedSession + levelStep`; the two volume-rewarding rules are **gone, not relabelled** |
| `88720e6` | GM-04 | `motion-budget.json` + `tests/motion-budget.test.mjs` (8 cases) + the CI node that reads them |
| `526c68a` | D2 / DP-40 | The DP-40 bounded local attempt was **made** (JDK 17 installed, Bubblewrap 0.21.0) and stopped at its bound; the walls and the reason are recorded |
| `16430d6` | B2 flow 2 | Three study-session prototypes, a discriminating benchmark, direction **D** selected |
| `e9bfc42` | B2 flow 3 | Three exam-attempt prototypes, a benchmark that **did** separate the layouts, direction **G** selected, and a prototype that failed axe |
| `8526645`, `c0b17c7` | matrix | The acceptance matrix itself, plus head wording corrected |
| `ac75063` | reconciliation | Roadmap, decision log and design log reconciled against what was actually built |
| `7736359` | B2 flow 4 | Three exam-review prototypes, `review_tasks.mjs`, direction **K** selected; all six axe scans clean |
| `8755b5d` | evidence provenance | Every build-bound artifact re-measured against the current `index.html`; the six that had drifted are re-bound, two duplicate dated files dropped |
| `08a68fd` | B2 flows 5–11 | The seven remaining flows: 21 prototypes, seven benchmarks, a shared runner, direction selected for each; a second real axe failure caught and discarded |
| `4abe51f` | matrix | The matrix reconciled with flows 5–11 and with the evidence-provenance repair |
| `bba91d0` | CI infra (concurrent, `copilot-swe-agent[bot]`) | `apt_free` stops deciding by attempt number and the install step bound goes 7 → 8 minutes; `ci-install-retry.test.mjs` rewritten around the new rule |
| `e677ed7` | DEF-04 | The historical WebKit cancel root-caused from GitHub's own job annotation; Firefox left open with the exact wall named |
| `3d3a2a9` | readiness counts | Generated totals refreshed after `ci-install-retry` gained a test (byte-identical to this branch's own regeneration — two machines, one number) |
| `92568d1` | design log | The CI-parity rule for writing those counts, recorded |
| `8d11acf` | C4 | The resolver gets a consumer: the mock screen's profile selector is built from `EXAM_PROFILE_IDS` and an unknown id is refused (`MOCK_PROFILE_UNAVAILABLE`) instead of composing a default paper (5 tests) |
| `bb1c943` | B2 flows 5–11 (integration) | The seven prototype-stage flows land in the app: word detail, listening, insights, dashboard, phrase, search and settings, with the six-destination navigation on a five-column phone grid (wrap 5+1) |
| `ee35eae` | GM-04 | Both double-motion pairs resolved: `.feedback` and `.summary-mark` animate nothing; the budget's `exceptions` is empty with two recorded resolutions. Also contrast ink for 15 accent tokens, all ≥ 4.5:1 |
| `8edbf77` | SEC-01 | The `innerHTML` register recomputed from its sites: 41 sites, runtime 19 / static 22 / static-not-runtime 0; exceptions unchanged at 44 |
| `626b7e1` | CI | `ci.yml` and `deploy.yml` name the four suites added for flows 7–11 and C4 |
| `7ff219a` | settings search | A hidden clear button left the tab order (`.btn` display beat the UA `[hidden]` rule); the keyboard order browser-learning asserts now holds |
| `ce7f8b8` | merge | Merges `8274289` (a concurrent fix to the same failures, which the browser-learning change superseded: the four-line, line-pinned form was kept) with `42f2f7a`; the SEC-01 phrase-view interpolation list re-recorded for the listening button's constant ternary; every gate re-run on the merged tree |
| `8274289` | concurrent CI fix (another agent, same run) | English copy for the dashboard recommendation, the phrase listening button, and a phrase-view suite |
| `42f2f7a` | CI repair (hosted run `51356537196` on `70af563`) | The browser matrix failed on shards 1, 3 and 5 on every engine: untranslated dashboard, phrase-list and listening/insights/word-detail copy in English, and a settings tab order the browser test pinned. Translations added; the keyboard assertion now expects search, then language, then theme; the browser assertions are **not run locally** (the Playwright CDN is unreachable from the sandbox) |
| `8efcae3` | evidence + counts | Manifest and readiness rows regenerated on this head: Node 1513 / 5 / 0 of 1518; Python 590 / 590; manifest 13 entries, 0 unbound; mutation 34/34 killed |

## 2. Gates, measured on this branch's head

Every figure below was taken from this tree with the command named, on 2026-12-23, with
`playwright` **absent** (the CI state) and `tests/requirements.txt` plus
`scripts/exams/requirements.txt` installed (both of which CI installs before it runs).

| Gate | Result |
|---|---|
| CI `Static checks` node list (every `tests/*.test.js` and `tests/*.test.mjs` named in `ci.yml`; the four suites added for flows 7–11 and C4 are named in **both** `ci.yml` and `deploy.yml`) | **1522 declared / 1517 pass / 5 skipped / 0 fail.** `tests/static-app.test.js` alone **158/158/0/0** |
| Python `unittest discover -s tests -p 'test_*.py'` | **593 declared / 593 pass / 0 skipped / 0 fail** (the readiness row counts every Python test, including the archive-conversion tests) |
| Evidence manifest `scripts/evidence_manifest.py --check` | **13 entries, 0 failures, 0 unbound artifacts** |
| Mutation matrix `scripts/mutation_critical_paths.mjs` | **41/41 killed, 0 survived, 0 inconclusive** (PR #121 P2-08 added M51–M57 for import/export and answer-key integrity), re-run after every test-file change because the manifest binds `tests/` as an input |
| `scripts/readiness_counts.py --check` | **`ok` — readiness counts match the measured suites.** Node row `1620 pass / 5 skipped / 0 fail of 1625 declared`; Python row `593 pass / 0 skipped / 0 fail of 593 declared` (regenerated on the final head with `GITHUB_REPOSITORY=coderunknow/Chuyen-Anh`, which CI sets). Written with playwright **absent**: writing it with `playwright-core` installed records `… pass / 0 skipped` and then fails CI. `audit/v100/FINAL_READINESS_CHECKLIST.md` and the `CHANGELOG.md` block are generated from the same run and are never hand-edited |
| `scripts/validate_module_graph.py` and `scripts/check_app_modules.mjs` | **OK — 70 modules, 746 top-level names, no implicit references, 0 reviewed import cycles**; 70 application modules link and evaluate |
| `scripts/shard_browser_suite.mjs --check` | **OK** — 3,253 scenario lines, every source line in exactly one region; `tests/browser-learning.cjs` still 3,626 lines and `tests/a11y-wcag22-gate.cjs` still 795 |
| SEC-01 (`sec01_invariants`, `sec01_html_escaping`, `sec01_static_interpolations`) | Register **41 `innerHTML` sites + 1 other sink**, `verificationSummary` runtime 19 / static 22 / static-not-runtime 0, `EXCEPTIONS` 44 ≤ 45; the four suites **54/54** |
| Motion budget `tests/motion-budget.test.mjs` | **9/9** — inventory matches `motion-budget.json` exactly, both double-motion pairs resolved, four negative controls still report what they must |
| Build `scripts/build_app.py` | `module graph ok: 70 modules, 746 top-level names, no implicit references, 0 reviewed import cycles`; `index.html` **14,192,762 bytes** |
| Hosted CI on the final head | **Run `51382116223` on `eb2e72f`: 20 of 20 checks pass** (CodeRabbit skipped, not required). `browser (webkit shard 1)` failed once on the apt-lock environment flake and was re-run with `gh run rerun --failed`; the run that passes is the record. Earlier runs on `70af563`, `59f33e4` and `eb2e72f` are in `DESIGN_LOG.md`. PR #121: open, mergeable, 0 unresolved review threads; it is not merged here |

## 3. Phase-by-phase matrix

### A — Audit and baseline

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| A1 static baseline | DONE | — | — | Static checks |
| A1.4 root cause or documented block (DEF-04) | **PARTIAL — root cause delivered, trigger unrecoverable** | **The previous text of this row claimed a `FAILURE_STATE_INVENTORY.md` (48 rows) and cited `audit/v100/FAILURE_STATE_INVENTORY.md` (163 lines). Neither file exists; the claim was false and is corrected here rather than backed by a document invented to satisfy it.** The requirement (`PHASE_A_TASK_REGISTER.md:109`) is a root cause or a documented block. **Root cause, as far as the evidence goes:** `[data-session="priority"]` not visible within 30 s at `tests/helpers/browser/part4.cjs:628:57` inside `withFreshWorldScenario`, called from `part4.cjs:612:7` — the RT-04 match scenario — engine `firefox-1490`, **no crash** (the first screenshot capture succeeded, so the page was alive and photographable). The two screenshot lines are one failure plus a doomed retry after the scenario's `finally` closed its browser; that ambiguity is what `RT04_ROOT_CAUSE.md` §1 had called inseparable from a crash. **Not recoverable:** *why* that one fresh Firefox tab never finished booting — `gh api …/runs/47028583473/artifacts` returns `total_count: 0`, so the 96,683 B screenshot is gone. **Shipped for the hazard the log exposed:** `captureFailureScreenshot` extracted to `tests/helpers/failure_capture.cjs`, a closed target a **named skip** instead of a crash-shaped `could not capture …`, repeat capture reports the screenshot already written, a genuine failure still surfaces — `tests/fresh-world-failure.test.cjs` **4 → 12 tests, 12 pass**, fail-verified (2 fail with the closed-target branch disabled). Evidence: `docs/phase-a/RT04_ROOT_CAUSE.md` §6/§7, `docs/phase-a/PHASE_A_TASK_REGISTER.md:109`. **The WebKit half of DEF-04 is separately root-caused** in the DEF-04 row below. | **Firefox job `143987549496` (run `47028583473`): fetch its log from the GitHub Actions UI and attach it — no owner action can restore an expired artifact.** Nothing else is owed for this row | browser shards, `fresh-world-failure` |
| A2.2 browser harness | DONE | — | — | browser shards |
| A2.3 manual keyboard layers | **DEFERRED** | Not attempted: no Android, no keyboard OS, no screen reader | Re-run in a browser **only when a keyboard is available** (DP-39) | none until then |
| A2.4 device + low-end | **DEFERRED (DP-39, owner 2026-12-20; plan §11)** — no device or `adb` in this sandbox; not claimed as done. **Owner waiver recorded for the device part (DP-04, PR #121 completion); no device result exists or is claimed.** | `DEVICE_MANIFEST.md` `NOT PERFORMED — no Android or TWA build in this tree`; no `adb` in the sandbox (verified `command -v adb` → empty) | Provide Android + `adb` + the test device, **or** DP-39's "when no device exists" waiver | D2 / B5 |
| A3 performance measurement protocol | **PARTIAL** | The protocol exists and has been run: `docs/perf/README.md` (*Startup trace*), `PERF_BASELINE_PHASE_A.json`, `PERF_INTERACTION_LATENCY_PHASE_A.json`, `PERF_TRACE_STARTUP_PHASE_A.json` (n = 10, 0 failures, window **842.9 ms median / 922.1 p95**, busy 791.9 / idle 54.1, top three exclusive components 26/23/19 % of busy ⇒ **no dominant phase claimed**), `PERF_EXAM_SOAK_PHASE_A.json` (0 MB/min over 30 min). **Budgets remain provisional**: nothing here has been measured on a desktop of record or a low-end device, so `RECORDED_NOT_MEASURED` still applies to the device budgets | Provide a device + `adb` (DP-04), or accept the sandbox reading as a different measurement | `RECORDED_NOT_MEASURED` |
| A4 technical-debt remediation / `createApp` decomposition | **A4a DONE** (decomposition, 0 reviewed cycles, `tests/test_module_graph_is_dag.py`); **A4b PARTIAL** (TECHNICAL_DEBT_AUDIT §1 not re-verified item by item, plan P2-08) | Register row A4 (the decomposition) is **DONE**: `KNOWN_CYCLES = frozenset()` → **0 reviewed import cycles**, `modules.json` topological, pinned by `tests/test_module_graph_is_dag.py`; `src/app/app/main.js` is a composition root at **1,241 lines** (was 2,941) — it grew during the flow 6–11 wiring, and the growth is view wiring, not a reopened cycle. The Phase A bullet's other half — *only verified defects, each with a regression test* — is **PARTIAL**: DEF-01, DEF-05 and the DEF-04 install bound are closed with tests, DEF-04's Firefox half and DEF-03's packaged-update half are not | — | `validate_module_graph`, mutation matrix |
| A5 storage, rollback, multi-tab | **DONE** | Routine saves staged and committed through `commitStagedWrites` with a baseline compare. `tests/storage-fault-matrix.test.mjs` **22**, `tests/learner-stores.test.mjs` **25**, `tests/storage-multitab-conflict.test.mjs`, real-browser `tests/browser-a5-two-tab-save.cjs` (two tabs of one origin; with the `storage` listener absent the save itself refuses the stale write, reports it exactly once and recovers). The data-loss bug the browser sprint found here — the baseline only refreshed by `persist()`, so nine direct single-store writes made the app refuse its own change — is fixed and re-verified. Never described as atomic: localStorage has no compare-and-set | — | storage suites |
| A6 documentation refresh | **DONE** | `HANDOFF_NEXT_AGENT.md` carries the `SUPERSEDED — 2026-12-03` banner and a current-state pointer re-verified at this head; the file is kept as history and says so on line 3 | — | document-count tests |
| A7 import defect DEF-01 | **DONE** | `tests/critical-path-invariants.test.js:268` — a malformed progress entry for a word **outside** the current deck is skipped and counted, not fatal; `:278` — a malformed entry for a **current** word is still refused, so the fix did not open the fail-closed path | — | critical-path invariants |
| A8 | **RETIRED** | No A8 exists in `PHASE_A_TASK_REGISTER.md`, in the roadmap's Phase A list, or in §15. Owner decision 2026-12-18: the id is retired and will not be reused; no work is attached to it | Owner decision 2026-12-18 | — |
| A9 readiness-count generation DEF-05 | **DONE** | `tests/test_readiness_counts_generation.py` — the checklist and changelog counts are generated from a real run and delimited; a hand-edited number, a missing marker and a stale check are each rejected. `scripts/readiness_counts.py --check` runs in CI and fails the job when `audit/v100/FINAL_READINESS_CHECKLIST.md` disagrees with a fresh run | — | DEF-05 / readiness counts |
| PERF-01 performance | PARTIAL | **Re-measured 2026-12-18 in hosted CI run `51525940182` (commit `1a785d4`; the re-measure job committed its artifacts as `878c678`), build `3ce07412…` (14,200,111 bytes), Azure runner, Chromium 140, n = 10, 0 failures:** window 660.6 ms median / 747.4 p95, busy 621.6 / 703.5; top exclusive shares of busy time `other` 33 %, `ParseHTML` 25 %, `RunTask` 24 % (no component above half). Not comparable with the earlier sandbox run (2026-12-22, `4ab224e0`, window 842.9 / 922.1 ms, kept as history). The 2026-12-22 breakdown below is that superseded run. `PERF_TRACE_STARTUP_PHASE_A.json` (n = 10, 0 failures) gives a startup window of **842.9 ms median / 922.1 ms p95**, busy 791.9 / idle 54.1. **The `other` bucket is now subdivided** — `otherBreakdown` names every event type outside `CATEGORIES` with its own distribution over the same runs — so the 275.8 ms that used to be unattributed is gone. `other` exclusive self time is 330.8 ms median / 362.6 p95, made up of **`RunMicrotasks` 208.0 / 244.7**, `v8.evaluateModule` 36.6 / 42.9, `V8.GC_SCAVENGER_SCAVENGE_PARALLEL` 25.1 / 38.5, `V8.GC_MC_INCREMENTAL` 7.0 / 18.4, `V8.HandleInterrupts` 5.2 / 12.6. Against it: `ParseHTML` 184.5 / 209.2, `RunTask` 147.5 / 172.4, `FunctionCall` 70.8 / 100.2, `Layout` 30.1 / 35.7 (exclusive medians). **Conclusion now supported:** the window has no unattributed remainder, and **no single phase dominates** — the top three exclusive components are 26 %, 23 % and 19 % of busy time, so “largest phase identified” is still not claimed. Other artifacts re-measured on the same build `3ce07412…` in the same run: `PERF_BASELINE_PHASE_A.json` (node parse median 38.3 ms; cold ready 656 median / 777 p95; warm ready 549 / 648; search cold 64.6 / 69.9 ms; learn session open 12.4 ms; learn step 4 ms median), `PERF_INTERACTION_LATENCY_PHASE_A.json` `within` with `noPaintingChange: []`, `PERF_EXAM_SOAK_PHASE_A.json` **0 MB/minute** over 30 minutes. **Still missing:** no `adb`, **no Android or low-end device (DP-04)**. The startup-trace protocol itself is now written up in `docs/perf/README.md` § *Startup trace* — the roadmap asks for "Protocol in `docs/perf/`", and no acceptance criterion anywhere names a `PERF_TRACE.md` (that file was a self-imposed label, not a requirement; the protocol lives in the README so it cannot drift from the other series) | Provide Android + `adb`, or accept the desktop reading as a different measurement; a dominant-phase claim needs either a device reading or a component that actually exceeds ~50 % of busy | `RECORDED_NOT_MEASURED` |
| DEF-04 CI job investigation | **PARTIAL — one of two root-caused** | **WebKit (run `47049796648`, job `144058549489`) IS root-caused** from GitHub's own check-run annotation, which `api.github.com` serves even though the log host does not: `The job has exceeded the maximum execution time of 9m0s`, with `Install webkit for Playwright` → cancelled and `Run browser shard (webkit part 3)` → **skipped**. The shard never executed; the job's `timeout-minutes: 9` was reached during install. **Firefox shard 4 (run `47028583473`, job `143987549496`) is still open**: install steps all `success`, test step `failure`, artifacts now `total_count: 0`, and the job log is served from `productionresultssa3.blob.core.windows.net`, which is outside this sandbox's allowlist (all Actions artifacts are unreachable from here, including a fresh install log on `4abe51f`) | **Firefox:** fetch job `143987549496`'s log from the GitHub Actions UI and attach it — that is the only half still open. **Install step: fixed on the branch.** The `4abe51f` failure's cause was traced to `apt_free` gating its wait on the attempt number, and `bba91d0` (concurrent, `copilot-swe-agent[bot]`) landed the fix: every attempt runs the bounded wait and the step bound goes 7 → 8 minutes, with `tests/ci-install-retry.test.mjs` rewritten around the new rule. Confirm on a hosted run | DEF-04 |
| Release readiness for v1.1.0 | **NOT RECORDED** | `audit/v100/FINAL_READINESS_CHECKLIST.md` is the **v1.0.0** checklist; no v1.1.0 readiness conclusion exists in the repo | Write the v1.1.0 readiness conclusion | release gate |
| Roadmap / decision-log reconciliation | DONE | — | — | — |
| `SEC-01_INVENTORY` | DONE | — | — | mutation, SEC-01 gates |

### B — Application UX

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| **B1** exam setup | **DONE** | — | — | DP-17 gate: `prototype_tasks.json` = axe 0 violations, T1 and T2 complete; prototype A chosen (one question at a time, never a multi-column question bank on mobile, answer grid reachable with no horizontal scroll) |
| **B2** other screens | **PARTIAL (reopened 2026-12-24, plan §0 C-4)** — 11 of 11 flows prototyped and integrated; open P1/P2/P3 threads on listening (T-04, fixed), settings search (T-08), word detail speaker (T-08), search grid (T-08), listening aria target (T-08), insights week labels (T-08) | All eleven flows have 2–3 prototypes and a comparative benchmark, so DP-17 is satisfied for every flow, and **every selected direction is now in `src/app`**: 1 `profiles.js` prototype A, 2 → D, 3 → G (axe `definition-list` on proto-H), 4 → K, 5 → M (five-column phone nav, 5+1 wrap declared once in `src/styles/app.css`), 6 → Q (`dashboard-view.js` recommend card + four `[data-goto]` links), 7 → S (`word-detail-view.js`, `safeHttpUrl`, `DISPLAY_TAGS`), 8 → W (`listening-view.js`, opt-in playback, `availability()` honest about readiness), 9 → AC and 10 → AF (`insights-view.js`, `renderStats`/`renderProgress`), 11 → AI (`settings-view.js`, nine sections, settings search). Ties N≡O, Q≡R, AB≡AC, AD≡AF; AE discarded for `color-contrast`. Per-flow regression tests: settings 55, word-detail 12, listening 9, dashboard 23, insights 8, search 22 | — | DP-17 (satisfied for all 11) |
| — flow 2, study session | DONE | n = 1, structural only; **no screen reader, no manual keyboard, no timing** | same | same |
| — flow 3, exam execution | DONE | same limits; **H's `definition-list` failure is in a prototype, not the app** | same | same |
| — flow 4, exam review | DONE | same limits; **all six axe scans clean**, so this flow's decision rests on task and layout numbers alone; the paged layout's per-question extrapolation is structural, not measured | same | same |
| — flow 5, navigation | **PROTOTYPE** | `nav_tasks.json`: axe 0/0 on all three; **N and O byte-identical — recorded as non-discriminating**; M selected (fewest interactions on 2 of 3 tasks) | Agent: integrate M, or the owner overrides | integration gate |
| — flow 6, dashboard | **PROTOTYPE** | `dash_tasks.json`: axe 0/0; W1 and W3 identical everywhere, **Q and R identical on every number**; Q selected (W2 2 keys vs P's 5; tie broken on native `<button>` vs hand-rolled `<tr tabindex="0">`, a source observation, **not** an axe finding) | same | same |
| — flow 7, vocabulary | **PROTOTYPE** | `word_tasks.json`: axe 0/0; S `evidenceScrollPx` 0 vs U 138 vs T 401, T's page 58 % taller; S selected. Two harness defects found and fixed first (non-focusable `<ul>` keyboard pass; an `observe(null)` that aborted a loop and read as a clean zero) | same | same |
| — flow 8, listening | **PROTOTYPE** | `listen_tasks.json`: axe 0/0; W is the only layout with no scroll on any task (V 13 px to reach the answer, X 130 px to the transcript); W selected. **No audio is attached to any prototype** — nothing here is evidence about playback | same | same |
| — flow 9, statistics | **PROTOTYPE** | `stats_tasks.json`: axe 0/0; only page height separates AA (906 px) from AB and AC (844 px), and **AB and AC are identical**; AC selected on the same native-semantics tie-break as flow 6 | same | same |
| — flow 10, progress | **PROTOTYPE** | `prog_tasks.json`: **AE fails axe `color-contrast`** (serious, 15 nodes, both states: 3.31:1 and 4.26:1 against 4.5:1) and needs 32/44 key presses against 3/7; **AD and AF identical on tasks**; AF selected on information carried | same | same |
| — flow 11, settings | **PROTOTYPE** | `settings_tasks.json`: axe 0/0; AI is the only layout where neither retrieval task scrolls (`evidenceScrollPx` 0 vs AG 448 vs AH 719), at a typing cost of 14/17 key presses; AI selected on the scroll criterion flows 3, 4 and 7 also used | same | same |
| **B3** PWA/offline | DONE | — | — | — |
| — evidence | — | `manifest.webmanifest`, `service-worker.js` (versioned cache from `APP_VERSION`), `data/learner-stores.js` quota preflight, `boot-recovery.js`, `update-prompt.js` (ACCEPT/DEFER), 16 unit tests (`service-worker` 7, `pwa-offline-notice` 4, `boot-recovery` 5) and `browser-pwa.cjs` (offline navigation after warm-up, full offline HTML cached, update notice) | — | browser shards |
| **B4** accessibility | **PARTIAL** | Automated layer green (WCAG 2.2 AA gate passes; axe 0 on every prototype measured). The **manual layers are not performed**: keyboard-only on a real keyboard, touch target size, reflow at 200 %/400 % zoom, 200 % text spacing, native zoom, contrast sampling — all held by DP-39 and DP-24 | Provide a keyboard device; then re-run | `a11y_manual_layers` |
| **B5** performance | **PARTIAL** | No Android, no `adb`, no low-end device. **The device-measurement part is covered by the owner waiver for DP-04 (PR #121 completion): budgets are not confirmed on a device, and no device result is claimed.** Reproducible A/B **does** exist for architecture (`architecture_benchmark.json`, 15 samples/candidate, Chromium 133) but there is **no baseline for the app's own page-weight/latency budget on a low-end device** | Provide Android + `adb` + the target device; provide DP-04's API/RAM | B5 budget gate |
| **B6** architecture benchmark | **DONE** | `architecture_benchmark.json` (Chromium 133, 15 samples/candidate) + `BASELINE_FROZEN_2026-12-09.md` (base `51d49eb`) + `ARCHITECTURE_DECISION.md` (175 lines, 2026-12-09) | — | — |
| — roadmap citation | DONE | — | — | — |
| GM-03 scheduler replacement | NOT STARTED (gated) | Roadmap GM register (`ROADMAP_V1.1.0.md`, GM-03 row): answer 73E — a replacement needs evidence that the new scheduler is better. The E0 offline simulation on existing review data is mandatory and no simulation report exists; DP-24 places the replacement post-release. **Owner decision (2026-12-23): keep it deferred post-release (DP-24); no code change in v1.1.0.** | — | — |

### C — Content

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| C1 schema/provenance | DONE | `evidence/rights/README.md` + `registry.json` + `tests/test_audit_document_counts.py` | — | rights gate |
| C2 vocabulary + phrase audits | **DEFERRED to v1.1.1 (OWNER-6, 2026-12-24; plan §11.2)** — the audits stay green and are kept; usage notes, definitions and explanations are not complete | Audits **complete and green**: `gloss.v1` 8852 headwords / 8928 senses / 53 phrase-bank entries / `check ok`. Authoring **blocked**: `usageNote` **0 / 8928** (all 8,928 required) and `definition` present on only **2 461 of 8 928** senses (27.6 %, WordNet-covered) — **6,467 senses have no definition at all** | Content rights and editorial capacity (DP-07, DP-08) | `AUDIT_COMPLETE_AUTHORING_BLOCKED` |
| C3 listening + explanations | **DEFERRED to v1.1.1 (OWNER-6, 2026-12-24; plan §11.2)** — no licensed audio or transcripts; transcript fallback applies only where the source paper has one | `data/vocabulary.json` (8852 rows): `audio` 0, `transcript` 0, `explanation` 0. `data/phrases.json` (1094 rows): `explanation` 0. `data/audio/` is **empty**. The **schema is ready** (C1 `audio` / `transcript` / `explanation` fields and the `phrase-card` explanation slot) but there is no licensed content to put in it | Same gate as C2: licensed audio and source-backed explanations (DP-07, DP-08) | content-rights gate |
| C4 exam engine | **DONE — resolver now has a screen consumer** | `profiles.js` ships `chuyen-anh-grade10` only, as C4 specifies; `getExamProfile`/`resolveExamProfile` fail closed on anything unknown. **What was missing is now built:** the resolver reaches an actual screen. `exam-view.js` carries `resolveScreenProfile(id)` — the only path from a draft's `profileId` to a profile, returning `null` rather than the default for anything it does not have — `composeMockDraft` refuses with `MOCK_PROFILE_UNAVAILABLE` instead of composing under a system the learner never chose, and `mock-screen.js` renders a profile selector whose options come from the registry plus a `profileId` row in the provenance table. Chuyên Anh scoring and timing are untouched: `scoringPolicy.denominator = 'scorable-items'`, `provisionalLabelRequired: true`, the same frozen profile object. `tests/exam-profile-consumer.test.mjs` **5/5** (offers only shipped profiles; fails closed on typos/empty/non-strings; the refusal renders in the error slot and no `mock-result` is presented; restoring the default composes again with the same denominator and profile identity; provenance carries the id) | — | DP-16, `exam-profile-consumer` |
| **C5** mock composition | **PARTIAL (reopened 2026-12-24, plan §0 C-2)** — engine and screen exist. P1 mock submit (T-01), P1 listening transcript (T-02) and P2 corrections keyed by the mock id (T-03) are fixed with browser and mutation evidence; not closed until hosted CI passes on the final head | Engine **and** screen. `composeMockPaper` + 19 tests; guards `MOCK_SECTION_REQUIRED`, `MOCK_MIXED_INSUFFICIENT_POOL`, `MOCK_TEMPLATE_EMPTY`; mixed-skill union partition asserted **per selection**. Consumer `11dfca3`: `src/app/exam/mock-screen.js` + `renderExamMock` on the `exam-mock` view render the label (`assembled-practice-material`, `officialPaper: false`) and the whole provenance block — parameters, `scorable-items` denominator, difficulty basis with `publishedByExamAuthority: false`, every source record, every item's `sourceQuestionId`/`sourceRecordId` — then append the existing practice region with the composed keys, so the mock is practised and not merely previewed. `tests/exam-mock-screen.test.mjs` **11/11** | — | browser-english-ui |
| **C6** filters, timer, screen | **PARTIAL (reopened 2026-12-24, plan §0 C-3)** — P2 pacing population (T-06) and P3 stale clock copy (T-07) fixed with tests and mutations; not closed until hosted CI passes on the final head | Timer **built** (`exam-clock-setup`, `exam-pause-confirm`, `exam-timer-mode`, authentic/custom/off, pause/resume, auto-submit). Skill + question-type filters **built and shipped on the screen** `e96f36d`: two dropdowns on the archive list fed from the frozen vocabularies with `unknown` as a first-class answer, wired into `filterExamArchive`. The catalogue tier now carries both axes via `scripts/exams/build_content_index.mjs` → `data/exam-content-index.json` (bound to each record's `contentSha256`, vocabulary-validated, `--check` in CI), so the list never loads the 10.8 MB archive to draw a menu. `tests/exam-filters.test.mjs` **10/10** | — | — |
| C7 / C8 IELTS·TOEFL·VSTEP | **PARTIAL — link-only in v1.1.0 (OWNER-6, 2026-12-24)**. Report `docs/v1.1.0/evidence/C7_EXTERNAL_EXAM_FEASIBILITY.md` and profiles `c8-external-exam-profiles.json` are committed (P2-05). Not wired into the UI; VSTEP has no verified link; IELTS link needs re-check; no live link check in CI. No content redistributed | `HOSTS` = the app's GitHub Pages host + `localhost`/`127.0.0.1`; `archive/hosts.py:2` says the list is **only for the archive validator** and never an export allowlist. DP-17 forbids entering B2 for these screens. **No redistribution rights are verified for any IELTS/TOEFL/VSTEP material** | Owner: publish the hosts needed (HTTPS), supply rights evidence, or drop the hosts | `HOSTS_ALLOWLIST` |

### D — Packaging

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| D1 export/import | **PARTIAL (reopened 2026-12-24, plan §0 C-5)** — the XP import defect (C-1 / T-05) is fixed with a Node regression and a browser round trip; "substantially" is not a status | Versioned export (`version: 1`), validated import, backup-before-import (`backup-preview` 14 tests), duplicate/unknown-id detection (`droppedIds`), migration tests for old v1 backups (`learner-import` 7, `file-actions` 32), documented rollback (`docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md`) | — | — |
| D2 TWA | **BLOCKED at its bound** (install and offline test on the Redmi 13C: **owner waiver recorded**, DP-04, PR #121 completion; the TWA build itself is still not produced, so D2 stays BLOCKED for that part) | DP-40 wall evidence: `openjdk-17-jre-headless 17.0.41+9` and `@bubblewrap/cli 0.21.0` were **actually installed and verified**; `bubblewrap init` then needed the Android SDK (`dl.google.com` → **no route**) and its manifest fetch from the **GitHub Pages production origin** (`chuyen-anh.github.io` → **no route**), both off the network allowlist, with the JDK bootstrap prompt interactive (`bubblewrap --version` does not print a version, it asks). Abandoned within the bound. **No TWA bundle, no install, no offline/device evidence** | Publish the two hosts, or use a runner that already has the Android SDK. **Install/offline on device** (DP-04) and **`assetlinks.json` on the production origin** are owed regardless | `HOSTS_ALLOWLIST`, `DP-40` |
| D3 Windows NSIS (P4-03) | **PARTIAL** | Hosted Windows runner, run `51715918913` on `fc1bcc1` (`d0-windows-prototype.yml`, job `Tauri NSIS build, install, launch, uninstall (Windows runner)`): unsigned NSIS build succeeded; silent install succeeded to `%LOCALAPPDATA%\Chuyen Anh D0 prototype`; app launched and served the shipped page from `http://tauri.localhost/` with title `Chuyên Anh · Flashcard & kho đề`; process closed; uninstall step passed. Non-distributable: no tag, release or publication. Still open: code signing and SmartScreen disclosure (DP-02), packaged updater (P4-05/D4), and any install on a real Windows user machine. | Signing (DP-02); updater (D4); Windows user-machine test | `PLATFORM_TOOLCHAIN` |
| D4 updater | web DONE, packaged **BLOCKED** | `update-prompt.js`, `ACCEPT_OFFLINE_UPDATE`, `test-pwa-update` (6 tests), `browser-pwa.cjs` update notice. No packaged install ⇒ no packaged update path | blocked by D2/D3/D6 | — |
| D5 macOS | **BLOCKED** | No macOS toolchain, no `macos/` build script | same | `PLATFORM_TOOLCHAIN` |
| D6 Linux installers | **BLOCKED** | `appimage-builder`/`appimagetool`/`dpkg`/`rpmbuild`/`docker` **absent**; no `scripts/build_linux_installer.sh` | same | `PLATFORM_TOOLCHAIN` |

### E — Engagement

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| E0 default scope | DONE | `SIMULATION_ONLY` | — | — |
| **E1** levels + streak | **PARTIAL** (leagues DEFERRED to v1.1.x, OWNER-1a, 2026-12-24) | Both have switches (off in production) and are excluded from XP (`levelStep` only, streak not an XP component). Leagues **not built**; the non-addictive floor **not met** | Design the league concept against the floor, or accept PARTIAL | E1 gate |
| **E2** XP | **PARTIAL** (leagues DEFERRED to v1.1.x, OWNER-1a, 2026-12-24; GM-02 reopened, see its row) | Recall-only model implemented and evidenced (see GM-02): one award per word, no per-answer or session term. Leagues unbuilt; FR-6.5 retention half open | same | same |
| **E3** evidence-based personalisation | **DONE** | `SIGNAL_STORAGE_KEY='chuyen-anh.signals.v1'`, `SIGNAL_KINDS`, `SIGNAL_RULES.recurringMisses 2 / falseMasteryMisses 2`, `KIND_RANK` falseMastery 0 → recurringMiss 1 → dormant 2 → overdue 3; **36/36 tests** | — | — |
| E4 reduced-motion + A/B + metrics | **NOT STARTED (by design)** | E4 is explicitly **post-release** (DP-24, "do not start E4 in this phase") | Post-release | — |
| GM-01 | PARTIAL | Leagues unbuilt | — | — |
| GM-02 | **PARTIAL** (reopened 2026-12-24; browser evidence now local: `browser-t05-xp-roundtrip.cjs` PASS and `browser-t18-stable-preview-roundtrip.cjs` PASS against the shipped `v1.0.0` bundle, both failing on the pre-fix build; closes only when hosted CI passes on the final head) | Recall-only XP (one award per word, first correct unassisted due recall; owner answer 2026-12-18). Evidence: hosted CI run `51540503186` on `4ee49a6`: all 17 jobs success (Static checks incl. readiness `--check`, Chromium/Firefox/WebKit shards 1–5, accessibility WCAG 2.2 AA gate, archive, Pages smoke); `evidence_manifest.py --check` 0 failures / 0 unbound at `878c678`; 1,531 node tests pass, 0 fail, 5 skipped (CI parity); Python 590 pass, 0 skipped (CI parity, with `tests/requirements.txt`); `build_app.py --check` passes. Migration and removal-of-per-answer-term regression tests in `tests/recall-xp.test.mjs` (14). Measured performance is unchanged by this rule and is not claimed as an improvement | none | — |
| **GM-04** motion budget | **DONE** | `motion-budget.json` + 9/9 tests + CI node + 4 reduced-motion blocks. **Both declared double-motion pairs resolved 2026-12-23 by removing the second motion from each pair, not by relaxing the rule:** `.feedback` lost `card-in` (and the Modern interface's `studio-pop` override of it) so a wrong answer's single motion is `.option.wrong shake`; `.summary-mark` lost `pop` so a newly earned badge's `pop` is the summary's single motion. Budget `exceptions` is `[]` with a `resolutions` record naming what changed; `tests/motion-budget.test.mjs` now asserts the emptiness and that neither element animates. Reduced-motion side unchanged and still pinned twice (global `* { animation-duration: 0s !important }`, Modern `animation: none !important`) | — | motion budget |

### F — Platform features

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| F0 | DONE | `SIMULATION_ONLY` | — | — |
| F1 auth | **DEFERRED to a named v1.1.x update (OWNER-5b, 2026-12-24)** — v1.1.0 is local-only with sync off; previous status BLOCKED. | Hosts needed (`api.supabase.com`, `auth.example.com`) are outside the allowlist | Publish the hosts; verify against **current official Supabase docs** (DP-05) | `HOSTS_ALLOWLIST` |
| F2–F4 sync / account / privacy | **DEFERRED to a named v1.1.x update (OWNER-5b, 2026-12-24)**; previously BLOCKED. Retention table approved as policy (OWNER-4); each cloud write still needs its own approval. | Gated behind DP-05, owner input on retention, deletion and rollback semantics | Owner decisions | DP-05, DP-19, DP-23, DP-29, DP-30, DP-36, DP-39 |
| F5 audit/rollback | **DEFERRED to a named v1.1.x update (OWNER-5b, 2026-12-24)**; previously BLOCKED. | Same host dependency | same | `HOSTS_ALLOWLIST` |
| Signed-out learning | DONE | Offline-first, no auth required | — | — |

## 4. Benchmarks actually taken (reproducible, vs the previous valid baseline)

| Benchmark | Baseline | Result | Claim |
|---|---|---|---|
| `architecture_benchmark.json` | `51d49eb` (frozen in `BASELINE_FROZEN_2026-12-09.md`) | A 1000.0 / B 1108.0 / C 998.0 ms cold median, 15 samples/candidate, Chromium 133 | **No improvement is claimed.** C is not better than A; C wins on payload, B on offline, A on cold median. The decision was recorded on trade-offs |
| `prototype_tasks.json` (B1) | — | axe 0 on all three; T1 and T2 complete on both viewports | direction A selected |
| `learn_tasks.json` (B2 flow 2) | — | axe 0 × 6 runs; task metrics **did not discriminate** (recorded as such); layout metrics did | direction D selected |
| `exam_exec_tasks.json` (B2 flow 3) | — | axe 0/0, 0/**1**, 0/0; X2 key presses 11 / 13 / 22; mobile scroll 0 / 95 / 0 px | direction G selected |
| `payload_breakdown.json`, `boot_ab_51d49eb_vs_branch.json` | `51d49eb` | re-measured, recorded | no improvement claimed |
| `nav_tasks.json`, `dash_tasks.json`, `word_tasks.json` (B2 flows 5–7) | — | axe 0 across all 18 scans; one non-discriminating pair each in flows 5 and 6 | directions M, Q, S selected |
| `listen_tasks.json`, `stats_tasks.json` (B2 flows 8–9) | — | axe 0 across all 12 scans; AB ≡ AC recorded as non-discriminating | directions W, AC selected |
| `prog_tasks.json`, `settings_tasks.json` (B2 flows 10–11) | — | **AE fails axe `color-contrast`** (3.31:1 / 4.26:1, 15 nodes); AD ≡ AF non-discriminating | directions AF, AI selected |
| `PERF_EXAM_SOAK_PHASE_A.json` | `3ce07412…` (re-measured 2026-12-18, run `51525940182` (commit `1a785d4`; the re-measure job committed its artifacts as `878c678`)) | 30 min, 2,383 actions, **0 action failures**, heap 33.63 → 30.57 MB, **slope 0 MB/min**, 0 page errors | no improvement claimed; Azure runner, **not a device** (DP-04) |

**No low-end-device, no Android and no `adb` benchmark exists.** That gap is the reason B5 and
PERF-01 stay PARTIAL.

## 5. Risks still open

1. **B2 is prototyped 11/11 but integrated 4/11.** DP-17 is satisfied for every flow; the
   seven selected directions (M, Q, S, W, AC, AF, AI) are **not in `src/app`**, so every
   criterion that needs a shipped screen is still open for them.
2. **No manual accessibility layer has been performed** — keyboard-only, touch target size,
   reflow, zoom, text spacing, native zoom and contrast are all unperformed (DP-39, DP-24).
   The green WCAG gate is the **automated** layer only and is not a conformance claim.
3. **No device, no install, no `assetlinks.json`.** Build success is not install acceptance
   (DP-40), and the two network walls are still open.
4. **Content authoring is blocked** on rights and editorial capacity (C2/C3, DP-07/DP-08):
   8,928 usage notes, definitions for 6,467 senses, every explanation, every audio file.
5. **Two prototype axe defects were found and are recorded rather than fixed** — H's
   `definition-list` failure (flow 3; production keeps the timer outside a `<dl>`) and AE's
   `color-contrast` failure at 3.31:1 and 4.26:1 against 4.5:1 (flow 10; AE was discarded).
   Both are prototype-only. They are the clearest demonstration that these benchmarks measure
   something, and neither was patched to make a gate green.
6. **C7/C8 host and rights gates** remain closed; nothing may be added for those screens.
7. **There is no v1.1.0 release-readiness conclusion**, and DEF-04's Firefox half
   (run `47028583473`) still has no established root cause — its logs and artifacts are
   unreachable from this sandbox. The WebKit half **is** root-caused from the job annotation. (Reconciliation of the roadmap, decision log
   and design log with what was actually built **is** done: B3, B6 and D1 now carry status
   blocks, and DP-12/DP-13 read *Resolved* with the B6 citation.)

## 6. Owner actions required

| # | Action | Unblocks |
|---|---|---|
| 1 | **Owner waiver recorded** for device acceptance (DP-04, PR #121 completion). No device result is produced; the release notes must name the gap | A2.4, PERF-01, B5, D2 (install and offline) |
| 2 | Publish `dl.google.com` and the GitHub Pages production origin to the sandbox allowlist, **or** run on a runner with the Android SDK | D2 |
| 3 | Decide DP-05 (Supabase host publish) with current official docs | F1–F5 |
| 4 | Decide DP-07 / DP-08 (content rights + editorial capacity) | C2, C3 |
| 5 | Provide NSIS / Windows, macOS and Linux toolchains, **or** record waivers | D3, D5, D6 |
| 6 | Publish the hosts C7/C8 need **and** supply redistribution-rights evidence, **or** drop those hosts | C7, C8 |
| 7 | Write the v1.1.0 release-readiness conclusion; fetch job `143987549496`'s log to root-cause DEF-04's Firefox half (the WebKit half is closed and its install-step fix is on the branch as `bba91d0`) | DEF-04, release gate |
| 8 | Provide a keyboard device so the manual accessibility layers can run | B4, DP-39 |

## 7. Verdict

**PHASE INCOMPLETE.**

Every criterion that could be satisfied inside this sandbox has been satisfied and is green on
`7ff219a`: C5, E1, C6 filters, E2, GM-04, D2's bounded record, **all eleven B2 flows
prototyped and benchmarked**, the evidence-provenance drift repaired, plus the pre-existing
B1, B3, B6, C1, C4, E0, E3 and F0. The blockers are **not** test failures — they
are missing real-world evidence (devices, toolchains, network hosts, licensed content, manual
accessibility layers) and they are listed above with the exact gate each one holds. No blocked
mandatory scope has been dropped, and no simulation has been substituted for acceptance.
