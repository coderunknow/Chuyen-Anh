# PR #121 — completion audit and executable plan

**Status: PLAN ONLY — awaiting owner approval. No implementation has been done for this plan.**
This document is the only file changed by this pass. It does not merge, tag, release, force-push, or write to any cloud service.

- **Repository:** `coderunknow/Chuyen-Anh` · **PR:** #121 (open, not draft) · **PR base:** `main` · **Branch:** `arena/27fc588f-chuyen-anh` (branch base `72d9dc3`, branched from `arena/10842686-chuyen-anh`).
- **Audited HEAD:** `8542405bed71ad40b9fa5686d61ab6ba26c498b1` (live PR `headRefOid` matches; `git ls-remote` matches).
- **Audit date:** 2026-12-24 (UTC).

---

## 0. Corrections to earlier reports (read first)

Earlier statements in this session were checked against code and live state during this audit. These are the corrections. They change statuses and must be applied before anything is merged.

| # | Earlier statement | Finding | Corrected status |
|---|---|---|---|
| C-1 | GM-02 `DONE` (matrix, roadmap, AUDIT_COMPLETION_PLAN §8/§11, DESIGN_LOG; my last turn) | **Reproduced defect.** A valid record with `xpAwards: 1` and no graded history loses the award in `sanitizeProgress` (the early return for `state: new` omits `xpAwards`), and the loss persists through save/load. Open thread `src/app/domain/scheduler.js:42` (P2). The 17/17 CI green did not cover this path. | **PARTIAL** (reopened) |
| C-2 | C5 `DONE` (matrix) | Mock submit cannot persist (P1, `mock-screen.js:250`, reproduced below); listening mock items lose their transcript (P1, `mock-screen.js:251`). | **PARTIAL** |
| C-3 | C6 `DONE` (matrix) | Timer default and section pacing derive from different scorable sets (P2, `exam-view.js:457`); stale "no clock" copy (P3, `exam-view.js:197`, `english-ui.js:333`). | **PARTIAL** |
| C-4 | B2 `DONE — 11 of 11 prototyped and integrated` | Open P1/P2/P3 threads sit on B2 screens: listening answer leak (P1), settings search under sticky header (P2), word-detail speaker control enabled when pronunciation is off (P2), search grid (P2), listening aria target (P3), insights week labels (P3). | **PARTIAL** |
| C-5 | D1 `DONE (substantially)` | The XP import path (C-1) is part of D1's export/import scope. "Substantially" is not a status. | **PARTIAL** |
| C-6 | A2.4 `BLOCKED` (matrix) | Owner decision DP-39 accepted A2.3 and A2.4 as deferred to a named v1.1.x update. | **DEFERRED** (device acceptance still UNPERFORMED) |
| C-7 | DP-34 `OPEN` (DECISIONS_PENDING register) | Owner decision recorded in `REVIEW_FINDINGS_LEDGER.md` and in this task: retain pronunciation, opt-in, default-off, local-only. | Register must read **DECIDED** |
| C-8 | DP-04 "RAM still unknown" (register) | Owner: Redmi 13C, **4 GB RAM**; Android API level still unknown. | Register must record 4 GB RAM; API unknown |
| C-9 | `PRIVACY.md:109` "Records expire after 90 days" | Expiry is enforced only when an accepted report is written (at most once per hour). With no traffic, expired rows remain. Supabase's official cron docs state that scheduled cleanup is not automatic (see §6). | Reword to the factual mechanism; see OWNER-3 |
| C-10 | Release readiness "NOT RECORDED" (matrix) | Correct. No v1.1.0 readiness conclusion exists, and the §10.3 gate cannot be met (§4). | Remains NOT STARTED; not claimed |
| C-11 | "Kilo check unresolved" (AUDIT_COMPLETION_PLAN) | Live check: `statusCheckRollup` for `8542405` has 20 entries, 19 SUCCESS and 1 SKIPPED (CodeRabbit). No Kilo entry exists on this head. | Still UNKNOWN; not a required check on the head |
| C-12 | Matrix A4 row says both "PARTIAL" and "decomposition DONE" | The row is internally inconsistent. The sub-decomposition is verified (`main.js` 1,241 lines per matrix; module graph test). The remaining scope is the TECHNICAL_DEBT_AUDIT §1 list, which is not re-verified in this pass. | **PARTIAL**, split into A4a (DONE) and A4b (to verify) |

Also stale: DESIGN_LOG and matrix §2 state "0 unresolved review threads" for `eb2e72f`. That was true then. It is not true now (12 open on `8542405`). The owner's most recent review (2026-12-24) also added findings after that statement.

---

## 1. Live PR state (revalidated 2026-12-24)

| Item | Value | Source |
|---|---|---|
| State / draft | OPEN / not draft | `gh pr view 121` |
| Base / head | `main` / `arena/27fc588f-chuyen-anh` at `8542405bed71ad40b9fa5686d61ab6ba26c498b1` | `gh pr view`, `git ls-remote origin` |
| Size | 100 commits, 269 files changed, +82,525 / −13,677 | `gh pr view` |
| Mergeability | `MERGEABLE`, `mergeStateStatus: CLEAN`, `reviewDecision: ""` (no approving review) | `gh pr view` |
| CI on head | Run `51542625413` (Static checks): 17/17 jobs success, including the Chromium/Firefox/WebKit shards 1–5 and the accessibility gate. `Validate exam archive` (`51542625500`) success. `Pages content smoke test` success. | `gh api …/actions/runs/51542625413/jobs` |
| Checks not green | CodeRabbit `SKIPPED` (not required). No Kilo entry on this head. | `statusCheckRollup` |
| Review threads | 53 total, **41 resolved, 12 unresolved, 0 outdated** | GraphQL `reviewThreads` |
| Owner reviews on head | 5 (`6493795063`, `6493897311`, `6494033164`, `6494079297`, `6494178828`), all on `8542405` | `gh api …/pulls/121/reviews` |
| Local worktree | Local ref was at base `72d9dc3` with a stale index and 99 untracked files. Each untracked file is byte-identical to `8542405`, and so are the tracked modifications. The branch pointer and index were moved to `8542405` with `git reset --mixed`. No content was changed. | `cmp` against `git show 8542405:<path>`; `git status` now clean |

The 12 unresolved threads, with the severities the reviewer assigned:

| Thread location | Sev | Subject | Verification in this pass |
|---|---|---|---|
| `src/app/exam/mock-screen.js:250` | P1 | Mock records need a stable `contentSha256` | **Reproduced** (see T-01) |
| `src/app/exam/mock-screen.js:251` | P1 | Listening items keep their source transcript | **Code-verified** (see T-02) |
| `src/app/app/listening-view.js:110` | P1 | Answer phrase rendered before reveal | **Code-verified** (T-04) |
| `src/app/exam/exam-view.js:433` | P2 | Corrections keyed by synthetic `mock:` id | **Code-verified** (T-03) |
| `src/app/exam/exam-view.js:457` | P2 | Default duration vs section pacing use different sets | Code-verified; not run (T-06) |
| `src/app/domain/scheduler.js:42` | P2 | Carried XP lost when row normalises to `new` | **Reproduced** (C-1, T-05) |
| `src/styles/app.css:435` | P2 | Settings search hidden under sticky topbar | Reported; not reproduced (T-08) |
| `src/app/app/word-detail-view.js:113` | P2 | Enabled speaker control while pronunciation off | Reported; not reproduced (T-08) |
| `src/app/app/search-view.js:105` | P2 | Grid not updated for speaker cell | Reported; not reproduced (T-08) |
| `src/app/exam/exam-view.js:197` | P3 | Stale "no clock" archive copy | **Code-verified** (T-07) |
| `src/app/app/listening-view.js:116` | P3 | `aria-controls` target absent when collapsed | Code-verified (T-08) |
| `src/app/app/insights-view.js:83` | P3 | Ordinal week labels instead of dates | Reported; not reproduced (T-08) |

No thread is marked outdated, so every open thread is against the current code.

---

## 2. Evidence basis and limits of this audit

- Reproduced in this pass: C-1 (`scheduler.js` probe, save/load round trip) and the P1 mock submit path (`createExamResultRecord` throws `Invalid submitted exam result.` when `contentSha256` is missing, and `mockPracticeRecord` never sets it).
- Verified by code reading: T-02, T-03, T-04, T-06, T-07.
- Not re-run in this pass: the full offline suites and the browser suites. Their green state rests on the CI run `51542625413` on `8542405`, as recorded in the matrix. Browser assertions cannot detect the defects above, because CI was green while these defects were open.
- Matrix and roadmap statuses not listed in §0 were taken from the matrix and roadmap text. They were cross-checked against the open threads and the gate evidence named there. They were not individually re-measured.

---

## 3. Requirement traceability (all A–F items, DONE and non-DONE)

Classes: `DONE | PARTIAL | NOT STARTED | BLOCKED | DEFERRED | POST-RELEASE | OWNER DECISION`.
"Roadmap" means `ROADMAP_V1.1.0.md`; "Matrix" means `PHASE_ACCEPTANCE_MATRIX.md`.

### 3.1 Phase A — Reliability and foundation

| ID | Class | Implementation | Tests / evidence | Notes |
|---|---|---|---|---|
| A1 test effectiveness & CI | DONE | Mutation matrix 34/34 killed; CI green on `8542405` | Matrix §2; run `51542625413` | Flake in WebKit apt step is A10 (below) |
| A1.4 / A10 DEF-04 CI investigation | PARTIAL | WebKit root-caused from job annotation (`bba91d0`, `e677ed7`). Firefox shard 4 root cause not established. | Matrix DEF-04 row; log `143987549496` not fetched | Needs owner log access (OWNER-6) |
| A2.1 automated a11y gate | DONE | axe WCAG 2.2 AA gate blocking in CI | `accessibility (WCAG 2.2 AA gate)` success | Automated layer only; not a conformance claim |
| A2.2 browser harness | DONE | 15 shard jobs across 3 engines | Run `51542625413` | |
| A2.3 manual AT (S1–S8) | DEFERRED | — | DP-39 owner decision | Unperformed. Never simulated. See OWNER-2 (release gate conflict) |
| A2.4 device + touch (T1–T4) | DEFERRED | — | DP-39; `DEVICE_MANIFEST.md` NOT PERFORMED | Matrix still shows BLOCKED; register to be aligned (P0-02) |
| A3 perf protocol | PARTIAL | Protocol run in hosted CI on `3ce07412…`; soak 2,383 actions, 0 failures, slope 0 MB/min | `docs/perf/*`, matrix §4 | Low-end device measurement pending (B5, DP-04) |
| A4a `createApp` decomposition | DONE | `src/app/app/main.js` composition root; 0 reviewed import cycles | `tests/test_module_graph_is_dag.py`; matrix A4 | |
| A4b Technical-debt §1 list | PARTIAL | Not re-verified in this pass | `TECHNICAL_DEBT_AUDIT.md` §1 | P0-02 requires per-item verification |
| A5 storage / rollback / multi-tab | DONE | Staged commits, fault matrix (22), two-tab browser test | `storage-fault-matrix`, `browser-a5-two-tab-save` | |
| A6 documentation refresh | DONE | `HANDOFF_NEXT_AGENT.md` superseded banner | Document-count tests | |
| A7 import defect DEF-01 | DONE | Malformed out-of-deck entry skipped, in-deck still refused | `critical-path-invariants.test.js:268,278` | |
| A8 | RETIRED | — | Owner 2026-12-18: id retired, not reused | Owner asked to drop roadmap reference (P0-02) |
| A9 readiness counts DEF-05 | DONE | `readiness_counts.py --check` in CI | `test_readiness_counts_generation.py`; CI step | Counts must be regenerated with CI-parity env (see P0-03) |
| A10 | See A1.4 | | | |
| A11 SEC-01 innerHTML gate | DONE | 41 sites; `EXCEPTIONS` 44 (≤ 45 ceiling) | `sec01-*` suites 54/54; 0 open SEC-01 threads | Exception count must not rise (standing rule) |
| PERF-01 | PARTIAL | Startup trace on `3ce07412…`: window 660.6 ms median | `docs/perf/*` | Device measurement BLOCKED on owner device (DP-04) |
| Release readiness v1.1.0 | NOT STARTED | — | Matrix: NOT RECORDED | §4 |

### 3.2 Phase B — Application UX

| ID | Class | Implementation | Tests / evidence | Notes |
|---|---|---|---|---|
| B1 exam setup (DP-17) | DONE | Prototype A integrated | `prototype_tasks.json` axe 0; T1/T2 complete | |
| B2 other screens | PARTIAL | 11/11 flows prototyped and selected; selected directions integrated in `src/app` | Matrix B2 row | Open P1/P2/P3 threads on listening, settings, word detail, search, insights (C-4) |
| B3 PWA / offline | DONE | Manifest, service worker, versioned cache | `test-pwa-update` (6), `browser-pwa.cjs`; matrix B3 | |
| B4 accessibility (three layers) | PARTIAL | Automated layer green | Matrix B4 | Manual layers DEFERRED to v1.1.x (owner 2026-12-24, OWNER-2b); unperformed |
| B5 performance budgets | PARTIAL | Node and CI-runner measurements | `docs/perf/*` | Needs low-end device (DP-04) |
| B6 architecture benchmark | DONE | `architecture_benchmark.json`, `ARCHITECTURE_DECISION.md` | Matrix B6 | No improvement claimed |

### 3.3 Phase C — Content, assessment, Exam Engine

| ID | Class | Implementation | Tests / evidence | Notes |
|---|---|---|---|---|
| C1 provenance & copyright schema | DONE | Three separate gated properties; `rights/registry.json` (106 unknown) | `test_audit_document_counts.py`; rights gate | Clearance blocks every distribution channel |
| C2 vocabulary & phrase quality | DEFERRED (v1.1.1) | Audits green (`gloss.v1`, 8,928 senses) | `c2-gloss-phrase-audit.json` | `usageNote` 0 / 8,928; `definition` 2,461 / 8,928. Authoring needs DP-07/DP-08 (OWNER-6) |
| C3 listening & explanations | DEFERRED (v1.1.1) | Schema ready (`audio`, `transcript`, `explanation` fields) | Matrix C3 | 0 audio, 0 transcripts, 0 explanations; `data/audio/` empty. Needs licensed content (OWNER-6) |
| C4 Exam Engine core | DONE | `profiles.js`, `resolveScreenProfile` fail-closed | `exam-*` suites; matrix C4 | The corrections defect (T-03) is recorded under C5 |
| C5 mock composition | PARTIAL | Engine (`composeMockPaper`) + screen (`mock-screen.js`) | 19 engine tests + 11 screen tests | **P1: submit cannot persist (T-01); listening transcript lost (T-02); corrections synthetic id (T-03)** |
| C6 filters, timer, screen | PARTIAL | Timer built; skill/type filters shipped | `exam-clock`, `exam-filters`, `exam-clock-setup` | **P2: pacing population (T-06); P3: stale copy (T-07)** |
| C7 external-exam feasibility | NOT STARTED | Research only; `HOSTS` = app host + localhost | Matrix C7 | Owner 2026-12-24: keep in v1.1.0 as metadata and external links only. Feasibility report to be written (P2-05); no content redistributed |
| C8 external-exam profiles | NOT STARTED | — | Depends on C7 report | Link-only profiles in v1.1.0 (owner 2026-12-24) |

### 3.4 Phase D — Packaging, data safety, updates

| ID | Class | Implementation | Tests / evidence | Notes |
|---|---|---|---|---|
| D0 platform spikes | NOT STARTED | No Tauri, TWA or macOS/Linux prototype evidence in the tree (`grep` of `docs/`, `scripts/`, `src/`) | DP-40 bounded attempt covers D2 only | Non-distributable; executable on GitHub runners (§5, P4-01) |
| D1 export / import | PARTIAL | Versioned export, validated import, backup-before-import (14), migration tests (7, 32) | `backup-preview`, `learner-import`, `file-actions` | XP import defect (C-1, T-05). "Substantially" removed |
| D2 Android TWA | BLOCKED | DP-40 bounded attempt: JDK 17 and Bubblewrap 0.21.0 installed; stopped at Android SDK (`dl.google.com`) and Pages manifest fetch (no route) | Matrix D2; `526c68a` | Install acceptance needs the Redmi 13C (API unknown). Build can move to a GitHub runner (P4-02) |
| D3 Windows NSIS | NOT STARTED | No `windows/` build script; no D0 prototype | Matrix D3 (BLOCKED) | Reclassified: no attempt exists, and DP-40 allows a Windows runner (P4-03). Signing needs spend approval (DP-02) |
| D4 updater | PARTIAL | Web update path DONE (`update-prompt.js`, `ACCEPT_OFFLINE_UPDATE`) | `test-pwa-update` (6) | Packaged path blocked on D2/D3 |
| D5 macOS / Linux / iOS | DEFERRED | — | DP-14, DP-14a: no enrolment; targets recorded as not shipped | Optional (§7). Requires owner signal (OWNER-5) |
| D6 Android alternative | NOT STARTED | — | Spike only if TWA blocked | Conditional (P4-04) |

### 3.5 Phase E — Engagement

| ID | Class | Implementation | Tests / evidence | Notes |
|---|---|---|---|---|
| E0 evidence protocol | DONE | `e0-scheduler-simulation.json`, verdict SIMULATION_ONLY | `e0-evidence-protocol.test.mjs` (18) | |
| E1 component toggles | PARTIAL | Switches for levels, streak, heatmap, spotlight, signals, celebrations | `settings-view`, `study-*` | Leagues DEFERRED to named v1.1.x (OWNER-1a); E1 stays PARTIAL until DP-19 is amended |
| E2 gamification | PARTIAL | Recall-only XP model (`1a785d4`) | `recall-xp.test.mjs` (14) | Leagues not built; FR-6.5 retention half open; GM-02 defect (C-1) |
| E3 personalisation signals | DONE | `study-signals.js`, dismiss bound to evidence | 36/36 | |
| E4 scheduler change | POST-RELEASE | — | DP-24: post-release only | Not in v1.1.0 |
| GM-01 | PARTIAL | As E1 | | Leagues |
| GM-02 | PARTIAL | As E2 | | Reopened (C-1). Previously marked DONE in error |
| GM-03 scheduler replacement | POST-RELEASE | — | Owner: defer; DP-24. E0 simulation exists but no valid evidence for a replacement | Any scheduler replacement requires `ask_user` first and valid evidence (standing rule) |
| GM-04 motion budget | DONE | `motion-budget.json`, 9/9 tests, double-motion pairs resolved | `motion-budget.test.mjs` | |

### 3.6 Phase F — Accounts and opt-in sync (mandatory-gated, DP-19)

| ID | Class | Implementation | Tests / evidence | Notes |
|---|---|---|---|---|
| F0 data model & conflict prototype | DONE | Harness only; `f0-conflict-prototype.json`; 6 scenarios, 0 losses under DP-23, 6 losses under LWW | `sync-conflict-prototype.test.mjs` (14) | SIMULATION only (DP-24) |
| F1 optional accounts | DEFERRED (v1.1.x) | — | Matrix F1 | Needs allowlisted hosts (`api.supabase.com`, `auth.example.com` is an unresolved placeholder) and DP-05 decision (OWNER-5) |
| F2 sync engine | DEFERRED (v1.1.x) | — | Matrix F2–F4 | Requires F1, C4 schema freeze (met), and cloud approval |
| F3 account controls | DEFERRED (v1.1.x) | — | Matrix F2–F4 | Deletion must be verified in the database, not only the UI |
| F4 privacy & consent | DEFERRED (v1.1.x) | — | Matrix F2–F4 | Per-category toggles; exam answers separate toggle |
| F5 infrastructure audit & rollback | DEFERRED (v1.1.x) | — | Matrix F5 | RLS, function exposure, retention, backups (§6) |
| Signed-out learning | DONE | Offline-first, no auth required | — | |
| F scope decision | OWNER DECISION (recorded) | Owner 2026-12-24 (OWNER-5b): F moves to a named v1.1.x update; v1.1.0 ships local-only with sync off. DP-19 must be amended to say so (not yet done) | | DP-19 amendment |

---

## 4. Gaps, root causes, and the plan

### 4.1 Gap table (every non-DONE item)

Columns: **ID | status | gap | root cause | dependencies | files | changes | tests | acceptance | evidence | exit criteria**.

#### Wave P0 — records and governance (no product code)

| ID | status | gap | root cause | dependencies | files | changes | tests | acceptance | evidence | exit criteria |
|---|---|---|---|---|---|---|---|---|---|---|
| P0-01 | PARTIAL → corrected | GM-02, C5, C6, B2, D1 shown DONE while P1/P2 threads open | Status written from gates that do not cover the paths; threads not reconciled into matrix | P1 fixes | `PHASE_ACCEPTANCE_MATRIX.md`, `ROADMAP_V1.1.0.md`, `AUDIT_COMPLETION_PLAN.md` §8/§11, `DESIGN_LOG.md` | Reopen GM-02; set C5, C6, B2, D1 to PARTIAL with thread IDs; retract "DONE" claims made this session | Doc-consistency test (`evidence-prose-consistency`) | Matrix, roadmap and plan give identical status for each ID | This audit §0 | Every row cites a thread, a gate or a commit |
| P0-02 | PARTIAL | Register contradicts decisions: DP-34 OPEN; DP-04 RAM unknown; A2.4 BLOCKED vs DEFERRED; A4 row inconsistent; A8 row present; A4b unverified | Decisions written in ledger but not in register; matrix not updated after DP-39 | None | `DECISIONS_PENDING.md`, `PHASE_ACCEPTANCE_MATRIX.md`, `ROADMAP_V1.1.0.md` | DP-34 → DECIDED (opt-in, default-off, local-only); DP-04 → 4 GB RAM, API unknown; A2.4 → DEFERRED (DP-39); A4 split into A4a/A4b; remove roadmap A8 reference (owner instruction); verify A4b item by item | Doc tests + grep for "OPEN" on DP-34 | Register and matrix agree | Owner decisions in task | No "OPEN" for a decided DP |
| P0-03 | PARTIAL | Readiness Python row was written without `tests/requirements.txt` (`579/11`) | Counts written in a non-CI environment | P0-01 | `FINAL_READINESS_CHECKLIST.md`, `CHANGELOG.md` | Regenerate with CI-parity env after the P1 fixes add tests | `readiness_counts.py --check` in CI-parity env | Check passes in CI | `4ee49a6`, run `51540503186` | Check green on the final head |
| P0-04 | PARTIAL | `PRIVACY.md:109` and related copy say records "expire after 90 days" | Copy describes intent; mechanism is write-triggered | OWNER-3 | `PRIVACY.md`, `ARCHITECTURE_PROPOSAL_V1.1.0.md:83`, `TECHNICAL_DEBT_AUDIT.md:167` | Reword to the mechanism that exists unless OWNER-3 changes it | Privacy-wording test | Wording matches `supabase/migrations/20261029_telemetry_ingest.sql` | Migration file | Wording and code agree |
| P0-05 | UNKNOWN | Kilo check state unknown; no Kilo entry on head | Check not configured on this head | None | `AUDIT_COMPLETION_PLAN.md:65,177` | Record as "not required; absent on 8542405" or obtain status from owner | None | Stated explicitly | `statusCheckRollup` | Recorded |

#### Wave P1 — PR blockers (close all 12 threads)

| ID | status | gap | root cause | dependencies | files | changes | tests | acceptance | evidence | exit criteria |
|---|---|---|---|---|---|---|---|---|---|---|
| T-01 | PARTIAL (C5) | **P1.** Every mock submit fails to persist | `mockPracticeRecord` (mock-screen.js:248) omits `contentSha256`; `createExamResultRecord` (rubric-grading.js:760) throws on a missing hash | P0-01 | `src/app/exam/mock-screen.js`, `src/app/exam/rubric-grading.js` (no change to grading rules) | Derive a deterministic content hash from the composed item source hashes and the mock id; set it on the record; keep `mock:` ids; no change to paper-key format `${examId}@${sha}` | Node: `mockPracticeRecord` has hash; submit yields saved record; deterministic across calls. Browser: submit mock → result visible after reload. Mutation: remove hash → test fails | Mock submit persists and survives reload; no grading rule changed | Probe in this audit; new tests | Thread closed with test ID cited |
| T-02 | PARTIAL (C5) | **P1.** Listening mock items lose the source transcript; their keys remain scorable | `mockPracticeRecord` sets `markdown: ''`; the shared renderer reads transcript only from `record.markdown` | T-01 | `mock-screen.js`, `exam-view.js` (renderer), `composeMockPaper` item shape | Carry per-item transcript/stimulus in the composed items; renderer reads per-item stimulus; a listening item with no stimulus is marked ungradeable (fail-closed), not scored | Node: each listening item in a composed mock has its transcript; a stimulus-less listening key is refused. Browser: listening mock item shows transcript after submit | No scorable listening key without its stimulus | Code read in this audit | Thread closed |
| T-03 | PARTIAL (C5) | **P2.** Learner corrections applied with the synthetic `mock:` id | `exam-view.js:436` passes `record.id` to `examApplyCorrections`; corrections are stored per source paper | T-01 | `exam-view.js`, `corrections.js` | Apply corrections with each item's source paper identity (from its provenance), not the mock id | Node: correction on a mock item is applied and persisted under the source paper key; prune does not drop it. Mutation: revert to `record.id` → fail | Corrections on mock items take effect | Code read in this audit | Thread closed |
| T-04 | PARTIAL (B2 listening) | **P1.** Answer phrase rendered before reveal | `listening-view.js:110` renders `entry.phrase` outside any `revealed` guard; the existing test only checks the transcript container | None | `listening-view.js`, `tests/listening-view*.test.mjs`, `tests/browser-learning.cjs` | Render the phrase only after the learner has typed and revealed (or never in the DOM before reveal); keep the audio control | Node: markup before reveal contains no phrase text. Browser: `#listen-phrase` absent or hidden before reveal; test fails on current code | Phrase text not present before reveal | Code read | Thread closed |
| T-05 | PARTIAL (GM-02, D1) | **P2.** Carried XP lost on normalisation and save/load | `sanitizeProgress` early return for `state: new` omits `xpAwards` (scheduler.js:42–49) | P0-01 | `src/app/domain/scheduler.js`, `tests/recall-xp.test.mjs` | Include `xpAwards` in the `new` return; keep the one-award rule; add import-path test | Node (regression): sanitize, save/load and `carryRecallAwards` keep `xpAwards: 1` for a no-history row. Mutation: drop field → fail. Migration: old rows still earn nothing retroactively | XP survives normalise, save, load, import | Probe in this audit (reproduced) | Thread closed; GM-02 back to DONE only after CI |
| T-06 | PARTIAL (C6) | **P2.** Default duration and section pacing derive from different scorable sets | `exam-view.js:457` builds `scorableIds` from corrected keys; the duration default uses another population | T-03 | `exam-view.js`, `exam-clock.js`, `tests/exam-clock.test.mjs` | Use one scorable set (after corrections) for both | Node: duration and per-section totals equal for a corrected paper. Mutation test | Same population for both | Code read | Thread closed |
| T-07 | PARTIAL (C6) | **P3.** Stale "no clock" copy | Copy written before the practice clock (DP-37) | None | `exam-view.js:197`, `english-ui.js:333` | Replace with DP-37 wording: derived duration and pacing, silent tick, hidden still expires | Static copy test pinned to DP-37 text; English and Vietnamese | No "không có đồng hồ" / "no clock" claim | Code read | Thread closed |
| T-08 | PARTIAL (B2) | **P2/P3.** Settings search under sticky topbar; speaker control enabled with pronunciation off; search grid child count; `aria-controls` target absent; insights ordinal labels | Each verified in source by the reviewer; not reproduced here | P0-01 | `app.css:435`, `word-detail-view.js:113`, `search-view.js:105`, `listening-view.js:116`, `insights-view.js:83` | (a) offset the sticky search below the topbar; (b) bind speaker only when pronunciation is on (DP-34 default-off); (c) update grid template for the speaker cell; (d) keep the controlled element present; (e) show date ranges | Browser at 320 px and 1440 px: search visible while scrolled; no enabled speaker while off; grid aligned; aria target exists; chart dates shown | Each thread closed with a test | Reviewer comments | Five threads closed |

#### Wave P2 — roadmap-level completion (depends on P1 and on owner answers)

| ID | status | gap | root cause | dependencies | files | changes | tests | acceptance | evidence | exit criteria |
|---|---|---|---|---|---|---|---|---|---|---|
| P2-01 | DEFERRED (A2.3, B4) | Manual accessibility layers unperformed | DP-39 deferral; owner chose to amend §10.3 to a named v1.1.x deferral | OWNER-2b (recorded) | `ROADMAP_V1.1.0.md` §10.3, `DECISIONS_PENDING.md` DP-39 | Amend §10.3 wording to name the manual layers as v1.1.x deferral with release-note text stating they were not performed (approved task) | Doc-consistency test | §10.3 and DP-39 agree | Owner answer 2026-12-24 | Amendment merged; no conformance claim |
| P2-02 | PARTIAL (B5, A3, PERF-01) | No low-end device measurement | No device; no `adb` | DP-04 device access | — | Measurement protocol on device once available | `docs/perf` protocol | Budgets confirmed on device | — | Device run recorded, or owner waiver |
| P2-03 | DEFERRED (E1, E2, GM-01 leagues) | Leagues not built | Offline-first design (DP-29) gives no opponent source | OWNER-1a (recorded) | `ROADMAP_V1.1.0.md` E1/E2, DP-19 | Record leagues as a named v1.1.x deferral; amend DP-19 | Doc-consistency test | Recorded as deferral, no stub | Owner answer 2026-12-24 | Amendment merged |
| P2-04 | DEFERRED (C2, C3) to v1.1.1 | Usage notes, definitions, explanations, audio absent | DP-07/DP-08 content rights and editorial capacity | OWNER-6 (recorded, §11) | `data/vocabulary.json`, `data/phrases.json`, DP-19 | Name each deferred deliverable (§11.2); keep audits and verified definitions; never claim C2/C3 complete | `c2-*` audits must still pass | §11.2 criteria | Owner answer 2026-12-24 | Deferral recorded in matrix, roadmap, release criteria |
| P2-05 | NOT STARTED (C7, C8) | No feasibility report for IELTS, TOEFL, VSTEP | Not written | OWNER-6 (kept in v1.1.0, link-only) | `docs/v1.1.0/evidence/` (new report) | Write C7 feasibility report from DP-09a candidate sources; C8 link-only profiles, metadata only, no redistribution | Link-check test; no content in `data/` | Report published; profiles link-only | Report | Report committed; links verified |
| P2-06 | BLOCKED (D2) | Device install acceptance | Device API unknown; Android SDK off allowlist | DP-04 API, DP-40 | `scripts/` (new build step under P4-02) | §5 | `bubblewrap` build; device install test | Install and offline test on Redmi 13C | Matrix D2 | Install recorded on device |

#### Wave P3 — engagement and sync (after owner answers)

| ID | status | gap | root cause | dependencies | files | changes | tests | acceptance | evidence | exit criteria |
|---|---|---|---|---|---|---|---|---|---|---|
| P3-01 | POST-RELEASE | E4 scheduler change | DP-24 | E0 evidence and owner | — | None in v1.1.0 | — | — | DP-24 | Post-release |
| P3-02 | POST-RELEASE (GM-03) | Scheduler replacement | Owner: defer (DP-24) | `ask_user` before any work; valid E0 evidence | — | None | — | — | E0 `SIMULATION_ONLY` | Post-release |
| P3-03 | DEFERRED (F1–F5) to v1.1.x | Sync, accounts, controls, privacy, audit | Owner 2026-12-24 (OWNER-5b): v1.1.0 is local-only, sync off | OWNER-5b (recorded) | `supabase/` (exists: telemetry only) | See §6 | §6 | §6 | Matrix F1–F5 | §6 |

#### Wave P4 — platform (DP-40 bounded, no spend, no signing)

| ID | status | gap | root cause | dependencies | files | changes | tests | acceptance | evidence | exit criteria |
|---|---|---|---|---|---|---|---|---|---|---|
| P4-01 | NOT STARTED (D0) | No Tauri Windows prototype; no macOS/Linux/iOS feasibility notes | Not begun | None | `scripts/d0_*` (new), `docs/v1.1.0/evidence/` | Build non-distributable Tauri prototype on a GitHub Windows runner; record feasibility notes for macOS, Linux and iOS | Runner job: app loads offline in WebView | Prototype runs offline | Run URL and artifact | Notes committed; no signing |
| P4-02 | BLOCKED (D2) | Install acceptance; SDK off allowlist | Sandbox network walls | DP-40 | new `.github/workflows/d2-twa.yml` (candidate) | Build TWA on a runner that has the Android SDK; record the device gap | Build succeeds; manifest validates | TWA built (not installed) | Runner run | Build artifact; device install still open until device |
| P4-03 | NOT STARTED (D3) | No NSIS package or install test | Not begun | P4-01 | new Windows job | NSIS build, install, launch, uninstall on Windows runner; unsigned, SmartScreen disclosure | Install/launch/uninstall test | Installer tested on a runner Windows version | Run URL | Tested; signing stays with DP-02 |
| P4-04 | NOT STARTED (D6) | Conditional spike | Only if TWA blocked for good | P4-02 result | — | Evaluate Tauri Android only if OWNER-5 says device route is closed | — | — | — | Decision recorded |
| P4-05 | PARTIAL (D1, D4) | XP import defect; packaged update path | C-1; D2/D3 missing | P1 (T-05), P4-02/03 | `file-actions.js` tests | Covered by T-05; packaged update after P4 | Import round-trip tests | Round-trip with XP | Matrix D1/D4 | D1 DONE; D4 packaged verified |

#### Wave P2a — tasks added for items with no row above

| ID | status | gap | root cause | dependencies | files | changes | tests | acceptance | evidence | exit criteria |
|---|---|---|---|---|---|---|---|---|---|---|
| P2-07 | PARTIAL (A1.4, A10) | Firefox shard 4 root cause not established; WebKit apt cause root-caused but install step still flaky | Logs not reachable from sandbox; WebKit fix (`bba91d0`) is a retry, not a cause-level fix | OWNER-6 item 7 (log `143987549496`) | `.github/workflows/ci.yml` (webkit install step) | With the log: fix the Firefox cause or record it as blocked with the evidence. Do not add reruns as a fix | Existing CI shard tests; no assertion changed | Shard 4 explained or documented as blocked | Run URL | Cause recorded; no unexplained rerun |
| P2-08 | PARTIAL (A4b) | TECHNICAL_DEBT_AUDIT §1 items not re-verified item by item | A4 row was written from the decomposition alone | None | `docs/v1.1.0/TECHNICAL_DEBT_AUDIT.md` §1 | For each item: verify in code, add regression test or record as closed with evidence | Per-item regression test | Each §1 item has evidence or is marked open | Per item | Every §1 item classified with evidence |
| P4-06 | DEFERRED (D5) | macOS, Linux, iOS not shipped | No enrolment (DP-14a); no toolchain; optional under §7 | OWNER-5 | — | Record targets as not shipped in matrix and roadmap (DP-14) | Doc-consistency test | Recorded as not shipped | DP-14, DP-14a | Recorded; no spend |

#### Wave P5 — release readiness (separate from roadmap completion)

| ID | status | gap | root cause | dependencies | files | changes | tests | acceptance | evidence | exit criteria |
|---|---|---|---|---|---|---|---|---|---|---|
| P5-01 | NOT STARTED | No v1.1.0 readiness conclusion; §10.3 unmet | Waves P1–P4 incomplete | All above | `audit/v100/…` (v1.1.0 document to be created) | Write conclusion after all release-blocking items are DONE or owner-deferred | Readiness check | Conclusion lists each §10.3 criterion with evidence | — | Conclusion signed off by owner |

### 4.2 Requirement → task map (every non-DONE item)

| Requirement | Class | Tasks |
|---|---|---|
| A1.4 / A10 DEF-04 | PARTIAL | P2-07 |
| A2.3 manual AT | DEFERRED | P2-01 (OWNER-2b) |
| A2.4 device + touch | DEFERRED | P2-02, P2-06 |
| A3 perf protocol | PARTIAL | P2-02 |
| A4b technical debt §1 | PARTIAL | P2-08 |
| A8 | RETIRED | P0-02 |
| PERF-01 | PARTIAL | P2-02 |
| Release readiness v1.1.0 | NOT STARTED | P5-01 |
| B2 other screens | PARTIAL | T-04, T-08 |
| B4 accessibility | PARTIAL | P2-01 |
| B5 performance budgets | PARTIAL | P2-02 |
| C2 vocabulary & phrase | DEFERRED (v1.1.1) | P2-04 |
| C3 listening & explanations | DEFERRED (v1.1.1) | P2-04, T-02 (stimulus) |
| C5 mock composition | PARTIAL | T-01, T-02, T-03 |
| C6 filters, timer, screen | PARTIAL | T-06, T-07 |
| C7 external-exam feasibility | NOT STARTED | P2-05 |
| C8 external-exam profiles | NOT STARTED | P2-05 |
| D0 platform spikes | NOT STARTED | P4-01 |
| D1 export / import | PARTIAL | T-05, P4-05 |
| D2 Android TWA | BLOCKED | P4-02, P2-06 |
| D3 Windows NSIS | NOT STARTED | P4-03 |
| D4 updater | PARTIAL | P4-05 |
| D5 macOS / Linux / iOS | DEFERRED | P4-06 |
| D6 Android alternative | NOT STARTED | P4-04 |
| E1 component toggles / leagues | PARTIAL (leagues DEFERRED) | P2-03 |
| E2 gamification / leagues | PARTIAL (leagues DEFERRED) | P2-03, T-05 |
| E4 scheduler change | POST-RELEASE | P3-01 |
| GM-01 | PARTIAL (leagues DEFERRED) | P2-03 |
| GM-02 | PARTIAL | T-05 |
| GM-03 | POST-RELEASE | P3-02 |
| F1 accounts | DEFERRED (v1.1.x) | P3-03 |
| F2 sync engine | DEFERRED (v1.1.x) | P3-03 |
| F3 account controls | DEFERRED (v1.1.x) | P3-03 |
| F4 privacy & consent | DEFERRED (v1.1.x) | P3-03 |
| F5 infrastructure audit & rollback | DEFERRED (v1.1.x) | P3-03 |

Every DONE item in §3 needs no task. Items that are DONE but affected by an open thread are handled by the thread task, not reopened here (for example, B3, C1, C4, E0, E3, GM-04, A5, A7, A9, A11).

---

## 5. Dependency-ordered execution

```
W0  P0-01..P0-05 (records, decisions, register)          — no product code; start now
W1  T-01 → T-02 → T-03 → T-06 (C5/C6 mock + timer)       — T-03 after T-01
    T-04 (listening phrase) ; T-05 (XP) ; T-07 (copy) ; T-08 (UI)   — parallel
    ⇒ CI green on the new head ⇒ all 12 threads resolved ⇒ PR gate (§7.1)
W2  OWNER-1..6 answers (blocks P2, P3, P5)
W3  P4-01 (D0) → P4-03 (D3) ; P4-02 (D2 build) — GitHub runners only; no spend
    P2-02 / P2-06 device steps — when device access is provided
W4  P3-03 (F) — only after OWNER-4, OWNER-5; F1 design doc first (no cloud write)
    then local harness with ephemeral Postgres in CI; cloud writes only on approval
W5  P5-01 readiness conclusion — only when every §10.3 criterion is DONE or owner-deferred
```

Parallel tracks (independent of each other): W0; W1 items T-04, T-05, T-07, T-08; W3 P4-01 and P4-02.

---

## 6. Phase F — retention policy (table APPROVED as policy 2026-12-24 for the v1.1.x sync work; every cloud write still needs its own approval)

### 6.1 Sources checked (2026-12-24)

- **Vietnam, Law on Personal Data Protection No. 91/2025/QH15, in force 1 January 2026.** Art. 3(3): store personal data only for a period suitable to the processing purpose unless law says otherwise. Art. 14(1): delete or destroy when the purpose is complete, when the statutory storage period expires, or on the subject's valid request. Art. 14(3)–(4): deletion must use safe methods that prevent unauthorised restoration. Art. 14(5): if deletion is impossible for a legitimate reason, notify the subject. Art. 9: consent per purpose; silence is not consent. Sources: [Law text, English](https://english.luatvietnam.vn/dan-su/law-on-personal-data-protection-law-no-91-2025-qh15-405135-d1.html); [Art. 14 summary](https://nguoiquansat.vn/xoa-huy-khu-nhan-dang-du-lieu-ca-nhan-tu-1-1-2026-230477.html).
- **Decree 356/2025/NĐ-CP (secondary source):** response within 2 working days; deletion within 20 days, extendable once by 20 days. [LexData summary](https://lexdata.vn/van-ban-phap-luat/luat-bao-ve-du-lieu-ca-nhan-2025/) and [Lawgical](https://lawgical.vn/vi-du/doanh-nghiep-duoc-giu-du-lieu-ca-nhan-cua-khach-hang-bao-lau). **Not checked against the primary text.** Fine amounts quoted by secondary sources are not used here.
- **Data location:** the law as summarised does not require all personal data to be stored in Vietnam, but it requires an impact assessment for transfers abroad. [VNTT summary](https://vntt.com.vn/tin-tuc/luat-bao-ve-du-lieu-ca-nhan/). **Secondary; needs legal review.**
- **Supabase backups (official):** Pro retains 7 days of daily backups; Team 14; Enterprise 30. PITR is an add-on with 7, 14 or 28 days of recovery, priced per hour. Deleting a project permanently removes its backups. [Database Backups](https://supabase.com/docs/guides/platform/backups); [PITR usage](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery).
- **Supabase cron (official):** `cron.job_run_details` is never cleaned up automatically, even after a job is unscheduled; a scheduled cleanup job is required. The documented example keeps 7 days. [Cron quickstart](https://supabase.com/docs/guides/cron/quickstart).

Not verified in this pass: Supabase Auth log retention, and whether Supabase's default hosting region is in or outside Vietnam. Both are needed before approval (OWNER-4).

### 6.2 Proposed durations by category (NOT approved; no cloud write until owner approves)

| Category | Proposed retention | Deletion trigger | Basis | Owner choice |
|---|---|---|---|---|
| Account identity (email, auth id) | While the account exists | Deletion request; complete within 20 days | Art. 14(1)(a); Decree 356 timeline (secondary) | Approve |
| Synced learning progress (review events, schedule, XP award markers) | While sync is on and the account exists | Sync-off or account deletion removes the cloud copy | Art. 3(3) purpose limit | Approve |
| Exam results (scores, dates, section scores, profile id) | While the account exists; inactive accounts (24 months, proposed) removed after 30-day notice | Deletion request; inactivity | Art. 3(3), Art. 14(1)(b)–(c) | Choose inactivity period |
| Per-item answers and written responses (separate toggle, off by default) | 90 days after submission, unless the learner keeps them | Toggle off, or age | Art. 3(3); data minimisation | Approve or shorten |
| Telemetry (opt-in, existing) | 90 days | See OWNER-3 | Existing migration | **Owner decision** |
| Rate-limit and abuse counters | Rolling window only | Window expiry | Art. 3(3) | Approve |
| Provider backups | Provider window: Pro 7 days daily; PITR optional (7/14/28 days, paid) | Deletion is not immediate in backups | Supabase docs | **Owner decision** (OWNER-4) |
| pg_cron run history | Proposed 7 days (success) and 30 days (failure) | Scheduled cleanup job | Supabase cron docs (7-day example); 30-day failure window is a proposal | Approve |

Acceptance: each approved category has a deletion test in the database (not only the UI), and the privacy text names the retention period and the backup residue.

---

## 7. Acceptance and gates

### 7.1 PR-level (PR #121 may be marked ready only when all hold)

1. All 12 open threads resolved with a test ID cited, and no new P0/P1 open.
2. CI green on the final head, all 17 jobs. Browser shards must include tests that fail on the pre-fix code for T-01, T-02, T-04, T-05.
3. SEC-01 `EXCEPTIONS` ≤ 45 (currently 44). No exception added. No exception weakened.
4. Readiness counts regenerated with CI-parity environment (`tests/requirements.txt` and pinned `yaml` on `NODE_PATH`) and checked.
5. Matrix, roadmap, decisions register and this plan agree on every status in §3.
6. No merge, tag, release or force-push. Pushes are fast-forward only.

### 7.2 Roadmap completion (A–F)

Every item in §3 is DONE, or DEFERRED/POST-RELEASE/RETIRED by owner decision with the decision recorded. BLOCKED items are not DONE. Roadmap completion is not claimed while any item is BLOCKED or PARTIAL without an owner deferral.

### 7.3 Release readiness (§10.3, separate)

Release-blocking set after owner decisions 2026-12-24: A, B, C1–C6 (with C2/C3 deferred to v1.1.1 as recorded in §11.2), D1–D4. F is not release-blocking for v1.1.0 (local-only; OWNER-5b), and E is release-optional (DP-19 as amended). The §10.3 amendment (manual layers deferred) and the DP-19 amendment are required before release readiness can be evaluated. The blocking set is not met: T-01..T-08, P2-06/P4-02 (device install), P4-03 (D3) and P4-05 (D4) remain open. No tag or GitHub Release is created by planning or implementation work.

---

## 8. Risks and rollback

| Risk | Affects | Mitigation | Rollback |
|---|---|---|---|
| Mock key scheme collides with paper keys | T-01, T-03 | Hash includes mock id and source hashes; test collisions | Revert commit; no mock result has ever persisted, so no stored data changes |
| Listening phrase hidden breaks dictation flow | T-04 | Keep input and audio; test the reveal path in browser | Revert; feature has no stored data |
| XP fix re-awards old rows | T-05 | Migration test: rows without award earn none; award only on stored marker | Revert; markers already stored are kept (monotonic) |
| Copy change breaks translation tests | T-07 | Update English and Vietnamese together; static test | Revert |
| Platform builds on GitHub runners exceed bounds | P4 | DP-40 bound: abandon rather than extend | Stop; record wall |
| Retention deletion removes data early | §6 | Approval first; deletion tests; backup residue disclosed | Disable sync (local data authoritative); no cloud deletion without approval |
| Cloud write mistake (migration, cron) | P3-03 | Local ephemeral Postgres first; owner approval for any cloud write; reversible migrations; no `VACUUM FULL` | `cron.unschedule`, reverse migration; deleted data is not restored by unscheduling |
| Owner decision reverses scope late | §4 | Decisions recorded in register before code | Revert affected commits |

General rollback: `git revert` of the specific commit. No force-push, no rebase, no history rewrite.

---

## 9. Owner questions (answered 2026-12-24; answers recorded in §11)

These are the only questions that need owner input. Each lists the alternatives, the recommendation, and the consequence.

1. **Leagues (FR-6.2 / E1 / E2).** Options: (a) move leagues to a named v1.1.x update and record it as a deferral; (b) build server-backed leagues after sync (F) is approved; (c) amend DP-19 to drop leagues from E's scope. **Recommended: (a).** Consequence: E1 and E2 remain PARTIAL until the owner decides; the local-only "invented opponents" version is not offered because the standing rules forbid it.
2. **Manual accessibility and the release gate (DP-39 vs roadmap §10.3).** §10.3 requires manual screen-reader and keyboard verification; DP-39 defers A2.3 and A2.4 to v1.1.x. Options: (a) keep §10.3 and wait for a keyboard and screen-reader run; (b) amend §10.3 to name the manual layers as a v1.1.x deferral, with release notes stating they were not performed; (c) provide a keyboard and screen-reader tester now. **Recommended: (b), stated explicitly.** Consequence: no WCAG conformance claim in any case.
3. **Telemetry purge (DP-25 vs the 90-day statement).** DP-25 says "no scheduled purge". Expiry is currently enforced only on writes, so expired rows persist when no reports arrive. Options: (a) keep the write-triggered purge and reword the privacy text to say so; (b) add a scheduled `pg_cron` purge (reverses DP-25 for telemetry); (c) both. **Recommended: (a) now, (b) once you approve a retention table.** Consequence: (a) keeps the written instruction; (b) makes the 90-day statement true without traffic and needs a cloud write, so it needs approval.
4. **Retention table and backup window (§6.2).** Options: (a) approve the table as proposed, accepting provider backup residue of 7 days on Pro; (b) approve, and enable PITR (paid, per-hour, 7/14/28 days) to shorten recovery granularity; (c) change individual durations. **Recommended: (a).** Consequence: no cloud write, migration or cron job happens until you approve. The Supabase plan tier (Free/Pro) and the hosting region also need your decision; both are needed for the legal review.
5. **F scope (DP-19: F mandatory-gated).** F1–F5 cannot be verified in this sandbox and need allowlisted hosts and approved cloud writes. Options: (a) build F to its exit criteria in v1.1.0 (requires hosts, retention approval, and a two-device test); (b) move F to a named v1.1.x update and ship v1.1.0 local-only, with sync disabled; (c) keep the F gate and ship F0 only. **Recommended: (b).** Consequence: release readiness (§7.3) depends on this answer. Under (b), DP-19's "F mandatory-gated" must be amended by you.
6. **Content scope (C2, C3, C7, C8).** Options: (a) defer usage notes, definitions, explanations and audio to a named v1.1.x update; keep C7/C8 link-only (DP-09 metadata and links only) or drop them; (b) provide content rights and editorial capacity now; (c) provide hosts and rights evidence for C7/C8. **Recommended: (a).** Consequence: C2 and C3 stay BLOCKED and are reported as deferred, not done.

Items requested later, not decisions now: the Android API level (needed for D2 device acceptance), the DEF-04 Firefox log `143987549496` (needed to close A1.4), and whether a Kilo check is required on this PR (OWNER-level clarification for P0-05).

---

## 10. What remains after approval (summary)

*Updated after the 2026-12-24 owner answers; see §11 for the recorded decisions.*

- Ready to start without further owner input: P0-01, P0-02, P0-03 (after P1), P0-04 (wording only, pending OWNER-3), T-01 → T-08 (P1 fixes), P4-01 and P4-02 on GitHub runners.
- Owner answers received (2026-12-24) and recorded in §11. Remaining prerequisites: approval of this revised plan; the approved governance task that amends DP-19, the roadmap (C, E, F, §10.3), the matrix and the release criteria; and each cloud write (none yet) with its own approval.
- Still open with no owner decision needed: P2-07 (DEF-04 log), P2-08 (A4b), P5-01 (release conclusion, after the above).
- Items now DEFERRED, not to be worked in v1.1.0: P2-03 leagues (v1.1.x), P2-01 manual layers (v1.1.x), P2-04 C2/C3 content (v1.1.1), P3-03 F1–F5 sync (v1.1.x).
- Owner input needed later with no decision now: Android API level, DEF-04 log.
- Not claimed by this plan: WCAG conformance, device acceptance, rights clearance, benchmark improvement, release readiness, merge, tag, or release.

## 11. Owner decisions recorded (2026-12-24) and their consequences

| Q | Decision | Consequence in this plan | Other documents to amend (approved task, not done here) |
|---|---|---|---|
| OWNER-1 | (a) Leagues move to a named v1.1.x update | P2-03 DEFERRED; E1, E2, GM-01 stay PARTIAL for that component only | DP-19, roadmap E1/E2 |
| OWNER-2 | (b) Amend §10.3 so manual layers are a named v1.1.x deferral, with release notes saying they were not performed | P2-01 DEFERRED; no WCAG conformance claim | Roadmap §10.3, DP-39 |
| OWNER-3 | (a) Keep the write-triggered telemetry purge; reword privacy text to match | P0-04 proceeds with factual wording; DP-25 unchanged | `PRIVACY.md:109`, `ARCHITECTURE_PROPOSAL_V1.1.0.md:83`, `TECHNICAL_DEBT_AUDIT.md:167` |
| OWNER-4 | (a) Approve the §6.2 retention table as policy; accept 7-day provider backup residue on Pro | Applies to v1.1.x sync work. **Each migration, cron job or cloud write still needs its own explicit approval.** No cloud write has been made | Privacy text when sync ships |
| OWNER-5 | (b) F moves to a named v1.1.x update; v1.1.0 is local-only with sync off | P3-03 DEFERRED; F0 stays DONE as simulation only | DP-19 (F "mandatory-gated" must be amended), roadmap Phase F, matrix |
| OWNER-6 (custom) | Defer unfinished C2/C3 authoring to a named v1.1.1 content update; keep C7/C8 in v1.1.0 as metadata and external links only; preserve completed audits, verified WordNet definitions, provenance and licensing notices; keep missing items explicitly BLOCKED/DEFERRED; never claim Phase C complete; update DP-19, roadmap, matrix and release criteria | P2-04 DEFERRED (v1.1.1); P2-05 NOT STARTED (report, link-only). C2/C3 are **not** DONE. Phase C is PARTIAL | DP-19, roadmap, matrix, §10.3 release criteria |

Owner condition (OWNER-6): if this scope change is not approved, the existing release-blocking gates stay. Because the change is approved as written, the gate amendments in the last column are required before release readiness can be evaluated.

### 11.1 Revised status of the affected IDs

| ID | Previous | Now |
|---|---|---|
| C2 | BLOCKED | DEFERRED (v1.1.1) |
| C3 | BLOCKED | DEFERRED (v1.1.1) |
| C7 | BLOCKED | NOT STARTED (report, link-only) |
| C8 | BLOCKED | NOT STARTED (link-only) |
| E1, E2, GM-01 (leagues) | PARTIAL | PARTIAL, leagues DEFERRED |
| F1–F5 | BLOCKED | DEFERRED (v1.1.x) |
| A2.3, B4 manual | DEFERRED / PARTIAL | DEFERRED (manual layers) |

### 11.2 Deferred to v1.1.1 — named deliverables, prerequisites, acceptance

| Deliverable | Current state (measured) | Prerequisite | Acceptance for v1.1.1 |
|---|---|---|---|
| C2-a Advanced usage note for every sense | `usageNote` 0 / 8,928 | Editorial capacity (DP-08); source rule | Every sense has a note with provenance; `build_senses.py --check` and `audit_sense_sources.py --check` pass; no `UNCLASSIFIED` |
| C2-b Simple definition where no definition exists | 6,467 senses without a definition | WordNet licence notice (kept); sense-identity proof, or editorial definition labelled as such | Each sense is defined, or carries an explicit `not_provable` reason; no silent gap |
| C2-c Preserve verified WordNet definitions | 2,461 / 8,928 with verified definitions | None | No regression in count or provenance; WordNet notice retained |
| C3-a Licensed audio | 0 audio; `data/audio/` empty | Redistribution rights (C1 gate, DP-07/DP-08) | Each file has `clearableForRedistribution` true in its provenance record; otherwise transcript fallback, labelled as a substitute |
| C3-b Transcripts | 0 | Source rights | Labelled as substitute where audio is absent |
| C3-c Explanations (vocabulary and phrase) | 0 / 8,852; 0 / 1,094 | Source-backed or editorial text; no unverified AI text | Each explanation labelled source-backed or editorial |
| C7 feasibility report (v1.1.0) | Not written | DP-09a candidate sources | Report published; each source marked link-only |
| C8 link-only profiles (v1.1.0) | Not built | C7 report | Metadata and external links only; link check passes; no content in `data/` |

Phase C is PARTIAL until the deferred v1.1.1 items are DONE. It is never reported as complete while any of C2-a..C3-c is open.

### 11.3 Next steps (planning, awaiting approval)

1. Approve this revised plan (required before any implementation).
2. Approved governance task: amend DP-19, roadmap (Phases C, E, F, §10.3), matrix and release criteria as §11 states.
3. Then the P0 and P1 work in §5, unchanged.


*The branch pointer and index were moved to the remote head `8542405` earlier in this audit (no content change).*

---

## 12. Completion record (2026-12-25, PR #121 final pass)

This section reconciles the §3 snapshot above with the work done since. The §3 table is the audit snapshot and is kept as written. Where §3 and this record differ, this record governs. The matrix (`docs/v1.1.0/PHASE_ACCEPTANCE_MATRIX.md` §0), the roadmap, `docs/v1.1.0/DECISIONS_PENDING.md` and the readiness checklist carry the same statuses.

| Item | Status now | Evidence / basis |
|---|---|---|
| D0 platform spikes / P4-01 | **PARTIAL** | Windows Tauri 2 prototype built and launched on a hosted runner (run `51715918913`, `fc1bcc1`). macOS, Linux and iOS are feasibility notes only (`docs/v1.1.0/evidence/D0_PLATFORM_FEASIBILITY.md`). |
| D3 Windows NSIS / P4-03 | **PARTIAL** | Unsigned NSIS build, silent install, launch, page check and uninstall passed on a hosted runner (same run). Signing (DP-02), SmartScreen disclosure and user-machine install are open. Not distributed. |
| P2-02, P2-06, P4-02 (Redmi 13C device) | **OWNER WAIVER (DP-04)** | Recorded as a decision, not a measurement. No device result exists. Release notes must name the gap. Release readiness stays NOT READY. |
| P4-05 / D4 packaged update | PARTIAL | Depends on P4-03 signing and a packaged install path. Unchanged. |
| TD-01 mutation effectiveness | PARTIAL | 41 of 41 mutants killed, 0 survived (`docs/phase-a/evidence/mutation-critical-paths-after.json`). |
| TD-02 accessibility | CLOSED as automated gate | Blocking `accessibility` job. Manual layers are OWNER-2b deferral. No WCAG conformance claim. |
| TD-03 | OPEN | PR #90, DP-01. Unchanged. |
| TD-04 | CLOSED | Handoff superseded note. |
| Cloud F1–F5 | DEFERRED (OWNER-5) | v1.1.x. No Supabase or Vercel write made. |
| C2 / C3 | DEFERRED to v1.1.1 (OWNER-6) | Phase C is PARTIAL. Not claimed complete. |
| Release readiness | **NOT READY** | §7.3 blocking set not met (T-01..T-08, P2-06/P4-02 device install, P4-03 signing and user-machine test, P4-05 D4). |

Blockers named, not claimed: P2-07 Firefox shard 4 root cause (run `143987549496` returns 404); hosted re-measure push failure on `d09bab7` (run `51578117595`, unreproduced; logs unreachable from the sandbox).

