# Chuyên Anh v1.1.0 — Phase A report

- **Branch:** `arena/fd7bda2b-chuyen-anh`, from `main` `2035df8`.
- **Specification:** PR #102 head `c8f19fec3ba716415f1eda957eac69666b215e29` docs (`ROADMAP_V1.1.0.md` §9 Phase A exit criteria, `TECHNICAL_DEBT_AUDIT.md`, `PERFORMANCE_AUDIT.md`, `UX_ACCESSIBILITY_AUDIT.md`). PR #102 itself was not modified or merged.
- **Verdict:** current verdict is in §31 (supersedes §9 and §12 where they differ). Phase A is **BLOCKED — NOT COMPLETE**; the blockers are listed in §31.7.

## 1. Scope

In scope (Phase A): test effectiveness and CI reliability (A1), a blocking WCAG 2.2 AA axe gate (A2), a browser performance protocol (A3), verified technical-debt items (A4), privacy/storage/rollback audit (A5), and documentation refresh (A6).

Out of scope and **not done**: PWA/service worker, UX redesign, new exercise types or headwords, exam-content expansion, listening work, APK/AAB/`.exe`, accounts, sync, new telemetry or external services, bundler/TypeScript. `APP_VERSION` (`'v1.0.0'`) and `DEPLOY_HOLD` (`v1.0.0`) are unchanged. No tag, release, artifact or deploy. PR #90 and PR #102 are untouched.

## 2. A1 — Test effectiveness and CI reliability

> **Superseded in part (2026-12-09).** The RT-04 paragraph in this section is corrected by
> `docs/phase-a/RT04_ROOT_CAUSE.md`, which proves what the shard runs, which source line failed,
> and that no per-scenario deadline existed. The deadline gap is now fixed (`boundedScenario` in
> `tests/browser-learning.cjs`, DEF-07) and pinned by two cases in
> `tests/shard-browser-suite.test.mjs`. The matrix below was re-run on this branch: **33/33 killed,
> 0 survived, 0 inconclusive** (the matrix grew from 29 to 33 mutants since this table was written),
> against the new build; evidence `docs/phase-a/evidence/mutation-critical-paths-after.json`.

### Mutation matrix (`scripts/mutation_critical_paths.mjs`)

A targeted, curated matrix of 29 real edits (M01–M46 ids) across the scheduler (`updateProgress`, `isDue`), exam scoring (exemptions, scorable denominator, essay gibberish/unanswered handling, multi-select validation), persistence (staged-write preflight, rollback), and telemetry (client redaction, server body cap, origin and allowlist). Each mutant is a uniquely-anchored edit and must be killed by a named suite.

| Run | Killed | Survived | Inconclusive |
| --- | ---: | ---: | ---: |
| Pre-existing suites only (`--exclude tests/critical-path-invariants.test.js`) | 16 / 29 | 13 | 0 |
| With `tests/critical-path-invariants.test.js` (22 tests) | **29 / 29** | 0 | 0 |
| 2026-12-09 re-run on this branch's build (33 mutants, matrix grown) | **33 / 33** | 0 | 0 |

Evidence: `docs/phase-a/evidence/mutation-critical-paths-before.json` and `…-after.json`.

The 13 survivors before the new suite were: M05 learning→review graduation, M07 mastery gate, M09 isDue boundary, M10 NEW cards due, M11 fast-answer window, M12 difficulty blend, M21 unanswered essay, M23 gibberish essay reason, M24 multi-select validity, M32 preflight margin, M33 rollback, M41 e-mail redaction, M46 oversize body read-stop.

**Important limit:** 29 of 29 is a *curated* matrix. It is not a whole-program mutation score and it is not 100%. The matrix was designed to attack the named critical paths; mutants outside those paths are not measured.

**Harness fixes made while validating the matrix:**
- Copied workspace: the first version missed root-level sources (`Learned_Vocabulary_List.md`, the exam archive), so the baseline failed. Now only the mutable files are copied and everything else is symlinked.
- Load-failure rule: a suite that exits non-zero *without* a failing test (a syntax break in the mutated file) is now **INCONCLUSIVE**, not a kill, and the run exits 2. Verified with a negative control (a syntax-breaking mutant reported `INCONCLUSIVE`, then removed). This is the same defect class as CR-SR5-3 in `DESIGN_LOG.md`.
- Wrong anchors and no-op mutants fixed: M01 (ease anchor), M10 (a mutant that did not change the semantics), M33 (disabled the write loop instead of the rollback).

### New suite `tests/critical-path-invariants.test.js` (22 tests)

Exact-value and exact-transition assertions for the survivors above, plus invalid-import refusal (non-object, wrong app/version, unknown state, >4 MiB), a corrupt-counter load test, the staged-write rollback and preflight, the telemetry redaction and body-size invariants, client/server allowlist equality, and a privacy-text check (see A5).

Two assertions were corrected after the first run, both about my own assumptions, not the code: the essay-gibberish fixture (twelve unique random words are *not* gibberish under the current `uniqueRatio`/`wordCount` gate — see §8) and the telemetry body cap (the observable invariant is bounded work, so the test counts pulled chunks).

### CI wiring

- `ci.yml` `checks` job: the new suite runs in the static Node step; a new step runs the mutation matrix (about 5 minutes).
- `deploy.yml` and `scripts/release_artifacts.py` run the new suite too.
- `audit/v100/FINAL_READINESS_CHECKLIST.md`: the Node row names the new suite (`19`) and the total is updated to `335/335`. This is a readiness **checklist**, not the append-only log; the historical v1.0.0 total of `316/316` is superseded by this row, and the change is recorded in `AGENTS_LOG.md`.

### Firefox shard 3 (run `46583868042`)

**Not resolved; cause unproven.** Shard 3 is lines 1554–2347 of `tests/browser-learning.cjs`. It contains **19 fixed `waitForTimeout` sleeps** and no engine-specific branch, which makes it a plausible timing-flake candidate, but that is a hypothesis. The job logs and artifacts were unreachable from this sandbox (`results-receiver` / blob hosts), and Firefox cannot be run here (the Playwright CDN and `archive.mozilla.org` are unreachable). No rerun was used as a fix, no assertion was loosened, and no test was removed. Replacing the sleeps with condition waits is the next step and needs a Firefox run to validate.

### Chromium browser suites

`tests/run-browser-suites.sh` (Chromium 158.0.8127.0) after the a11y changes: `DONE rc=0`; learning and exam suites pass (exam tables: 24 papers, 791 tables, 2330 headers, 0 nameless). Firefox and WebKit were **not** run locally.

## 3. A2 — Blocking WCAG 2.2 AA axe gate

- **Gate:** `tests/a11y-wcag22-gate.cjs`, axe-core **4.14.0**, tags `wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22a,wcag22aa`. Blocking `accessibility` job in `ci.yml` with **no** `continue-on-error`, 15-minute timeout, uploads the report artifact.
- **Coverage:** 27 states — Learn home and session, exam catalogue/setup/execution, settings; Classic and Modern; light and dark.
- **Result (Chromium 158.0.8127.0):** PASS. **0 axe violations** in 27 states. Evidence: `docs/phase-a/evidence/a11y-wcag22-chromium.json` (re-run for this report).
- **Incomplete (not passes, not violations):** 31 items — `color-contrast` ×27 (gradient backgrounds, undecidable by axe), and `label-content-name-mismatch` ×4 on `#favorite-card` in the Learn session across the four theme/UI states. Both are recorded, not hidden.
- **Non-text contrast (1.4.11):** 44 measurements, minimum **4.59:1**. Failing control borders were replaced by `--control-border` (Classic light `#66796f`, Classic dark `#8fa89e`, Modern light `#6a7593`, Modern dark `#7f8fb0`, with Modern overrides). Before: `--border-strong` on `--surface` was 1.69:1 (light) and 2.48:1 (dark).
- **Text contrast fix:** Modern dark primary (`.btn.primary`, `.brand-mark`) used white text on coral (2.24:1). Changed to dark text (7.35:1).
- **ARIA:** `.card-cefr` given `role="group"` (fixes `aria-prohibited-attr`); favourite glyph wrapped in `aria-hidden`. The gate also asserts there is no `span|div|p[aria-label]` without a role.
- **Keyboard:** 150 presses over 27 stops, no visible-focus failures, no repeated stop. The focus check now requires a solid outline of at least 2 px (alpha > 0 in any notation Chromium returns) or a box-shadow that differs from the unfocused control. A known-bad control (transparent outline, no shadow) must fail, and a known-good control must pass.
- **Reflow at 320 px:** no horizontal overflow across the checked views.
- **Reduced motion:** checked.
- **Positive control:** target-size, colour-contrast, button-name and focus-indicator are each detected (or, for focus, the known-bad control fails and the known-good one passes) on their own isolated page, so the gate is not vacuous.
- **Translucent colours:** control borders and toggle fills are composited over their rendered surface before the 3:1 check, so a near-transparent colour can no longer pass as a high-contrast measurement.
- **Label per audit:** `renderShell()` rewrites `data-ui`/`data-theme` on every view change, so the requested label is re-applied before each audit, not only once.

**Not done / limitations:**
- **Manual screen-reader testing:** not performed (no assistive technology in the sandbox). The gate checks structure, names and roles, not announcements.
- **Manual 24×24 / 44×44 touch-target review on a device:** not performed. The axe `target-size` rule is checked in the positive control only.
- **Firefox and WebKit a11y:** not run locally; CI will run the axe gate on Chromium only.
- **Axe is not full WCAG conformance.** Automated axe results are a subset of WCAG 2.2 AA; this report does not claim conformance.

## 4. A3 — Performance protocol

`scripts/perf_protocol.mjs` and `docs/perf/README.md` define the protocol. Baseline: `docs/perf/PERF_BASELINE_PHASE_A.json` (10 runs; Learn: 10 interactions per run). Environment: Node v22.22.3, Linux 6.1 x64, Intel Xeon @ 2.60 GHz, 2 vCPU, 3.9 GB RAM, Chromium 158.0.8127.0, app 28,279,665 bytes.

| Series | n | median | p95 |
| --- | ---: | ---: | ---: |
| Node parse + evaluate (ms, **Node only**) | 10 | 43.4 | 45.6 |
| Browser cold ready (ms) | 10 | 1121.5 | 1262 |
| Browser warm ready (ms) | 10 | 1044.5 | 1176 |
| Search, first query after load (ms) | 10 | 71.8 | 77.4 |
| Search, warm (ms) | 30 | 63.1 | 70.5 |
| Browser JS heap (MB) | 10 | 92.9 | 92.9 |

Budgets are **provisional** and reported, not enforced; all six are within their limits on this machine.

**A/B benchmark of this branch's change (`scripts/perf_ab_node_parse.mjs`).** The `node` series below measures
ten imports inside one process, so its samples mix a cold first parse (~40 ms) with JIT-warm repeats (~1.7 ms)
and its median is not comparable between runs; comparing two builds with two invocations then attributes
machine drift to the change (it produced +11.8% for a build 4,316 bytes larger). The A/B harness makes each
sample a cold process, alternates the builds per sample, and reports a 95% interval per side. Results at
31 samples per side: before median 39.1 ms, after 40.26 ms, **shift +0.96%, intervals overlap,
`distinguishableFromNoise: false`**; A/A control +0.50%, also overlapping. The change is
**performance-neutral** on this path, and 35 of its 58 added lines are comments. The browser-visible series
(`coldReady`, `warmReady`, `searchCold`, `searchWarm`) shift by ≤2.2% with opposite signs across repeats,
which is the same noise; nothing here is claimed as an improvement. Evidence:
`docs/perf/PERF_AB_NODE_PARSE_PHASE_A.json`.

**Limitations (recorded, not invented):**
- **Android and low-end devices: not measured.** DP-04 (device details) is unknown. No Android conformance is claimed.
- **Exam latency: measured** (real mouse input, sandbox Chromium, 191 next-question and 191 answer turns): handler dispatch median 1.1 ms (next question) and 0.6-6.5 ms (answer); first frame after the click median 20.6-23.1 ms, which is mostly display cadence. Learn per-interaction latency and session open are measured in-page (new-card sessions only, DOM-state proxies). Learn figures are in `docs/perf/PERF_BASELINE_PHASE_A.json`; exam and soak figures in `docs/perf/PERF_EXAM_SOAK_PHASE_A.json`.
- **Memory growth: CLOSED — bounded, and the earlier finding was retracted.** §12.2's "46,366 detached nodes / 205 copies of the search shell" came from a snapshot taken **without a forced GC**, so it counted uncollected garbage as retention. Re-measured with `HeapProfiler.collectGarbage` before every snapshot (A3.2): two independent 30-minute soaks on the final build (`cd259fef19f4…`, 23,888,551 B) — 1,743 and 1,920 cycles, 60 s samples, **0 action failures and 0 page errors in both** — hold post-GC heap at 39.21–42.41 MB, end below start (42.31 → 39.82 MB), global slope +0.0004 and −0.0007 MB/min, and 0.0138–0.0169 MB/min after a warm-up cut (reported separately because the global fit includes the warm-up). Detached DOM **falls** 2,586 → 1,179 nodes and listeners 119 → 102 across the run; snapshots at minutes 1/10/30 show 62 → 65 → 48 detached nodes and 701 → 725 → 441 listeners, i.e. no monotonic growth.
  The one thing that *does* grow is native. `scripts/heap_snapshot_diff.mjs` now separates the two, and both totals are summed over **every** aggregated row, not the truncated display list:

  | Window | JavaScript heap | Native (Chromium-mediated) |
  | --- | ---: | ---: |
  | minute 1 → 10 | −5.46 KB / −280 objects | +1,462.33 KB / +34,332 objects |
  | minute 10 → 30 | +10.82 KB / −1,801 objects | +611.23 KB / +49,216 objects |
  | **minute 1 → 30** | **+5.36 KB / −2,081 objects** | **+2,073.56 KB / +83,548 objects** |

  A **second, independent 30-minute soak on the build that ships this change** (`6874ede8…`, 23,891,618 B,
  1,870 cycles, 0 action failures, 0 page errors, heap 42.53 → 40.00 MB, DOM nodes 2,586 → 1,548) reproduces
  the shape and is stronger in the same direction:

  | Window | JavaScript heap | Native |
  | --- | ---: | ---: |
  | minute 1 → 10 | −1.57 KB / −22 objects | +1,439.72 KB / +33,144 objects |
  | minute 10 → 30 | −21.24 KB / −1,456 objects | +1,917.56 KB / +60,579 objects |
  | **minute 1 → 30** | **−22.81 KB / −1,478 objects** | **+3,357.29 KB / +93,723 objects** |

  In both runs the JavaScript heap **loses** objects and all growth is native; in both, the two halves
  reconcile with the run's total object delta exactly (+81,467 and +92,245), which is what proves the totals
  are exhaustive.

  The JavaScript heap therefore **loses** objects across the run and moves by single-digit kilobytes; it does not grow. The top native growers are all `blink::MediaQuery*`, 32 B each, and the two totals reconcile exactly with the run's total object delta (+81,467), which is what proves both are exhaustive. (An earlier draft of this row cited +40.02 KB / 1 object and +4,482 KB / 110,451 objects; those were sums of the truncated top-25 display list and are corrected here.) These objects are Chromium-mediated CSS, not V8 heap; they stay at **14** in the app across eight controlled probes (300 view switches, 6 papers × 25 question clicks, 60 s of CDP sampling — `documents=1 nodes=2443 listeners=361` identical at every sample), reset to 14 on reload, and the app creates no `<style>`, `<link>` or `insertRule`. They are therefore an artifact of the soak's never-reloaded document, and their production mechanism inside Chromium is recorded as an **open engine question**, not claimed. Evidence: `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` (soak) and the `.heapsnapshot` pairs behind it.
- **Browser process cold start:** not measured; only the per-context cold load is.
- **Firefox and WebKit: not measured.**
- Ready and search times are DOM-settled proxies, not rendered-frame TTI. Search times include the 50 ms quiet period, so they are not comparable with the earlier 3 ms draft.
- The Node parse figure (46.8 ms) is not comparable with the historical 224 ms in PR #102's `PERFORMANCE_AUDIT.md` (a different scope on an earlier build).
- The protocol is not run in CI (it would add cost to every run).

## 5. A4 — Technical-debt items (TD-01…TD-10, Phase A)

| Item | Phase A status | What was done |
| --- | --- | --- |
| TD-01 test effectiveness | **Addressed** | Matrix + 19-test invariant suite; 16/29 → 29/29 on the curated matrix (§2). Not a general mutation score. |
| TD-02 no a11y gate | **Addressed** | Blocking WCAG 2.2 AA axe gate on Chromium; manual limits recorded (§3). |
| TD-03 PR #90 divergent gate | **Not changed by the agent** | PR #90 is left open and untouched. Closing it is a user action (DP-01). |
| TD-04 stale handoff | **Addressed** | `HANDOFF_NEXT_AGENT.md`: 2026-11-08 snapshot marked superseded; current-state pointer added; history preserved (A6). |
| TD-05 performance unmeasured | **Measured, not optimised** | Protocol and baseline (§4). No optimisation was made; the budget is provisional. |
| TD-06 no PWA | **Out of scope** | Excluded by the user for this phase. |
| TD-10 telemetry audit / rollback | **Partially addressed** | Retention claim corrected to the actual behaviour (A5); client/server allowlist pinned; no sync code added; the sync rollback design is **not** written here. |

Regressions found by verification rather than assumed: the retention overclaim (A5) and the 12-word gibberish gap (§8). Each has a test or a recorded decision. No `parseExamQuestions` or `extractExamAnswerKeys` code was changed.

## 6. A5 — Privacy, storage integrity and rollback

- **Retention defect (documentation, corrected):** `PRIVACY.md` said expired records are deleted automatically. The code (`supabase/migrations/20261029_telemetry_ingest.sql`, `20261031_telemetry_hardening.sql`) deletes expired rows **only inside an accepted report**, at most once an hour; there is no scheduler (`pg_cron` is absent; `vercel.json` has no `crons`). With no new reports, expired rows remain until a manual `telemetry.purge_expired()`. `PRIVACY.md` (Vietnamese and English) now says so, and `critical-path-invariants.test.js` pins the claim against the migrations and `vercel.json`.
- **Decision for the user (not made here):** add a scheduled purge (new infrastructure: `pg_cron` or a Vercel cron — a new external service under Phase A rules) or keep the corrected documentation. The agent did not add a scheduler.
- **Consent semantics:** unchanged. Enabling still requires a recorded decision; disabling clears the log.
- **Storage:** the staged-write path (`createWriteStaging` → `commitStagedWrites`) is pinned by new tests: a preflight refusal leaves no key changed (M32); a mid-commit failure restores every key already written and never reports success (M33); a corrupt numeric counter drops only that record (M13). Synthetic data only; no storage schema, migration or backup format changed.
- **Import validation:** refusals are pinned with their exact messages and the 4 MiB bound; a refused payload throws before it reaches storage.
- **Not tested:** the UI import/restore flow end-to-end on a real quota-limited browser profile. Quota behaviour is tested through an in-memory store with a byte limit, not a real browser quota.

## 7. A6 — Documentation

- `HANDOFF_NEXT_AGENT.md`: 2026-11-08 snapshot marked superseded; a current-state pointer added; all history kept.
- `DESIGN_LOG.md` and `AGENTS_LOG.md`: dated entries appended. Earlier entries untouched.
- `AGENT.md`: **not modified.**
- `CHANGELOG.md`: **not modified** (no release entry, per Phase A rules).
- **Process gap:** `AGENT.md` asks for a full read of `DESIGN_LOG.md` (about 2,900 lines) before acting. For this session the file was read only for the relevant decisions (mutation, a11y, privacy, telemetry, CI); a full read was not completed. This is recorded in `DESIGN_LOG.md`.

## 8. Known gaps found during verification

- **Gibberish heuristic (decided and tightened, 2026-12-03):** the user chose to tighten it. `gradeExamEssayRubric` now also returns `gibberish` (`not-prose`) for (a) an ASCII-only response of 12+ words with no common English function word, and (b) any response of 100+ words whose unique-word ratio is at least 0.95. Calibration: 90% of random 12-word vocabulary lists have no function word, while 23 of 975 real ASCII English sentences (12+ words, mostly list-like technical lines) do. Real 100-word windows reach at most 0.98 unique, with p99 at 0.88. Non-ASCII responses (Vietnamese diacritics) skip rule (a). Tests: `critical-path-invariants` M23b–M23d. **Impact:** a small set of list-like English answers that have no function word will now score `incorrect`. This changes grades and is recorded as a deliberate scoring change.
- **Favourite button:** `label-content-name-mismatch` on `#favorite-card` remains incomplete (not a violation) after the glyph was hidden from the accessible name. Not proven fixed.
- **`parseExamQuestions` / `extractExamAnswerKeys`:** untouched.

## 9. Full validation and verdict

| Check | Result |
| --- | --- |
| Node, main CI group (static-app, critical-path-invariants, exam-*, rc10, v100-senses, core-invariants, exam-persistence, audit-scripts) | 338/338 pass, 0 fail, 0 skipped |
| Node, shard/workflow group (`shard-browser-suite`, `fresh-world-failure`, `workflow-injection-scan`, with `yaml` on `NODE_PATH`) | 31/31 pass, 0 skipped |
| Node, telemetry group (`telemetry-api`, `telemetry-entrypoint`) | 23/23 pass |
| Python `discover -s tests -p 'test_*.py'` | 360 run, OK, 9 skipped |
| Exam archive `scripts/exams/test_archive.py` (venv with `requirements.txt`) | 5 OK |
| CI-gate coverage (`test_ci*.py`) | 39 OK (after wiring the new suite into `deploy.yml`, `release_artifacts.py` and the checklist) |
| Mutation matrix | 29/29 killed; 0 survived; 0 inconclusive |
| A11y gate (Chromium) | PASS; 0 violations; 31 incomplete (recorded); min non-text 4.59:1 |
| Chromium browser suites | `DONE rc=0` (learning, exams), run before the review-round gate changes; the hosted CI re-ran them on the PR head |
| Firefox / WebKit browser suites | **not run locally**; CI decides |
| Hosted CI on the PR head | `59e711b`: all 17 checks green; `d564141` had one intermittent Firefox shard 4 failure, unexplained (§10) |

**Verdict: `PHASE A IMPLEMENTED — NOT MERGE-READY`.** Blockers (all still open):
1. Firefox shard 3 failure (`46583868042`) is unexplained; Firefox and WebKit are unverified locally.
2. An **intermittent Firefox shard failure** is unresolved: `browser (firefox shard 4)` failed on `d564141` and passed on `59e711b`, and Firefox shard 3 failed once earlier, all on unchanged browser code. The cause is not identified, and a green run does not prove a fix.
3. Manual screen-reader, device touch-target and Android checks are not performed (DP-04 unknown).
4. The telemetry purge decision (scheduled job vs corrected docs) needs the user.
5. Favourite-button label and gradient contrast items remain incomplete in axe.
6. Telemetry purge: user chose to keep the corrected privacy text (no scheduled purge). Gibberish heuristic: tightened as described in §8.

## 10. PR and CI status

- **PR:** #103 (`arena/fd7bda2b-chuyen-anh` → `main`), OPEN, not merged.
- **Hosted CI on head `4af22ea`** (run `47026823560`): `checks`, `accessibility (WCAG 2.2 AA gate)` and all 15 browser shards passed, **including Firefox shard 3**.
- **Hosted CI on head `d564141`** (run `47028583473`, current head): `checks`, `accessibility` and 14 of 15 browser shards pass. **`browser (firefox shard 4)` FAILED** (job `143987549496`, https://github.com/coderunknow/Chuyen-Anh/actions/runs/47028583473/job/143987549496). The step ran about 6.5 minutes and failed in its test step, so it was not a 9-minute job timeout.
  - **Cause not identified.** The log and artifact blob hosts were unreachable from this sandbox (`EOF`), and the check-run annotations carry only the workflow's shard-map messages. No assertion text is available here.
  - **Browser code is unchanged** between the passing head `4af22ea` and the failing head `d564141`: `index.html`, `tests/browser-learning.cjs`, `tests/browser-exams.cjs` and `tests/run-browser-suites.sh` are byte-identical. The change set touches only the a11y gate, the perf script, the privacy text, the critical-path test, docs and logs. The failure therefore came from variation between runs, not from a code change in this PR.
  - **Pattern:** Firefox browser shards have now failed in two of the runs observed on this branch (Firefox shard 3 on the earlier run `46583868042`, Firefox shard 4 on `47028583473`), each on unchanged browser code. This is consistent with a timing-sensitive or runner-dependent flake, but it is **a hypothesis, not a proven cause**.
  - **Not done:** no rerun was used as a fix, no assertion was loosened, no test was removed, and no `continue-on-error` was added. Reading the failing step's log on GitHub (the job link above) is the next step; it is reachable from a browser even though it was not reachable from this sandbox.
- **Hosted CI on head `59e711b`** (run `47029545011`, a documentation-and-log push on top of `d564141`): **all 17 checks pass**, including `browser (firefox shard 4)`. The browser code is still identical to the failing head, so this shows the failure is **intermittent**, not that it is fixed. The verdict below does not rest on this green run.
- **CodeRabbit:** review requested with `@coderabbitai review`; its check passed on `4af22ea`. Its seven inline findings were verified and fixed in a follow-up commit: the settle clock now includes the quiet period and timeouts are counted as incomplete; the heap budget reports `unavailable` instead of `within` when no samples exist; the a11y gate composites translucent colours; the browser launch is inside the protected scope; the UI/theme label is re-applied before every audit; the focus check rejects transparent outlines and unchanged shadows (with a known-bad control); and the telemetry retention wording describes the hourly bucket.
- **Other automated reviewers:** Codex reported "Failed" (usage limit reached); Copilot could not review (quota exhausted); Qodo is paused (trial ended). These are recorded as limitations and produced no findings.
- The final head SHA and run IDs are listed in the PR description.

## 11. Non-goals

No PWA, no UX redesign, no new exercise types, no exam content or listening work, no packaging formats, no accounts, sync, new telemetry or external services, no bundler/TypeScript, no version or hold change, no deploy, no tag, no release, no change to PR #90 or PR #102.

## 12. Current state (2026-12-04): supersedes the §9 verdict

**[Superseded by §31. The verdict below (PARTIAL) is no longer current; §13 to §30 record BLOCKED — NOT COMPLETE.]**

§9 and §10 describe the state at `59e711b`/`d564141` and are kept as history. The verdict below is the current one.

**Verdict: PARTIAL** (Phase A `PARTIAL`; the Phase A exit gate is not met). Several engineering items are closed and verified, and the hosted CI on `1ce61f8` is green (17/17). Open: the `createApp` decomposition is partial (2,941 lines); exam next-question latency is unmeasured and the 30-minute memory trend is unexplained; the storage, rollback and multi-tab audit (A5) is not done; the manual WCAG layers have not been run; and the DEF-04 root cause is not established. No exit gate is claimed as passed where evidence is missing.

Code head at the time of this section: `87dfc4f` (hosted run `47362778306`, 17/17 success; §12.5). Previous green head: `1ce61f8` (run `47342462759`). Earlier green head: `25a7041` (run `47310622290`). Earlier heads in this pass: `346ea5c`, `e6b6de4`, `3f527ac`, `5716f0e`, `8d89c78` (each recorded in §12.5).

### 12.1 Task status

Status values: DONE (implemented and verified), PARTIAL (some verified, some not), BLOCKED (cannot close without an external input), NOT DONE.

| Task | Status | Evidence and what remains |
| --- | --- | --- |
| **A1** test effectiveness, CI reliability | PARTIAL | Node CI group **367/367** (measured on `a0bc421`; 362 was the count before the exam-controller and module-graph tests). Python `discover` **360 OK**. Mutation 29/29 killed. Browser learning, exams and hostile-input suites PASS on Chromium 158 (unsharded and per shard). Hosted Firefox and WebKit: green on `25a7041`. Intermittent historical failures remain unexplained (DEF-04). |
| **A2** WCAG axe gate (automated layer) | PARTIAL | Blocking gate PASS on Chromium: 27 states, 44 contrast measurements (minimum 4.59:1), 0 axe violations. Hosted accessibility job green on `25a7041`. Screen-reader and touch-target layers are **not run** (§12.3). |
| **A3** performance protocol | PARTIAL | Protocol reproducible (`scripts/perf_protocol.mjs`). Startup decomposed (PERF-01). Boot-under-throttle measured (see below). Exam latency measured with real input (dispatch median 1.1 ms next question, 0.6-6.5 ms answer; first frame ~21-23 ms). Memory: 12-minute soak with unexplained heap trend (+0.23 MB/min); detached search-shell DOM open. |
| **A4** technical-debt remediation | PARTIAL | Verified TD items fixed earlier. `highlightMatch` sentinel defect fixed (§12.2). Exam controller extracted (`src/app/exam/exam-view.js`). Learner-import commit extracted (`src/app/storage/learner-import.js`, 5 Node tests with a negative control). `createApp` closure reduced from 3,472 to **2,941 lines** (`src/app/app/main.js`); state, store, UI and application components **NOT DONE**. |
| **A5** privacy, storage, rollback | PARTIAL | Covered by existing suites (`telemetry-api`, `telemetry-entrypoint`, `exam-persistence`, `critical-path-invariants`) and the exam-controller reload regression. Not re-audited end to end. |
| **A6** documentation refresh | PARTIAL | This section, the roadmap status block, and the logs. Other documents still describe earlier states where noted. |
| **A7 / DEF-01** import rejects valid backups | DONE | Stale ID with an invalid state is accepted and counted (`skippedUnknownIds`); a malformed entry inside the current deck is still rejected (fail-closed). Pinned in `tests/critical-path-invariants.test.js`. |
| **A9 / DEF-05** readiness counts generated | DONE | The checklist's Python row states the collected `discover` total (360) and its PASS total is assembled from the measured run plus the checklist-reading tests, which `--check` runs against the file. The Node row is generated under CI conditions (`CI=true`, pinned `yaml@2.9.1`), where workflow-injection-scan runs 22 tests. The gate runs in the `checks` job and passed on `1ce61f8` (run `47342462759`). Status history: marked DONE at `df82e6d`, but the Python row was then typed by hand outside the generated block. The generator first ran in CI on `4b0fa19` and `0f5e8d6` (runs `47338212253`, `47339789452`), which failed on the archive dependencies and the injection parser; both are fixed and the head above is the first green run of this gate. |
| **A10 / DEF-04** CI browser cancel and Firefox shard failures | **BLOCKED** | The historical root cause (`662362c` WebKit cancel; `d564141` Firefox shard 4) is **not established**. Separately, a reproducible Firefox part 5 failure on `e6b6de4`–`8d89c78` was **found and fixed** in this pass (§12.2). That fix does not explain the historical failures. |
| **A11 / SEC-01** innerHTML audit | PARTIAL | Of 32 sinks (31 `innerHTML` + 1 `outerHTML`; register `docs/phase-a/sec01-innerhtml-register.json`, enforced by `tests/sec01-html-escaping.test.js`, 14/14): **16 runtime-verified** with a real-browser hostile-input suite and a negative control for each path: sinks 7, 10, 12, 24 (`browser-sec01-learn-hostile.cjs`); sink 11 (`browser-sec01-ambiguous-hostile.cjs`); sinks 13 (match feedback, `browser-sec01-match-hostile.cjs`), 15 (dashboard history rows, `browser-sec01-dashboard-hostile.cjs`), 22 and 23 (phrase search and practice, `browser-sec01-phrase-hostile.cjs`), 26 (exam load error, `browser-sec01-exam-error-hostile.cjs`), and the learner-typed exam response. **16 static-reasoned**: constant, numeric, or fixed-copy markup with no learner or stored text in it. The code-level invariant for those sites is now written: `scripts/sec01_invariants.mjs` re-reads the shipped source, expands each static site's recorded list to its 339 outermost `${…}` slots and proves each one from the code (literal, number, escaped, `translateUiText`, or a helper proved recursively from its own body with this call's arguments bound). **280 of 339 slots are proved** (36 number, 155 literal, 36 escaped, 51 trusted helper, 2 fixed copy); **41 slots (59 rows) are frozen in `EXCEPTIONS`** with the reason the classifier could not prove them — mostly parameters whose callers are not all visible and runtime object handles such as `data.vocabulary`, `previousPaper` and `rendered.html`. `tests/sec01-invariants.test.mjs` (6 tests) fails when a slot is neither proved nor excepted, when an excepted slot disappears from the source, or when the list grows past 45 entries, and its two negative controls inject a raw `${entry.word}` and remove an escaper from `sessionCard()`. Writing it also fixed a real hang in `scripts/sec01_interpolations.mjs`: the string scanner had no end bound, so a regex literal containing a quote (`replace(/[&<>"']/g, …)` in `escapeHtml`) spun forever. **0 static-not-runtime.** Negative controls disable `escapeHtml` for the whole served page (and, for sinks 15 and 26, the sanitizer or id guard on that path); they show the harness detects unescaped output on each path, not one sink in isolation. The new suites (13, 15, 22, 23, 26) passed Chromium locally and passed in hosted run `47483269147` on Chromium, Firefox and WebKit (Part 5); the hosted pass does not replace a logged per-engine result. |
| **PERF-01** startup decomposition and optimisation | PARTIAL | Trace-level decomposition done; one confirmed bottleneck reduced (§12.2). Exam latency measured with real input. Long-session memory **open** (detached search-shell DOM, no established cause). |
| **ARCH / modularisation** | PARTIAL | 28 ES modules and a deterministic build. Module graph validated (`scripts/validate_module_graph.py`): 7 import cycles are reviewed and allowlisted, and a new cycle fails the build. `createApp` remains one closure of 2,940 lines. |
| **Build pipeline** | PARTIAL | Compact data embedding (`scripts/build_app.py`); `--check` and module checks pass; the build refuses a graph that fails validation (negative controls in `scripts/graph_checks/`, run by `ci.yml` and `deploy.yml`). Stale-output detection is `--check` only; wiring the full stale-output check into a separate CI step is **NOT DONE**. |

### 12.2 What changed in this pass, with evidence

- **Exam controller extracted.** `src/app/exam/exam-view.js` holds `createExamController`. Its `reloadResults()` reloads both attempts and results. The old code read attempts once at boot, so a result written by another tab stayed hidden until a reload. Five Node tests cover it (`tests/exam-view-controller.test.mjs`); removing the attempts reload fails three of them.
- **Dead code and imports.** 48 unused named imports and several dead locals removed. Two imports that the prune had wrongly removed were restored, and the lint check caught it.
- **Module graph gate.** `scripts/validate_module_graph.py` checks manifest completeness, import and export consistency, flattening name collisions, implicit cross-module references, and import cycles against a reviewed list (7 cycles). It runs before every build. Five negative controls seed one defect each and require rejection (`scripts/graph_checks/module_graph_negative_controls.py`, 6/6). The controls are kept outside the Python `discover` total, which `CHANGELOG.md` pins at 360.
- **SEC-01 runtime test.** `tests/browser-hostile-input.cjs` replaces the meaning of one shipped single-sense headword with hostile markup (the record is located by its exact serialized form and must be unique), then searches for it. The check is that no element, handler, dialog or page error results, and that the text is shown as text. Seven hostile queries run in vocabulary and phrase search.
- **Firefox part 5 failure (reproducible, fixed).** Hosted `firefox shard 5` failed on `3f527ac`, `e6b6de4` and `5716f0e`. Annotations added in this pass named the cause in turn: the suite (`tests/browser-hostile-input.cjs`), then `page.waitForFunction: Timeout 30000ms exceeded` (a wait I had added), then `AssertionError: search, control characters: the field keeps the typed text`. The wait was removed. The round-trip check now covers printable queries only: Firefox did not keep the NUL and C0 control characters in the `<input>` value, while Chromium did. Inertness still runs for every query. Head `25a7041` is 17/17 green. This is evidence, not a general claim about Firefox input normalization.
- **Boot under throttle (measured on this host).** `scripts/measure_boot_under_throttle.cjs` measures reload-to-priority-button-visible, the wait several browser scenarios depend on. Results (Chromium 158, 3 runs per level, 2 vCPU host): 1× median 728 ms (p95 753); 4× median 3,482 ms (p95 3,669); 8× median 7,090 ms (p95 7,336). A 30 s wait would need a slowdown near 40× to fail from boot time alone, so boot time does not explain the historical timeouts.
- **Shard isolation (measured).** Each of the five Chromium shards was run alone (`tests/run-browser-suites.sh`, `PART=n`): all five pass (durations about 40 s to 140 s). No shard depends on state from another.
- **DEF-04 (historical logs).** Unchanged from the earlier pass: `47049796648` (`662362c`) webkit shard 3 cancelled during the Playwright install after 5 min 56 s; `47028583473` (`d564141`) firefox shard 4 failed in its test step. The raw logs and the browser-log artifacts for those runs are not reachable from the sandbox (the blob host returns EOF or is unreachable). The root cause is not established. A green rerun is not a root cause. The CI step now names the failing suite and first assertion in the job annotation, so a future occurrence is readable without the blob host.
- **A1 re-investigation (this pass, 2026-12-05).** (a) The Firefox failure in the mandate (`browser-learning.part4.cjs:628`, `RT-04`, waiting for `[data-session="priority"]`) cannot be matched to this repository: no file of that name exists at any commit or ref (`git log --all -S` is empty), and `tests/browser-learning.cjs` line 628 is an unrelated favourites assertion. The job log that names it is unreachable, so the discrepancy is not explained; the root cause is not established. (b) Run `47028583473` job `143987549496` and run `47049796648` job `144058549489` still return only metadata: the results receiver and blob host fail (EOF). (c) Job metadata for `144058549489`: the browser job has `timeout-minutes: 9`, and the same job runs checkout, npm install, `playwright install --with-deps webkit` (which installs system packages), and the shard. The cancellation at 9 min 05 s is consistent with the job limit being reached during install. This is a hypothesis: the logs that would confirm it are not reachable. The install step now has its own 5-minute bound (`a132731`), so a slow install fails visibly, but the bound is not shown to fix the stall.
- **SEC-01 sanitizer.** `highlightMatch` used NUL and SOH as sentinel characters, so stored text containing them produced a stray `<mark>`. It escapes each segment and adds the markers between segments. Probe: `"a\u0000b"` previously gave `a<mark>b`; it now gives `a\u0000b`.
- **PERF-01 (trace-level, earlier pass).** `scripts/perf_trace_startup.mjs` attributes main-thread time between navigation start and `perf-trace-ready`. The embedded data was about 97% of the file, and the pretty-printed blocks made the parser scan about 4 MB of indentation. Compact embedding reduced the payload. The table below is the measured before/after on this host, 5 interleaved rounds of 10 cold loads per variant (n = 50 per variant).

  | Series | Before median / p95 (ms) | After median / p95 (ms) | Median change |
  | --- | --- | --- | --- |
  | Ready window (navigation start → search visible) | 1129.3 / 1272.9 | 1065.7 / 1207.8 | −5.6% |
  | Main-thread busy time in the window | 1029.3 / 1180.6 | 991.5 / 1080.4 | −3.7% |
  | `ParseHTML` self time (the bottleneck) | 354.0 / 381.8 | 289.6 / 319.8 | **−18.2%** |
  | Payload (`index.html`, bytes) | 28,283,062 | 23,824,607 | −15.8% |

  Every round improved on the window median. This does not reach the 20% aim on the window; it is 18% on the bottleneck. The aim is not a target this report claims. Environment: 2-vCPU sandbox, Chromium 158.0.8127.0 headless (a `@sparticuz/chromium` build, because the Playwright CDN is unreachable), Node v22.22.3. Not a device measurement (DP-04). The current build is 23,825,358 bytes after the refactor; it has not been re-benchmarked since the refactor, so the table is not claimed for the current head.
- **Build and data.** Only serialization changed, not content. `embed_vocabulary.py`, `embed_phrases.py` and `build_app.py --check` agree. The build is deterministic: rebuilding gives the same 23,825,358 bytes.

### 12.3 Blockers and what is needed

1. **DEF-04 root cause (BLOCKED).** Needs either one occurrence of the historical failure read from a job log or artifact, or read access to the GitHub results blob store from a host that can reach it. The sandbox cannot. The new annotation names the suite and assertion on every future failure.
2. **Manual WCAG layers (external).** Screen-reader pass and touch-target checks have not been run. Schedule: the owner or a tester assigns a session before the Phase B redesign gate. No automated result substitutes for them (answer 75).
3. **Low-end Android and device acceptance (DP-04).** Device model, OS and RAM not supplied. Blocks device-specific acceptance only, not the remaining Phase A work.
4. **Firefox and WebKit local reproduction.** No Firefox binary is installed and the Playwright CDN is unreachable from the sandbox. Firefox and WebKit results come from hosted CI only.

### 12.4 Remaining engineering work

- **`createApp` decomposition.** `src/app/app/main.js` is 2,941 lines, still one closure. The exam controller is out. The remaining work is to separate state, store, UI and application components without splitting by line count. Not done; the architecture claim is not satisfied.
- **Memory trend.** Exam latency is measured on this sandbox only (see the A3 row). The heap trend (+0.23 MB/min over 12 minutes) and the detached search-shell DOM have no established cause. Forced-GC probes do not show retained growth for navigation or exam workloads; the learn-session workload is untested under forced GC.
- **Runtime hostile coverage for the 10 learn-flow and closure-internal sinks marked `NOT RUNTIME` in the register.** The learn flow picks question modes at random, so a deterministic hostile driver is not yet written. Classification is by reading.
- **Stale-output detection as its own CI step.** `build_app.py --check` already fails on a stale `index.html` (and the module-graph gate runs first), and the report names the file. A separate, named step for stale generated artifacts beyond `index.html` (the embedded audit and checklist files) is not done.

### 12.5 Hosted CI

- **Head `a132731`** (run `47476218903`): 17/17 success (CI cache, install bound and path filter; WebKit shard 3 included, one run).
- **Head `9421e06`** (run `47478105052`): 17/17 success (exam latency and memory record; documentation).
- **Head `02785ca`** (run `47483269147`): 17/17 success. Adds the SEC-01 runtime suites for sinks 13, 15, 22, 23 and 26 (Part 5, all engines).
- **Head `b600372`** (run `47281254806`): 17/17 success. Earlier heads are in §10 and the git history.
- **Head `346ea5c`** (run `47305173728`): 16/17. Failed job: `browser (firefox shard 5)`.
- **Head `e6b6de4`** (run `47306345486`) and **`3f527ac`** (run `47307528205`): same failure, same job.
- **Head `5716f0e`** (run `47308516639`): same failure; annotation: `page.waitForFunction: Timeout 30000ms exceeded`.
- **Head `8d89c78`** (run `47309657406`): same job; annotation: `AssertionError … search, control characters: the field keeps the typed text`.
- **Head `25a7041`** (run `47310622290`): **17/17 success**, including `checks`, `accessibility (WCAG 2.2 AA gate)`, and all 15 browser shards on Chromium, Firefox and WebKit.
- **Head `4b0fa19`** (run `47338212253`): 16/17. All browser and accessibility jobs passed; `checks` failed at `Check readiness checklist counts (DEF-05)`. Cause (reproduced locally with the system interpreter): the archive suite needed PyMuPDF, which the checks job did not install.
- **Head `0f5e8d6`** (run `47339789452`): 16/17. Same step. Cause (reproduced with `CI=true`): the injection-scan test needs the pinned `yaml` parser under `CI=true`, which the readiness step did not expose.
- **Head `1ce61f8`** (run `47342462759`): **17/17 success**, including `checks` (all steps, including readiness, mutation, injection and telemetry), `accessibility (WCAG 2.2 AA gate)`, and all 15 browser shards on Chromium, Firefox and WebKit.
- **Head `87dfc4f`** (run `47362778306`): **17/17 success**, all jobs including `checks`, the accessibility gate and the 15 browser shards. This run includes the sink 11 suite (Part 5) and the soak-script commit. Code diff from `1ce61f8`: `bdf2cef` (sink 11 suite, register rows, learn introduction assertion, wiring) and `cc57b8c` (`scripts/perf_exam_soak.mjs`, `docs/perf/`).
- One green run confirms the head passes once. It does not establish that the intermittent historical Firefox failures (`d564141`) or the WebKit cancel (`662362c`) are fixed (see DEF-04, BLOCKED).

## 13. Pass of 2026-12-05: DEF-04 instrumentation, A5 probe fix, A2 favourite name, accessibility install

Supersedes §12 where they differ. Verdict: **BLOCKED — NOT COMPLETE** (see 13.5).

### 13.1 Commits on PR #103 (this pass)

| Commit | Change |
| --- | --- |
| `194cc69` | A5: the quota preflight never writes onto a key that already holds a value. Test `AUDIT-1 restore leg` rewritten: it had pinned deletion of the stored value. |
| `339d235` | DEF-04: `waitForPrioritySession()` records the state behind a priority-session wait failure, then rethrows. Used at the seven RT-04 waits. `LAYOUT` in `scripts/shard_browser_suite.mjs` shifted by the 23 inserted lines. |
| `02193c3` | A2: `#favorite-card` name comes from visually hidden text, built the same way on first render and on the live toggle. |
| `058d6d9` | CI: the accessibility job's Chromium install gets the browser cache, a 5-minute bound and an uploaded log, matching the browser matrix. |

### 13.2 Measurements (evidence is in the commit messages and the runs below)

- **A5 probe.** Before: a failed restore of an occupied probe-name value called `removeItem`, so the stored value was lost. The old test asserted that loss. After: the probe writes only to an empty candidate (`__chuyen-anh.import.probe`, then `.1` to `.7`) and removes only what it created. `tests/static-app.test.js` 156/156 on the rebuilt bundle. Negative control: the rewritten test fails on the previous bundle at `probe must not write onto the occupied probe name`.
- **DEF-04 Firefox (not fixed; cause not proven).** Historical failure: `47028583473` (`d564141`), job `143987549496`, shard 4. Raw logs are unreachable from this sandbox (`results-receiver.actions.githubusercontent.com` and `productionresultssa3.blob.core.windows.net` return EOF / 000, re-tested 2026-12-05). Local Chromium 158, part 4 of the current source: `SHARD 4/5 PASS: chromium 158.0.8127.0` (phases 139.8 s). A 20-run probe of the RT-04 config on Chromium showed the priority session on every run, including with fixed clock dates 2026-10-13, 2026-12-03, 2027-01-15 and 2026-12-03 23:30 UTC. Hosted Firefox shard 4 on the instrumented code passed in `47509397319` (`339d235`, job `145640956452`, 5 min 40 s) and `47511130449` (`058d6d9`, job 145646407003, 2 min 47 s for the shard step). Two passing samples do not prove a fix. The cause remains open; the diagnostic now records the storage, session and chip state if the wait fails again.
- **DEF-04 WebKit.** Historical: `47049796648` (`662362c`), job `144058549489`, cancelled at `playwright install --with-deps webkit` after 9 min 05 s. Current warm-cache installs: WebKit 34 s in `47509397319` (shard 1) and 31 s in `47511130449` (shard 3). **Cold-cache duration is not measured**: the cache key is unchanged, and a cold run needs a key change that has not been made. The 5-minute bound and the per-engine cache are the current design; `--with-deps` apt cost is not covered by the cache.
- **Accessibility install (new finding).** Run `47510098403` (`02193c3`): the accessibility job failed at `Install Chromium for Playwright` after 37 s with no readable log, so the WCAG gate did not run. That step was the only browser install with no cache, no bound and no log. Fixed in `058d6d9`; `47511130449` ran the gate in 32 s with the cache restored (install 14 s).
- **A2 `#favorite-card`.** Local gate on Chromium 158 (`tests/a11y-wcag22-gate.cjs`): `label-content-name-mismatch` 4 → 0. The gate reports 27 states and 44 contrast measurements, with `incompleteTotal` 27, all `color-contrast`.
- **Remaining A2 incompletes.** The 27 `color-contrast` incompletes are gradient backgrounds that axe cannot decide. They are **not resolved**: no gradient-stop evaluator exists yet, and this pass did not measure them.
- **Python count.** `tests/test_ci_gate_coverage.py::test_the_python_total_in_the_report_matches_the_discovered_suite` fails when run directly (`358 != 360`) at `5f15625` as well as at `02193c3`. Under `python3 -m unittest discover -s tests -p "test_*.py"` (how CI runs it) the total is 360 and the suite passes (360 run, 9 skipped, OK). This is a harness defect in how the count is taken; the stated total stays at 360.

### 13.3 Corrections to earlier text

- "Historical logs are unreachable" is still true **from this sandbox**. It is not a reason to stop: the analysis uses hosted diagnostics and the job annotations. Owner action to close DEF-04: download the logs for job `143987549496` (run `47028583473`) and job `144058549489` (run `47049796648`) from the GitHub Actions UI, and attach them to the report.
- **Generated shards.** `tests/browser-learning.partN.cjs` is not tracked. `tests/run-browser-suites.sh` generates it at runtime with `scripts/shard_browser_suite.mjs`. A failing line such as `part4.cjs:628` refers to the generated file. `LAYOUT` maps those lines to `tests/browser-learning.cjs`, and `--check` verifies the mapping.
- The claim that Firefox failed in `tests/browser-learning.part4.cjs:628` is correct for the generated file only. Line 628 of the generated file is the RT-04 priority wait; the source line numbers moved by +23 in `339d235`.

### 13.4 Not done in this pass (state, not intention)

- **A4 `createApp` decomposition:** not started. `src/app/app/main.js` is unchanged in structure (2,941 lines inside `createApp`).
- **SEC-01 static-reasoned sinks (16):** no new code-level invariants were written in this pass.
- **A5 wider fault injection** (quota, unavailable storage, corrupted records, multi-tab, interrupted import): not extended beyond the probe fix.
- **Memory:** no new soak. The 12-minute and 30-minute figures in §12 stand as recorded; the cause is not established.
- **PERF-01 post-refactor benchmarks:** not run, because the refactor is not done.
- **Build integrity:** the evidence files (`docs/perf/*.json`, `docs/phase-a/evidence/*.json`) record no build hash or byte count, so a stale check cannot be built from existing metadata. Generators need a binding field first. The `--check` coverage for generated outputs is unchanged.
- **Manual screen-reader and touch-target sessions:** OWNER-BLOCKED. No owner or tester is assigned in this repository's records.

### 13.5 Verdict and hosted CI

**BLOCKED — NOT COMPLETE.** Open blockers: the DEF-04 Firefox cause (needs owner log download or a reproducing hosted failure), the WebKit cold-cache duration, the A4 decomposition, SEC-01 static invariants, the gradient contrast incompletes, the memory cause, PERF-01 post-refactor benchmarks, and the manual layers (owner-blocked).

Hosted CI on the code commits of this pass: `47509397319` on `339d235` (all jobs success), `47510098403` on `02193c3` (accessibility install failure, fixed), `47511130449` on `058d6d9` (all jobs success). The final HEAD and its run are recorded in the PR body.

## 14. Pass of 2026-12-05 (second): rendered contrast for the axe-undecidable nodes

Supersedes §13 where they differ. Verdict: **BLOCKED — NOT COMPLETE**.

### 14.1 Repository recovery (verified, not assumed)

The local branch ref had again reset to the base commit `2035df8` with the PR tree in the working directory. A backup was taken first (`worktree_pre_19ecfd9_*.tgz`). All 652 tracked entries of `19ecfd9` matched the working tree byte-for-byte, then the branch was moved with a mixed reset. No file content changed.

### 14.2 Commit of this pass

| Commit | Change |
| --- | --- |
| `f4eed7f` | A2: `tests/a11y-rendered-contrast.cjs` measures every colour-contrast node axe leaves undecidable, from painted pixels. `tests/a11y-wcag22-gate.cjs` fails on any undecidable rule other than colour-contrast, on any unmeasured target and on any failing run, and runs a six-fixture control. `.about-logo` dark-theme ink fixed (a real failure found by the measurement). |

### 14.3 Method

- For each target: scroll it into view, record every text run's viewport rectangle and its ORIGINAL colour, font size, weight and effective opacity; hide all text; take one viewport screenshot; decode it in a blank page; blend each text colour (alpha included) over each background pixel in each run; score the worst pixel. Threshold 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold).
- A first version used one full-page capture. It mis-placed fixed layers and reported a false failure (dark background at a favourite-star glyph). It was replaced before this commit; the replacement is what the gate runs.
- The gate runs the six-fixture control first (bad and good gradients, translucent 25% and 90% black, 14 px grey at 3.5:1 which must fail because it is not large text). A control mismatch fails the gate.

### 14.4 Measured results

- **Local Chromium 158 (sandbox):** `27 states, 44 non-text contrast measurements, 484 axe-undecidable text runs measured from painted pixels (0 failing)`, gate runtime 73 s. Before the `.about-logo` fix the same method failed `.about-logo: 2.28:1 < 3:1 on "CA" (text rgb(255,255,255) over rgb(154,165,255))` in Classic dark, and the original stylesheet still fails it (re-run on `HEAD` styles). The fix is therefore needed, not cosmetic.
- **Hosted CI `47523856164` on `f4eed7f`:** completed, success, 17/17. Accessibility step: Chromium install 14 s, gate 103 s.
- **Not claimed:** axe itself still reports these nodes as incomplete. The pass comes from the rendered measurement, which is an additional gate, not an axe pass. It covers only the states the gate visits and device scale 1.

### 14.5 Corrections

- The "historical logs are unreachable" statement is still true from this sandbox: re-tested 2026-12-05, `results-receiver.actions.githubusercontent.com` and `productionresultssa3.blob.core.windows.net` return 000, and `gh api …/jobs/143987549496/logs` fails. The check-run annotations contain only the workflow's shard-map notices. DEF-04 therefore still lacks the historical failure text; this is an external access blocker, not a passing result.
- §13.2's statement that the favourite-star contrast needed no change stands only because the viewport measurement passes; the full-page capture that suggested a dark background was an artefact, now documented in §14.3.

### 14.6 Still open (not done in this pass)

1. **A4 `createApp` decomposition:** not started. `src/app/app/main.js` still contains `createApp` (2,950 lines in the file).
2. **SEC-01:** the static-reasoned invariants and the 32-sink re-audit are not done in this pass.
3. **A5 fault-injection matrix:** only the probe-key fix (§13.1) is in place. Quota, throwing storage, partial writes, rollback failure, corrupt imports, multi-tab conflicts and interrupted restore are not all covered by a matrix.
4. **DEF-04 Firefox root cause:** not proven; historical logs unreachable from here (§14.5). Hosted Firefox shard 4 passed in `47509397319` and `47511130449` on the instrumented code. Two passes do not prove a fix.
5. **DEF-04 WebKit cold-cache timing:** not measured; warm installs measured at 31–34 s.
6. **Memory:** no new long-session or heap-snapshot run in this pass; the cause is not established.
7. **PERF-01 post-refactor benchmarks:** not run.
8. **Build integrity:** evidence files are not yet bound to source/build SHA-256 and byte counts. Stale-output checks beyond `index.html` are not added.
9. **Manual screen-reader and touch-target sessions:** OWNER-BLOCKED. No owner or tester is assigned in the repository records. No result is claimed.
10. **Python direct-run count:** `tests/test_ci_gate_coverage.py` fails when run as a script (358 vs 360) at `5f15625` as well as now; under `discover` the total is 360 and passes. Known harness defect, not fixed.

### 14.7 Verdict

**BLOCKED — NOT COMPLETE.** The completion gate requires items 1–8 above; none of them is closed by this pass, except the gradient-contrast part of A2 (decided by measurement, §14.4).

## 15. Pass of 2026-12-05 (third): memory root cause, hosted checklist fix, accessibility plan

### 15.1 Commits on PR #103 (this pass)

| Commit | Content |
|---|---|
| `e78cb79` | Memory: harness-induced growth identified; corrected 30-minute soak; `docs/perf/MEMORY_ANALYSIS.md` |
| `52597ea` | DEF-05: regenerated readiness Node row (hosted run `47529452925` failed on a stale order) |
| (this commit) | A2: `docs/phase-a/ACCESSIBILITY_VERIFICATION_PLAN.md` (plan and template; no manual result) |

### 15.2 Memory (workstream 5): what is established

- **Fact:** Playwright `waitForSelector` on a re-rendered search field retains about 1,500 DOM nodes per cycle
  (probe: 1,818 → 88,938 nodes in 60 cycles). The same navigation with in-page waits is flat (1,818 → 1,818).
- **Fact:** The 12-minute soak with the old waits grew (DOM to 392,627 nodes; post-GC slope +0.29 MB/min). With
  polled waits, the 12-minute soak is flat (slope −0.02 MB/min) and the 30-minute soak is flat (2,058 cycles,
  0 action failures, 0 page errors, post-GC heap 39.22 → 39.79 MB, fitted slope +0.018 MB/min).
- **Fact:** The minute-1 → minute-11 snapshot diff shows detached DOM 5,053 → 56,295 with the old waits and
  64 → 65 with polled waits; the old run's retainer path begins at a harness-held Global handle.
- **Hypothesis (not proven):** the retention is Playwright's wait mechanism. The controls support it but Playwright
  source was not inspected.
- **Not claimed:** an application-side memory fix. The app was not changed for memory; the earlier "app leak" reading
  is withdrawn.
- **Open:** the PERF-01 `performance.memory` increase (+6.2%, 77.6 → 82.4 MB) is a separate measurement and remains
  unexplained.

### 15.3 Hosted CI and the checklist (workstreams 8 and 9)

- Hosted run `47529452925` on `53af31a` failed only on `Check readiness checklist counts`. Cause: the Node row listed
  the same 21 files in an unsorted order that the generator does not produce. Fixed in `52597ea`; the measured Node
  total is 453/453 (unchanged).
- Discovery: with `tests/requirements.txt` installed (as CI does), `python -m unittest discover` gives 360 OK with
  0 skipped. Without PyYAML, the 9 `telemetry_smoke` tests skip; the sandbox's default `python3` lacks PyYAML, so
  that is a local environment fact, not a CI result.
- Archive tests: 5/5 with `scripts/exams/requirements.txt` installed in a venv (the earlier failure was the missing
  dependency in the sandbox).

### 15.4 Still open after this pass (not done)

- A4 `createApp` decomposition: no further change in this pass (partial, as §12.1).
- SEC-01: no stem-specific leakage check added in this pass.
- DEF-04 Firefox root cause: unproven; no new evidence source (§13 and `docs/phase-a/DEF04_INSTALL_TIMINGS.md`).
- Five evidence artifacts remain unbound (`docs/perf/PERF_BASELINE_PHASE_A.json`,
  `docs/perf/PERF_TRACE_STARTUP_PHASE_A.json`, `docs/phase-a/evidence/a11y-wcag22-chromium.json`,
  `docs/phase-a/evidence/mutation-critical-paths-{before,after}.json`). `PERF_EXAM_SOAK_PHASE_A.json` is now bound.
- Manual screen-reader and touch sessions: OWNER-BLOCKED; not performed and not recorded.
- Hosted CI on the final HEAD: pending at the time of writing. **[Corrected in §31.2:** that statement was stale. The hosted runs for `7f0044e`, `2df33bf` and `392864a` had failed, and the hosted run for `5b2e6e8` passed 17/17.**]**

### 15.5 Verdict

**BLOCKED — NOT COMPLETE.** The Phase A exit criteria in §12.1 are not all met. The blockers are the open items in
§15.4 and the owner-blocked manual sessions in `ACCESSIBILITY_VERIFICATION_PLAN.md`.

## 16. A4 step: boot-time application state extracted from `createApp`

### 16.1 What moved, and what did not

- **Moved** to `src/app/app/initial-state.js` (`deriveVocabularyViews`, `buildInitialAppState`): the derived vocabulary
  views (family heads, headwords, archived rows, active deck, valid ids) and every persisted store read at boot, with the
  boot-time write-backs that belong to those reads (CEFR default, study configuration, flags, presentation, telemetry gate).
  The reads and write-backs keep their original order.
- **Not moved:** the asynchronous loads and the error screen (`loadVocabulary`, `loadPhrases`), every handler, rendering,
  the session state, the CEFR view closures (they read the mutable `cefrSelection`), and `reloadLearnerStores` (a runtime
  reload, not initialisation).
- `createApp` now destructures the returned object: constants for derived values, `let` bindings for the stores the
  handlers reassign. Six imports that became unused in `main.js` were removed.
- Module graph: 31 modules (was 30), 467 top-level names, no implicit references, 7 reviewed cycles (unchanged).
  `src/app/app/main.js`: 2,894 → 2,832 lines.

### 16.2 Tests

- `tests/app-initial-state.test.mjs`: 19 tests, all passing (`node --test`). Coverage: derived vocabulary (family members
  folded, not headwords), deck (archived rows kept in data and valid ids, not taught), CEFR (documented default written
  once, stored selection not rewritten, damaged record left for the sanitiser), persisted stores (favourites and flags
  filtered and folded, legacy session size adopted, damaged presentation repaired, flags written as an empty list),
  phrase pass-through and failure, telemetry not read without consent, no state shared between boots, empty input.
- **Negative controls** (run on a scratch copy; each deliberate regression made the suite fail): archived rows not excluded
  from the deck (2 failures), favourites not filtered to valid ids (1), CEFR default not written back (1), legacy session
  size not adopted (1), telemetry log read without consent (1 after the test was extended to record reads; it passed before
  that, which is why reads are now recorded). Unmutated module: 19/19.
- Node readiness row now 472/472 (was 453; +19 from this file), regenerated with `readiness_counts.py --write` under CI
  conditions and checked with `--check` (exit 0). `ci.yml` names the new suite in its explicit `node --test` list.

### 16.3 Verification on the extracted build (`index.html` 23,827,538 bytes, sha256 `0195227d…`)

| Check | Result |
|---|---|
| `build_app.py --check` | matches sources |
| `check_app_modules.mjs` | 31 modules link and evaluate |
| `validate_module_graph.py` | 31 modules, no findings, 7 reviewed cycles |
| `static-app.test.js` | 156 pass, 0 fail |
| `app-initial-state.test.mjs` | 19 pass, 0 fail |
| `browser-learning.cjs` (Chromium 158) | exit 0 |
| `browser-exams.cjs` (Chromium 158) | exit 0 |
| Python `discover` (venv with `tests/requirements.txt`) | 360 OK, 0 skipped |
| Soak, 30 min, same protocol (`scripts/perf_exam_soak.mjs`, sample 60 s) | 1,664 cycles, 0 action failures, 0 page errors; post-GC heap 39.13–39.70 MB; fitted slope +0.016 MB/min; DOM 1,179–3,588; listeners 102–266 (`docs/perf/memory/soak30-refactored-build.json`) |
| Exam latency, same run (median, n = 55–70 per paper) | next question dispatch 0.5–1.7 ms, frame 21.7–22.7 ms; answer dispatch 0.6–6.4 ms, frame 19.7–21.1 ms |
| Evidence manifest | 0 failures; `PERF_EXAM_SOAK_PHASE_A.json` re-measured on this build and bound to it; 5 artifacts still unbound |

The soak was re-run rather than re-bound: the previous 30-minute run measured the build before this extraction. The cycle
count differs from that run (2,058) because the sandbox was reset between sessions; per-cycle figures are the comparison.

### 16.4 Not claimed

- No behaviour change is claimed beyond the tests and the suites above. The move is verbatim for the boot block and
  keeps its order; equivalence to the old `createApp` rests on that, the 19 tests, and the two browser suites.
- Manual screen-reader and touch sessions remain OWNER-BLOCKED (unchanged).
- The 5 unbound evidence artifacts remain open (unchanged).

## 17. A4 step: learner-store controller (reload, persist, streak)

### 17.1 What moved

- **Moved** to `src/app/app/learner-stores.js` (`createLearnerStores`): `reload` (was `reloadLearnerStores`), `persist`, and
  `updateStreak`, using the existing storage and domain functions (no duplicated load or save logic).
- **Explicit inputs:** `storage`; `state` (accessors for the thirteen mutable bindings); `derived`
  (`familyHeadOf`, `vocabulary`, `validIds`); `reloadExams`; `notifyFailure`; `clock`.
- **In `createApp`:** the controller is built once, with accessor properties over the existing `let` bindings, so every
  other read and write in `createApp` is unchanged. `reloadLearnerStores`, `persist`, and `updateStreak` remain as
  one-line delegates, so the call sites in the handlers and the importer are unchanged.
- **Not moved:** the storage listener, the importer, the handlers, and rendering.

### 17.2 Behaviour kept

- `reload`: same reads, same order; `reloadExams` runs after the phrase progress and before the language, as before.
- `persist`: the same five writes, to `target` when given; a failed save is reported once with the same message
  (`LEARNER_STORE_FAILURE_MESSAGE`, byte-identical to the previous toast).
- `updateStreak`: the in-memory streak advances even when its write fails, and that failure is not reported, as before.
  The clock is injected; the default is the real clock, so production behaviour is the same.

### 17.3 Tests and controls

- `tests/learner-stores.test.mjs`: 18 tests (reload: other-tab values, folding and filtering, progress ensured, exam order,
  blocked storage; persist: five writes, staging target, failure reported once, no storage, staging failure leaves the live
  store untouched; updateStreak: first day, same day, consecutive, gap, year boundary, write failure, injected clock).
- Negative controls on a scratch copy, each makes the suite fail: favourites not folded (1 failure), persist reports success
  despite a failed save (3), failed save not reported (3), streak updated twice in a day (1), exams reloaded before phrases
  (1), persist ignores its target (2), language not reloaded (2), streak write failure reported (1). Unmutated: 18/18.
- Test-file defect found and fixed during this step: the helper replaced an explicit `null` storage with a fake store, so
  the "no storage" case did not run. The helper now respects `null`.
- `tests/static-app.test.js` (one assertion changed, not removed): it counted every `updateStreak();` in the app script and
  required exactly two. The delegate adds a member call, `learnerStores.updateStreak();`, which is not an ungated call
  site. The count now matches bare calls only, and a new assertion checks that the delegate forwards to the controller. The
  invariant (two gated call sites) is unchanged.

### 17.4 Verification (`index.html` 23,831,774 bytes)

| Check | Result |
|---|---|
| Module link, module graph | 32 modules; 469 top-level names; no findings; 7 reviewed cycles |
| `static-app.test.js` | 156 pass, 0 fail |
| `app-initial-state.test.mjs`, `learner-stores.test.mjs` | 19 pass; 18 pass |
| `browser-learning.cjs`, `browser-exams.cjs`, `browser-hostile-input.cjs` (Chromium 158) | exit 0, 0 |
| Python `discover` (venv, `tests/requirements.txt`) | 360 OK, 0 skipped |
| Readiness | Node row 490/490 (was 472); `--check` exit 0; `test_ci_gate_coverage` and `test_ci_workflow_integrity` pass |
| Soak, 30 min, same protocol | 1,705 cycles; 0 action failures; 0 page errors; post-GC heap 39.07–39.63 MB; slope +0.017 MB/min; DOM 1,179–3,588; listeners 102–266 |
| Exam latency, same run (median) | next question dispatch 0.6–1.8 ms, frame 21.8–22.5 ms; answer dispatch 0.6–6.7 ms, frame 20.0–21.0 ms |
| Evidence manifest | 0 failures; soak artifact re-measured on this build; 5 artifacts still unbound |

Line count: `main.js` is 2,845 lines (2,832 before this step). The explicit accessor block adds lines, which is the cost of
keeping the bindings in `createApp` without rewriting its reads.

### 17.5 Not claimed

- No behaviour change beyond the tests and suites above. Equivalence to the previous `createApp` code rests on the
  verbatim move, the tests, and the browser suites, not on a runtime diff.
- Manual screen-reader and touch sessions remain OWNER-BLOCKED. The five unbound evidence artifacts remain open.


## 18. A4 step: presentation controller (language, localization, meanings, theme)

### 18.1 What moved, and the boundary

- **Moved** to `src/app/app/presentation-controller.js` (`createPresentationController`): `applyLanguageMetadata`,
  `localizeSubtree`, and the start-up sequence (metadata, the `MutationObserver` on the root, the first localization pass,
  and the system colour-scheme listener); `meaningsHidden`, `setMeanings`; `systemPrefersDark`, `resolvedTheme`,
  `applyTheme`, and the two handlers' save logic (`setLanguage`, `setThemeChoice`, `toggleTheme`).
- **Boundary decision:** the controller owns language, localization, meaning visibility, and theme. `applyInterface` and
  `setInterface` (the Classic / Modern layout switch) are a separate concern and stay in `createApp`. Rendering,
  `redrawPreservingInput`, the session handlers, and the asynchronous boot loads also stay in `createApp`.
- **Explicit inputs:** `root`, `storage`, `state` (accessors for language, theme, prefs and presentation), `notify`,
  `redraw` (full shell), `redrawSurface` (no input loss), and an optional `env` for `document`, `matchMedia` and
  `MutationObserver`.
- **In `createApp`:** the controller is created once, with `liveState` (accessor object over the existing `let` bindings).
  The learner-store controller now reads the same accessors. `applyLanguageMetadata`, `meaningsHidden`, `setMeanings`,
  `systemPrefersDark`, `resolvedTheme` and `applyTheme` remain one-line delegates, so their call sites are unchanged.
  The header toggle and the settings controls call the controller and keep their DOM work (value restore, success
  toast, `renderShell`).

### 18.2 Behaviour kept

- `MutationObserver`: constructed once, observing the same root with `{ childList: true, subtree: true }`, with the same
  callback over `addedNodes`. Boot order is unchanged: metadata, observer, then the first pass over the root. A second
  `start()` does not add an observer or a second listener.
- Protected text (exam documents, vocabulary, prompts, options, examples, code, product name) is not rewritten. Attributes
  are translated segment by segment before the protected check, as before (pinned by the suite).
- `applyTheme` writes `theme-color` twice, and the second value (`#0d1526` dark, `#f5f7fb` light) is the one left on the
  page. The two writes are kept in the original order with `prefs.darkMode` between them.
- Failure messages are byte-identical to the previous toasts. A failed language or theme save leaves the state unchanged
  and restores the control. A failed header-toggle save is reported and the change still applies for the session, as before.
- A failed meaning save keeps the previous mode and does not redraw. An unchanged meaning value is a no-op with no save and
  no redraw. Meaning changes redraw only the surface.
- Two static assertions in `tests/static-app.test.js` pointed at code that moved (the theme-failure regex and the
  `setMeanings` / `redrawPreservingInput` slices of the built bundle). They were re-pointed to the controller's real code.
  None were removed or weakened: the forbidden-call checks and the save-then-report checks are unchanged.

### 18.3 Tests and controls

- `tests/presentation-controller.test.mjs`: 34 tests (start-up metadata for both languages, one observer with the original
  options, first pass, idempotence, colour-scheme listener, the observer callback, protected text, attributes, product
  name, Vietnamese no-op, language save and failure, meaning visibility and each save, no-op and failure path, theme
  resolution, the two-write `theme-color`, listener behaviour, toggle and setting success and failure, and two wiring checks
  that `main.js` creates no observer and that the manifest lists the controller).
- Added to the `node --test` line in `.github/workflows/ci.yml`. The readiness checklist row now names it (the
  `test_ci_gate_coverage` test requires this).
- Negative controls on a scratch copy (`/tmp/work/mut_pc`), each run against the new suite: observer options without
  `subtree` (1 failure); no idempotence guard (1); second `theme-color` write dropped (1); observer reads `removedNodes`
  (3); meaning save failure silent (1); colour-scheme listener always redraws (1); header-toggle save failure not reported
  (1); meaning change redraws the full shell (2); language state changed on failure (2). Unmutated: 34/34.
- One survivor, M10 (removing the `language !== 'en'` guard in `localizeSubtree`), is an equivalent mutant: `translateUiText`
  returns its input unchanged for `vi`, so no output changes. It is not a test gap.

### 18.4 Verification (`index.html` 23,836,941 bytes)

| Check | Result |
|---|---|
| `check_app_modules.mjs` | 33 modules link and evaluate |
| `validate_module_graph.py` | 33 modules; 471 top-level names; no findings; 7 reviewed cycles |
| `static-app.test.js` | 156 pass, 0 fail |
| `learner-stores.test.mjs` / `presentation-controller.test.mjs` / `app-initial-state.test.mjs` | 18 / 34 / 19 pass, 0 fail (227 of 227 with static-app) |
| `browser-learning.cjs`, `browser-exams.cjs`, `browser-hostile-input.cjs` (Chromium 158) | exit 0 each |
| Real-browser smoke (switch language to English, re-render the dashboard, toggle theme, read `theme-color`) | Output identical to the committed `HEAD` build on every field; no page errors |
| Python `discover` (venv) | 360 run, OK, 0 skipped |
| Readiness | Node row 524/524 (was 490); `--check` exit 0 with `CI=true` and `NODE_PATH` set |
| Evidence manifest | `index.html` rebound; 0 failures; 5 unbound (unchanged); `evidence_manifest_controls.py` OK |
| Soak, 30 min, same protocol | 1,740 cycles; 0 action failures; 0 page errors; post-warm-up heap 39.10–39.67 MB; DOM 1,179–3,588 nodes; listeners 102–266 |

Line counts: `main.js` 2,776 lines (2,845 before this step); `presentation-controller.js` 211 lines.

### 18.5 Soak reading, stated precisely

- Artifacts: `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` (bound in the manifest) and the raw copy `docs/perf/memory/soak30-presentation-build.json`.
- The soak artifact's own `slopeMbPerMinute` field is `0`. Its least-squares fit runs over all 31 samples, including the
  minute-0 sample taken before the workload starts (42.26 MB), and the script rounds to two decimals. The true value over
  those points is −0.0017 MB/min.
- Excluding the minute-0 sample, the slope over minutes 1–30 is +0.016 MB/min (computed from the saved samples, not from
  the script). This is in line with the previous runs (+0.017 for the learner-store build, +0.016 for A4).
- The learner-store artifact has the same minute-0 structure (`heapMb.first` 42.24) and its `slopeMbPerMinute` is also `0`.
  The +0.017 quoted in §17 was therefore not written into that artifact. The script's slope field should be fixed to
  exclude the pre-workload sample before the next soak. That is a separate change and is not made here.

### 18.6 Not claimed

- The equivalence to the previous `createApp` code rests on the verbatim move, the suite, the mutation controls, and the
  browser comparison with `HEAD`, not on a runtime diff of every code path.
- The soak is a sandbox measurement (Chromium 158, 2 vCPU), not a device measurement (DP-04).
- The Classic / Modern interface switch is not moved and is not covered by this step.
- Manual screen-reader and touch sessions remain OWNER-BLOCKED. The five unbound evidence artifacts remain open.
- The Phase A verdict stays BLOCKED — NOT COMPLETE.

## 19. A4 step: shell view (`renderShell` and its navigation and interface markup)

### 19.1 What moved, and the boundary

- **Moved** to `src/app/app/shell-view.js`: `renderShellView` (the top bar, the navigation, the support sidebar, the footer
  and the confetti layer), and the two helpers it shares with Settings and the dashboard, `interfaceSwitchMarkup` and
  `miniStat`. `navButton` moved with `renderShellView`, as an inner function.
- **Explicit inputs:** `root`, `view`, `prefs`, `streak`, `presentation`, `stats`, `deckSize` (the studyable pool size),
  `renderView`, and `handlers` (`onNavigate`, `onHome`, `onToggleTheme`, `onExport`, `onInterface`, `onMeanings`).
- **In `createApp`:** `renderShell` is a wrapper. It runs `applyTheme`, `applyInterface` and `studyStats` first, as before,
  then calls `renderShellView`. The handlers are one-line callbacks: navigation and the brand link reset the summary and
  re-render; the theme button calls the presentation controller and re-renders; the interface and meaning controls call
  `setInterface` and `setMeanings`, which are unchanged.
- **Stays in `createApp`:** `applyInterface`, `setInterface`, `redrawPreservingInput`, `renderView`, session handlers and
  the asynchronous boot loads. `renderShell` remains a name in `main.js`, so the source guards that name it still apply.

### 19.2 Behaviour kept

- Diffed against the `1113cd9` copy of `main.js`. The template is verbatim. The differences are the intended ones: the
  brand count is passed as `deckSize` (the same `studyPoolIds().size`), the interface switch takes
  `presentation.interface` (the value the old closure read), and the bindings call the handlers.
- The theme toggle's save, failure toast (`Không thể lưu giao diện trên thiết bị này.`), prefs write and `applyTheme`
  are the presentation controller's `toggleTheme`, verified line by line against the old inline handler.
- Binding order is the same: navigation, brand, theme, export, the view (`renderView`), then the presentation controls.
- Selectors, ids, `aria-*` and `data-*` hooks are unchanged. `navButton('phrases', 'layers', 'Cụm từ')` is unchanged.

### 19.3 Tests and controls

- `tests/shell-view.test.mjs`: 18 tests. They drive `renderShellView` through a fake root that parses the markup. They cover:
  landmarks; the navigation selectors and order; `aria-current` for each view and its tab; the due and streak counts; the
  formatted deck size; the progress panel on study views and the archive panel on exams; the theme label and `aria-pressed`
  in both modes; the Classic / Modern switch state; every binding's argument; the brand link's `preventDefault`; the
  binding order; a fresh listener per render; the Settings variant of `interfaceSwitchMarkup`; `miniStat`; and two
  source guards (the wrapper's order, and that only `shell-view.js` assigns the shell markup).
- Negative controls on a temporary copy of `shell-view.js` (`/tmp/work/mut_sv`), run with `node --test`: eight mutations
  (binding order, dropped `aria-current`, the interface switch fixed to Classic, a brand link without `preventDefault`,
  an inverted theme label, a wrong deck size, and the interface and export handlers dropped). **8 of 8 killed.**
- `tests/sec01-static-interpolations.test.mjs`: the shell site is located by file (`shell-view.js`) rather than by index,
  because moving it changed its inventory position. The register records the moved site's interpolations (id 2): the two
  expressions that depend on the moved values (`formatCount(deckSize)` and `interfaceSwitchMarkup(presentation.interface, …)`)
  replace the old two. Nothing else in the register changed; the count stays 31.
- The static-app and rc10 source guards still match: `renderShell` remains in `main.js`, and `localizeSubtree` precedes it
  in the bundle, so the slice at `static-app.test.js:2089` stays valid. They were not re-pointed because no name they
  reference was removed.
- `ci.yml`: `tests/shell-view.test.mjs` added to the Node group. The readiness checklist row was regenerated with
  `scripts/readiness_counts.py --write` (Node 542/542) and `--check` passes.

### 19.4 Verification (`index.html` 23,838,328 bytes, sha256 `0cabe57b…`)

- `build_app.py`: built. `check_app_modules.mjs`: ok 34. `validate_module_graph.py`: 34 modules, 474 top-level names,
  7 reviewed import cycles.
- Node: `static-app` and the other suites in the CI group (470 tests in the selected files, 0 failures); `shell-view.test.mjs`
  18/0; `sec01-static-interpolations` and `sec01-html-escaping` 19/0; the readiness Node group 542/542.
- Discovery (`python -m unittest discover -s tests -p 'test_*.py'`): 360 tests, OK. The pin is unchanged.
- Browser suites on chromium 158: learning rc 0; exams rc 0; hostile input rc 0; the WCAG 2.2 AA gate rc 0
  (27 states, 44 non-text contrast measurements, 0 failing).
- Soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`): 1,704 cycles, 0 action failures, 0 page errors.
  Post-warm-up heap (minutes 1–30) 39.10–39.67 MB. DOM nodes 1,179–3,588.
- Evidence manifest: re-bound to this build after the soak (see 19.5).

### 19.5 Soak reading, stated precisely

- The script's `slopeMbPerMinute` field reads `0`. It is a least-squares fit over all 31 samples, including the minute-0
  pre-workload sample (42.27 MB), and it is rounded to two decimals. It is not a flat-heap reading.
- Excluding minute 0, the slope is **+0.017 MB/min** (0.0166). The full-series fit is −0.002 MB/min. The artifact is
  `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` and a copy at `docs/perf/memory/soak30-shell-build.json`.
- As in §18.5, the value used is the warm-up-excluded one. Correcting the script's slope is a separate change and is not made here.

### 19.6 Not claimed

- Hosted CI for the shell-view commit `a48edd1` (run `47615000591`): success, 17/17 jobs. The commit that records this section is verified by its own run (see the PR body).
- The shell extraction is a refactor. It does not change the visual design, and no device or other-engine measurement was made.
- The Phase A verdict stays BLOCKED — NOT COMPLETE.

## 20. A4 step: study configuration and priority summary

### 20.1 What moved, and the boundary

- **Moved** to `src/app/app/study-config-view.js` (`createStudyConfigView`): the priority pool and its counts
  (`priorityPool`), the exercise availability chips (`exerciseAvailabilityMarkup`), the CEFR summary and its
  helpers (`cefrSummary`, `cefrText`, `cefrLevelLabel`, `cefrChipMarkup`), the CEFR level panel, the study source
  (scope) chips and help text, the study configuration panel, the effective-configuration chips, the priority
  summary, and the bindings for scope and configuration.
- **Kept in `createApp`**: `setStudyScope`, because a scope change also ends a running phrase session;
  `phraseCefrEmptyMessage`; `cefrDeck`; the session starters; and every other view. `createApp` keeps one-line
  delegates with the original names, so its call sites and the source guards are unchanged.
- **Explicit boundary.** The module receives `state` (accessors over the live bindings in `createApp`), `data`
  (values `createApp` already derives: `cefrDeck`, the level and sense counts, `deck`, `phrases`) and `actions`
  (`toast`, `setStudyScope`). It never owns state. Every write goes through `state` and every side effect through
  `actions`.

### 20.2 Behaviour kept

- Verified by function-by-function comparison against the `6d064ec` copy of `main.js`. The 14 moved functions are
  equal after one mapping: `state.` / `data.` / `actions.` prefixes, and `state.progress` for the live progress.
  No token is removed or changed other than those prefixes.
- Two defects were found during the extraction and fixed before commit. (1) A same-line comparison,
  `language === 'en'`, was rewritten as `isEnglish() === 'en'`, so English users saw the Vietnamese empty state.
  (2) Five spread sites (`...studyConfig`) were not rewritten and read an undefined name. The English empty-state
  test covers (1). The handlers that contain the five spread sites are covered by the group-toggle, focus and
  exercise-toggle tests in `tests/study-config-view.test.mjs`, which assert the saved state.
- `studyGroupCandidates`, `selectPrioritySession`, `exercisePoolAvailability` and `buildExercisePlan` still receive
  the CEFR-filtered deck (`data.cefrDeck()`), so the filter applies to every study session and to exercise
  availability.
- The generator used for the move is reproducible. Re-running it on the baseline `main.js` reproduces both committed
  files byte for byte.

### 20.3 Tests and controls

- `tests/study-config-view.test.mjs`: 30 tests (rendering, bindings, CEFR filtering and exercise availability,
  priority-summary states, English and Vietnamese, save-failure reporting).
- Mutation run on a temporary copy: 12 of 12 killed. The first survivor (a CEFR summary that counted the wrong
  pool) was not equivalent on this fixture, so it was replaced by a headword-versus-sense mutant that is now killed
  by a multi-sense fixture.
- `tests/static-app.test.js`: two source guards were re-pointed to the module rather than deleted. One guard matched
  the old same-line language form, and the other searched `main.js` for the moved call. Both still check the same
  behaviour.
- SEC-01 register: the three moved innerHTML sites (`configHost`, `effectiveHost`, `summaryHost`) keep their ids
  and classifications, and move to `study-config-view.js` in the register's file order. The interpolation scanner
  now resolves a delegate to its module body as well as the local one-line forwarder. Without this, a learn-home site
  silently lost 39 scanned expressions. After the fix, the only differences are renames (`state.studyConfig`,
  `isEnglish()`), checked by normalisation.

### 20.4 Verification (`index.html` 23,841,176 bytes, sha256 `d1565f2a…`)

- `build_app.py --check`: rc 0. `check_app_modules`: 35 modules link and evaluate. Graph validator: 35 modules,
  475 top-level names, no implicit references, 7 reviewed cycles.
- Node CI group (21 files, `CI=true`, pinned YAML parser): 518 pass, 0 fail, 0 skipped.
- Discovery (`python -m unittest discover -s tests -p 'test_*.py'`, venv with the exam-archive requirements): 360
  tests, OK. The pin is unchanged.
- Readiness (`readiness_counts.py --write`, then `--check`, same environment): Node `572/572` (the previous 542 plus
  the 30 new tests); Python row unchanged. Check rc 0.
- Browser suites on Chromium 158, all 10 suites (learning, exams, hostile input, exam hostile, and the SEC-01 hostile
  set): rc 0. WCAG 2.2 AA gate: 27 states, 44 non-text contrast measurements, 0 failing.
- Soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`): 1,859 cycles, 0 action failures, 0 page
  errors. Post-warm-up heap (minutes 1–30) 39.19–39.80 MB. DOM nodes 1,179–3,588; listeners 102–266.
- Evidence manifest: rebound to this build. `--check`: 0 failures, 5 unbound (the same open gaps as before).

### 20.5 Soak reading, stated precisely

- The script's `slopeMbPerMinute` field reads `0`, because it includes the minute-0 pre-workload sample. Excluding
  minute 0, the least-squares slope is **+0.020 MB/min**. The series is flat within the run's noise, and the value is
  of the same order as the earlier runs (+0.016 to +0.017 MB/min). It is not claimed to be zero.
- The artifact is `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` (bound in the manifest) with a raw copy at
  `docs/perf/memory/soak30-study-config-build.json`. The `environment.executable` field records the scratch
  Chromium path, not `/tmp/chromium`; the browser build is the same Chromium 158.

### 20.6 Not claimed

- The Phase A verdict stays BLOCKED — NOT COMPLETE.
- No device or other-engine measurement was made. The soak is a sandbox measurement (DP-04).
- The five unbound artifacts remain unbound. Binding them is not part of this step.

## 21. A4 step: session controller (session timer, matching state, matching resolution)

### 21.1 What moved, and the boundary

- **Moved** to `src/app/app/session-controller.js`: the session timer (start, stop, tick, expiry), the matching-board
  state (create, ensure, clear), the tile selection and resolution (`choose`, `resolve`) and the per-pair grade
  (`gradePair`, the body of the old `gradeMatchPair`).
- **Explicit inputs:** `state` (accessors for `session`, `sessionStats`, `question`, `answered`, `answerResult`, `view`,
  and read-only views of `questionStarted`, `skippedIds`, `progress`), `actions` (`showTime`, `finish`, `renderCard`,
  `updateStreak`, `persist`), and injectable `clock` (default `Date.now`) and `timers` (default the global timers).
- **Imported directly, not injected:** the pure helpers `shuffle`, `updateProgress`, `applyMatchSelection`,
  `streakCountsAnswer` and `maskAnswerInPrompt`.
- **Stays in `main.js`:** `finishSession`, `pendingTurnWords`, `renderTimerRow`, the match-board and feedback markup
  (`renderMatchBoard`, `renderMatchFeedback`), the match click binding and its focus handling, and `renderFlashcard`.
- **In `main.js`:** the module-level `sessionTimer`, `sessionDeadline`, `sessionLimit` and `matchState` are removed.
  Reset points (clearing the session, the CEFR filter, starting a session, advancing, clearing the profile) call the
  controller.

### 21.2 Behaviour kept

- Diffed against the `b2cd2cf` copy of `main.js`, function by function:
  - `expireSession` and the timer: the same sequence (stop, leave the session view, count pending words, mark expired,
    clear the session and the board, finish). Each queued word is counted once, which keeps the RT-08 fix.
  - `gradeMatchPair` and `gradePair`: identical bodies (`updateProgress`, `resolved`, `completedTurns`, correct or
    wrong, and the skip marker cleared).
  - `resolveMatchAttempt` and `chooseMatchTile`: the same branches. A correct pair grades and may extend the streak
    (the same gated predicate). A wrong claim marks only the word's first pass as missed. A fresh selection clears the
    flash. The focus handling stays in the click handler and runs after `choose` returns.
- Two call-site changes, both equivalent by construction. Resolution calls `actions.updateStreak` and `actions.persist`
  instead of the closures. It renders through `actions.renderCard(container)`, and every route into `renderFlashcard`
  passes `#content`: `renderView` passes `content` to `renderLearn`, and the flip handler reuses that container.
- Selectors, ids, `data-match-*` hooks and `aria-*` attributes are unchanged.

### 21.3 Tests and controls

- `tests/session-controller.test.mjs`: 26 tests covering timer start, ticks, expiry with pending-word counting, interval
  cleanup, invalid limits, restart, idempotent stop, repeated transitions, board creation and persistence across
  re-renders, correct and wrong resolution, the flash, turn completion, post-answer clicks, refusal to re-grade, board
  clearing, and source-boundary checks.
- Mutation run on the controller: 23 mutants, 23 killed. Two survivors on the first pass were test gaps, and both were
  closed. The expiry view transition was not proven, because the fixture started on the learn view, so the fixture now
  starts elsewhere. The "skipped counted twice" mutant was a placeholder that changed nothing, so it was replaced by the
  real double-count.
- `tests/static-app.test.js`: five source guards were re-pointed to the controller, not deleted. They cover the timer
  body, the sprint countdown, the streak gating, the RT-08 count and the board start. One count changed on purpose. Bare
  `updateStreak()` calls went from 2 to 1, because the match path now goes through `actions.updateStreak()`. That call
  is separately asserted as gated.
- `.github/workflows/ci.yml`: the hand-listed Node group did not include `tests/session-controller.test.mjs`. It was
  added, so the new tests run in hosted CI.
- Readiness checklist regenerated (`session-controller.test.mjs` `(26)`). The readiness tool needs
  `NODE_PATH` pointing at the pinned `yaml` package. Without it, two parser-dependent tests are skipped, and `--check`
  fails on a count mismatch. The run used that path.

### 21.4 Verification (`index.html` 23,845,283 bytes)

- `build_app.py --check`: rc 0. `check_app_modules`: 36 modules link and evaluate. Graph validator: 36 modules, 478
  top-level names, no implicit references, 7 reviewed cycles. Graph negative controls: rc 0.
- Node CI group, verbatim from `ci.yml` line 197 (`CI=true`, pinned YAML parser): 544 pass, 0 fail, 0 skipped.
- Readiness `--write` then `--check`: rc 0. Discovery pin 360, unchanged and not edited.
- Browser suites on Chromium 158, all 10 suites: rc 0. The learning suite's PASS line covers timed practice and RT-08.
- WCAG 2.2 AA gate: 27 states, 44 non-text contrast measurements, 0 failing.
- Critical-path mutation check (`mutation_critical_paths.mjs`): 29 of 29 killed.
- SEC-01 register `--check`: rc 0. The controller has no `innerHTML` sites. The templates stayed in `main.js`, so
  the register is unchanged.
- Workflow-injection scan: 0 findings. Its test: 22 pass.
- Soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`): 30.01 minutes, 1,856 cycles, 0 action
  failures, 0 page errors. Raw copy at `docs/perf/memory/soak30-session-controller-build.json`.
- Evidence manifest: rebound to this build (the exam soak is bound to the build, so it was re-measured rather than
  relabelled). `--write`, then `--check`: 0 failures, 5 unbound (the same open gaps). Controls: rc 0.

### 21.5 Soak reading, stated precisely

- The script's `slopeMbPerMinute` reads `0`, because it includes the minute-0 sample. Excluding minute 0, the
  least-squares slope is **+0.018 MB/min**. Post-warm-up heap (minutes 1–30) stays within 39.11–39.69 MB.
- Sampled DOM nodes range from 1,179 to 3,588. That range follows the screen the loop is on when it samples, so it is
  not a growth trend. Fitting a slope to it is not meaningful here, and the report does not present it as flat.

### 21.6 Not claimed

- The Phase A verdict stays BLOCKED — NOT COMPLETE.
- The soak is a sandbox measurement on Chromium 158, not a device or another engine (DP-04).
- The five unbound artifacts remain unbound. Binding them is not part of this step.
- Screen-reader and touch behaviour were not tested in this step. The new behaviour is covered at the unit, browser and
  mutation levels only.

## 22. A4 step: Learn and session rendering (learn view)

### 22.1 What moved, and the boundary

- **Moved** to `src/app/app/learn-view.js` (504 lines): 15 rendering functions from `createApp`: `renderLearn`,
  `sessionCard`, `matchFirstLookBody`, `firstLookBody`, `renderTimerRow`, `pendingChips`, `exerciseNote`,
  `renderMatchBoard`, `renderFlashcard`, `modeLabel`, `renderFeedback`, `renderMatchFeedback`,
  `ambiguousPanelMarkup`, `renderSummary`, `unansweredLabel`.
- **Injection:** `createLearnView({ state, data, actions })`. `state` holds accessors over the live `createApp`
  bindings. `data` holds the deck, vocabulary, CEFR deck, stats, the session controller (§21) and the study-config view
  (§20). `actions` holds the transitions the view calls (answer, advance, skip, start session, toggles, shell render).
- **Stays in `createApp` (`main.js`):** grading, scheduling and every session transition. `main.js` keeps one-line
  delegates for `renderLearn`, `renderFlashcard` and `renderSummary`, so existing callers are unchanged.
- **Method:** a lexer-based closure analysis, then a generator. The generator is not part of the repository. Its
  output was checked against the original function bodies (15 of 15 equal after mapping).

### 22.2 Defects

- **Fixed, introduced by the extraction:** two free references to closure state were left unmapped in
  `learn-view.js`: `favorites` in `renderLearn` and `skippedIds` in `pendingChips`. These throw `ReferenceError` at
  runtime. `node --check`, the module-link check and the first `static-app` run did not catch them. The static
  `no-undef` lint and the built-page probe did. Fixed as `state.favorites` and `state.skippedIds`.
- **Pre-existing, not caused by this step, not fixed here:** `main.js` uses `DEFAULT_PREFS` in the backup-import
  handler (around line 1733) without defining or importing it. The same name is undefined at `HEAD`. The import throws
  after progress has been replaced, so a backup import can be left partly applied. Found by static lint only; I have not
  reproduced it in a browser. It is outside this assignment and is reported for a separate fix.

### 22.3 Tests and controls

- `tests/learn-view.test.mjs`: 24 tests, run against the view through a fake DOM. They cover flashcards, feedback,
  matching, summaries, the timer row, the Learn home, and a check that the view does not write storage.
- Mutation on the view: 8 mutants, 8 killed.
- Source-text guards re-pointed to the moved code, in the same form and not loosened: `static-app.test.js`,
  `rc10-cefr.test.js` (test 5, now `[...state.favorites]`), `v100-senses.test.js`, `test_sprint_exam_features.py`
  (sprint guard now calls `selectSprintSession` in `learn-view.js`), and `sec01-static-interpolations.test.mjs`.
- SEC-01 register (`docs/phase-a/sec01-innerhtml-register.json`): rewritten to schema `sec01-innerhtml-register/2`,
  31 entries in source order, matched to the code by anchor (31 of 31). Entries were not re-stamped to pass a check.
- `.github/workflows/ci.yml` line 197: `tests/learn-view.test.mjs` added to the Node group.
- `audit/v100/FINAL_READINESS_CHECKLIST.md`: the Node row was regenerated by `readiness_counts.py --write`, which now
  names `learn-view.test.mjs` (24) and gives a Node total of 622. The Python row still reads **360**. An earlier
  `--write` produced 359 while a test was failing; the checklist was restored from a verified backup before the fix.
  The pin was not edited.

### 22.4 Verification (`index.html` 23,850,306 bytes, sha256 `deef22e8…`)

- `build_app.py --check`: rc 0. `check_app_modules`: 37 modules. `validate_module_graph.py`: 37 modules, 479 names,
  7 reviewed cycles.
- `static-app.test.js`: 156 pass, 0 fail. `learn-view.test.mjs`: 24 pass, 0 fail.
- Node CI group (`ci.yml` line 197, run as written): **568 pass, 0 fail**.
- Python discovery (`python -m unittest discover -s tests -p 'test_*.py'`): **360 run, OK**.
- Readiness counts (`readiness_counts.py --check`, with `NODE_PATH` and the venv interpreter): rc 0.
- Workflow-injection scan and audit-script tests (with `NODE_PATH`): 48 pass, 0 skipped.
- Browser suites on chromium (`tests/browser-*.cjs`, including `browser-learning.cjs`): all passed on the rebuilt page.
- WCAG 2.2 gate: rc 0, 27 states, 0 failing.
- Critical-path mutation: 29 mutants, 29 killed.
- Exam soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`): 30 minutes, 1,860 cycles, 0 action
  failures, 0 page errors. Written to `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` and copied to
  `docs/perf/memory/soak30-learn-view-build.json`.
- Evidence manifest: rebound to this build. `--write`, then `--check`: rc 0, 0 failures, 5 unbound (the same open
  gaps). `tests/evidence_manifest_controls.py`: rc 0.

### 22.5 Soak reading, stated precisely

- The script's `slopeMbPerMinute` field reads `0`, because it includes the minute-0 sample. Excluding minute 0, the
  least-squares slope over 30 samples is **+0.018 MB/min**. Heap after warm-up stays within 39.23–39.81 MB.
- Sampled DOM nodes range from 1,179 to 3,588. That range follows the screen the loop is on when it samples, so it is not
  a growth trend.

### 22.6 Not claimed

- The Phase A verdict stays BLOCKED — NOT COMPLETE.
- The soak is a sandbox measurement on Chromium 158, not a device or another engine (DP-04).
- The five unbound artifacts remain unbound. The `DEFAULT_PREFS` defect in 22.2 is open.
- The `no-undef` lint is not a CI gate. It was run out of tree.
- Screen-reader and touch behaviour were not tested in this step.

## 23. A4 step: dashboard view (`renderDashboard`)

### 23.1 What moved, and the boundary

- **Moved** to `src/app/app/dashboard-view.js` (89 lines): `renderDashboard`, with its markup and its one binding (the
  weak-session button). `main.js` keeps a one-line delegate, so the caller in `renderView` is unchanged.
- **Injection:** `createDashboardView({ state, data, format, actions })`.
  - `state`: accessors over the live `progress`, `history`, `streak`, `seenBadges` and `language` bindings.
  - `data`: `deck`, `studyStats`, `lifetimeStats` (the whole-deck figures) and `studyPoolIds` (the CEFR pool).
  - `format`: `escapeHtml`, `formatCount`, `formatDate`, `stateLabel`, `sessionModeLabel` and `passiveGlossSegment`.
    The last one is closure-bound (it reads the meaning-visibility setting), so it has to be injected.
  - `actions`: `startSession`.
- **Pure scoring is imported directly:** `calculateXp`, `xpLevel`, `evaluateBadges` and `XP_RULES`. They read nothing
  from the app, so injecting them would add indirection and no seam.
- **`main.js`** went from 1,873 to 1,834 lines. Two imports that only the moved function used (`XP_RULES`, `xpLevel`)
  were removed.

### 23.2 Preserved statistics

- The output was captured from the built page before the change and after it, for two fixtures in both languages:
  a rich fixture (seven progress records, three history entries, a streak of 3 with a longest
  of 7) and an empty fixture. Vietnamese and English, four captures in all. **All four are byte-identical** to the
  baseline (`#content` `innerHTML`).
- Expected values for the rich fixture, hand-computed: due 2, accuracy 60%, mastery 0%, weak 3, streak 3 (longest 7),
  XP 313 (correct 21 x 10 + wrong 14 x 2 + 3 sessions x 25).

### 23.3 Hostile stored values

- **Defect fixed (found by this step):** the history row printed `sessionModeLabel(mode)` through a plain table
  lookup. A stored mode that names an inherited property reads a function or object from the table. A stored
  `constructor` rendered as `function Object() { [native code] }`, `__proto__` as `[object Object]`, and `toString` and
  `hasOwnProperty` as function source. Reproduced in Node. `sanitizeHistoryEntry` accepts any string up to 80
  characters as a mode, so this was reachable. The view now accepts only a string label and falls back to the fixed
  label otherwise.
- **Defence in depth:** the view escapes every value it prints from stored or derived state: metric values, the XP
  total and level, the bar aria values, the weak-word miss counts, the history totals, accuracy, dates and the
  distribution counts. Before this step they were printed raw, and were safe only because the loaders sanitise them
  first. Valid values render the same text, which the byte-identical captures confirm.
- **Shared helper, not changed here:** `sessionModeLabel` itself still has the lookup problem. Two callers in
  `learn-view.js` (the session header and the summary) use it with session modes that the app creates, not with stored
  data, so the exposure there is low. Fixing the helper is a separate change.

### 23.4 Tests and controls

- `tests/dashboard-view.test.mjs`: 18 tests, all passing. They cover the pool-scoped and lifetime figures against
  hand-computed fixtures, the pool note in both languages, the XP panel and the level bar, the badge states (including a
  badge already seen), the spotlight (pool filter, order, cap of five, absence when no word is weak), the history
  (newest eight, labels, dates, empty state), the weak-session binding, the distribution label and legend, and six
  hostile-value tests: markup in the streak, in a history entry, in a non-numeric miss count, and in a deck word and
  meaning, plus unknown and inherited mode names. One boundary test checks that the module writes no storage and calls
  no progress mutator.
- Mutation on the view: 14 mutants (unescaped metric, unescaped miss count, unescaped history total, mode guard removed,
  accuracy from the pool, spotlight without the pool filter, history limit 10, wrong weak action, XP without the session
  bonus, wrong streak field, seen badges ignored, unescaped hint, wrong mastery total, ascending sort). **14 of 14 killed.**
- Source-text guards re-pointed to the moved code, in the same form and not loosened:
  - `static-app.test.js` (the dashboard gloss guard: its slice now ends at the module's own `return`, because the old end
    marker now falls inside `main.js`'s gloss helper, and the escape call is now `esc(...)`);
  - `rc10-cefr.test.js` (the dashboard counters now read `data.studyStats()` and `data.lifetimeStats()`).
- **SEC-01 register:** the dashboard sink (id 15) moved to `dashboard-view.js`. The inventory is in path order, so the
  entry moved to the front of the register, with no other change to its fields. `sources` and `verification` were
  corrected: the row template now escapes its values, so the sanitiser is no longer the only layer. All 31 positions
  agree on file, and all 31 anchors match the inventory line.
- **Browser hostile suite (`tests/browser-sec01-dashboard-hostile.cjs`):** the positive run passes. The negative control
  was changed to remove both layers (the sanitiser on load and the escape on the history total). Before the change, the
  control removed only the sanitiser; the escape alone kept the payload inert, so the control failed on the row count
  and never reached the payload check. Now it fails with `a payload executed`, which is what it is meant to prove.

### 23.5 Verification

- Build: `build_app.py --check` rc 0. `index.html` 23,853,062 bytes (was 23,850,306). `check_app_modules`: 38 modules
  link and evaluate. `validate_module_graph.py`: 38 modules, 480 names, no implicit references, 7 reviewed cycles.
- ESLint 8.57.0, `no-undef` and `no-unused-vars`, run outside the repository: `dashboard-view.js` clean. `main.js`
  has one `no-undef` error, the pre-existing `DEFAULT_PREFS` (§22.2), and no new finding.
- Node CI group (`ci.yml` line 197, with `tests/dashboard-view.test.mjs` added): **586 pass, 0 fail** (568 before).
- Suites run individually: `static-app.test.js` 156/0; `rc10-cefr.test.js` 10/0; `v100-senses.test.js` 8/0;
  `sec01-static-interpolations.test.mjs` 5/0; `sec01-html-escaping.test.js` 14/0; `learn-view.test.mjs` 24/0.
- Browser suites, full run (`tests/run-browser-suites.sh`, Chromium 158.0.8127.0): **all 10 suites pass, rc 0**.
- WCAG 2.2 gate: rc 0. 27 states, 44 non-text contrast measurements, 0 failing.
- Critical-path mutation matrix: 29 mutants, 29 killed.
- Readiness counts (`readiness_counts.py --check`): rc 0. Node row regenerated: 640/640 (it includes the 24 learn-view
  and 18 dashboard tests). Python: discovery **360 run, OK**, and the Python row still reads 360.
- Evidence manifest: rebound to this build. `--write` and `--check` rc 0: 0 failures, 5 unbound (the same open gaps).
  `tests/evidence_manifest_controls.py`: OK.
- Exam soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`, run alone): 30.01 minutes, 1,968
  cycles, 0 action failures, 0 page errors. Artifact: `docs/perf/PERF_EXAM_SOAK_PHASE_A.json`, copied to
  `docs/perf/memory/soak30-dashboard-view-build.json`.
- Soak reading: the script's `slopeMbPerMinute` field reads `0` (it includes the minute-0 sample, as in §21.5). Excluding
  minute 0, the least-squares slope over 30 samples is **+0.018 MB/min**. Heap after the first minute stays within
  39.22–39.85 MB (first 42.35, last 39.85). Sampled DOM nodes range from 1,179 to 3,588, which follows the screen the loop
  is on when it samples.

### 23.6 Environment note

- At the start of this step the sandbox tooling from earlier steps was gone (the scratch directory, Chromium, the Python
  environment and ESLint). It was rebuilt from the allowed registries: `@sparticuz/chromium` for the Chromium binary
  (version 158.0.8127.0, the same as earlier runs) with its bundled libraries, the pinned `playwright-core` and
  `axe-core`, `yaml`, the Python test requirements and the exam requirements. The repository was not affected.
- The local branch reference had drifted to `main` (`2035df8`) while the pushed branch was at `9f4d8a6`. The worktree
  content was verified identical to the pushed tree before the local reference was moved, using `git reset --mixed` to
  the pushed commit. A backup of the worktree was taken first.

### 23.7 Not claimed

- The Phase A verdict stays BLOCKED — NOT COMPLETE.
- The `DEFAULT_PREFS` defect in §22.2 is open. The `sessionModeLabel` lookup in §23.3 is open for the shared helper.
- The soak is a sandbox measurement on Chromium 158, not a device or another engine (DP-04).
- The five unbound artifacts remain unbound.
- Screen-reader and touch behaviour were not tested in this step.

## 24. A4 step: search view (`currentSearchIndex`, `renderSearch`)

Starting point: branch `arena/fd7bda2b-chuyen-anh` at `b7f0dcc` (the dashboard step, §23; hosted CI run 47653983823, success). The worktree was clean when this step began, so the search work sits on top of pushed history and is committed on its own.

### 24.1 What moved, and the boundary

- Moved from `createApp` into `src/app/app/search-view.js` (113 lines): the index cache (`searchIndexCache`), `currentSearchIndex`, and `renderSearch`. The factory is `createSearchView({ live, data, actions })` and returns `{ renderSearch, currentSearchIndex, isSearchIndexBuilt }`.
- `main.js` went from 1,834 to 1,768 lines. `renderSearch` stays as a one-line delegate because the view router calls it by that name. The idle prewarm block now asks `searchView.isSearchIndexBuilt()` instead of reading the closure variable, which is the explicit query the cache needed. Imports used only by the moved code were removed; the rest are still used.
- Injection. The live learner bindings are read through `live` as accessors: `progress`, `favorites`, `prefs`, `language`, `presentation` and `cefrSelection`. The import and reset paths in `createApp` reassign all six, so they must be read at call time. The stable collections (`vocabulary`, `archivedIds`, `deck`) and the derived `cefrDeck` go through `data`. The three transitions (`recordTelemetry`, `toggleFavorite`, and a `savePrefs` that already has storage bound) go through `actions`. The search algorithm, the index shape, the CEFR matcher and the text helpers are imported directly, as the pure helpers were in §23.
- The injected accessor object is named `live`, not `state`, because `renderSearch` already has a local `state` (the state filter element).
- Not changed: the search algorithm, the index fields, the page size (50), the telemetry name, the markup. Not moved: the phrase search (`results.innerHTML = found.length`, register site 20) and the other views.

### 24.2 Preserved behaviour

- A browser transcript drives the page through 22 user actions, once per language: open, type, clear, the state, part-of-speech and sort filters, the CEFR narrowing on and off, paging, a favourite toggle, a query after the toggle, the archived filter, and the clear button. After each action it records the content markup, the query value and the focused element.
- The transcript was captured on the `b7f0dcc` build and on the new build. In both languages the two captures are identical, step for step, with no page errors. The scripts and captures are in the scratch directory `/tmp/work/search` (not in the repository).

### 24.3 Tests and controls

- `tests/search-view.test.mjs`: 14 tests, all passing. They cover caching (the index is built once, the prewarm query reports it, redraws reuse the rows), live refresh (state and favourites follow the live bindings without a rebuild), filtering (state, favourites, archived with its scope note, part of speech, sort, CEFR narrowing with its preference write), paging (50 rows, the page buttons, a new query returns to page 1), keyboard handling (input and change events redraw; the clear button empties the query, keeps the filters and focuses the field), highlighting (`<mark>` with the `highlightMatch` escaping, in the word and the gloss), favourite toggles (the transition is called, the cached index is the same array and its flag is updated in place), hidden meanings (the gloss column is removed), hostile query text (never becomes an element), and the empty state with the telemetry event and the English copy.
- Expected values were worked out by hand from the fixture. None were copied from the code under test. The test fake models only the ids and `data-` hooks the view binds to; the real-browser suites cover the rest.
- Mutation controls: 13 deliberate mutants of `search-view.js` (cache rebuild, stale favourite flag, prewarm always true, paging not reset, change handlers unbound, CEFR filter ignored, highlight removed, scope note dropped, focus lost, preference not saved, meanings shown while hidden, favourite not updated in place, telemetry dropped). All 13 are killed. Results: `/tmp/work/search/mutation_search.json`.
- The static guard in `tests/static-app.test.js` slices the moved body, which now starts at `function renderSearch(container) {` followed by the telemetry call, and ends at the module's `return { renderSearch,`. Its `meaningConcealed` assertion now reads `live.presentation`. Its length check (over 500 characters) fails if the start text stops matching and the slice comes out empty.

### 24.4 SEC-01 register

- Entry 16 (the search page header, a static site) moved to `search-view.js`. Its 13 recorded interpolations were rewritten with the same prefix rule the code transform used (`deck` to `data.deck`, `archivedIds` to `data.archivedIds`, `cefrDeck()` to `data.cefrDeck()`, `prefs.lookupCefrNarrow` to `live.prefs.lookupCefrNarrow`, `language` to `live.language`). The rewritten list was required to equal the scanner's extraction from the new source before it was written. The classification (escaped, static) is unchanged, and the sources note records the move. This is a verified re-mapping, not a re-stamp.
- Entry 17 (the search results, a runtime site) moved file only. Its anchor is unchanged.
- The register is ordered as the scanner walks the sources (file path, then line). Only entries 16 and 17 changed content. The rest only moved. The count is 31 of 31.

### 24.5 Verification

- Build: `build_app.py --check` rc 0. `index.html` is 23,855,565 bytes (was 23,853,062). `check_app_modules`: 39 modules link and evaluate. `validate_module_graph.py`: 39 modules, 481 names, no implicit references, 7 reviewed cycles (unchanged).
- ESLint 8.57.0, `no-undef` and `no-unused-vars`, outside the repository: `search-view.js`, `dashboard-view.js` and `learn-view.js` are clean. `main.js` has the same 11 findings before and after the change. The one error is the pre-existing `DEFAULT_PREFS` (§22.2).
- Node CI group (`ci.yml` line 197, with `tests/search-view.test.mjs` added): **600 pass, 0 fail** (586 before this step, plus the 14 new tests). The two SEC-01 suites and `static-app.test.js` pass within it.
- Python discovery (`python -m unittest discover -s tests -p 'test_*.py'`): **360 run, OK**, rc 0. No test was added and the pin of 360 was not edited. The single discovery failure recorded in the session notes during the dashboard step did not reproduce on this tree.
- Readiness counts (`readiness_counts.py --write`, then `--check`): rc 0. The Node row changed from 640 to 654 with one new entry, `search-view.test.mjs (14)`. The Python row still reads 360. The checklist diff is limited to that row.
- Browser suites, full run (`tests/run-browser-suites.sh`, Chromium 158.0.8127.0): **all 10 suites pass, rc 0**. The learning suite includes "Searching 'advers' and favoriting a result must not reset the view".
- Critical-path mutation matrix: 29 mutants, 29 killed. WCAG 2.2 AA gate: PASS, 27 states, 44 non-text contrast measurements, 0 failing.
- Exam soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`, run alone on this build): 30 minutes, 1,951 cycles, 0 action failures, 0 page errors. Artifact: `docs/perf/PERF_EXAM_SOAK_PHASE_A.json`, copied to `docs/perf/memory/soak30-search-view-build.json`.
- Soak reading, stated the same way as §23.5: the script's `slopeMbPerMinute` field reads 0 because it includes the minute-0 sample. Excluding minute 0, the least-squares slope over 30 samples is **+0.018 MB/min**. Heap after the first minute stays within 39.27–39.84 MB. The listener count takes only four values (102, 170, 173, 266) and does not climb across the 30 minutes, so the run shows no listener growth.
- Evidence manifest: `--write` then `--check`: 0 failures, 5 unbound. The unbound artifacts are the same open gaps as before.

### 24.6 Not claimed

- The Phase A verdict stays BLOCKED — NOT COMPLETE.
- The `DEFAULT_PREFS` defect in §22.2 is open. The phrase search site is not moved by this step.
- The soak is a sandbox measurement on Chromium 158, not a device or another engine (DP-04).
- The five unbound artifacts remain unbound.
- Screen-reader and touch behaviour were not tested in this step.

## 25. A4 step: phrase view (phrase list and phrase practice)

Starting point: branch `arena/fd7bda2b-chuyen-anh` at `e81cc8b` (the search step, §24; hosted CI run 47660607429, success). The worktree was clean when this step began.

### 25.1 What moved, and the boundary

- Moved from `createApp` into `src/app/app/phrase-view.js` (177 lines): the helpers `phraseTagOf`, `phraseTypeLabel` and `phraseMeaningSpan`, and the two render functions `renderPhrases` (the phrase list, its search, type and level filters, the CEFR note, and the start button) and `renderPhrasePractice` (the first look, the options, the typed recall answer, the feedback, and the summary). The factory is `createPhraseView({ live, data, format, actions })` and returns `{ renderPhrases, renderPhrasePractice }`.
- `main.js` went from 1,768 to 1,646 lines. `renderPhrases` and `renderPhrasePractice` stay as one-line delegates because the router calls them by name.
- Kept in `main.js`, because they own the session and the learner data: `startPhrasePractice`, `answerPhrase`, `nextPhrase`, `currentPhrase`, `phraseCefrEmptyMessage` (the study-config guard names it), the `phraseSession`, `phraseFilters` and `phraseProgress` variables, and the save and toast calls. The view reaches them only through `actions`, and `phraseCefrEmptyMessage` through `format`.
- Injection. `live` holds getters for the six values the boot code reassigns: `progress`, `filters`, `session`, `presentation`, `language` and `cefrSelection`. `data` holds `phrases` and `bankError`, which are fixed after boot. `format` holds `passiveGloss` and `phraseCefrEmptyMessage`. `actions` holds `exitPractice`, `startPractice`, `answer`, `answerOption`, `introduce`, `markTaught`, `next`, `currentPhrase` and `setFilters`. Every write to session or filter state is an action, so the view never assigns a shared variable.
- `answerOption` replaces the handler's inline `givenIds` write, and `introduce` and `markTaught` replace the inline `taught.add`. Each of these still writes to the same object, so only the call site moved.
- Not changed: the grading, the progress rules, the first-look rules, the CEFR filter, the markup, the telemetry, and the toast text. The domain helpers are imported directly.

### 25.2 Preserved behaviour

- A browser transcript drives the page through 41 user actions, once per language. It covers the search, the clear button, the type and level filters, the practice start, 11 first looks, 18 option answers, 2 typed recall answers, 10 feedback states, the summary, again, and exit. The phrase progress is seeded in the transcript (odd-numbered phrases P001–P060 start with one correct answer, so they are asked as recall). Without the seed no typed answer ever appears, which is why §22 and §24 did not cover recall.
- The baseline was captured on the pre-change build (`index_base.html`, `e81cc8b`). The capture is deterministic: a repeat run of the same baseline is byte-identical. After the change, the Vietnamese and English transcripts are byte-identical to the baseline, step for step, with no page errors (`/tmp/work/phrase/golden_*.json` and `after_*.json`, 187,881 bytes each for vi).

### 25.3 Tests and controls

- `tests/phrase-view.test.mjs`: 23 tests, all passing. They drive the real view through a driver that stands in for the `main.js` transitions and calls the real domain helpers (`selectPhraseSession`, `needsPhraseFirstLook`, `buildPhraseQuestion`, `gradePhraseAnswer`, `recordPhraseAttempt`). Coverage: the list and its counts; type, level and text search; the CEFR narrowing in Vietnamese and English; the empty states; hidden meanings; a hostile phrase printing as text; double-click start; the load-error screen; first look (shown once, skipped when meanings are hidden, never written to progress, the exit button); recall (no options, graded feedback, the wrong attempt recorded, case and spacing accepted, Enter, the empty answer refused, the next step, the markup answer escaped in the feedback, the summary, back, again, and a practice screen with no session falling back to the list).
- Mutation controls on `phrase-view.js`, each applied on its own and then restored byte-for-byte: (1) feedback printed without escaping the expected answer, (2) the first-look gate ignoring the meaning preference, (3) the empty-search start button never disabled, (4) the double-click guard removed. Control 1 survived the first version of the tests, because every expected phrase in the fixtures was plain text. A test that uses a markup phrase as the expected answer was added, and control 1 was then killed. All four controls are killed by the 23 tests.
- Static guards. `tests/static-app.test.js` (the rc5 gloss guard and the rc9 CEFR guard) read the moved code. The rc5 slice now ends at the module's `return`, not at `renderSettings`, which would have included about 60 KB of unrelated code. Its patterns now match `session.answered`, `actions.markTaught(entry.id)` and `live.filters`. The guard still checks the same conditions. `tests/rc10-cefr.test.js` passes unchanged.

### 25.4 SEC-01 register

- Entries 18 to 23 (the phrase list, the summary, the first look, the recall question and the results) moved file only, from `main.js` to `phrase-view.js`. Their anchors are unchanged, because the moved lines are verbatim.
- The register is ordered as the scanner walks the sources (alphabetical file path, then line). `phrase-view.js` now sits between `main.js` and `search-view.js`, so the array was re-sequenced. The `id` values were kept, because the browser test and the notes refer to sinks by id.
- The recorded interpolation lists were refreshed with `scripts/sec01_interpolations.mjs --write` and reviewed as a diff. Every change is a rename of the same expression: `phraseBankError` to `data.bankError`, `phraseFilters` to `filters`, `phraseCefrEmptyMessage()` to `format.phraseCefrEmptyMessage()`, and `phraseProgress, phrases` to `live.progress, data.phrases`. One expression, `selected.join(', ')`, left the list. It comes from `phraseCefrEmptyMessage`, which stays in `main.js`, and the scanner only follows same-file functions. Its input is the output of `selectedCefrLevels`, a fixed set of level codes, and the view escapes it.
- `tests/browser-sec01-phrase-hostile.cjs`: the header named the wrong sinks for the phrase search. It now names sink 22 (first look) and sink 23 (recall) in `phrase-view.js`, and points the search-results sink (id 20) to `browser-hostile-input.cjs`. No code changed.
- Browser result: positive run rc 0 (`PASS: chromium — phrase search (sink 22) and practice (sink 23) with a hostile P004`). The negative control (`SEC01_PHRASE_NEGATIVE_CONTROL=1`) fails, rc 1.

### 25.5 Build, module graph and readiness

- `src/app/modules.json` lists `app/phrase-view.js` before `app/main.js`. Without this entry the build refuses: the validator reports the file as not in the manifest, and the import as not in the manifest.
- Build: `build_app.py --check` rc 0. `index.html` is 23,857,812 bytes (was 23,855,565). The module graph reports 40 modules, 482 top-level names, no implicit references, and the 7 reviewed cycles.
- ESLint 8.57.0 (`no-undef` and `no-unused-vars`, outside the repository): `phrase-view.js` is clean. In `main.js` the phrase-only imports that the move left unused were removed (`PHRASE_LEVELS`, `PHRASE_TYPES`, `phraseState`, `phraseStats`, `searchPhrases`, `filterPhrasesByCefr`, `meaningPreviewEnabled`, `miniStat`). The remaining warnings were there before this step. The one error is the pre-existing `DEFAULT_PREFS` (§22.2).
- `ci.yml` line 197 now includes `tests/phrase-view.test.mjs`.
- Readiness counts (`readiness_counts.py --write`, then `--check` with `CI=true` and `NODE_PATH` set): rc 0. The Node row went from 654 to 677 (31 files), with the new entry `phrase-view.test.mjs (23)`. The Python row still reads **360**, and the pin was not edited.

### 25.6 Verification

- Node, CI group (`ci.yml` line 197, run exactly as written): **623 pass, 0 fail, 0 skipped**. That is 600 before this step, plus the 23 new tests.
- Python discovery (`python -m unittest discover -s tests -p 'test_*.py'`): **360 run, OK**, rc 0.
- Browser, full run (`tests/run-browser-suites.sh`, Chromium 158.0.8127.0): **all 10 suites pass, rc 0**. This includes `browser-hostile-input.cjs` (phrase search), `browser-learning.cjs`, and the phrase SEC-01 suite.
- WCAG 2.2 AA gate (`tests/a11y-wcag22-gate.cjs`, output to a scratch directory, so the recorded evidence is not overwritten): **PASS**, 27 states, 44 non-text contrast measurements, 0 failing.
- Exam soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`, run alone on this build): **30 minutes, 1,983 cycles, 0 action failures, 0 page errors**. Warm-up excluded (minute 0 dropped), the least-squares slope over 30 samples is **+0.0187 MB/min**, and the heap stays between 39.25 and 39.87 MB. The script's own `slopeMbPerMinute` field reads 0 because it includes the minute-0 sample. The artifact is `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` (re-measured on this build), copied to `docs/perf/memory/soak30-phrase-view-build.json`. The earlier artifact was bound to the previous build and was re-measured, not rebound.
- Evidence manifest (`--write` then `--check`): **0 failures, 5 unbound**. The unbound artifacts are the same open gaps as before.
- Critical-path mutation matrix (`scripts/mutation_critical_paths.mjs`): **29 of 29 killed** (§25.7).

### 25.7 Mutation matrix

- The matrix targets the scheduler, exam scoring, persistence and telemetry. It does not cover phrase rendering, so the phrase-specific controls in §25.3 are the evidence for this step. The matrix was run on this build as a regression check on the rest of the application, with output in `/tmp/work/phrase/mutation.log`. **Result: 29 mutants, 29 killed, 0 survived, 0 inconclusive; rc 0.** The committed evidence files `docs/phase-a/evidence/mutation-critical-paths-{before,after}.json` were not regenerated.

### 25.8 Not claimed

- The Phase A verdict stays BLOCKED — NOT COMPLETE.
- The `DEFAULT_PREFS` defect in §22.2 is open. The phrase view does not change it.
- The phrase view is covered by a fake-DOM test and by the real-browser suites. Screen-reader and touch behaviour were not tested in this step.
- The soak is a sandbox measurement on Chromium 158, not a device or another engine (DP-04).
- The five unbound artifacts remain unbound.

## 26. A4 step: settings view (Settings page)

Starting point: branch `arena/fd7bda2b-chuyen-anh` at `dbd476a` (the phrase step, §25; hosted CI run 47668341407, success). The local checkout had drifted to an unrelated commit with 71 changes. It was backed up and reset to `origin/arena/fd7bda2b-chuyen-anh` before this step began.

### 26.1 What moved, and the boundary

- Moved from `createApp` into `src/app/app/settings-view.js` (174 lines): the whole `renderSettings` body, its markup and its control bindings. That covers the learning options, the priority session block, the flagged-word list, the progress and device backups, the data information, the diagnostics panel and the about panel.
- `main.js` went from 1,646 to 1,552 lines. `renderSettings` stays as a one-line delegate, because the router calls it by name.
- Kept in `main.js`, because they own state, storage or session work: every storage write (`saveFlagged`, `saveStudyConfig`, `persist`), the progress and device import and export functions, `resetProgress`, the telemetry functions (`setTelemetryConsent`, `clearDiagnostics`, `telemetryReport`, `telemetryEnvironment`, `recordTelemetry`), the network sender wrapper, the presentation controller, and the study-config wrappers. The view reaches them only through `actions`.
- Injection. `live` holds getters for the seven values the page reads and the boot code reassigns: `flagged`, `theme`, `language`, `prefs`, `presentation`, `telemetryConsent` and `telemetryLog`. `data` holds `deck`, `archivedIds`, `familyHeadOf`, `phrases`, `root`, and a getter for `loaded`, which is assigned during load. `format` holds `meaningSwitchMarkup`, `passiveGlossSegment`, `studyConfigMarkup`, `prioritySummaryMarkup` and `examHistoryMarkup`. `actions` holds the 21 writes and side effects the page calls.
- Two small wrappers in `main.js` replace inline writes, with the same statements in the same order: `setSessionSize` (sets the preference, sanitises and saves the study configuration, reports a failed save, then persists) and `unflag` (removes the id and reports a failed save). The view calls `renderShell` itself, as before.
- Pure helpers are imported directly: `escapeHtml`, `formatCount`, `iconMarkup`, `interfaceSwitchMarkup`, `canSendTelemetry`, `buildTelemetryRequest`, `telemetrySendMessage`, `telemetryReportFilename`, and the telemetry and licence constants.
- Fourteen imports that the move left unused were removed from `main.js`. The import line in `settings-view.js` is single-line, because the module validator rejects multi-line imports.
- Not changed: the storage modules, the storage contracts, the telemetry rules, the consent rules, the import validation, the markup, and the toast text.

### 26.2 Preserved behaviour

- A browser transcript drives the page through 30 user steps, once per language. It covers the language, theme, keyboard, session size, meaning and interface switches, the study focus, CEFR and timed controls, unflagging, the flagged and priority session starts, progress export and invalid import, device settings export, valid and invalid import, diagnostics on, download and clear, diagnostics off, and reset. The learner is seeded with three flagged words. Randomness is seeded.
- The baseline was captured on the pre-change build (`dbd476a`). After the change, all 30 rendered page states are byte-identical to the baseline in both Vietnamese and English. The toasts match, and there are no page errors in either run.
- The downloaded progress and device files match after masking timestamps. The only fields that differ are wall-clock times (`exportedAt`, `nextReview`, `generatedAt`, `decidedAt`), which come from the clock and differ on every run.
- The network telemetry send is not exercised in the transcript, because the sandbox is offline. It is covered by the unit tests, which inject the sender.

### 26.3 Tests and controls

- `tests/settings-view.test.mjs`: 29 tests, all passing. They drive the real view through a fake DOM and spy actions. Coverage: section order and headings; the selected options and the pressed switches that reflect state; the flagged count and the empty state; a hostile flagged word that prints as text; formatted data counts and the escaped version; the disabled states of the diagnostics buttons with consent off and on; the language and theme changes, including a refused change that reverts the control; the keyboard switch; the session size passed as a number; unflag; the priority and flagged session starts, with the flagged set read at click time; the study and history bindings; the export and import buttons forwarding to their hidden inputs; the import change events; reset reached only through its own control; diagnostics consent on and off, including a failed save; the diagnostics download, with its file name from the report date; the send button locked in flight, with the success and failure outcomes recorded; and clear.
- `tests/static-app.test.js` (three guards updated for the moved code). The count of sender references in the bundle is now 3, each with one role: the definition, the single action wrapper in `main.js`, and the Settings send button's action call. The count was 2 when the button called the sender directly. Three Settings slices now end at the module's `return { renderSettings };`, not at `exportDownload`, which pulled in unrelated `main.js` code. The guard still checks the same conditions.
- `ci.yml` line 197 includes `tests/settings-view.test.mjs`.

### 26.4 SEC-01 register

- Entry 24 (the Settings page markup, classified `escaped`, runtime-verified by `browser-sec01-learn-hostile.cjs`) moved file only, from `main.js` to `settings-view.js`. Its anchor is unchanged, because the line is verbatim. Its `id` is kept.
- The entry is re-sequenced to scanner order: after the search-view sinks and before the shell-view sinks. The register checks are order-sensitive.
- The site is runtime-verified, not statically reasoned, so no interpolation list is recorded for it. The static interpolation test passes 5 of 5 without a `--write`.

### 26.5 Build, module graph and readiness

- `src/app/modules.json` lists `app/settings-view.js` before `app/main.js`.
- Build: `build_app.py --check` rc 0. `index.html` is 23,861,020 bytes (was 23,857,812). The module graph reports 41 modules, 483 top-level names, no implicit references, and the 7 reviewed cycles.
- ESLint 8.57.0 (`no-undef` and `no-unused-vars`): `settings-view.js` is clean. `main.js` has the baseline: 1 error (`DEFAULT_PREFS`, the open defect in §22.2) and 9 warnings.
- Readiness counts (`readiness_counts.py --write`, then `--check` with `NODE_PATH` set): rc 0. The Node row reads **PASS (706/706)**, with the new entry `settings-view.test.mjs (29)`. The Python row reads **PASS (365/365)**: 360 discovery tests, pin unchanged, plus 5 archive tests. The archive suite needs `scripts/exams/requirements.txt`, which was installed into the verification environment.

### 26.6 Verification

- Node, CI group (`ci.yml` line 197, run exactly as written): **652 pass, 0 fail**. Before this step the group ran 623 tests.
- Telemetry suites (`tests/telemetry-api.test.js`, `tests/telemetry-entrypoint.test.js`): **23 pass, 0 fail**. Shard and workflow suites: **35 pass, 0 fail**.
- Python discovery (`python -m unittest discover -s tests -p 'test_*.py'`): **360 run, OK**, rc 0. The pinned total was not edited.
- Browser, full run (`tests/run-browser-suites.sh`, Chromium 158.0.8127.0): **all 10 suites pass, rc 0**. This includes `browser-sec01-learn-hostile.cjs`, which drives the Settings flagged-word list with hostile shipped meanings.
- WCAG 2.2 AA gate (`tests/a11y-wcag22-gate.cjs`): **PASS**, 27 states, 44 non-text contrast measurements, 0 failing.
- Exam soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`, run alone on this build): **30.01 minutes, 1,701 cycles, 0 action failures, 0 page errors**. Warm-up excluded (minute 0 dropped), the least-squares slope over 30 samples is **+0.0165 MB/min**. The heap stays between 39.24 and 39.84 MB. The script's own `slopeMbPerMinute` field reads 0 because it includes minute 0. The artifact is `docs/perf/PERF_EXAM_SOAK_PHASE_A.json`, with a copy at `docs/perf/memory/soak30-settings-view-build.json`.
- Evidence manifest (`--write`, then `--check`): **0 failures, 5 unbound**. The unbound artifacts are the same open gaps as before.

### 26.7 Mutation matrix

- Critical-path matrix (`scripts/mutation_critical_paths.mjs`): **29 of 29 killed**, rc 0.
- Controls on `settings-view.js`, each applied alone and then restored byte-for-byte (SHA-256 checked before and after): **7 of 7 killed**. (1) a refused language change keeps the rejected value on screen; (2) the send button is not locked in flight; (3) unflag does not re-render; (4) the flagged session reads the set captured at render time; (5) a stored flagged word is printed without escaping; (6) the clear button is enabled with an empty log; (7) the session size is passed as text, not a number.

### 26.8 Not claimed

- The Phase A verdict stays BLOCKED — NOT COMPLETE.
- The `DEFAULT_PREFS` defect in the backup import (§22.2) is open. The settings move does not change `importFile`, so the defect is unchanged.
- The network telemetry send is covered by unit tests with the sender injected. It is not exercised end to end in the browser, because the sandbox is offline.
- Screen-reader and touch behaviour were not tested in this step.
- The soak is a sandbox measurement on Chromium 158, not a device or another engine (DP-04).
- The five unbound artifacts remain unbound.

## 27. A4 step: file actions (progress backup, device settings, reset)

### 27.1 What moved, and the boundary

- New module `src/app/app/file-actions.js`, 227 lines. `createFileActionsController({ storage, state, derived, actions, download, confirm })` returns five functions: `exportDownload`, `exportDeviceSettingsFile`, `importDeviceSettingsFile`, `importFile` and `resetProgress`. `importFile` is the progress-backup import. It is in this step because the assignment names it.
- `main.js` went from 1,552 to 1,399 lines. The five handlers and the Blob download helper left the file. `main.js` keeps the `fileActions` wiring, and the `actions` object points at the controller's functions. `onExport` in the home view also points at `fileActions.exportDownload`.
- Injection, following the `learner-stores.js` pattern:
  - `state` is the existing `liveState` object: get and set accessors for `progress`, `prefs`, `favorites`, `history`, `streak`, `studyConfig`, `cefrSelection`, `flagged`, `theme`, `seenBadges`, `presentation`, `phraseProgress` and `language`. The handlers read and assign through it, so they always see the live values.
  - `derived` holds `validIds`, `vocabulary` and `phrases`.
  - `actions` holds `toast`, `renderShell`, `recordTelemetry`, `reloadLearnerStores`, `enforceStudyPool`, `applyTheme`, `applyInterface`, `clearActiveSession`, `resetPhraseSession` and `persist`. `resetPhraseSession` replaces the direct assignment `phraseSession = null`.
  - `download` defaults to the browser Blob download. Its MIME types are unchanged: `application/json` for the progress backup and `application/json;charset=utf-8` for device settings.
- Reused without change: `storage/learner-import.js` (`commitLearnerImport`, `importSucceeded`), `storage/device-settings.js`, `storage/learner-data.js`, `storage/study-settings.js` and `domain/phrases.js`. Their contracts are not touched.
- Thirteen imports that the move left unused were removed from `main.js`. ESLint is the authority for this: the baseline unused-variable errors that existed before this step stay as they were.
- Not moved: `persist`, `learnerStores`, `recordTelemetry`, the storage listener, the phrase-session functions and the keydown handler.

### 27.2 Preserved behaviour

- A scripted session of nine steps was run through the real Settings page, once on the previous build (`HEAD`, `21275cc`) and once on this build. The steps are: the initial page; a valid progress import; a progress export; an invalid progress import; a device export; a valid device import; an invalid device import (bad JSON); an invalid device import (wrong format); and a confirmed reset. The script seeds `Math.random`, and it masks only the clock-derived values (ISO timestamps and epoch-millisecond numbers).
- The two runs are **identical** in every step: the visible text, the toasts, the stored `localStorage` entries, the two downloaded files (name and content after masking), and the confirmation dialog. There were no page errors.
- Toasts seen on the new build: `Đã xuất bản sao JSON.`; `Import thất bại: Tệp sao lưu không đúng phiên bản của Chuyên Anh.`; `Đã xuất cài đặt thiết bị.`; `Nhập cài đặt thiết bị thất bại: Tệp cài đặt không phải JSON hợp lệ.`; `Nhập cài đặt thiết bị thất bại: Tệp này không phải bản sao cài đặt thiết bị của Chuyên Anh.`; `Đã xóa dữ liệu học.`. The valid device import shows its English success text, because the imported settings select English.
- Code-level: the handler bodies are the same statements in the same order, with two mechanical changes. Reads of the moved variables go through `state.`, and the `persist()` call and the `saveFlagged` / `saveSeenBadges` / `savePhraseProgress` calls in reset are unchanged. The device export now calls the Blob helper directly, not `downloadExamJson`; it writes the same Blob with the same MIME type.
- Pre-existing defect (§22.2), **not fixed and pinned by a test**: `importFile` uses `DEFAULT_PREFS`, which the module source does not import. The single-file build resolves the name, so the browser runs are unaffected. The name now sits in `file-actions.js`. Under plain module evaluation, a valid backup is refused with `Import thất bại: DEFAULT_PREFS is not defined`, after the in-memory session has been cleared. Storage is not written.

### 27.3 Tests and controls

- `tests/file-actions.test.mjs`: **20 tests, all passing**. They use a map-backed storage that can refuse writes, the real `learner-stores` persist and reload, and spies for each side effect. Coverage:
  - **Success:** the progress export (name, MIME type, row-count telemetry with no contents, and a round trip through `validateImportPayload`); the device export (format, no learner data); a valid backup import (memory, storage, the cleared session, the file input reset); a v1 backup that keeps the device's own hard-word list and badges; a full backup that replaces them; a valid device import (theme and language, both in storage and in memory); and a confirmed reset (every store, the phrase store and the phrase session).
  - **Invalid files:** invalid JSON for both imports, a file from another app, and a wrong-format device file. Each is refused before any stored or in-memory value changes, and the session is not cleared. Oversized files are refused by `file.size`, and `file.text()` is never called. A missing file does nothing.
  - **Failed operations:** a refused backup write leaves storage unchanged, reloads memory and reports the failure without a success message. A refused device write keeps the old settings and reloads. A refused reset is reported as an error, never as success.
  - **Reset confirmation:** a declined reset changes nothing and writes nothing.
  - **Pinned defect:** the `DEFAULT_PREFS` test described in §27.2.
- Controls. Three mutations were applied to `file-actions.js`, one at a time, and each was killed by the test file: (1) the backup import skips its success check; (2) reset reports success after a failed write; (3) the backup import's size guard is removed. The file was restored and compared byte for byte with `cmp`.
- `tests/static-app.test.js`: two literal assertions (the backup export and the reset) now match `state.phraseProgress`, the form the moved code uses. The other slice guards still pass, because the built `index.html` contains the moved code.
- `ci.yml` line 197 includes `tests/file-actions.test.mjs`.
- `audit/v100/FINAL_READINESS_CHECKLIST.md`: the Node suite row names `file-actions.test.mjs` (`20`). The first Python discovery run failed on this (`test_ci_gate_coverage`), before the row was added.

### 27.4 SEC-01 register

- The moved code contains no `innerHTML`, `insertAdjacentHTML`, `outerHTML` or `document.write`. The register (`docs/phase-a/sec01-innerhtml-register.json`) is unchanged, and no re-sequencing was needed. Both SEC-01 guards pass in the Node group.

### 27.5 Build, module graph and readiness

- `src/app/modules.json` lists `app/file-actions.js` before `app/main.js`. The multi-line import of `device-settings.js` was rewritten as one line, because the module validator rejects multi-line imports.
- Build: `build_app.py --check` rc 0. `index.html` is 23,864,402 bytes (was 23,861,020). The module graph reports 42 modules, 485 top-level names, no implicit references, and the 7 reviewed cycles.
- ESLint 8.57.0 (`no-undef` and `no-unused-vars`), run with the same ad hoc configuration as before. `file-actions.js` has one error: `DEFAULT_PREFS`. `main.js` has the baseline unused-variable errors and nothing new. The total stays at 10, the same as before the step. Only the location of the `DEFAULT_PREFS` error changed.
- Readiness counts (`readiness_counts.py --write`, then `--check`, with `NODE_PATH` set): rc 0. The Node row reads **PASS (726/726)**, which is 706 plus the 20 new tests. The Python row reads **PASS (365/365)**: 360 discovery tests, pin unchanged, plus 5 archive tests.

### 27.6 Verification

- Node group (`ci.yml` line 197, run exactly as written): **672 pass, 0 fail**. The previous step ran 652 tests; the difference is the 20 new tests.
- Static gate script (run on the final tree): build check, vocabulary and phrase embed checks, evidence manifest and its controls, app module check, module-graph negative controls, Python discovery (**360 run, OK**), exam archive (**5 OK**), the critical-path mutation matrix (**29 of 29 killed**, rc 0), the browser shard check, shard and workflow suites (**35 pass, 0 fail**), telemetry suites (**23 pass, 0 fail**) and readiness counts. All rc 0.
- Browser, full run (`tests/run-browser-suites.sh`, Chromium 158.0.8127.0): **all 10 suites pass, rc 0**. `browser-learning.cjs` drives the real progress export, import, reset and failed-quota paths through the file inputs.
- Real-page check of the device-settings flow, run as a one-off script and not committed: the export downloads `chuyen-anh-device-settings-<date>.json` with the correct format. A valid file changes the theme in both the control and storage. Invalid JSON and a wrong-format file are refused with translated messages, and storage is unchanged after each refusal. No page errors.
- WCAG 2.2 AA gate (`tests/a11y-wcag22-gate.cjs`): **PASS**, 27 states, 44 non-text contrast measurements, 0 failing.
- Exam soak (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60 --json docs/perf/PERF_EXAM_SOAK_PHASE_A.json`, run alone on this build): **30.01 minutes, 1,681 cycles, 0 action failures, 0 page errors**. Warm-up excluded (minute 0 dropped), the least-squares slope over 30 samples is **+0.0165 MB/min**. The heap stays between 39.25 and 39.81 MB. The script's own `slopeMbPerMinute` field reads 0 because it includes minute 0. Copy: `docs/perf/memory/soak30-file-actions-build.json`.
- Evidence manifest (`--write`, then `--check`): **0 failures, 5 unbound**. `tests/evidence_manifest_controls.py`: OK. The unbound artifacts are the same open gaps as before.

### 27.7 Not claimed

- The Phase A verdict stays BLOCKED — NOT COMPLETE.
- The `DEFAULT_PREFS` defect in the backup import (§22.2) is open. It moved file, and it is pinned by a test. It is not fixed.
- The before/after transcript and the one-off device-settings check are sandbox artifacts under `/tmp`, not committed files. The numbers above are what they reported.
- Screen-reader and touch behaviour were not tested in this step.
- The soak is a sandbox measurement on Chromium 158, not a device or another engine (DP-04).
- The five unbound artifacts remain unbound.
- The verdict is not changed by this step. Phase A has other open items recorded in §15.5, §24.6, §25.8 and §26.8.

## 28. A4 step: session flow and telemetry controller (partial A4)

Verdict for A4: **still open**. This step moves two responsibilities out of `createApp`. Large responsibilities remain in it, listed in §28.7.

### 28.1 What moved, and the boundary

- New module `src/app/app/session-flow.js` (601 lines). `createSessionFlow({ state, derived, actions })` owns the card flow: starting, grading, skipping and finishing sessions. It reads and writes the shared state through the `liveState` accessors.
- New module `src/app/app/telemetry-controller.js` (66 lines). `createTelemetryController({ state, storage })` owns consent, the bounded local log and the diagnostics report.
- `session-controller.js` keeps the countdown and the match board. `sessionFlow` reaches them through `sessionState`.
- `main.js` went from 1,399 lines (at `3497532`) to 861 lines. The number of nested functions inside `createApp` went from 71 to 39.
- Both new modules are listed in `src/app/modules.json` before `app/main.js`, as single-line imports.
- Not moved (still in `createApp`): boot, `persist`, `toast`, `applyTheme`, `applyInterface`, `renderShell`, `renderView`, the storage listener, the study-config helpers, `setStudyScope`, the phrase-session transitions and the keydown handler.

### 28.2 Module-graph cycles

- Not changed in this step. The validator still reports the 7 reviewed cycles, and `KNOWN_CYCLES` in `scripts/validate_module_graph.py` is unchanged.
- The planned leaf moves (masking helpers, `isTypableHeadword`, `fingerprint`, `examNormalizeText`) are not done.

### 28.3 Tests and controls

- `tests/app-composition.test.mjs` (new, 11 tests). It covers the telemetry controller's behaviour and an architecture ratchet on `createApp`, with the `MOVED_TO_CONTROLLERS` and `CREATE_APP_FUNCTIONS` lists. It is registered in `.github/workflows/ci.yml` after `tests/file-actions.test.mjs`.
- Guards that sliced `main.js` by function name were re-pointed to the new modules, with each assertion kept. No assertion was relaxed. The streak, consent and first-pass checks are not weakened.
- Sprint-contract assertions in `tests/test_sprint_exam_features.py` now match the `state.*` and `actions.*` spellings (6 tests).
- Real-invariant failures were fixed in code, not in the guard.
- The readiness checklist Python row is regenerated from a tree where all discovery tests pass. It shows `360` unit tests and `PASS (365/365)`, the same as HEAD. The stated total matches `discovered_cases()`, because PyYAML was installed from `tests/requirements.txt`, so no test skips.
- The checklist Node row reads `PASS (737/737)`. The run itself shows 735 pass and 2 skipped, the same skips as baseline, which the writer counts toward the total.

### 28.4 Build, module graph and readiness

- `scripts/build_app.py`: clean. `index.html` is 23,870,627 bytes.
- Module graph: 44 modules, 487 top-level names, no implicit references, 7 reviewed import cycles.
- ESLint (`no-undef`, `no-unused-vars`) on `session-flow.js`, `telemetry-controller.js` and `main.js`: 0 errors.

### 28.5 Verification

- Node (`node --test` over `tests/*.test.js` and `tests/*.test.mjs`): 737 tests, 735 pass, 0 fail, 2 skipped (the same skips as baseline).
- Python discovery (`python3 -m unittest discover`, with `tests/requirements.txt` installed): 360 tests, OK, 0 skipped.
- Browser suites on Chromium: 10 suites pass, including the learning suite, the exam suite, the hostile-input suites and the SEC-01 suites. Exit status 0.

### 28.6 Pre-existing defect (unchanged)

- `importFile` uses `DEFAULT_PREFS`, which is not defined in its module. ESLint reports it as `no-undef`. It is pinned by a test and documented in §27.2. It is not fixed in this step.

### 28.7 Not claimed

- A4 is **not complete**. `createApp` still has 39 nested functions and still owns boot, persistence, toasts, the render loop, study config and phrase transitions. The module-graph cycles are unchanged at 7.
- The verdict stays BLOCKED, as in §27.7.

## 29. SEC-01 stem-specific leakage check

Scope: a check only. No parser or renderer code was changed. The 31-sink register and the static-interpolation guard are unchanged.

### 29.1 Boundary (traced)

- `src/app/exam/answer-keys.js` `parseExamQuestions`: after a question marker, every non-option line is pushed into `draft.parts`.
- `examQuestionFromDraft`: `prompt = examPlain(draft.parts.join(' '))`. This is the stem.
- `src/app/exam/exam-view.js`: the stem heading renders `escapeHtml(question.prompt)` and nothing else (`#exam-current-question-heading`).
- So any answer-key line between a stem and its options reaches the rendered stem.

### 29.2 Defect found (open, not fixed here)

- Confirmed with the parser. These answer-key forms placed between a stem and its options are appended to the stem: `Answer: B`, `Key: B`, `Correct answer: B`, `ANSWER B`, `(B)`, `Đáp án: B`, `Đáp án B`, `→ B`.
- Adjacent, outside the stem: a lowercase answer line after the last option is appended to that option's text (`gone answer: b`).

### 29.3 Test

- `tests/sec01-stem-leakage.test.mjs` (13 tests): 8 adversarial cases, one per form above, marked `todo` with the defect named. 5 negative controls pass: a clean stem and options exactly; a legitimate stem containing "Answer" kept intact; an answer line after the options not reaching the stem; no cross-question leak; and the static heading check.
- The `todo` marker keeps the suite green while the defect is open. Node reports these 8 as TODO, not pass. When the parser is fixed, remove the marker so the cases gate CI.
- Registered in `ci.yml` line 197. Readiness Node row regenerated: `PASS (740/740)`.

### 29.4 Not claimed

- SEC-01 is not closed by this step. The stem leak is an open defect with a failing adversarial test.

## 30. A5 same-key multi-tab conflict on the staged commit

Scope: the staged, all-or-nothing commit used by the learner import, the progress restore and device settings. Routine saves (answers, streak, favourites) are not staged and are **not covered** by this step (see 30.4).

### 30.1 Gap (traced)

- `createWriteStaging` recorded only the writes. `commitStagedWrites` took its rollback snapshot at commit time. A value another tab changed after the file was staged was therefore overwritten silently, and the rollback would have restored that newer value on a later failure.

### 30.2 Mechanism

- `createWriteStaging` captures each key's original value the first time that key is staged (`staged.base`).
- `commitStagedWrites(realStorage, writes, base)` compares each staged key with its base before any preflight or write. On a mismatch it returns `'conflict'` and writes nothing. A key whose base cannot be read is refused (`false`), not written blind. Calls without a base behave exactly as before, so the existing matrix is unchanged.
- `applyDeviceSettings` passes `'conflict'` through. `file-actions.js` shows a distinct message for a learner-import conflict: the data was changed in another tab and nothing was written.
- **This is an optimistic conflict check, not a compare-and-set.** localStorage has no atomic compare-and-set. The check and the first write are separate operations, so a change landing between them is not excluded. The window is narrowed, not closed. A lock (Web Locks) would close it for writers that take the lock, but it needs an asynchronous commit and only covers writers that take the same lock. That decision is left to the owner (30.4).

### 30.3 Tests

- `tests/storage-multitab-conflict.test.mjs` (9 tests), deterministic: the other tab's write is injected between staging and commit.
  - Adversarial: a changed key is refused, and the other key in the batch is not written either; a staged removal of a changed key is refused; a key the other tab deleted is not recreated.
  - Negative controls: a change outside the batch does not block the commit; no change commits as before; the same value written by another tab is not a conflict; the unguarded call (no base) overwrites the newer value, which shows the test can see the defect.
  - Unreadable snapshot is refused; the base is fixed at first staging.
- The existing `storage-fault-matrix.test.mjs` and `learner-import`, `file-actions`, `critical-path-invariants` suites pass unchanged.
- Registered in `ci.yml` line 197. Node: 759 tests, 749 pass, 0 fail, 2 skipped, 8 TODO (the SEC-01 stem defect from §29).
- Readiness Node row regenerated: `PASS (749/749)`.
- Browser suites (Chromium 158): 10 of 10 pass, exit 0.

### 30.4 Not closed, and the owner decision

- **Routine saves are not covered.** Tab B's ordinary save of progress or streak can still overwrite tab A's newer value. Only the staged import, restore and device-settings commits check for conflicts. Covering routine saves needs either a per-key version stamp written by every saver, or a lock held by every writer. Both are design changes across the persistence layer.
- The residual window between the conflict check and the first write remains (30.2).
- A5 multi-tab is therefore **partially closed**: the import and restore commit is protected against silent overwrite, and routine saves are not.

## 31. Current state: final head, hosted results, blockers and verdict

This section is the current state. It supersedes §9 and §12, and it corrects the statements in §15.4 and the PR description that were stale. Earlier sections are kept as history.

### 31.1 Heads

- **Evidence head:** `5b2e6e8`. It re-binds the exam soak and manifest to the current build and regenerates the readiness row under CI conditions. Hosted run `47776216003`: **completed, success, 17/17 jobs**, including `checks`, the accessibility gate and all 15 browser shards.
- **Final PR head:** the docs-only commit that adds this section, on top of `5b2e6e8`. Its hash and hosted run are recorded in the PR description. This document does not record its own commit hash, because doing so would change the hash.
- Superseded for code: after `5b2e6e8` and `bb5cbea`, the head `307b3a0` changes application code (§32: `DEFAULT_PREFS` import, SEC-01 key-clause continuation, lint pick), the stem test file, and re-binds the soak, manifest and readiness row. Hosted run `47795611804` on `307b3a0`: success, 17/17 jobs (§32.7).

### 31.2 Hosted CI since `3497532` (the last fully green head before A4)

| Head | Run | Result | Cause |
| --- | --- | --- | --- |
| `7f0044e` (A4 partial) | `47765378876` | failure | `checks`: `evidence_manifest.py --check` (stale binding; §31.3) |
| `2df33bf` (SEC-01 check) | `47766454346` | failure | same step, same cause |
| `392864a` (A5 conflict check) | `47768918416` | failure | same step, same cause |
| `5b2e6e8` (evidence fix) | `47776216003` | **success, 17/17** | — |

- **Verified fact:** in the `checks` job, the failing step comes before Python discovery, the Node suite, the readiness check and the mutation matrix. Those steps were therefore **not run in hosted CI** on `7f0044e`, `2df33bf` or `392864a`. Hosted verification of the A4, SEC-01 and A5 work first exists on `5b2e6e8`.
- **Corrected:** §15.4 said the final-head CI was pending, and the PR description said the same. Both were stale. The hosted results above replace them.

### 31.3 Root cause of the hosted failure (verified)

- `docs/evidence/MANIFEST.json` binds `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` to the `index.html` it was produced against. The recorded size was 23,825,481 bytes.
- Earlier steps rebuilt `index.html` (23,872,487 bytes now) without re-running the soak, so `--check` failed with "built against a different index.html".
- Re-recording the manifest with the old soak artifact would have claimed a binding that is not true. That was not done.
- **Fix:** the 30-minute soak was re-run on the current build (`scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60`). `index.html` was not modified during the run. The manifest was then re-recorded (`--write`). `--check`: 0 failures, 5 unbound. The control tests (`tests/evidence_manifest_controls.py`) pass, 8 of 8. The check was not relaxed.
- The comment in `scripts/evidence_manifest.py` that said the old soak was "byte-identical" to the build was wrong for this binding. It is corrected, and the comment now states the re-bind rule.

### 31.4 Readiness row: measured under the wrong environment (corrected)

- The Node row written in §30 (749/749) was measured without `CI=true` and without `NODE_PATH`. In that environment the parsed-mode tests of `workflow-injection-scan` skip. `tests/test_ci_gate_coverage.py` then failed (20 declared in the checklist, 22 in the file).
- Regenerated under CI conditions (venv interpreter with exam dependencies and PyYAML, `CI=true`, `NODE_PATH` set): **Node `PASS (751/751)`**, `workflow-injection-scan` 22; `readiness_counts.py --check` rc 0. Python row unchanged: `360` unit tests, `PASS (365/365)`.

### 31.5 Verified facts at the evidence head (`5b2e6e8`)

- **Build:** `scripts/build_app.py --check` passes. `index.html` is 23,872,487 bytes. Module graph: 44 modules, 488 top-level names, no implicit references, 7 reviewed cycles (unchanged).
- **Node:** full local run on the same code (`392864a`, which differs from `5b2e6e8` only in evidence files): 759 tests, 749 pass, 0 fail, 2 skipped (baseline skips), 8 TODO (the SEC-01 stem cases of §29). Hosted `checks` succeeded on `5b2e6e8`, which includes the Node step.
- **Python discovery:** 360 tests OK under the venv (`tests/requirements.txt` installed). Run under the system interpreter without PyYAML, 9 telemetry tests skip. That skip is environmental, not a code result.
- **Archive conversion:** 5 OK.
- **Direct run of `tests/test_ci_gate_coverage.py`:** 9 tests OK. The earlier record of `358 != 360` (§13 and §15) does not reproduce at this head. It is historical and not claimed as fixed.
- **Browser:** Chromium, 10 of 10 local suites pass (after the A5 change). Hosted: all 15 shards (Chromium, Firefox, WebKit) succeeded on `5b2e6e8`.
- **Accessibility gate (automated, hosted):** success on `5b2e6e8`. The 27 axe `color-contrast` incompletes on gradient backgrounds remain (§14, §15).
- **Mutation matrix, shard partition, workflow-injection scan, telemetry contract:** all rc 0 locally; hosted `checks` success on `5b2e6e8`.
- **Exam soak (re-run on this build):** 30.01 minutes, 1,680 cycles, 0 action failures, 0 page errors. Heap after warm-up 39.27–39.86 MB. The least-squares slope over the 30 samples after warm-up (minute 0 excluded) is **+0.0169 MB/min**. The script's own `slopeMbPerMinute` field reads 0; §18.5 records why.
- **createApp:** `src/app/app/main.js` is 861 lines (1,399 at `3497532`, 1,552 at `ff78bb3`). 39 nested functions remain in `createApp` (71 at `3497532`).

### 31.6 Task status (recomputed; nothing promoted without direct verification)

| Task | Status | Basis |
| --- | --- | --- |
| A1 test effectiveness and CI reliability | PARTIAL | Unchanged (§2). |
| A2 WCAG 2.2 AA gate | PARTIAL | Automated gate green hosted. 27 gradient `color-contrast` incompletes unresolved in axe. Manual sessions OWNER-BLOCKED. |
| A3 performance protocol | PARTIAL | Soak re-measured on this build. End-to-end interaction not measured. Memory root cause open. |
| A4 `createApp` decomposition | PARTIAL | 861 lines; 39 nested functions; 7 cycles unchanged (§28.7). |
| A5 privacy, storage, rollback | PARTIAL | Staged-commit conflict check added and tested (§30). Routine saves not covered. Retention scheduler: owner decision (§6). |
| A6 documentation | PARTIAL | This section and the PR description bring the record up to date. Phase A is not complete. |
| A7 / DEF-01 import rejects valid backups | **DONE** | Verified on the evidence head: the Node suite (`learner-import`, `file-actions`) and the hosted `checks` job succeeded. Unchanged since `3497532`. |
| A9 / DEF-05 readiness counts | **DONE** | Verified on the evidence head: `readiness_counts.py --check` rc 0 under CI conditions, and the hosted `checks` job succeeded. Earlier DONE depended on hosted runs that were red at the time. |
| A10 / DEF-04 CI browser cancel and Firefox failures | BLOCKED | Historical root cause not established. Logs unreachable (§31.7, item 7). |
| A11 / SEC-01 innerHTML and stem leakage | PARTIAL | 31-sink register unchanged. Stem leakage: parser fix made and tested (§32); browser path not checked; owner sign-off pending. The 8 TODO tests of §29 are now gating tests. Static-reasoned sinks not re-proven. |
| PERF-01 | PARTIAL | §4 and §31.5. Memory growth root cause open. |
| ARCH / createApp | PARTIAL | As A4. |
| Build pipeline | PARTIAL | `build_app.py --check` and the manifest check pass. 5 evidence artifacts unbound. |

### 31.7 Every remaining blocker

Verified facts are marked **[V]**. Hypotheses are marked **[H]**.

1. **SEC-01 stem leakage [V, parser fixed in §32]:** the answer-key forms that entered the stem are now stripped by `examIsAnswerKeyLine` and the trailing-key strip. Verified by 8 adversarial and 6 negative-control tests, which pass on the fixed parser. Browser path not checked, and the owner has not signed off on the fix. Still open until the browser path is checked.
2. **SEC-01 adjacent option-text leak [V, partly fixed in §32]:** a continuation line that ends in a key clause (`gone answer: b`) no longer extends the last option. Verified by a test that fails on the old parser. Still open: a bare letter line (`b`) after the last option is kept as option text, because it can be a wrapped word. Browser path not checked.
3. **`DEFAULT_PREFS` defect [V, CLOSED in §32]:** `file-actions.js` now imports `DEFAULT_PREFS`. The pinned-defect test and its global shim are replaced by regression tests. ESLint `no-undef` over `src/app` is clean.
4. **A5 routine-save overwrite [V]:** the conflict check covers staged commits only (import, restore, device settings). Ordinary saves from another tab can still overwrite newer data (§30.4).
5. **A5 conflict window [V]:** the check is not atomic. A change between the check and the first write is not excluded. Optimistic check, not compare-and-set.
6. **A5 retention scheduler [V]:** expired telemetry rows are deleted only when a new report is accepted. No scheduler exists. Owner decision (§6).
7. **DEF-04 Firefox and WebKit root cause [V]:** the historical failure logs are unreachable from the sandbox (`EOF`; blob host not allowed). Owner action: download job `143987549496` from run `47028583473`. **[H]** the cause is runner timing; not shown.
8. **WebKit cold-cache duration [V]:** not measured (warm installs 31–34 s).
9. **Memory growth root cause [V]:** not established. **[H]** a detached search-shell DOM; not confirmed.
10. **End-to-end interaction latency [V]:** not measured. Exam next-question dispatch is measured; first animation frame is not decomposed end to end.
11. **A4 decomposition [V]:** `createApp` still owns boot, persistence, toasts, the render loop, study config and phrase transitions (39 nested functions). Planned leaf moves to break the 7 cycles are not done.
12. **Module-graph cycles [V]:** 7 reviewed cycles remain (`KNOWN_CYCLES`).
13. **A2 gradient contrast [V]:** 27 axe `color-contrast` incompletes are not resolved. The rendered-measurement gate passes (§14), which is not an axe pass.
14. **Five unbound evidence artifacts [V]:** `PERF_BASELINE_PHASE_A.json`, `PERF_TRACE_STARTUP_PHASE_A.json`, `a11y-wcag22-chromium.json`, `mutation-critical-paths-{before,after}.json`. `--check` reports them as an evidence gap, not a pass.
15. **Manual screen-reader and touch sessions [V]:** OWNER-BLOCKED. No owner or tester is assigned in the repository records.
16. **Device acceptance (DP-04) [V]:** no device supplied. All performance figures are sandbox figures.
17. **Hosted CI on `7f0044e`, `2df33bf`, `392864a` [V]:** failed, all at the same step. Resolved on `5b2e6e8`. Listed for the record; not an open blocker.

### 31.8 Verdict

**BLOCKED — NOT COMPLETE.** The Phase A exit gate (§12.1, §9) is not met. Items 1, 2 and 4–16 above are open; item 3 (`DEFAULT_PREFS`) is closed in §32. The hosted `checks` failure in item 17 is fixed on the evidence head (§31.1). A7 and A9 are DONE on direct verification. No other item is promoted.

## 32. Bug and comment sweep, `DEFAULT_PREFS` closed, SEC-01 parser fix (2026-12-07 session)

Scope: the user asked for comments to be verified, bugs to be fixed cleanly, and the work
to continue until 12:00 UTC. Direct verification only. Nothing is promoted to DONE by this section.

### 32.1 Changes (verified)

- **`DEFAULT_PREFS` defect (§22.2, §27.2, §28.6 are historical; now closed).** `src/app/app/file-actions.js`
  imports `DEFAULT_PREFS` from `core/state-and-storage.js`. The test that pinned the defect and its
  global shim are replaced by two regression tests: a partial backup is merged over the defaults, and
  the source imports the name from its owning module. ESLint `no-undef` over `src/app` is clean.
- **Lint finding (`exam-view.js`, `_valid` unused).** Replaced rest-destructuring with an explicit pick
  of `candidates`, `acceptedAlternatives` and `normalization`, which is what `applyExamKeyCorrection`
  reads. `examCorrectionValidation`'s success path always returns those fields. ESLint is clean.
- **SEC-01 stem leakage (§29 defect).** `answer-keys.js` strips a trailing key from the stem
  (`examQuestionFromDraft`), skips key lines before options (`examIsAnswerKeyLine`), and does not let a
  key-clause continuation extend the last option. Eight stem forms and one option-continuation form
  now pass. Eight negative controls pass, so the fix does not swallow legitimate text.
- **SEC-01 test file.** `tests/sec01-stem-leakage.test.mjs` has no TODO markers. Every case is a literal
  top-level `test(...)`, so the readiness consistency guard (`test_ci_gate_coverage.py`) sees the same
  count the runner executes (18). A loop-generated version had 8 declarations for 16 runs, and the guard
  caught it.

### 32.2 Probe of the open forms (before and after)

| Input (after `D. gone`) | Before | After |
|---|---|---|
| `Answer: B`, `answer: b`, `Answer: B.`, `key: b`, `correct answer: b`, `(b)`, `answer b` | option `gone` | option `gone` (unchanged) |
| `gone answer: b` (continuation with trailing key clause) | `gone gone answer: b` | `gone` |
| `b` alone | `gone b` | `gone b` (**kept**: could be a wrapped word; ambiguous, not changed) |
| `D. the right answer` (negative control) | kept | kept |

### 32.3 Verification (final tree, `index.html` rebuilt)

- Lint: ESLint 8.57.0 `no-undef` and `no-unused-vars` over `src/app`: exit 0.
- Targeted Node suites (7 files): 133 pass, 0 fail. The stem-leakage test fails on the pre-fix parser
  (1 fail) and passes on the fixed parser (0 fail).
- Full Node CI group (`ci.yml` line 197, `CI=true`, pinned `yaml`): 711 pass and 23 pass in the two
  reported blocks, 0 fail, 0 skipped.
- `static-app.test.js` and `critical-path-invariants.test.js`: 180 pass.
- Checks block (`/tmp/work/a4/checks-block.sh`): rc 0, 6 tests OK.
- Soak after the final build (`scripts/perf_exam_soak.mjs`, 30 min, 60 s samples): 30.01 min, 1,662
  cycles, 0 action failures, 0 page errors, heap slope 0.000 MB/min. The earlier run measured
  +0.0169 MB/min; the two runs are not the same sample, so no trend claim is made from either.
- `evidence_manifest.py --write` then `--check`: 0 failures, 5 unbound (the same 5 as §31.7 item 16;
  the build-identity gap is unchanged).
- `readiness_counts.py --write` then `--check` under CI conditions: rc 0. The Node row reads PASS (765/765).

### 32.4 Comment verification

- Limited sweep, not a full audit. The comments I read in the files I changed (`answer-keys.js`,
  `file-actions.js`, `exam-view.js`, `sec01-stem-leakage.test.mjs`, `build_app.py` `embedded_json`,
  `corrections.js` limit comment) match the code. A grep for TODO, FIXME, HACK and "pinned" found
  no stale claim in `src/app`. The remaining comments in `src/app` were not individually verified.
- Report statements that were stale on this branch were corrected in §31.6, §31.7 and §31.8. The
  older sections (§22.2, §27.2, §28.6, §29.2) are historical and are not rewritten.

### 32.5 Not done in this section (blockers, unchanged unless stated)

- SEC-01 browser path for the stem and option fixes: not checked. The owner has not signed off the parser change.
- Bare-letter continuation (`b`) after the last option: kept as option text (ambiguous, §32.2).
- Performance: the exam archive (10.7 MB) and vocabulary (11.4 MB) are inline JSON in `index.html`,
  so every visitor downloads them. The exam archive is already parsed lazily (`exam-view.js`).
  Changing the embed format needs an A/B cold-start run, a re-measure of every perf artifact and a new
  soak. It was not started in this session because the verification would not complete with the
  evidence this session can produce. Recorded as an open performance item, not a claim.
- `createApp` decomposition (A4): still incomplete (§28.7). No change in this section.
- All other blockers in §31.7 are unchanged.

### 32.6 Hosted result

- Head `307b3a0`, hosted run `47795611804`: **completed, success, 17/17 jobs** (`checks`, accessibility WCAG 2.2 AA gate, browser chromium/firefox/webkit shards 1–5). Recorded after the push, so this section does not change the head it reports.

### 32.7 Verdict

**BLOCKED — NOT COMPLETE.** Item 3 (`DEFAULT_PREFS`) is closed in this section. Items 1 and 2 are
partly fixed, and their browser paths remain unchecked. Items 4–16 are open. No item is promoted to DONE.

## 33. Superseding pass: zero module cycles, staged routine saves, rendered latency, build determinism (2026-12-07)

This section is written on a **new branch** (`arena/b1d1f1c2-chuyen-anh`, from PR #103 head `5e987c5`) that
supersedes PR #103. PR #103 is not modified or closed. Older sections are historical and are not rewritten;
where they conflict with this one, this one is current.

### 33.1 What changed, and what proves it

| Area | Change | Evidence |
|---|---|---|
| A4 | `core/text-fingerprint.js` and `exam/exam-text.js` hold the last two shared rules that were being imported both ways. `KNOWN_CYCLES` is **empty**; `modules.json` is now a valid topological order (every import points backwards in the concatenation order). | `scripts/validate_module_graph.py`: `51 modules, 494 top-level names, no implicit references, 0 reviewed import cycles`. `tests/test_module_graph_is_dag.py` (6 cases, 2 negative controls), `scripts/check_app_modules.mjs` links and evaluates all 51 modules. |
| A5 | Routine saves are staged and committed with a baseline compare; a key another tab changed refuses the commit and the tab adopts the other tab's data; a mid-commit failure rolls back. | `tests/learner-stores.test.mjs` (20), `tests/storage-fault-matrix.test.mjs` (23), `tests/browser-a5-two-tab-save.cjs` (two real tabs, normal run PASS, pre-A5 negative control fails). |
| A1.1 | The inconclusive rule is directly controlled, and M42's attribution is explained. | `tests/mutation-harness-controls.test.mjs` (8), full matrix `29/29 killed, 0 survived, 0 inconclusive`. |
| A11.3 | Register site 20 is runtime-covered and the counts are derived, not typed. | `tests/browser-sec01-phrase-hostile.cjs` PASS; `tests/sec01-html-escaping.test.js` derives the summary and fails when a row is flipped. |
| G2 | Build determinism and staleness beyond `index.html`. | `tests/test_build_determinism.py` (8 cases, 2 negative controls). |
| A3.1 | Rendered end-to-end interaction latency, separate from dispatch. | `scripts/perf_interaction_latency.mjs` → `docs/perf/PERF_INTERACTION_LATENCY_PHASE_A.json` (n=10 per interaction, 0 incomplete). |
| A3.4 | Controlled embedded-data A/B. | `docs/perf/EMBEDDED_DATA_AB_REPORT.md`, raw runs `docs/perf/ab/embeddata-*.json`. |
| A3.5 | Perf baseline and startup trace on the final frozen build. | `docs/perf/PERF_BASELINE_PHASE_A.json`, `docs/perf/PERF_TRACE_STARTUP_PHASE_A.json`, both recording the build sha256. |

### 33.2 The two measurement defects the new protocol found (fixed at the cause)

The rendered-latency series revealed a real cost that the DOM-proxy protocol could not see:

- **`senseMatchesCefr` / `entryMatchesCefr` normalised the CEFR selection per sense and per entry.** A full
  redraw normalised the same selection ~3,215 times (43 ms of self time in a 300 ms redraw). The normalised
  value is now computed once per pass and a private `senseMatchesNormalized`/`entryMatchesNormalized` does the
  membership test; the public functions keep their signature and still sanitise their input.
- **`cefrDeck()` rebuilt the whole filtered view on each call** (~8 calls per redraw: study panel, exercise
  availability, priority summary, planner, counts). It is now memoised on the selection *content* and the
  `deck` identity, so an in-place selection edit cannot serve a stale deck either.

Effect on the full-shell interface switch, same protocol, n=10: **356.6 ms → 222.6 ms median rendered,
482.4 → 377.1 p95.** The localized interactions also improved (search keystroke 112.4 → 100.1; Learn answer
158.4 → 118.6; next card 85.0 → 67.5; exam filter 62.6 → 46.9 medians). Behaviour is pinned by the existing
CEFR, sense and static suites: 174 pass before and after the change. A further hotspot remains
(`countDistractorCandidates` inside `exercisePoolAvailability`, asked for every word and every exercise type);
it is reported, not fixed in this pass.

### 33.3 Final measured state on the final build

`index.html`: **23,888,551 bytes**, sha256 `cd259fef19f4f92a1e038f76eb3666b9ff0d0ec095fc332fc43e3667de456c14`
(full value in `docs/evidence/MANIFEST.json`). It differs from the earlier candidate by ~1 KB because
§33.4's fix adds code — a build that loses learner answers is not the build to ship.

| Check | Result |
|---|---|
| Module graph | 51 modules, 0 cycles, 498 names, links and evaluates |
| Build | deterministic across hash seed/locale/timezone; committed page equals a fresh build; `--check` fails on an edit |
| Node tests | 786 pass, 0 fail, 0 skipped |
| Python tests | `unittest discover`: 374 cases, OK |
| Mutation matrix | 29/29 killed, 0 survived, 0 inconclusive (M30 re-anchored after the fix) |
| a11y gate | PASS, 27 states, 44 non-text contrast measurements, 484 painted-pixel text runs, 0 failing |
| Browser suites (chromium) | learning, exams, six hostile suites, stem/option, two-tab storage: all PASS; the two-tab negative control fails as intended |
| Rendered latency | 5 interactions, n=10 each, 0 incomplete, all provisional budgets within |
| Hosted CI | **17/17 pass** on head `43cab0e` (run `47999200001`): 5 chromium + 5 firefox + 5 webkit browser shards, the a11y job and the static checks job |
| Exam soak (30 min) | 1,743 cycles, 0 action failures, 0 page errors, heap 39.32–42.41 MB, slope −0.0007 MB/min (global) / +0.016 post-warm-up; harness retention still unexplained |
| Evidence manifest | bound, 0 failures, 0 unbound |

Measured on **this** build, every artifact carrying sha256 `cd259fef19f4…` and 23,888,551 bytes:
node parse 48.5 ms median / 56 p95; cold ready 983.5 / 1113; warm ready 902 / 1032; search cold 61.1 /
63.1; search warm 53.1 / 62.7; learn session open 45.4 / 86.7; learn step 17 / 57.4; heap 73.1 / 92.9 MB;
0 incomplete in every series; every provisional budget within. Startup trace: 5 runs, 0 failures, busy
916.8 ms median / 1003.9 p95, window 1014.9 / 1070. Rendered: search 100.4 / 127.9; Learn answer 130.1 /
148.7; next card 64.3 / 71.2; exam filter 46.6 / 63.3; interface switch 287.8 / 338.9 — 0 incomplete, all
budgets within. Every earlier figure in this section describes a superseded build and is kept only as
history; no cross-build comparison is claimed from these numbers.

### 33.4 A data-loss defect the browser suite caught in the A5 work (fixed here)

The A5 staged commit in this batch (commit `6a79156`) introduced a **regression that lost a graded
answer**, and it was caught by `tests/browser-learning.cjs`, not by the unit matrix:

- **Symptom.** In a sprint, the first card graded correct persisted only that card's record (the stored
  progress went from 10 records to 8112 on the next write), and every later graded answer was dropped
  while a "Không thể lưu dữ liệu trên thiết bị này." toast appeared.
- **Cause.** The staged commit compares each key with a *baseline* of what this tab last read, and only
  `persist()` refreshed it. Nine other call sites write one of the five persisted keys directly through
  the same save functions (`presentation-controller.js` theme/prefs, `search-view.js` prefs,
  `main.js` favourites, `session-flow.js` history, `learner-stores.js` streak, …). A direct write moved
  the store ahead of the baseline, so the *next* routine save saw a key that no longer matched what it
  had read, concluded "another tab changed it", refused to write and told the learner the save failed.
  The answer was discarded. It is the exact silent-mixed-state failure A5 was meant to remove, moved one
  level up into false positives.
- **Fix.** The baseline is now registered against the live storage (`registerStorageBaseline`) and
  advanced by every write path: `commitStagedWrites` records the values it just committed, and `writeJson`
  (the one writer every single-store save goes through) updates the record after a successful write. A
  genuine write by another tab is still a conflict, because that text was never read by this tab.
- **Proof.** Four new cases in `tests/learner-stores.test.mjs`: a direct prefs write no longer makes the
  next save conflict; the same for favourites, history, streak and progress; a genuine foreign write is
  still refused after a local direct write; and two storages do not share a record. The sprint in
  `tests/browser-learning.cjs` passes (it failed before the fix, on the same tree, with "Meticulous was
  graded correct once: 0 !== 1"). The mutation anchor M30 was re-pointed at `writeJson`'s failure path
  and re-verified (29/29).
- **Second defect, in the test itself.** `tests/browser-a5-two-tab-save.cjs` phase 2 was vacuous: the
  `__A5_NO_LISTENER` guard was injected only when the env flag was set, so the "listener absent" tab
  registered the listener anyway, reloaded, and its "stale" save was actually current. The guard is now
  always injected and each tab decides at runtime; phase 2 then measures the refusal (reported once,
  nothing dropped) and the pre-A5 negative control still overwrites and reports success, so the suite
  fails as intended. This is why the suite must be run, not just written.

Neither defect is in the shipped `main` branch: both are in this branch's own A5 work and are fixed here.

### 33.5 Verification log for this section

Filled from the commands actually run on the final build (`cd259fef19f4…`, 23,888,551 B); the numbers are
the ones the commands printed, not estimates.

| Command | Result |
|---|---|
| `python3 scripts/build_app.py --check` | `index.html matches its sources (23,888,551 bytes)` |
| `python3 scripts/validate_module_graph.py` | 51 modules, 496 top-level names, 0 implicit references, 0 reviewed cycles |
| `python3 -m unittest discover -s tests` | 374 cases, OK (PyYAML installed, so no skips) |
| `node --test tests/*.test.js tests/*.test.mjs` | 786 tests, 786 pass, 0 fail, 0 skipped |
| `node scripts/mutation_critical_paths.mjs` | 29 mutants, 29 killed, 0 survived, 0 inconclusive |
| `node tests/a11y-wcag22-gate.cjs` | PASS, 27 states, 44 non-text measurements, 484 runs, 0 failing |
| `node tests/browser-learning.cjs` | PASS (failed before the §33.4 fix) |
| `node tests/browser-exams.cjs`, six hostile suites, stem/option | PASS |
| `node tests/browser-a5-two-tab-save.cjs` | PASS; `A5_MULTITAB_NEGATIVE_CONTROL=1` fails as intended |
| `node scripts/perf_protocol.mjs --runs 10` | 0 incomplete, all provisional budgets within |
| `node scripts/perf_trace_startup.mjs --runs 5` | 5 runs, 0 failures, busy 916.8 ms median |
| `node scripts/perf_interaction_latency.mjs --runs 10` | 5 interactions, 0 incomplete, all budgets within |
| `node scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60` | 1,743 cycles, 0 failures, 0 page errors |
| `python3 scripts/evidence_manifest.py --check` | 0 failures, 0 unbound |
| `python3 scripts/readiness_counts.py --write` | checklist regenerated; `--check` clean |

Three earlier attempts at these numbers were discarded rather than reported: two were taken with the soak
running (load from the same 2-vCPU sandbox), and one silently produced a Node-only artifact after a missing
`playwright-core` made the browser series skip. Every artifact above was read back and checked for the
browser series and for sha256 `cd259fef19f4…` before it was believed.

## 34. Reconciliation of this report against the tree at `451b561` (2026-12-19)

This section supersedes the **status** statements in §12 and §13 that no longer match the tree. Those
earlier passages are left untouched on purpose: they record what was true at head `1ce61f8`, and
rewriting history would destroy the audit trail this report exists to provide. Everything asserted below
was re-measured on the working tree at `451b561` with the command printed beside it — nothing is copied
from this document or from its predecessors.

### 34.1 Statements superseded

| Claim being superseded | Where it appears | What the tree says at `451b561` | Measured by |
|---|---|---|---|
| "`createApp` decomposition is partial (2,941 lines)" | §12 verdict paragraph | `src/app/app/main.js` is **1,149 lines**; `export async function createApp(root)` sits at line 34 and is a composition root, not a closure of app logic | `wc -l src/app/app/main.js`; `grep -n 'export async function createApp' src/app/app/main.js` |
| A4 "PARTIAL"; `createApp` reduced 3,472 → **2,941 lines**; "state, store, UI and application components **NOT DONE**" | §12 status table, A4 row | **A4 is DONE.** `src/app/modules.json` orders **64** modules; `tests/test_module_graph_is_dag.py` (6 tests) pins the DAG, the removed/kept edges and two negative controls | `python3 -m unittest tests.test_module_graph_is_dag` → `Ran 6 tests … OK` |
| "`createApp` remains one closure of 2,940 lines"; "7 import cycles are reviewed and allowlisted" | §12 status table, ARCH row | **0 reviewed import cycles.** `KNOWN_CYCLES = frozenset()` | `python3 scripts/validate_module_graph.py` → `module graph ok: 64 modules, 691 top-level names, no implicit references, 0 reviewed import cycles` |
| "`src/app/app/main.js` is 2,941 lines, still one closure … Not done; the architecture claim is not satisfied" | §12.4 | superseded by the two rows above | as above |
| "SEC-01 static-reasoned sinks **(16)**: no new code-level invariants were written" | §13.4 | **18** static-reasoned sites, and the code-level invariant for every one of their 339 slots is now written and enforced | `sec01-innerhtml-register.json` `verificationSummary.staticReasoned = 18`; `node scripts/sec01_invariants.mjs` → exit 0, `unproven without a written reason: 0` |
| "Of **32** sinks (31 `innerHTML` + 1 `outerHTML`)"; "`tests/sec01-invariants.test.mjs` (**6 tests**)" | §12 status table, A11 row | **33** `innerHTML` sites + 1 other sink; `sec01-invariants.test.mjs` **13** tests, `sec01-static-interpolations.test.mjs` **6** (19 across the pair), `sec01-html-escaping.test.js` **15** | `grep -c "^test(" tests/sec01-*`; `node --test` on the three files |
| A4 "not started" | §13.4 | see the A4 row of §34.1 — DONE | as above |

### 34.2 Statements re-measured and confirmed unchanged

These were the numbers most likely to have drifted while the review threads were being answered. They did not:

- **SEC-01 register, unchanged byte-for-byte:** 33 sites = **15 runtime `innerHTML` + 18 static-reasoned + 0 static-not-runtime**, plus 1 `otherSink` (`current.outerHTML`) → `runtimeVerified` **16**.
- **`node scripts/sec01_invariants.mjs`** → exit 0: 339 outermost slots, **280 proved** (36 number / 155 literal / 36 escaped / 51 trusted helper / 2 fixed copy), **59 unproven**, **41 `EXCEPTIONS`** entries, **9 `REVIEWED`**, `unproven without a written reason: 0`.
- **A11.4 as shipped, preserved exactly:** 339 slots, 280/339 proven, 41 bounded documented exceptions, the scanner hang fix in `scripts/sec01_interpolations.mjs`, the six original invariant tests, and **both** negative controls (raw `${entry.word}` injected into the error shell; `escapeHtml(title)` dropped from `sessionCard()`).
- **Buckets:** number 36 / trusted 51 / literal 155 / escaped 36 / fixed 2 / unproven 59 → 36+51+155+36+2 = **280 proved**.

### 34.3 Gates measured on this build

| Gate | Result at `451b561` | Command |
|---|---|---|
| SEC-01 invariant suite | **13/13** | `node --test tests/sec01-invariants.test.mjs` |
| SEC-01 register suite | **6/6** | `node --test tests/sec01-static-interpolations.test.mjs` |
| SEC-01 escaping / register-drift suite | **15/15** | `node --test tests/sec01-html-escaping.test.js` |
| Node CI list | **1255 tests / 1250 pass / 5 skipped / 0 fail** (72 files at `ci.yml:289` + `tests/ci-install-retry.test.mjs`) | `node --test` over the `ci.yml:289` list |
| Python | **Ran 502 tests, OK** | `python3 -m unittest discover -s tests -p 'test_*.py'` |
| Module graph | `64 modules, 691 top-level names, no implicit references, 0 reviewed import cycles` | `python3 scripts/validate_module_graph.py` |
| Mutation matrix | **34/34 killed** | `node scripts/mutation_critical_paths.mjs --json` |
| Evidence manifest | **13 entries, 0 failures, 0 unbound** | `python3 scripts/evidence_manifest.py --check` |
| Readiness counts | `ok` — Python **507/0/0 of 507**, Node **1354/5/0 of 1359** | `python3 scripts/readiness_counts.py --check` |
| Hosted CI on `451b561` | all 4 workflows **success**; every Chromium/Firefox/WebKit shard green; `accessibility (WCAG 2.2 AA gate)` green | GitHub Actions |

### 34.4 Phase A status is unchanged by this section

**Phase A remains `PARTIAL`.** Correcting stale prose is not an exit criterion.

- §10.2 still needs: the Firefox shard resolved **or** explicitly documented (it is green here, but its
  historical DEF-04 log still cannot be downloaded from this sandbox — `A1.4`/DEF-04 stays BLOCKED),
  the manual keyboard and screen-reader layers (**unrun**, `A2.3` BLOCKED: no screen reader, display or
  audio output available), and touch on a real device (**unrun**, `A2.4` BLOCKED: no device, no `adb`).
- **No device result, no assistive-technology result and no manual-layer result is claimed anywhere in
  this document. None has been simulated or emulated.**
- Register state after this pass: **18 DONE / 3 BLOCKED** across 21 rows (`A11.4` is a 22nd, separate, DONE
  row for the invariant work). The three BLOCKED rows all require **owner-side hardware or AT access**;
  the exact missing prerequisite for each is recorded in the register's `owner decisions` section.
- The one still-open PR #121 thread (`7Ga550`, assignment-join coverage 277/339) is a *proposed* tightening
  of `EXCEPTIONS`, not a regression: 277 < 280 and the control suite is the constraint. The real fix is
  positional nearest-preceding-declaration scoping in `sec01_invariants.mjs`, which is **not started** and
  is **not** part of Phase A's exit criteria.

### 34.5 Cross-document consistency findings this pass did not close

- `docs/v1.1.0/evidence/check_planning_package.py` currently exits **1** with **17 errors** (bare filenames
  such as `ci.yml`, `main.js`, `session-flow.js` that the checker resolves against the repository root). This
  is a **pre-existing baseline at `451b561`**, it is **not wired into CI**, and it was not made worse by this
  pass. Recorded here so the next reader does not mistake it for damage done by this section.
- `docs/v1.1.0/REVIEW_FINDINGS_LEDGER.md` §4 still carries a five-row table. It described the PR #120 ledger;
  PR #121 ran **24 threads, 23 resolved, 1 open (`7Ga550`, replied and deliberately left open)** with the
  thread-by-thread record in `AGENTS_LOG.md`. Superseding it is deferred to the ledger's next dated append.

## 35. DEF-04 / A1.4: the owner supplied the log (2026-12-20)

This section supersedes the statement in §34 that "the historical DEF-04 log still cannot be
downloaded from this sandbox — `A1.4`/DEF-04 stays BLOCKED". The owner supplied the failing
assertion, which is what `docs/phase-a/RT04_ROOT_CAUSE.md` §6 had been waiting for. The full
text, the analysis and the resulting change are recorded in `RT04_ROOT_CAUSE.md` §7; this
section is the register-level summary.

### 35.1 What the log establishes

* **The assertion.** `locator.waitFor: Timeout 30000ms exceeded` on
  `locator('[data-session="priority"]')`, at `tests/.shards/browser-learning.part4.cjs:628:57`,
  inside `withFreshWorldScenario` (`tests/helpers/fresh_world.cjs:6:12`), called from
  `part4.cjs:612:7`. Regenerating the shard at `d564141` reproduces the log's own banner
  (`suite: 3429 lines`, `scenario lines across shards: 3123`, region check OK) and puts that
  line inside the RT-04 *match* scenario, "A failed match claim resolved later must not extend
  the streak either". The mapping is no longer inferred.
* **No browser crash.** The log's `failure screenshot written` precedes
  `could not capture a failure screenshot: …`, and the first call can only succeed while the
  page is open. The page therefore existed and was photographable for the whole 30 s wait.
* **Two screenshot lines, one failure.** The fresh-world catch photographs before its `finally`
  closes that scenario's browser; `main()`'s catch then runs the same hook against the closed
  page and prints the second line; only then is the timeout itself printed. Four log lines, one
  event, in the order shown — the control flow of the file that produced them.
* **Engine:** `firefox-1490`.

### 35.2 What it does not establish

The **trigger**. `renderLearn` emits the priority button unconditionally and `main.js` defaults
`view` to `'learn'`, so a 30 s absence means boot never reached render. §3 of
`RT04_ROOT_CAUSE.md` reproduced that shape (a boot failure after the vocabulary loads left the
learner on `Đang tải kho từ vựng…` for ever) and §4 fixed it with
`tests/boot-recovery.test.mjs`. *Why* that one fresh Firefox tab failed to boot on 2026-12-03 is
unrecoverable: `gh api repos/coderunknow/Chuyen-Anh/actions/runs/47028583473/artifacts` returns
`total_count: 0` as of 2026-12-20, so the 96,683 B screenshot is gone. **A1.4 is therefore
PARTIAL, not DONE**, and no owner action can change that for this run.

### 35.3 The change the log justified, and its evidence

The log's second line was itself a diagnosis hazard — a crash-shaped sentence in the failure
tail of a shard whose cause was then recorded as inseparable from a crash.

1. `captureFailureScreenshot` moved from `tests/browser-learning.cjs` into
   `tests/helpers/failure_capture.cjs`, so `tests/fresh-world-failure.test.cjs` exercises the
   shipped hook rather than a copy of it (the reasoning already recorded at the top of
   `tests/helpers/bounded_scenario.cjs`).
2. A closed target — however Playwright words it, and whether or not `page.isClosed()` agrees —
   is a **named skip**, never `could not capture …`; a capture that already succeeded is
   reported as already written instead of retried; a genuine failure still surfaces as
   `could not capture`, so the skip cannot hide one.

| Check | Result |
|---|---|
| `tests/fresh-world-failure.test.cjs` | **12 tests, 12 pass, 0 fail** (was 4) |
| Negative control | with the closed-target branch disabled, **2 fail**; restored, 12 pass |
| `node scripts/shard_browser_suite.mjs --check` | OK — `every source line is assigned to exactly one region`, `scenario lines across shards: 3253` unchanged |
| `LAYOUT` anchors | all shifted by the same −20 lines; no scenario boundary moved |
| `node --test tests/static-app.test.js` | **158/158** |
| `shard-browser-suite` + `boot-recovery` | 25 tests, 0 fail (5 pre-existing skips) |
| `tests/test_audit_document_counts.py` | 6 OK |
| `tests/evidence-prose-consistency.test.mjs` | 10 pass |
| `tests/test_ci_gate_coverage.py` | 11 OK |
| `tests/browser-exams.cjs` | **left alone** — it has a single capture site before `finally`, so the double-capture hazard does not apply |

### 35.4 Status

`A1.4` moves from `BLOCKED (diagnosis fixed)` to **PARTIAL (assertion known, mechanism fixed,
trigger unrecoverable)**. Owner action for run 47028583473: **none** — no action restores an
expired blob. A recurrence is diagnosable (`DIAG priority-session wait failed (…)` with the
storage and chip state, `chuyen-anh:boot-failed` with a visible reason, and named capture
outcomes). **Phase A exit remains unclaimed**: A2.3 and A2.4 stay BLOCKED on a screen-reader
tester and a Redmi 13C respectively, and nothing in this section substitutes for either.
