# Chuyên Anh — v1.1.0 Implementation Roadmap (revision 4)

**Product:** Chuyên Anh — offline flashcard and grade-10 specialised English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Planning PR:** #103 (`arena/fd7bda2b-chuyen-anh`, open, unmerged). Source package: PR #102 (`arena/f399620a-chuyen-anh`, head `c8f19fec`, not modified).
**Baseline:** `main` = `2035df820004fa3532a3c1092c790b99435be903`; current stable release `v1.0.0` (tag `ed505747…` → commit `d9731a2`, GitHub Release #463461055, Pages deployment `8185529764`).
**Current PR #103 head:** `1ce61f8` (Phase A code, planning package, and the Phase A report). Hosted CI on `1ce61f8` (run `47342462759`): 17 of 17 jobs succeeded. The DEF-05 readiness gate first ran in CI on `4b0fa19` and `0f5e8d6` and failed there (runs `47338212253`, `47339789452`); both causes are fixed. Earlier green head `df82e6d` (run `47312091518`). The historical DEF-04 failures (`662362c` WebKit cancel, run `47049796648`; `d564141` Firefox shard 4, run `47028583473`) remain without an established root cause (DEF-04).
**Status:** planning only. Revision 3 adds §15 (the task register built from an independent repository audit), corrects the owner-decision record, and changes no production code, data, tag, release, or deployment.

**Engineering priorities (owner record, applied to every phase):** 1 stability and correctness; 2 technical-debt reduction; 3 architecture and modularity; 4 performance and resource efficiency; 5 UX and accessibility. The recorded selection `D > C > A` is preserved, but its option descriptions were not supplied, so it is not mapped to any workstream (DP-27).

---

## 1. What this package is, and how to read it
> **Labels used in this package.** *Owner decided*: the owner answered (see `evidence/OWNER_ANSWERS_RECORD.md`). *Owner requirement*: a recorded owner answer or standing instruction. *Delegated*: the owner asked the agent to research and decide; the result is still a proposal until its evidence is recorded. *Proposal*: an agent recommendation that the owner has not approved; it is not a product commitment. *Unanswered / unresolved*: a question with no answer; nothing is inferred.


Nine planning documents live in `docs/v1.1.0/`. Supporting evidence lives in `docs/v1.1.0/evidence/`: a requirements traceability matrix, a cross-document consistency checker, reproducible benchmarks, and UX prototypes. The evidence folder is not a planning document; the nine-document structure is approved (answer 78).

| Document | Purpose |
|---|---|
| `ROADMAP_V1.1.0.md` (this file) | Phases, workstreams, dependencies, critical path, release classification, gates |
| `PRODUCT_SPEC_V1.1.0.md` | Audiences, journeys, functional and non-functional requirements |
| `ARCHITECTURE_PROPOSAL_V1.1.0.md` | Architecture options, benchmark-gated decisions, platform packaging, sync design |
| `TECHNICAL_DEBT_AUDIT.md` | Verified defects, strategic evaluations, optional improvements (classified separately) |
| `PERFORMANCE_AUDIT.md` | Measured baseline, payload analysis, budgets, measurement protocol |
| `UX_ACCESSIBILITY_AUDIT.md` | UX findings, Classic and Studio redesign, prototype comparison, WCAG 2.2 AA verification |
| `CONTENT_QUALITY_PLAN.md` | Provenance, copyright, exam engine profiles, mock composition, vocabulary, external exams |
| `RISK_REGISTER.md` | Risks with owners, phases, and contingencies |
| `DECISIONS_PENDING.md` | Owner decisions, delegated engineering decisions, and their gates; full history preserved |
| `evidence/REQUIREMENTS_TRACEABILITY.md` | Every recorded answer and requirement mapped to document, phase, acceptance criterion, and status |
| `evidence/check_planning_package.py` | Automated cross-document checks (run it before each commit) |

**Evidence convention:** every factual claim cites a repository path, a measured result, a GitHub record, or an external source with an access date. Unverified statements are marked `(unverified)`. Recorded owner answers are cited by number. Answers 2–38 and 80 are not present in the source available to this package; nothing is attributed to them (DP-20).

---

## 2. Readiness levels

| Level | Meaning | Status of this PR |
|---|---|---|
| Planning readiness | Documents are consistent, requirements traced, decisions and gates explicit | Addressed by this revision; checked by `check_planning_package.py` and the traceability matrix |
| Implementation readiness | A phase's entry criteria are met and its exit criteria verified | Not claimed for any phase except Phase A's in-progress work on PR #103 |
| Release readiness | The release-blocking set in §7 passes §10.3 | Not claimed |

A documentation PR is not held to implementation standards, and the planning set is not described as release-ready.

---

## 3. Baseline: verified repository state

| Item | Verified value | Source / method |
|---|---|---|
| `index.html` | 28,280,948 bytes (28.3 MB); 97.0% embedded data, 2.6% application script | `evidence/benchmarks/results/payload_breakdown.json` (static byte count) |
| `APP_VERSION` | `'v1.0.0'`; `DEPLOY_HOLD` = `v1.0.0` | `index.html`; `DEPLOY_HOLD` |
| Vocabulary | 8,852 entries (8,112 headwords + 740 merged rows); 8,928 senses: `source_supported` 3,174 · `cross_validated` 1,670 · `disputed` 2,238 · `editorial_estimate` 1,846 | `data/vocabulary.json` aggregation |
| Phrases | 1,094 | `data/phrases.json` |
| Exam records | 106; questions 6,708 (5,155 scored, 1,553 exempt); listening 868; writing/open-ended 158 exempt | `data/exam-answer-keys.json` aggregation |
| Confidence | HIGH 0 · MEDIUM 4,281 · LOW 1,031 · VERY_LOW 1,396 | `data/exam-answer-keys.json` |
| Official answer keys cross-checked | 0 | `docs/exam-provenance-audit.md` |
| Anomalous questions | 937 unique questions; 1,133 summed category occurrences (a question can have several categories) | `docs/exam-anomaly-classification.json` |
| Tests on `main` | Python 360 OK, 9 skipped; Node `static-app` 151 pass | `python -m unittest discover -s tests -p 'test_*.py'`; `node --test tests/static-app.test.js` |
| Phase A evidence on PR #103 | Mutation matrix 29/29 killed (curated critical paths); WCAG 2.2 AA axe gate, 0 violations on 27 states; perf protocol runs (see `PERFORMANCE_AUDIT.md`) | PR #103 body and `docs/phase-a/PHASE_A_REPORT.md` |
| Hosted CI on PR #103 | Head `33bd7ba`: 17/17 checks passed. Head `d564141`: Firefox shard 4 failed (cause not proven). Heads `1fd1cc6` and `7af810b`: not verified in this revision | `gh run` records; see Phase A exit gate |
| PR #90 | OPEN, head `b609997`, base `main`, `mergeStateStatus: DIRTY` | `gh pr view 90` (checked 2026-12-03) |

**Content-statistic consistency:** 1,846 `editorial_estimate` senses is authoritative (the older 1,945 figure is stale). The four evidence classes sum to 8,928. The 937 vs 1,133 figures measure different things and are both correct.

**Stale baseline statements corrected in this revision:** the earlier roadmap named PR #102 as the session branch and described PR #102 as merge-ready. PR #102 is the source package; PR #103 is the working PR.

---

## 4. PR #90 (owner decision DP-01)

PR #90 stays **open, unmerged, and unchanged**. The owner answered "Keep it as it". This roadmap does not close, merge, or edit it. Its intent is covered by merged PR #91 (`d9731a2`). Its diff is not redundant: it would remove release-gate functions from `scripts/app_release_gate.py`, hardcode `version == 'v1.0.0'`, and delete `audit/v100/stable-rebuild/` evidence. Any future merge requires separate review (risk R-01).

---

## 5. Requirements reconciled with the original answers

The full mapping (answer → requirement → document → phase → acceptance → status) is in `evidence/REQUIREMENTS_TRACEABILITY.md`. The summary below is the planning basis.

**Accounts, privacy, sync (answers 48–54).** Accounts are optional. Learning works fully signed out. Sign-in exists only to enable synchronisation. Supabase and Vercel are reused only after an infrastructure and security audit with a documented rollback (answer 50). Synchronisation covers all meaningful user-owned data (answer 51): learning progress, phrase progress, favourites, flags, settings, exam results, and exam history. Account controls: export all data, delete account and cloud data, sign out of all devices, sync status and history (answer 53). Privacy principles (answer 54) apply.

**Sync is not last-write-wins across the board.** Each data class uses its own rule (§9.F and `ARCHITECTURE_PROPOSAL_V1.1.0.md` §7):
- Review and learning events are append-only, with client-generated IDs and idempotent upload.
- Exam attempts are write-once after submission; they are immutable records with an attempt ID.
- Favourites and flags are sets with add/remove tombstones.
- Preferences and settings are per-field, using last-write-wins only with a hybrid logical clock for those fields.
- Any record that can diverge in meaning (for example, a scheduler state edited on two devices) is resolved by replaying events, not by overwriting the record.

**Exam Engine and external exams (answers 55–60).** One engine supports separate profiles for grade-10 Chuyên Anh, IELTS Academic, IELTS General Training, TOEFL, and VSTEP. Each profile separates question types, section structure, timer, scoring, and grading policy. IELTS covers all four skills and a simulation mode. IELTS Writing is excluded unless reliable assessment can be justified, and the reason is recorded. Legal content only; otherwise metadata and source links (answer 57). Other exam systems only when technically and legally feasible.

**Mock exams (answer 60).** Three composition modes, all required: random across papers; by skill and difficulty; authentic structure and ratios.

**Timer (answer 61).** Authentic duration by default; custom duration; timer can be disabled; per-section remaining time; pause and resume; automatic submission on expiry.

**Scoring (answer 62).** Scoring semantics change only with demonstrable accuracy gains plus regression and migration tests.

**Content (answers 64, 65, 67; session requirements).** Vietnamese glosses are natural and real. Phonetic-style substitutes with no natural Vietnamese term are deleted, with a log (answer 64; the owner's rule). The question's option to keep standardised scientific terms was not selected (DP-32). Each sense has a simple English definition and an advanced usage note. CEFR changes need content evidence (answer 67 delegates the analysis). No new headwords. Phrase-bank priority: idioms and phrasal verbs. Exam material prioritises 2020 onwards (answer 58: "2020 trở đi"; recorded in `evidence/OWNER_ANSWERS_RECORD.md`). Provenance and copyright/redistribution status are separate properties. Existing logo is reused.

**Design and personalisation (answers 68, 69, 71–73).** Classic and Studio are both retained and comprehensively redesigned. The redesign is chosen from 2–3 prototypes compared on the same tasks (§9.B). Gamification rewards genuine recall, not answer volume; purposeful animation only; no daily-streak pressure; XP never shown as a skill level; every component individually toggleable. Personalisation may go deep, but changes need evidence that the new algorithm beats the current one, and the learner keeps control.

**Platforms and updates (answers 40–47, 74).** Windows: the `.exe` objective; the agent proposes the executable type after comparison (answer 40D); the `.msi` is evaluated (standing correction F) and included only if the evaluation supports it (PL-06). The owner did not explicitly answer the `.msi` sub-question of answer 41. Native packages across platforms where feasible (answer 41). Android: the agent chooses the product with the lowest RAM use and highest stability (answer 45D); a low-end device is available (answer 74) but its model, Android version, and RAM are not supplied (DP-04). Updates notify, the user downloads, and installation happens only after permission (answer 44B, with the owner's addition). Code signing is researched, and spending needs owner approval (answer 43). TypeScript only if benefit and migration cost are shown (answer 46).

**Accessibility (answer 75).** WCAG 2.2 AA target. Three verification layers, all required: automated scan; manual keyboard and accessibility testing; manual screen-reader testing. A passing axe scan is not conformance.

**Declined (answers 76, 77).** The owner declined the extra stress-test scenarios; they are not requirements. The owner declined making v1.0.0 data migration a merge precondition; it is not a gate. Functional correctness, backup, validation, user confirmation, and rollback remain required wherever stored data changes (§8.3).

**Delegated and authorised work (answers 67, 79).** The agent may choose technology and build prototypes and benchmarks, provided production is untouched.

---

## 6. Scope exclusions (explicit)

Unless a documented dependency arises:
- No new vocabulary headwords. Phrase-bank additions are allowed.
- No new exercise types beyond the existing eight, except the exam formats in §9.C.
- No teacher or classroom management.
- No forced accounts, forced sync, forced gamification, or forced animation.
- No silent collection of learner data. Telemetry remains opt-in and separate.
- No content distribution without permission. No official labels without primary-source evidence.
- No copying another product's protected design or assets.
- No scoring change without evidence and regression tests.
- No statistics without actionable educational value.

These are constraints, not deferrals. Cloud sync, the external exams, the redesign, and the native packages are in v1.1.0 scope (§7 classifies their release status).

---

## 7. Release classification and the DP-19 recommendation

Every approved feature has one release class:
- **Release-blocking:** must pass before v1.1.0 is released.
- **Mandatory-gated:** in v1.1.0 scope by owner instruction (cloud sync, IELTS, TOEFL, VSTEP). Gating is allowed; deferral is not. Each has a gate; a failed gate blocks the release until the owner decides how to proceed. It is not moved to a later version by default.
- **Optional:** in v1.1.0 scope by owner answer, but the owner may approve shipping v1.1.0 without it. Until approved, it is planned in full.
- **Post-release:** evidence-dependent work that cannot be justified for v1.1.0; not a v1.1.0 deliverable unless evidence arrives.

**DP-19 was decided (owner, recorded 2026-12-18): Phases A–D are release-blocking, Phase E is release-optional but must still be fully implemented, and Phase F is mandatory-gated.** That split is kept below as history.

**AMENDED by the owner on 2026-12-24 (`docs/v1.1.0/PR121_COMPLETION_PLAN.md` §9 and §11; DP-19 amendment in `DECISIONS_PENDING.md`).** This section's table is read with these changes, which supersede the 2026-12-18 split where they differ:
- **F1–F5 are DEFERRED to a named v1.1.x update.** v1.1.0 ships local-only with sync off (OWNER-5b). Nothing in v1.1.0 writes to a cloud service.
- **C2 and C3 are DEFERRED to v1.1.1** with the named deliverables in plan §11.2 (OWNER-6). They are not release-blocking for v1.1.0, and Phase C is PARTIAL until they are done.
- **C7 and C8 stay in v1.1.0 as metadata and external links only** (OWNER-6). No content is redistributed.
- **E1 and E2 leagues are DEFERRED to a named v1.1.x update** (OWNER-1a). The other E1–E2 components stay in v1.1.0.
- **The manual accessibility layers are a named v1.1.x deferral** (OWNER-2b; §10.3 below).

The table below is the 2026-12-18 split with those amendments noted in each row. It is not a recommendation. Nothing else is removed from scope.

| Work | Class | Justification (value · dependencies · complexity · maintenance · regression risk) |
|---|---|---|
| A (foundation: tests, a11y gate, perf protocol, debt fixes, privacy audit) | Release-blocking | Trust base for every change; low dependency count; low regression risk when tests are narrow |
| B1–B4 (redesign, PWA + offline, accessibility verification) | Release-blocking | Highest user value; the PWA is the prerequisite for Android and offline use; large regression surface, so covered by the three-layer verification |
| B5 (performance budgets set from measurement) | Release-blocking | Budgets must be measured before they are enforced |
| C1–C6 (provenance; vocabulary and phrase quality; listening and explanations; Exam Engine core with the Chuyên Anh profile; three mock modes; filters and timer) | Release-blocking, except C2 and C3 (DEFERRED to v1.1.1, OWNER-6, 2026-12-24) | The core exam-practice product; mock modes, timer, and filters are explicitly required (answers 60–61); content rights are an existing obligation |
| C7–C8 (external-exam feasibility, IELTS/TOEFL/VSTEP profiles) | Link-only in v1.1.0 (OWNER-6, 2026-12-24: metadata and external links; no content redistributed) | In scope (answers 55–57, 59). Gated by source rights (DP-09a, EX-07) and the Writing rule (answer 56). Gating is allowed; deferral is not. |
| D1 (export/import, versioned format, validation) | Release-blocking | Data safety for any stored-data change and for the desktop packages; not a legacy-data guarantee (answer 77) |
| D2 (Android TWA) | Release-blocking | Android product chosen by agent research (answer 45D); depends on B3 and HTTPS |
| D3 (Windows `.exe`; `.msi` evaluated) | Release-blocking | `.exe` objective (standing correction F); `.msi` per PL-06; depends on D1 and the signing decision (DP-02) for public release |
| D4 (update notify-then-install) | Release-blocking | Answer 44 (notify; user downloads; install after permission) |
| D5 (macOS, Linux, iOS packages) | Optional (answer 41: where feasible) | Each target needs its own build host, install test, and (for macOS/iOS) paid enrolment; ship only the targets that pass |
| E1–E2 (per-component toggles; gamification with default off; leagues DEFERRED to v1.1.x, OWNER-1a) | Optional (DP-19) | Low complexity; default-off reduces regression risk; can ship without the other E items |
| E3 (personalisation signals with visible evidence) | Optional (DP-19) | Depends on review-history quality; shipped only as dismissible, evidence-labelled signals |
| E4 (scheduler change) | Post-release | No learner-usage data exists in the repository, so an improvement over the current scheduler cannot be shown (DP-24); an unproven change would breach answer 73 |
| F1–F5 (optional accounts, opt-in sync, controls, privacy, infrastructure audit) | DEFERRED to a named v1.1.x update (OWNER-5b, 2026-12-24: v1.1.0 local-only, sync off) | In scope (answers 48–54). Highest privacy and infrastructure risk. Gated by the two-device tests, deletion test, and infrastructure audit pass; otherwise it is the first v1.1.x item. The core app works fully offline without it |

**Why not everything blocks:** making sync, the scheduler, and the macOS/iOS targets release-blocking would couple the core learning release to infrastructure, paid enrolment, and unproven algorithms. None of that is needed for the offline learning product that answers 1 and 48 describe. The recommendation keeps every feature in scope and makes each one's gate explicit.

---

## 8. Architecture and platform strategy (summary)

Full detail: `ARCHITECTURE_PROPOSAL_V1.1.0.md`.

### 8.1 Web core
- Keep `index.html` as the deployable unit. Add a PWA manifest and service worker as static assets next to it. Update the static-app rules explicitly to permit those assets (B3).
- Measured finding (`evidence/benchmarks/results/payload_breakdown.json`): the file is 97.0% embedded data (vocabulary 55.7%, exam 38.3%, phrases 2.9%) and 2.6% application script. Parsing the embedded JSON takes a median of about 51 ms in desktop Chromium (sum of per-block medians). The application script parse is about 40 ms in Node (`PERFORMANCE_AUDIT.md`). Cold ready is about 820–1,120 ms. Parse time is therefore a small part of startup, and the unexplained remainder needs a trace-level profile (B5).
- Consequence for DP-12: the modularisation question concerns data delivery more than code layout. Splitting code into modules does not address the measured payload. Data-delivery options (lazy-loaded data, service-worker caching of data chunks) change the offline and single-file contract and are evaluated in B6 before any change.

### 8.2 Android
- Primary: Trusted Web Activity (TWA) built with Bubblewrap or PWABuilder. The web app is reused. A website content update needs no new package; a wrapper update does. Requires HTTPS (GitHub Pages) and `/.well-known/assetlinks.json`.
- Alternative: Tauri 2 Android, evaluated only if the TWA route is blocked (D6 spike).
- Google Play distribution is a $25 one-time fee plus eligibility checks (`(unverified)` for current terms; re-verify before spending; DP-02-style owner approval applies).

### 8.3 Windows, macOS, Linux, iOS
- Windows: Tauri 2 with WebView2. Outputs: NSIS `-setup.exe` (objective; cross-buildable). WiX `.msi` is evaluated (PL-06; Windows host only). A portable build is an agent proposal only. Minimum OS: Windows 10 (Tauri 2 platform table; verified on a tested Windows version before the floor is claimed). Electron is the fallback only if measured WebView2 limitations block the app.
- macOS: Tauri 2 `.app` and `.dmg`. Notarisation is required for distribution outside the App Store (Apple Developer Program listed at USD 99/year; `(unverified)` current price; re-verify before spending).
- Linux: AppImage, `.deb`, `.rpm` (Tauri 2; webkit2gtk-4.1).
- iOS: Tauri 2 iOS needs a macOS build machine and Apple developer membership; highest maintenance cost.
- Research, feasibility, and prototype builds for every platform are allowed now. Public distribution and paid enrolment need owner approval (DP-14a).

### 8.4 Data migration and rollback (answer 77)
- Not a merge precondition. A user's existing web-origin data is not guaranteed to move automatically to a desktop app (separate storage origins).
- Required and gating: (a) the desktop app must start correctly with empty storage; (b) a user-initiated versioned export and validated import (D1); (c) every schema change this release introduces has a migration with tests and a documented rollback; (d) no change may silently delete user data.
- Optional, not gating: an automatic one-time import from the web app into a desktop app.

---

## 9. Phases, workstreams, dependencies

Phase letters are kept for traceability. The structure changed: workstreams that are independent now run in parallel, and each approved feature sits in exactly one workstream.

### Critical path

```
A1–A3 (test/CI, a11y gate, perf protocol)
  └─► B1 (prototype decision: DP-17) ─► B2 (redesign) ─► B3 (PWA + offline) ─► D2 (Android TWA)
                                              │                  └────────► D3 (Windows packages, with D1 and D4)
                                              └─► C4–C6 UI integration (exam setup/execution/review screens)
Release candidate = all release-blocking workstreams verified in §10.3.
```

The longest chain is A → B2 → B3 → D2/D3. Everything else either runs in parallel or joins at the integration points.

### Parallel tracks (start without waiting for each other)
- **Track 1 (foundation):** A1–A5. Starts now.
- **Track 2 (content):** C1 schema, C2 vocabulary and phrase audits, C3 listening and explanations, C7 external-exam research. None of these depend on the redesign; they depend only on the schema.
- **Track 3 (engine):** C4 Exam Engine core for the Chuyên Anh profile. Depends on the C1 schema; its screens wait for B2.
- **Track 4 (platform spikes):** D0 spikes (Tauri Windows prototype, TWA manifest build, Tauri macOS/Linux/iOS feasibility notes). Non-distributable; no spend.
- **Track 5 (sync design):** F0 data-model and conflict prototype in a test harness. Starts once the exam-result schema from C4 is frozen; it does not wait for the redesign.
- **Track 6 (personalisation design):** E0 evidence protocol and simulation harness on existing review data. No UI until B2.

### Phase A — Reliability and engineering foundation (P0, release-blocking)

Goal: a trustworthy base for every later change. Protects learning, grading, scheduler, and exam correctness.

Revision 3 adds Phase A tasks A7 (import defect DEF-01), A9 (readiness-count generation), A10 (CI job investigation, DEF-04), and A11 (innerHTML security audit, SEC-01), defined in §15.

- **A1 Test effectiveness and CI reliability.** Curated critical-path mutation testing (done on PR #103: 29/29 killed, curated matrix, not whole-program). Separate fast correctness checks from browser benchmarks. No flaky tests in the release gate. Intermittent Firefox shard 4 failure (`d564141`) is unresolved and must be explained, not hidden by reruns.
- **A2 Accessibility gate (automated layer).** axe-core WCAG 2.2 AA ruleset on core states; blocking in CI (done on PR #103 for 27 states). Automated results are one of three layers (§10.3), not a conformance claim.
- **A3 Performance measurement protocol.** Reproducible browser protocol (median and p95 over repeated runs) plus the payload experiment (done in `evidence/benchmarks/`). Open item: decompose the cold-ready time (832 ms median in the committed baseline; 1121.5 ms in an earlier run) with a trace (Chromium tracing) so the remaining ~95% of startup is attributed. Budgets stay provisional until measured on at least one desktop and one low-end device.
- **A4 Technical-debt remediation.** Only verified defects (`TECHNICAL_DEBT_AUDIT.md` §1), each with a regression test and no behaviour change without evidence.
- **A5 Privacy, telemetry, storage integrity, and rollback audit.** Telemetry scope and retention wording (done on PR #103; no scheduled purge, per the owner's instruction). Storage-integrity and rollback design documented for D1 and F.
- **A6 Documentation refresh.** `HANDOFF_NEXT_AGENT.md` marked superseded with a current pointer (done on PR #103).

Entry: roadmap approved (planning). Exit criteria:
- All Python and Node suites green; no new flaky tests; the Firefox shard failure is root-caused or the gate is documented as blocked.
- Axe gate present and blocking; the three-layer WCAG verification plan is written and its manual layers are scheduled.
- Performance protocol reproducible; budgets marked provisional; the cold-ready decomposition is recorded.
- Verified P0 defects closed or explicitly accepted with evidence.
- Privacy wording matches code behaviour, pinned by a test.

**Phase A status (2026-12-05): PARTIAL.** Code head `02785ca` (hosted run `47483269147`, 17/17 jobs; adds SEC-01 runtime suites for sinks 13, 15, 22, 23 and 26). Earlier: `a132731` (run `47476218903`, 17/17, including WebKit shard 3 that previously stalled; a single passing run, not proof of root cause). Open: `createApp` still a 2,941-line closure; storage, rollback and multi-tab audit (A5) not done; exam latency measured with real input (dispatch 1.1 ms next question, first frame ~21-23 ms, sandbox only); memory growth open (12-min soak +0.23 MB/min; detached search-shell DOM with no established cause; forced-GC probes show navigation and exam return to baseline); sink 11 driven (`tests/browser-sec01-ambiguous-hostile.cjs`); PERF-01 end-to-end interaction not measured; DEF-04 cache and install bound unverified beyond one run; manual WCAG layers not scheduled. Evidence and details: `docs/phase-a/PHASE_A_REPORT.md` §12.
- DONE: A7 / DEF-01 (revalidated, regression-tested); A9 / DEF-05 (readiness counts generated, enforced by test).
- PARTIAL: A1 (Firefox and WebKit run in hosted CI only; green on `df82e6d`); A2 (automated layer only; screen-reader and touch-target layers not run); A3 and PERF-01 (startup decomposed and one bottleneck reduced, about 18% on `ParseHTML` self-time, 5.6% on the ready window median; exam per-turn latency and 30-minute memory not measured); A4 (exam controller extracted; `createApp` closure reduced to 2,940 lines; state, store and UI components not done); A5 (covered by existing suites, not re-audited end to end); A6; A11 / SEC-01 (31 sites classified and enforced by a register test; browser-level hostile tests for closure-internal sites not done); build pipeline (dependency validation beyond link and evaluate not done).
- BLOCKED: A10 / DEF-04 (root cause not established; the sandbox cannot read the GitHub job logs; an install-log evidence path was added to CI for the next occurrence). DP-04 blocks device-specific acceptance only.
- NOT DONE: remaining `createApp` decomposition into state, store, UI and application components (ARCH, A4); exam next-question latency and a root-caused long-session memory trend (A3); code-level invariant checks for the 16 static-reasoned `innerHTML` sites (A11; all 32 sinks now have runtime or static-reasoned classification, and 0 are static-not-runtime).
- ~~Phase A exit is not claimed. Phase B does not start until the NOT DONE items are closed or formally accepted by the owner.~~ **Superseded 2026-12-20 (DP-39):** the owner accepted the two rows that need hardware — A2.3 (manual AT, S1–S8) and A2.4 (touch, T1–T4) — **as deferred to a named v1.1.x update**, and accepted the Phase A engineering exit on that basis. **Phase B's entry gate is open.** Neither row is claimed, simulated or partially passed: both stay marked *unperformed* in `PHASE_A_TASK_REGISTER.md`, both keep their original owner action, and both must be named in the release notes of the update that carries them. Phase A is recorded as **accepted-with-deferral**, not as complete. A1.4 remains PARTIAL with its trigger unrecoverable.

**Phase A status (2026-12-19): PARTIAL — supersedes the 2026-12-05 block above.** Code head `451b561`
(all 4 workflows green on that SHA; every Chromium/Firefox/WebKit shard and the `accessibility (WCAG 2.2 AA
gate)` job pass). Every figure below was re-measured from the tree with the command named, not copied forward.
Full pass: `docs/phase-a/PHASE_A_REPORT.md` §34; row-by-row: `docs/phase-a/PHASE_A_TASK_REGISTER.md`
(append-only log, 2026-12-19).
- **Closed since 2026-12-05 — the old "NOT DONE" list:**
  - *A4 `createApp` decomposition* — **DONE.** `src/app/app/main.js` is now **1,149 lines** (was 2,941),
    `export async function createApp(root)` at line 34, and it is a composition root. `src/app/modules.json`
    orders **64** modules; `tests/test_module_graph_is_dag.py` (6 tests) pins the DAG, the removed/kept
    edges and two negative controls. `KNOWN_CYCLES = frozenset()` — **0 reviewed import cycles** (was 7).
  - *A11 code-level invariant for the static-reasoned sites* — **DONE, A11.3 and A11.4 both.** Register is
    **33 `innerHTML` sites + 1 `otherSink`** (was 32), `verificationSummary` = 15 runtime `innerHTML` +
    **18 static-reasoned** (was 16) + 0 static-not-runtime, `runtimeVerified` 16. `node scripts/sec01_invariants.mjs`
    exits 0: **339 slots, 265 proved (34 number / 143 literal / 36 escaped / 50 trusted helper / 2 fixed), 74
    unproven, 44 `EXCEPTIONS` entries with a written reason each, 22 `REVIEWED`, 0 unproven without a reason.**
    The classifier itself was tightened for PR #121 threads T7/T8/T10/T18 on 2026-12-22 (raw-concatenating return
    helpers, discarding wrapper escapers, and bare object parameters no longer prove, and `||=`/`&&=`/`??=`
    interpolating sinks are inventoried), so the proved figure fell from 280 while no gate was weakened; the only
    frozen slots are the two arrow-callback fields `question.number` and `item.number`.
    Suites: `tests/sec01-invariants.test.mjs` **33/33** (13 across the pair with
    `tests/sec01-static-interpolations.test.mjs` **6/6** before 2026-12-22, plus three negative controls added
    for T7/T8/T10), `tests/sec01-html-escaping.test.js` **15/15**; all four SEC-01 suites **74/74**.
  - *A5 storage/rollback/multi-tab* — **DONE.** `tests/storage-fault-matrix.test.mjs` (22),
    `tests/learner-stores.test.mjs` (25), `tests/browser-a5-two-tab-save.cjs`, `tests/storage-multitab-conflict.test.mjs`.
  - *A3 exam latency* — measured: dispatch **1.1 ms** next question, first frame **~21–23 ms**
    (`docs/perf/PERF_INTERACTION_LATENCY_PHASE_A.json`, `docs/perf/PERF_BASELINE_PHASE_A.json`, `docs/perf/PERF_TRACE_STARTUP_PHASE_A.json`).
    Sandbox-only; no low-end device figure.
  - *A11.4 row* is a separate DONE row from the Phase A exit and does not imply it.
- **Still open (unchanged, and unchanged by any prose edit):**
  - **A2.3 BLOCKED — manual keyboard and screen-reader layers have not been run.** No screen reader, display
    or audio output is available here; a virtual screen reader was explicitly rejected as non-evidence.
    Owner action: provide AT access.
  - **A2.4 BLOCKED — no device / no `adb` / no device farm.** No touch or on-device result is claimed.
    Owner action: provide a device or a farm.
  - **A1.4 / DEF-04 PARTIAL (2026-12-20, supersedes the BLOCKED line above) —** the owner supplied the
    failing assertion, so the log is no longer the blocker. Known: `[data-session="priority"]` not visible
    within 30 s at `part4.cjs:628:57` in `withFreshWorldScenario` (the RT-04 match scenario), engine
    `firefox-1490`, and **no crash** — the first screenshot capture succeeded, so the page was alive when
    the scenario failed. The two screenshot lines are one failure plus a doomed retry after the scenario's
    `finally` closed its browser, verified against the hook at `d564141`; that is the ambiguity
    `RT04_ROOT_CAUSE.md` §1 called inseparable from a crash. Not known: *why* that one fresh Firefox tab
    never finished booting — the 96,683 B screenshot has expired (`artifacts` returns `total_count: 0`), so
    no owner action can recover it. The symptom mechanism is reproduced and fixed
    (`tests/boot-recovery.test.mjs`), and the hazard the log exposed is fixed: the capture hook moved to
    `tests/helpers/failure_capture.cjs` and a closed target is now a named skip instead of a crash-shaped
    `could not capture …` (`tests/fresh-world-failure.test.cjs` 4 → 12, 12 pass, fail-verified). Details:
    `docs/phase-a/RT04_ROOT_CAUSE.md` §7. Owner action: **none for run 47028583473**; a recurrence is now
    diagnosable.
  - **A3 partial remainder —** the 30-minute memory trend and the detached search-shell DOM still have no
    established cause. Forced-GC probes show navigation and exam returning to baseline; the learn-session
    workload is untested under forced GC.
  - **PERF-01** and the manual two-layer verification remain unrun.
- **Measured gates at `451b561`:** Node CI list **1255 tests / 1250 pass / 5 skipped / 0 fail**; Python
  **502 OK**; mutation **34/34 killed at `451b561`** (41/41 on the current head, see the PR #121 completion record); evidence manifest **13 entries, 0 failures, 0 unbound**; readiness
  `--check` `ok` (Python 507 of 507; Node 1354/5/0 of 1359); `scripts/validate_module_graph.py` →
  `64 modules, 691 top-level names, no implicit references, 0 reviewed import cycles`.
- **Phase A exit is still NOT claimed.** §10.2 and §10.3 require the manual WCAG layers and the device
  evidence that are BLOCKED above. Nothing has been simulated, emulated or substituted for a device or an
  assistive-technology result. Phase B does not start until those items pass or the owner accepts them
  explicitly. Tracks that §9 marks independent of Phase A exit (Track 2 = C1/C2/C3/C7, Track 4 = D0,
  Track 5 = F0, Track 6 = E0) are not blocked by this.

### Phase B — Web experience, PWA, offline (P0, release-blocking)

Goal: redesign the whole application, prioritising examination workflows and reduced scrolling. Keep Classic and Studio, both redesigned (answer 68).

- **B1 UX prototypes and direction (DP-17).** Scope limit: the three prototypes cover the exam-setup screen only. Dashboard, navigation, vocabulary/phrase learning, exam execution/review and mobile navigation are NOT yet prototyped (task UX-01). Three interactive prototypes of the exam setup screen were built and measured with the same tasks (`evidence/prototypes/`, `evidence/benchmarks/results/prototype_tasks.json`). Results: all three pass the axe WCAG 2.2 AA scan with 0 violations; all tasks can be completed by keyboard alone; the control-first layouts need no scrolling at 390×844 or 1280×800 when explanatory content sits below the controls. Interaction count differs: stacked and two-column 3 interactions per task; stepper 6. Placement of explanatory content drives scroll (an exploratory run, not saved as a results file, with content above the controls required 396–1,060 px across the three layouts). The owner chooses the direction (DP-17); the agent recommends the control-first stacked layout (prototype A) for the exam setup, with the stepper retained as a mobile option if the owner wants step-by-step guidance.
- **B2 Redesign implementation.** Navigation, dashboard, learn session, exam setup/execution/review screens, vocabulary and phrase learning, listening, statistics, progress, settings. Exam setup, execution, and review are separate screens. Depends on B1 (DP-17) and on A2. **Direction (DP-17, reconfirmed by the owner 2026-12-20): exam setup is built as prototype A, the stacked control-first layout.** Every *other* major flow must first get 2–3 prototypes plus comparative task and accessibility benchmarks; only once those benchmarks exist does the agent select a direction autonomously on that evidence. No other screen may enter B2 on a single unbenchmarked prototype.

  **B2 status (2026-12-21, updated): 11 of 11 flows now have 2–3 prototypes each and a
  comparative task + accessibility benchmark.** Integration into `src/app` has happened for
  flows 1–4 only, so **B2 itself remains PARTIAL**: flows 5–11 are prototype-stage, their
  matrix rows read `PROTOTYPE`, and no acceptance criterion that needs a shipped screen is
  met by their records.
  **Flow 1, exam setup — DONE.** Three prototypes (`proto-a-stacked`, `proto-b-two-column`,
  `proto-c-wizard`), benchmarked in `evidence/benchmarks/results/prototype_tasks.json`, direction
  chosen by the owner under DP-17: **prototype A**, and the shipped exam-setup screen follows it.
  **Flow 2, study session — prototypes built, benchmarked, direction selected by the agent on the
  evidence, production unchanged.** `proto-d-learn-single`, `proto-e-learn-split`,
  `proto-f-learn-dock` plus `evidence/benchmarks/learn_tasks.mjs` →
  `results/learn_tasks.json`, and the selection record is
  `evidence/LEARN_PROTOTYPE_DECISION.md`. Headline: **six axe scans (picker and session, three
  prototypes), zero WCAG 2.2 AA violations**; both tasks complete in all six runs with identical
  interaction and key-press counts and no scrolling inside the task — so the task metrics did
  *not* separate the layouts and the record says so. What did separate them: mobile page height
  (D 844 px, F 913, E 1126) and where the first answer starts (D/E 270 px, F 367).
  **Selected: D, single column**, on those numbers. It is not a greenfield rewrite — the shipped
  learn view already sits near D, so the B2 work for this flow is refining it against what ships.
  **Flow 3, exam execution — prototypes built, benchmarked, direction selected by the agent on
  the evidence, production unchanged.** `proto-g-exam-inline`, `proto-h-exam-rail`,
  `proto-i-exam-focus` plus `evidence/benchmarks/exam_exec_tasks.mjs` →
  `results/exam_exec_tasks.json`; record in `evidence/EXAM_EXEC_PROTOTYPE_DECISION.md`. Unlike
  flow 2, these metrics **did** separate the layouts: the rail layout needed the navigator
  scrolled 95 px into view on a 390 px screen and was 298 px (34 %) taller, the drawer layout
  doubled the keyboard cost of jumping to a question (22 key presses against 11) and pushed the
  first answer 108 px lower, and the inline layout needed no scroll at either viewport.
  The benchmark also caught a **real accessibility defect in a prototype**: H's timer is
  `<dd role="timer">` inside a `<dl>`, which fails axe's `definition-list` rule (serious) —
  recorded, not shipped (production keeps the timer in a `<span class="timer-chip">` and the
  dashboard metrics in `<div class="metric-card">`). **Selected: G, inline navigator.**
  **Flow 4, exam review — prototypes built, benchmarked, direction selected by the agent on the
  evidence, production unchanged.** `proto-j-review-list`, `proto-k-review-split`,
  `proto-l-review-paged` plus `evidence/benchmarks/review_tasks.mjs` → `results/review_tasks.json`;
  record in `evidence/REVIEW_PROTOTYPE_DECISION.md`. All six axe scans were **clean**, so the
  accessibility layer did not separate these three and the decision rests on task and layout
  numbers. Three tasks, the third of which repeats the second five questions later: **K** holds
  at two interactions and zero scroll whether the reader wants Q3 or Q5; **L** grows one
  interaction per question stepped (3 → 5 between Q3 and Q5 — the extrapolation to Q24 is
  structural, not measured, and is labelled as such); **J** needs **39 px of scroll** to read the
  fifth explanation on a 390 × 844 screen and grows to a 925 px page. **Selected: K, list with a
  detail pane.** **Flows 5 to 11 — prototypes built, benchmarked, direction selected by the agent on the
  evidence, production unchanged.** Shared runner `evidence/benchmarks/flow_tasks.mjs` with one
  config per flow; raw output in `results/{nav,dash,word,listen,stats,prog,settings}_tasks.json`;
  the full record, including every non-discriminating pair and every tie-break, is
  `evidence/FLOWS_5_TO_11_PROTOTYPE_DECISION.md`. Two viewports (390x844, 1280x800), mouse and
  keyboard-only passes, axe 4.14.0 run twice per prototype.
  **5 navigation → M tab-grid** (fewest interactions on 2 of 3 tasks; N drawer and O jump-list
  were byte-identical and are recorded as non-discriminating). **6 dashboard → Q priority**
  (W2 2 key presses against P's 5; Q and R identical — tie broken on native `<button>` vs a
  hand-rolled `<tr tabindex="0">`, a source observation, not an axe finding). **7 vocabulary →
  S tabs** (the only layout whose last block sits inside the first screenful: `evidenceScrollPx`
  0 against U's 138 and T's 401; T's page is 58 % taller). **8 listening → W toggle** (no scroll
  on any task; V needs 13 px to reach the answer, X puts the transcript 130 px below the fold).
  **9 statistics → AC focus** (844 px against AA's 906; AB and AC identical — same
  native-semantics tie-break as flow 6). **10 progress → AF summary** (AE fails axe on
  `color-contrast`, 3.31:1 and 4.26:1 against a 4.5:1 requirement, 15 nodes, serious — and needs
  32/44 key presses against 3/7; AD and AF identical on tasks, tie broken on information
  carried). **11 settings → AI search** (the only layout where neither retrieval task scrolls:
  AG buries privacy 448 px below the fold, AH 719 px, AI 0).
  Four of the seven flows produced at least one pair the benchmark could not separate; those are
  listed as non-discriminating in the record and were resolved only by a separately labelled
  tie-break, never by inventing a number. Three measurement defects were found and fixed before
  the numbers were accepted (a keyboard pass that counted presses against non-focusable `<ul>`
  elements; an `observe(null)` that aborted an IntersectionObserver loop; and `measureLayout`
  silently dropping `type` steps). **Not integrated: all seven.** DP-17 still governs entry into
  B2 for each of them, and integration needs its own gate. **Owner action:** none required to continue —
  DP-17 delegates the selection to the agent once benchmarks exist; the owner may still override
  any selection. **Affected gate: none** — prototypes are static planning files under
  `evidence/prototypes/` and are not part of the shipped build.

  > **Reopened 2026-12-24 (PR #121 plan §0 C-4): B2 is PARTIAL.** All eleven flows are integrated, but the open P1/P2/P3 review threads on B2 screens are fixed only in part: T-04 (listening reveal), T-08 (settings, word detail, search grid, listening target, insights labels). The status below is kept as history; it does not claim B2 complete.
  **B2 status (2026-12-23): DONE — all eleven flows integrated.** The line above ("Not
  integrated: all seven") was true when written and is superseded by this block. Every
  selected direction is now in `src/app`, each behind its own regression suite, each
  operationally reachable: flow 5 → **M** (five-column phone `.nav`, the 5+1 wrap declared
  once in `src/styles/app.css` with the duplicate declaration removed), flow 6 → **Q**
  (`dashboard-view.js` recommendation card and four `[data-goto]` links: statistics,
  progress, search, exams), flow 7 → **S** (`word-detail-view.js`, `safeHttpUrl()`,
  `DISPLAY_TAGS`, three-way `senseList`), flow 8 → **W** (`listening-view.js`, opt-in
  playback, `availability()` that reports readiness rather than claiming audio exists),
  flow 9 → **AC** and flow 10 → **AF** (`insights-view.js`: `renderStats` with a two-series
  chart switcher and its `chart-table` twin, `renderProgress` with the milestone from
  `xpLevel().remaining`), flow 11 → **AI** (`settings-view.js`, nine sections plus settings
  search). Flows 1–4 were already integrated. Tests: `settings-view` **55**,
  `word-detail-view` **12**, `listening-view` **9**, `dashboard-view` **23**,
  `insights-view` **8**, `search-view` **22**. The AE prototype stays discarded for its
  `color-contrast` failure; ties N≡O, Q≡R, AB≡AC, AD≡AF are unchanged, and no recorded
  decision was reversed to land an integration.
- **B3 PWA and offline.** Web manifest, service worker, caching, versioned cache, quota handling, and recovery. The service worker must not leave a user with an unusable app after a failed update. Offline launch verified after warm-up. Depends on the static-app rule update.

  **B3 status (2026-12-21): DONE, with the evidence the row asks for.** `manifest.webmanifest`
  linked from `index.html`; `service-worker.js` with a **versioned cache derived from
  `APP_VERSION`** (a new build cannot serve as the release — verified by
  `tests/browser-pwa.cjs`, which fingerprints all four runtime assets); quota handling with a
  preflight in `src/app/data/learner-stores.js`; recovery in `boot-recovery.js`; and
  `update-prompt.js` with `ACCEPT_OFFLINE_UPDATE` so a **failed update never leaves the app
  unusable** (DEF-03's rule). Unit coverage: `service-worker.test.cjs` (7),
  `pwa-offline-notice.test.mjs` (4), `boot-recovery.test.mjs` (5). **Offline launch after
  warm-up is verified in a browser**: `browser-pwa.cjs` navigates offline after the first load,
  finds the whole HTML cached, and sees the update notice.
- **B4 Accessibility verification (three layers).** Automated layer: extend the A2 gate to the redesigned screens. Manual keyboard and accessibility layer: full keyboard path, focus visibility, focus order, reflow at 320 CSS px, text scaling, target size (24×24 CSS px minimum). Manual screen-reader layer: at least one desktop and one mobile screen reader on core flows, recording announcements of state, errors, and session progress. No conformance claim until all three layers are recorded.
- **B5 Performance budgets from measurement.** Trace-level startup decomposition (from A3); budgets set from desktop and low-end device measurements. Node and browser measurements reported separately.
- **B6 Architecture benchmark (DP-12, DP-13).** Candidates: current single file (baseline); modular source built back into one self-contained HTML; modular source with a bundler emitting one HTML plus PWA assets; and, for DP-13, TypeScript on suitable modules. Measure with identical workloads, report median and p95, and record the decision. Production stays unchanged until the decision is recorded. The payload finding (§8.1) means the benchmark must also test data-delivery options.

  **B6 status (2026-12-21): DONE, and it retires DP-12/DP-13's "Provisional".**
  `evidence/ARCHITECTURE_DECISION.md` (175 lines, 2026-12-09) is the record this row required:
  four candidates measured on identical workloads, 15 samples each, median **and** p95
  reported, frozen against base `51d49eb` in `results/BASELINE_FROZEN_2026-12-09.md`, with the
  data-delivery options evaluated as §8.1 demands. Cold median A 1000.0 / B 1108.0 / C 998.0 ms;
  offline C 1052.0 ms; heap A 33.5 / B 35.6 / C 31.6 MB. **No candidate was adopted on a claim
  of being better** — C is adopted for PWA assets because of its offline behaviour, the
  single-file build is retained because no candidate beat it on the axes that matter here, and
  TypeScript is rejected because no benefit was shown against a concrete migration cost.
  Production was unchanged until this record existed, and is unchanged by it. DP-12 and DP-13
  now read *Resolved* in `DECISIONS_PENDING.md` with this citation.

Entry: Phase A exit criteria met. **Entry opened 2026-12-20 by DP-39** — the owner
accepted A2.3/A2.4 as deferred to a named v1.1.x update and accepted the Phase A
engineering exit on that basis. The entry is not a claim that those two rows passed.
Exit criteria:
- Redesign implemented for learn, exam (setup/execution/review), and settings; both Classic and Studio pass the three WCAG layers on core flows.
- DP-17 direction recorded.
- PWA installable; offline launch verified after caching; failed-update recovery tested.
- Static-app tests pass with the updated rules; the single-file application contract is preserved or the exception is documented.
- Budgets re-checked against the B5 measurements.

### Phase C — Content, assessment, and the Exam Engine (P1)
> **Status note (owner, 2026-12-24; plan §11):** C2 and C3 are DEFERRED to v1.1.1 with the deliverables in plan §11.2. C7 (external-exam feasibility report) and C8 (link-only profiles) stay in v1.1.0 as metadata and external links only. Phase C is PARTIAL until the v1.1.1 items are done; it is not reported as complete.


Goal: reliable exam practice across the approved exam systems, with honest provenance, without new headwords.

- **C1 Provenance and copyright schema.** Separate properties: provenance (source URL, publisher, year, region, retrieval date, reliability `official` / `repost` / `unknown`), verification status, and copyright/redistribution status (`cleared` / `not-cleared` / `pending` / `unknown`). `reposted` describes provenance only, never permission. `school` is an optional proposal (DP-23), not a required field. Curated answer keys stay SHA-256 bound.

  **C1 status (2026-12-19): schema shipped and gated.** `docs/v1.1.0/exam-provenance.schema.json`
  (draft 2020-12) + `scripts/validate_exam_provenance.py` (`--write`/`--check`, standard library only)
  generate and gate `docs/v1.1.0/exam-provenance-registry.json`: **106 records**, one per audited paper,
  holding `provenance`, `verification` and `copyright` as three separate blocks. Measured today:
  reliability **official 0 / repost 106 / unknown 0** (the provenance audit has never recorded a
  `verified-primary` source, so nothing is called official); verification **curated_verified 69 /
  source_transcription_unverified 31 / incomplete_stimulus 6**, every value re-derived from
  `data/exam-curated-keys.json`; copyright **unknown 106, `clearableForRedistribution` 0** — status is
  recorded per paper as §10 requires and **none is assumed cleared**, so the distribution gate still
  blocks every artifact until rights evidence exists. `school` is absent from all 106 records and is
  **not** in the required set (DP-26 is a proposal; this row previously cited DP-23, which is the sync
  conflict-rule decision and is corrected here). `modifications` is `unknown`, never a filler `none`.
  Curated claims stay SHA-256 bound: a `curated_verified` record is rejected if the key file stops
  holding a well-formed `promptSha256`/`optionsSha256` for a scorable question. Gate:
  `tests/test_exam_provenance.py` (31 tests) runs `--check`, pins the validator's enums to the schema
  file, validates the schema with a real draft 2020-12 implementation, and applies 20 negative controls
  (fabricated paper, dropped paper, tampered field, forged year, duplicate id, typed summary count,
  stale input hash, unbacked curated claim, …) each requiring a named failure. **C1 does not make any
  paper distributable and does not unblock C4/C5 screens**; the next Track 2 items are C2 and C7, which
  depend only on this schema. Phase A exit is untouched and still unclaimed.
  **Enforced 2026-12-20 (the executable part of this sentence):** `scripts/app_release_gate.py` now
  evaluates `distribution_rights_cleared()` after every branch that would open a channel, so a build
  whose `exam-provenance-registry.json` holds any record whose `copyright.copyrightStatus` is not
  `cleared` writes `deploy=false` and `preview=false` and clears `stable_tag`. `FORCE_DEPLOY` and
  `STABLE_DEPLOY_AUTHORIZED` select *which* build may go out; they are not a copyright claim and do
  not bypass this. This repository ships 106 of 106 records as `unknown`, so **the current build holds
  both channels** — that is the intended reading of the sentence above, not a regression. Tests:
  `tests/test_app_release_gate.py` `DistributionRightsTests` (5) carry the negative control (shipped
  registry cannot publish), the positive control (an all-`cleared` registry lets the channel rules
  decide on their own), a missing/malformed/empty registry, and force-does-not-bypass.
- **C2 Vocabulary and phrase quality.** CEFR audit of the 1,846 `editorial_estimate` senses (evidence-based changes only, DP-07). Each sense gets a simple English definition and an advanced usage note (answer 65). Vietnamese glosses audited for natural terminology; invented phonetic substitutes removed or flagged (answer 64). No new headwords. Phrase bank: idioms and phrasal verbs first.

  **C2 status (2026-12-19): PARTIAL — audit complete, answer 65 authoring BLOCKED on a
  source.** `scripts/audit_gloss_phrase.py` (`--write`/`--check`, standard library only)
  writes `docs/v1.1.0/evidence/c2-gloss-phrase-audit.json`, guarded by
  `tests/test_gloss_phrase_audit.py` (22 tests). Measured on the shipped payload:
  **7 checks pass, 0 fail, 3 need human review, 1 blocked.** What passed: every one of
  the 8,852 headwords carries a non-empty gloss; **no gloss carries invented phonetic
  notation (0 of 8,852)**, so DP-32's deletion rule has nothing left to remove; all
  8,928 senses carry a valid CEFR level (A1–C2) and one of the four evidence kinds;
  and all 1,846 `editorial_estimate` senses are flagged
  `needsIndependentValidation` (1,846 of 1,846), so no estimate is presented as settled.
  The phrase bank is inventoried and complete: **53 entries — 24 idioms, 13 phrasal
  verbs, 9 collocations, 3 phrases, 2 prep phrases, 2 grammar — 0 incomplete**, each
  with a gloss, a sense, a CEFR level and an evidence kind. For human review, listed and
  never rewritten: 6 glosses that repeat the headword (`internet`, `modem`, `kiwi`,
  `sushi`, `pate`, `cocktail` — loanwords where the Vietnamese term is the same word),
  115 glosses written without diacritics (unmarked Vietnamese and loanwords, which DP-32
  forbids replacing by invention), and **99 senses flagged for validation that are *not*
  editorial estimates** (64 `source_supported`, 35 `disputed`) — reported, not cleared,
  because an estimate is not the only reason to want a second opinion.
  **The detector matters as much as the result.** The first draft used the Latin
  Extended range, which contains `ơ`, `ư` and `đ`, and would have flagged **6,854
  perfectly valid Vietnamese glosses** as phonetic notation and authorised deleting
  them; the test now feeds that exact corpus back through the detector as a negative
  control, and a positive control keeps it honest by requiring it to still catch real
  IPA — which is how `θ`, `ð`, `ŋ` and `æ` were found to sit outside the IPA Extensions
  block. Widening to include them leaves the corpus result at 0, so the finding is not
  an artifact of a narrow range. **BLOCKED:** answer 65 / DP-08 asks for a simple
  definition and an advanced usage note on every sense; **0 of 8,928 senses carry
  either**. Writing them from nothing would be fabrication and CONTENT_QUALITY_PLAN
  §11 rule 6 forbids invented glosses, so the check reports `BLOCKED` with the
  prerequisite named (a source-backed or explicitly editorial authoring pass) instead
  of being filled in. No gloss was rewritten and no headword added — the payload count
  is pinned at 8,852 so an addition has to be deliberate. Phase A exit remains
  unclaimed.

  **C2 status (2026-12-20): definitions SHIPPED from WordNet 3.0, usage notes still
  BLOCKED, C2 still PARTIAL.** The owner chose the source (`def_source → wordnet`) and
  chose `defs_now_notes_blocked` for the other half. `scripts/author_wordnet_definitions.py
  --wordnet <dict> --write` reads the WordNet 3.0 database files and writes three fields
  onto **existing** senses — `definition` (the gloss verbatim), `definitionSource:
  "wordnet"` and `definitionLocator` (the 8-digit synset offset) — into
  `data/vocabulary.json`; `scripts/build_app.py` then carries them into `index.html`.
  **8,572 of 8,928 senses (96.0%) carry a source-backed definition; `usageNote` is still
  0 of 8,928.** Additive-only is proven against a pre-change copy of the payload: 8,852
  records, headwords unchanged, 0 pre-existing field values altered, 25,716 new values
  (8,572 × 3). The **356 senses without a definition** are exactly the headwords WordNet
  has no lemma for — phrases, idioms, phrasal verbs, compounds — and **76 senses inside
  multi-sense records are left undefined on purpose**, because mapping WordNet's *n*th
  synset onto a record's *n*th sense is an assumption about two independent orderings
  that DP-32 does not license. No headword was added and nothing was invented.
  `index.html` grew 13,748,808 → 14,920,409 bytes. The WordNet licence requires its
  copyright notice and disclaimer to travel with copies, so
  `docs/v1.1.0/WORDNET_NOTICE.md` ships the notice verbatim alongside the coverage
  figure and the provenance fields. The audit's single `D1-definition-and-usage-note`
  check is replaced by three: **`D1a-definition-provenance` PASS** (every definition
  names its source and synset — a definition without provenance fails the audit rather
  than passing on its label), **`D1b-definition-coverage` BLOCKED** (the 356 WordNet does
  not cover, prerequisite named: an editorial authoring pass, DP-32 and §11 rule 6 forbid
  inventing them), **`D1c-usage-note` BLOCKED** (the payload holds no material to derive
  one from: 0 records with collocations, 6 with register, 305 with notes, 1 with an
  example — a note written now would be template prose). Report: **8 pass, 0 fail, 3
  review, 2 blocked**. `entrySenses()` restores the three fields, so the shipped document
  carries no field the runtime would silently drop; **no view renders a definition yet —
  that is C3**. C2 remains PARTIAL.

  **Superseded 2026-12-20 (later), after review: the coverage figure above was wrong in
  the way that matters, and it is corrected here rather than edited away.** Choosing
  `entries[0]` — WordNet's most frequent synset for the lemma — is a guess about sense
  identity, and the committed payload proved the guess wrong: `bank` (label `(money)`,
  *ngân hàng*) was glossed "sloping land (especially the slope beside a body of water)",
  `charge` (*phí, khoản tính tiền*) "an impetuous rush toward someone or something", and
  `sanction` (*biện pháp trừng phạt*) "formal and explicit approval" — the last one
  reversing the intended polarity. POS + lemma + frequency order do not establish which
  sense a record means, so **6,111 definitions were removed** and the rule is now:
  author only when the record has **exactly one sense**, its part of speech resolves to
  **exactly one WordNet file**, and that file holds **exactly one synset** for the lemma.
  Under that rule WordNet itself establishes the identity, so taking the single candidate
  is not a preference. **2,461 of 8,928 senses (27.6%)** carry a definition; **6,467 do
  not**, and they are reported blocked with the prerequisite named (a curated per-sense
  synset mapping) rather than filled. `usageNote` is still 0 of 8,928.
  `docs/v1.1.0/evidence/c2-definition-provenance.json` records the database identity
  (`wordnet-db` 3.1.14, **WordNet 3.1** files, **WordNet 3.0** licence text — the package
  says 3.1, its licence file says 3.0, and both are recorded) plus a SHA-256 over every
  `(senseId, definition, locator)` triple, so a definition swapped for invented text while
  keeping its source and locator now **fails `--check`** (negative control:
  `tests/test_gloss_phrase_audit.py`). The notice is embedded as an HTML comment in
  `index.html` directly above `#vocabulary-data`, because that is the copy that is
  distributed. `index.html` 14,926,337 → **14,090,081 bytes**. Audit: **8 pass, 0 fail,
  3 review, 2 blocked** (D1a PASS 2,461 · D1b BLOCKED 2,461 · D1c BLOCKED 0).
  C2 remains **PARTIAL**.
- **C3 Listening and explanations.** Play audio only where redistribution is permitted; transcript fallback labelled as a substitute. Explanations are either source-backed or editorial; the two are labelled, and unverified AI text is never presented as an official answer.
- **C4 Exam Engine core.** One engine; declarative profiles (sections, question types, timer policy, scoring policy, exemption rules, provenance requirements). The existing `gradeExamQuestion` path for Chuyên Anh is protected and not rewritten; new profiles sit beside it (answer 59; DP-16). Depends on C1.

  **C4 status (2026-12-20): PARTIAL — the profile layer exists, is gated, and has no screen
  consumer yet.** `src/app/exam/profiles.js` declares the engine's profiles as frozen data
  with a fail-closed lookup (`getExamProfile` returns `null` for an unknown id — a typo must
  never become the Chuyên Anh system's scoring and timing rules), `resolveExamProfile` (only
  an expressed absence earns the default) and `validateExamProfile` (structural checks that
  refuse a profile which would weaken a guarantee: an app score must keep its provisional
  label, the denominator must stay the scorable count, `reposted` must keep describing
  provenance only). One profile ships, `chuyen-anh-grade10`, and it is **a description of
  what already runs**, not a proposal: `tests/exam-profiles.test.mjs` (11 tests) checks its
  timer constants against `exam-clock.js`, its section list against what `examMajorSkill`
  can actually return, its exemption categories against the strings `answer-keys.js` and
  `rubric-grading.js` emit, and its provenance block against the C1 schema file on disk, so
  the profile cannot drift away from the behaviour it claims to describe. The module
  **imports nothing** and `rubric-grading.js` does not import it — asserted from both sides
  — which is how "separate per profile" stays true without letting a profile change an
  answer's grade. `gradeExamQuestion` is untouched.

  **Not done, and not started here:** no second profile (C5/C7/C8 own those, and a profile
  for an exam system this repository has not verified must not be written), and **no screen
  reads a profile yet** — Track 3 says C4's screens wait for B2, so the module is currently
  reached only by its own test and by `check_app_modules.mjs`, which proves it links and
  evaluates inside the app's graph. Prototype A's `profile` and `mock mode` controls cannot
  be built before C4 and C5 exist, which is why B2's exam-setup screen is sequenced after
  them rather than stubbed. Module graph 64 → **65 modules, 698 top-level names, 0 cycles**;
  `index.html` 14,920,409 → 14,926,337 bytes. ~~C4 is PARTIAL until a profile is consumed by
  the engine's own screens.~~ **That condition is now met — C4 status (2026-12-23): DONE.**
  The resolver reaches an actual screen: `exam-view.js` carries `resolveScreenProfile(id)`,
  the only path from a draft's `profileId` to a profile, which returns `null` for anything
  unknown rather than falling back to the default; `composeMockDraft()` refuses with
  `MOCK_PROFILE_UNAVAILABLE` (no paper is composed under a system the learner never chose,
  and the refusal renders in the same error slot as every other composition failure);
  `mock-screen.js` renders a profile selector whose options come from `EXAM_PROFILE_IDS`
  itself and a `profileId` row in the provenance table; the controller exposes
  `mockProfile()` / `selectMockProfile()`. Chuyên Anh scoring and timing are unchanged —
  `scoringPolicy.denominator = 'scorable-items'`, `provisionalLabelRequired: true`, and the
  consumer hands back the registry's own frozen object rather than a copy. Consumer-level
  regression: `tests/exam-profile-consumer.test.mjs` **5/5** (only shipped profiles are
  offered; a typo, an empty string, `null`, `undefined`, a number and an object all resolve
  to `null`; the refusal names the id and suppresses `mock-result`; restoring the default
  composes again with the same denominator; provenance carries the id).
- **C5 Mock composition (three modes).** Random across papers; by skill and difficulty; authentic structure and ratios (answer 60; DP-10). Each mock records its source question IDs, composition parameters, and provenance labels; it is labelled as assembled practice material, never as an official paper. Depends on C4.

  > **Reopened 2026-12-24 (PR #121 plan §0 C-2): C5 is PARTIAL.** The engine and screen exist. Mock submit (T-01), listening transcript (T-02) and corrections keyed to the mock id (T-03) were defective and are fixed with browser and mutation evidence. C5 is not complete until hosted CI passes on the final head. The text below is kept as history.
  **C5 status (2026-12-22): SHIPPED end to end — the screen consumes the engine.** The engine
  shipped 2026-12-21 (below) and the screen landed `11dfca3` on 2026-12-22; the earlier
  "no screen consumes it" note is kept underneath as the record of why the row read PARTIAL. `src/app/exam/mock-composition.js` implements all three modes as a
  pure function — `composeMock({ mode, seed, profile, params, pools })` reads no storage, DOM or
  clock, and the same arguments always replay the same object from its recorded seed. The three
  rules `EX-01` names are enforced and tested: a question id enters a mock **once** across every
  pool (with `duplicatesSkipped` recorded, plus an independent `MOCK_DUPLICATE_ITEM` guard on the
  finished list); every item carries `sourceQuestionId`, `sourceRecordId`, `sourceNumber`,
  `sourceSection` and the record's own `source`/`quality`/`answers` copied through untouched; and
  the scoring denominator is the profile's `scorable-items`, counted with the same
  `key.scorable !== false` rule `exam-view.js` uses, with any other profile denominator refused
  (`MOCK_UNSUPPORTED_DENOMINATOR`) rather than reinterpreted. Every mock states
  `assembledPracticeMaterial: true`, `officialPaper: false`.

  **Difficulty is derived and labelled, because the archive does not record it.** None of the 106
  papers carries a difficulty field, so `mockDifficultyOf` bands on features the transcript does
  record (constructed-response and multi-select items are `demanding`; a 4-option choice and a
  true/false are `basic`; anything else is `unknown`) and returns `unknown` for every item with an
  ungradable flag — an item we refuse to score is not an "easy" item. The band travels with
  `MOCK_DIFFICULTY_BASIS = { basis: 'derived-item-features', label: 'derived',
  publishedByExamAuthority: false }`, the shape DP-37 already uses for the derived exam duration,
  and the `unknown` band is selectable so the items we would not guess about stay queryable.

  **`authentic-structure` reads the ratios from a named template paper and the vocabulary from
  the profile.** `EX-01` says this mode "uses the profile's ratios"; the shipped profile declares
  a `sections` vocabulary and no ratios, because a ratio the profile invented would be a claim
  about an exam system we have not verified. Section order and counts therefore come from
  `params.templateRecordId` (required — a structure has to come from somewhere), while the
  profile supplies the section vocabulary, which is checked (`MOCK_SECTION_NOT_IN_PROFILE`), and
  the denominator. Scaling uses largest-remainder rounding, records every section it drops, and
  fills each section only from items carrying that same section label — a shortfall throws
  `MOCK_SECTION_SHORTFALL` naming the section instead of quietly topping up from a different one,
  which would produce a mock whose structure no longer matches the one it claims to reproduce.

  **Verified:** `tests/mock-composition.test.mjs` **19/19**, the last of which composes all three
  modes from the **106 papers actually embedded in `index.html`** and checks uniqueness,
  cross-paper provenance URLs, `scorable + exempt = total`, and that item provenance holds only
  the record's own fields. Fail-closed controls pin `MOCK_UNKNOWN_MODE`, `MOCK_BAD_SEED`,
  `MOCK_NO_PROFILE`, `MOCK_EMPTY_POOL`, `MOCK_BAD_COUNT`, `MOCK_BAD_SKILLS`, `MOCK_BAD_BANDS`,
  `MOCK_POOL_TOO_SMALL`, `MOCK_BAD_POOL`, `MOCK_BAD_QUESTION`, `MOCK_TEMPLATE_REQUIRED`,
  `MOCK_TEMPLATE_UNKNOWN`, `MOCK_TEMPLATE_EMPTY`, `MOCK_SECTION_SHORTFALL`,
  `MOCK_SECTION_NOT_IN_PROFILE` and `MOCK_DUPLICATE_ITEM`. Module graph **66 modules, 724
  top-level names, 0 cycles** (the graph validator caught and forced a rename of a `shuffle` that
  collided with `domain/scheduler.js` in the shared single-file scope); `index.html` 14,090,081 →
  **14,105,509 bytes**; Node CI list **1330 tests / 1325 pass / 0 fail / 5 skipped**; Python
  **585 OK**; readiness `--check` `ok`.

  **The screen (2026-12-22, `11dfca3`) closes the open clause.** `src/app/exam/mock-screen.js` plus
  `renderExamMock` in `exam-view.js` add the `exam-mock` view, reachable from a new panel on the
  archive list. It builds pools through the controller's own cached question/key lookups, composes
  with `composeMock`, and renders **the label on every render** (`assembled-practice-material`,
  `officialPaper: false`, with the "not an official paper" statement in both languages), then the
  composition parameters, the scoring block and its `scorable-items` denominator, the difficulty
  basis with `publishedByExamAuthority: false`, every distinct source record with its own
  `source`/`quality`/`answers`, and one row per item carrying `sourceQuestionId` and
  `sourceRecordId`. Under it the **existing** practice region is appended with the composed keys
  passed in, so the learner practises the mock that was composed: same timer, same scoring, same
  review, same JSON export. The keys are passed rather than re-derived because a mock's items come
  from several papers and its record deliberately carries no transcript; the paper path never passes
  the override. `tests/exam-mock-screen.test.mjs` (11) pins all of it, including the check that
  distinguishes passed-in keys from keys re-derived out of empty markdown (the setup panel must
  show the composed denominator, not `0/n`), an escaping control on stored archive text, and the
  restart route back to `exam-mock` instead of a paper id `findExam` can never resolve.

  **Not claimed:** the screen reaches the learner, but `profiles.js` still ships one profile only,
  C6's *screen* row is separate, and a Phase C exit additionally needs the EX-09 scoring gate and
  the EX-05/EX-07 rights tiers. This closes C5's consumer clause, not Phase C.
- **C6 Filters and timer.** Filters: year (2020+ first), location (province or region, from the existing `region` field), skill, question type. Missing metadata shows `unknown`, never a guess. Timer: authentic (default for mocks), custom, or disabled; per-section countdown; pause and resume; automatic submission at expiry, which the learner can turn off (answer 61). Depends on C4 and, for screens, on B2.

  > **Reopened 2026-12-24 (PR #121 plan §0 C-3): C6 is PARTIAL.** Pacing population (T-06) and stale clock copy (T-07) were defective and are fixed with tests and mutation evidence; hosted CI on the final head is still required. The text below is kept as history.
  **C6 status (2026-12-22): timer DONE, filters DONE, screens BUILT — the owner action is
  discharged.** The timer shipped with this phase; the two dropdowns and the catalogue axes
  landed `e96f36d`. The "screens NOT BUILT" record below is kept as it was written, because
  it is why the row read PARTIAL until 2026-12-22.
  **Timer: DONE.** `src/app/exam/exam-clock.js` ships authentic / custom / `off`, per-section
  budgets (`examSectionBudgets`), pause and resume, and automatic submission on expiry with
  `autoSubmitCanBeTurnedOff: true` in the profile; `off` still carries a deadline because answer 61
  wants auto-submit to be switchable. 22 tests in `tests/exam-clock.test.mjs`, plus
  `exam-profiles.test.mjs` and `exam-view-controller.test.mjs`, cover it; changelogged.
  **Filters: domain layer DONE, screens NOT BUILT.** Year, location, format and unit shipped with
  the exam list. Skill and question type are built and tested in this phase — `deriveExamContentIndex()`
  derives them where `examMajorSkill` and `responseType` are decided, the vocabulary is pinned to
  `chuyen-anh-grade10`'s `sections` and `questionTypes`, and an unindexed record answers `unknown`
  on both axes and therefore does not match a named value (`tests/exam-filters.test.mjs`, 10 after `e96f36d`,
  including every paper actually embedded in `index.html`). **Built 2026-12-22 (`e96f36d`): the two dropdowns and the catalogue axes.** The exam list now offers **Kỹ năng** and **Dạng câu hỏi** alongside year, province, format and unit, both fed from the frozen vocabularies with bilingual labels, `unknown` offered as a first-class answer (C6's own rule: missing metadata is `unknown`, never a guess), both wired into `filterExamArchive` and the existing page-reset handler. The build change the record above asked for is `scripts/exams/build_content_index.mjs`, which computes both axes per record from the reviewed transcriptions and writes `data/exam-content-index.json` bound to each record's `contentSha256`; `embed_archive.py` copies them onto the payload, validated against the vocabulary, and `build_app.py` derives the catalogue tier from that same payload so the two tiers cannot disagree. The list therefore never loads the 10.8 MB archive to draw a menu. Fail-closed: a stale index fails `embed_archive --check`, an index computed from different text fails the hash comparison inside the generator, and CI runs `build_content_index.mjs --check` next to the answer-key check it mirrors. **Tests:** `tests/exam-filters.test.mjs` 7 → 10 — the shipped catalogue carries both axes on the light tier, every offered axis selects only papers that carry it, the embedded index and the catalogue cannot disagree, and the screen narrows to exactly what the filter returns then restores all 106 when both are cleared.
- **C7 External-exam feasibility (IELTS Academic and General Training, TOEFL, VSTEP).** Research-only at first; no content is added before the feasibility report. Sources and rights are in `CONTENT_QUALITY_PLAN.md` §12 and DP-09a. Covers content availability, redistribution rights, assessment validity, scoring reliability, feedback quality, cost, and maintenance. IELTS Writing exclusion or inclusion is decided here.
- **C8 External-exam profiles.** Built only for sources that pass C7; links and metadata otherwise. IELTS covers four skills and a simulation mode (answer 56). Each profile is separate (answer 59).

Entry: Phase A exit criteria met; C1 schema frozen (no re-schema mid-phase). C2, C3, and C7 do not depend on Phase B. C4 and C5 need the C1 schema. C6 screens need B2.
Exit criteria:
- Every item has provenance fields; zero items labelled official without primary-source evidence.
- Copyright status established before any item is embedded in a downloadable package (clearance gate, §10.2).
- Vocabulary and phrase audit reports committed to the repository, with change logs.
- Chuyên Anh profile unchanged in scoring semantics; any change has regression and migration tests (answer 62).
- Three mock modes, timer, and filters tested on real papers.
- C7 feasibility report published; C8 contains only passed sources.

### Phase D — Packaging, data safety, updates (P1)

Goal: native installable packages that are safe to update.

- **D0 Platform spikes (Track 4).** Non-distributable prototypes: Tauri 2 Windows build (NSIS and MSI on Windows; NSIS cross-build verified); TWA package built locally; macOS, Linux, iOS feasibility notes. No spending, no paid accounts, no signing credentials created.
  **Toolchain order (DP-40, owner decision 2026-12-20):** attempt a **bounded isolated local install first** — npm for Bubblewrap/PWABuilder, pip where it is relevant — and only where that cannot work fall back to **native GitHub Actions runners** for rustup, apt and the Windows toolchain. The local attempt has an explicit bound: exceeding it means abandoned-and-recorded, not extended. No spending, no signing credentials. **Build success is never device or install acceptance** — a green runner proves a package was produced, not that it installs or runs on a real device.

  **D0 / P4-01 and D3 / P4-03 result (PR #121, 2026-12-25): PARTIAL — hosted Windows runner, non-distributable.**
  Run `51715918913` on `fc1bcc1` (`.github/workflows/d0-windows-prototype.yml`): Tauri 2 prototype built as an unsigned NSIS
  installer, installed silently, launched, served the shipped page from `http://tauri.localhost/` (title `Chuyên Anh · Flashcard & kho đề`),
  closed, and uninstalled. Publishes nothing: no tag, release or Pages deploy. Open: signing and SmartScreen disclosure (DP-02),
  packaged updater (P4-05/D4), any real Windows user machine. macOS and iOS remain feasibility notes only
  (`docs/v1.1.0/evidence/D0_PLATFORM_FEASIBILITY.md`). Build success is not device acceptance.

  **D0 toolchain attempt (2026-12-20, DP-40 round 1): local install SUCCEEDED, local build
  NOT POSSIBLE — the runner fallback is now the path, as the decision anticipated.**
  Bound set before starting: **180 s and 300 MB per install**, abandoned-and-recorded if
  exceeded. Neither install exceeded it.

  | Attempt | Result |
  |---|---|
  | `npm install pwabuilder` | **within bound** — 1,043 packages in 23 s, 294 MB |
  | `npm install @bubblewrap/cli` | **within bound** — 303 packages in 14 s, 291 MB |
  | `bubblewrap --version` | runs (CLI evaluates) |
  | `bubblewrap init` | **stops at an interactive "install the JDK?" prompt**; `java`, `javac`, `adb`, `zipalign`, `apksigner` are all absent and `ANDROID_HOME` is unset, so no APK can be produced here |
  | `pwabuilder -m manifest.webmanifest` | **refuses our shipped manifest**: *"The start URL for the target web site need to be a full valid URL"* — our `start_url` and `scope` are `./`, which is deliberate (DP-36 serves stable at the root and beta under `/preview/`, so only relative URLs work on both channels). It printed the error and wrote no output **while exiting 0**. |
  | `pwabuilder -m` with an absolute `start_url` forced (probe only; the shipped manifest was not changed) | generated android / mac / web / cordova / ios project scaffolds (29 MB) and **then failed**: `Invalid or unexpected token: Error generating platform` — scaffolds, not a package |

  **What this establishes.** The tools install and run locally inside their bound, so the
  local half of DP-40 is done and its result is a finding rather than a blocker: (a)
  PWABuilder's manifest validator is **incompatible with a relative-URL, two-channel
  deployment**, so any future use must either feed it a per-channel absolute manifest or
  be dropped; (b) a real TWA/APK build needs a JDK and the Android toolchain, which this
  sandbox does not have and may not install within the bound. Per DP-40 the fallback is
  **native GitHub Actions runners** for rustup, apt, Windows and any real package build.
  **No spending, no signing credentials, nothing added to the repository from these
  installs** (both live under `/tmp`). **Build success is still not device or install
  acceptance** — nothing here built a package at all, so there is nothing to accept.
- **D1 Data export/import and schema versioning.** Versioned export format; validated import; backup before import; duplicate detection; user confirmation; migration tests for every store that this release changes; documented rollback. Not an automatic legacy-data migration guarantee (§8.4).

  > **Reopened 2026-12-24 (PR #121 plan §0 C-5): D1 is PARTIAL.** The XP import defect (T-05) is fixed with a Node regression and a browser round trip. "Every clause has an implementation" is not enough on its own: the defect was in a clause already marked done. The text below is kept as history.
  **D1 status (2026-12-21): DONE.** Every clause in the row has an implementation and a test.
  **Versioned export:** `src/app/data/backup-preview.js` writes `version: 1`. **Validated
  import:** the same module validates the file before anything is written. **Backup before
  import:** the preview is taken first and `backup-preview.test.mjs` (14) asserts the order.
  **Duplicate detection:** unknown ids are counted as `droppedIds` and surfaced to the user in
  both languages rather than silently dropped. **User confirmation:** the preview must be
  accepted before the import runs. **Migration tests for changed stores:**
  `learner-import.test.mjs` (7) imports an old v1 backup end to end, and
  `file-actions.test.mjs` (32) covers the file layer. **Documented rollback:**
  `docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md`. The row's own limit stands — this is not an
  automatic legacy-data migration guarantee (§8.4).
- **D2 Android TWA (release-blocking).** Bubblewrap or PWABuilder package; install and offline test on the actual device once DP-04 details are supplied. Build success is not publishing eligibility; play-console steps are a separate owner-approved action.

  **D2 status (2026-12-21): BLOCKED — DP-40's bounded local attempt was made and reached its
  bound.** DP-40 decided "bounded isolated local install first (npm for Bubblewrap/PWABuilder,
  pip where relevant); rustup/apt/Windows fall back to native GitHub Actions runners … a local
  attempt that does not stay inside its bound is abandoned rather than extended". The npm half
  stayed inside its bound: `npm install --no-save --package-lock=false @bubblewrap/cli` completed
  in 26 s (303 packages) and `node_modules/.bin/bubblewrap` runs. The next step does not, on three
  independent counts, all outside the sandbox's outbound allowlist (github.com, codeload,
  api.github.com, registry.npmjs.org, pypi.org, files.pythonhosted.org only): Bubblewrap's own
  JDK bootstrap prompt, the Android SDK packages that `sdkmanager` pulls from `dl.google.com`, and
  the fetch of the web-app manifest it needs to generate `twa-manifest.json`, which is served from
  the GitHub Pages host. There is no `java`, no `sdkmanager` and no `adb` in this environment, so
  `bubblewrap build` cannot run here and no amount of extra installing changes that. **Abandoned
  within bound rather than extended, exactly as DP-40 requires.** **Missing evidence, in order:**
  (1) a `twa-manifest.json` and an APK/AAB produced by Bubblewrap on a runner with JDK 17 and the
  Android SDK — DP-40's named fallback is a native GitHub Actions runner; (2) install and offline
  test on the actual device, which additionally needs **DP-04** (device model, Android version and
  RAM were never supplied — the owner confirmed only that a device exists, answer 74);
  (3) `assetlinks.json` served from the production origin, which is a deployment and therefore
  out of scope for this branch. **Owner action:** supply DP-04, and authorise the runner-based
  build. **Affected gate: none in CI today** — no workflow claims a TWA; build success would not
  be install/device acceptance in any case.
- **D3 Windows packages (release-blocking).** Tauri 2: NSIS `-setup.exe` (objective). WiX `.msi` only if PL-06 supports it; portable build only if approved. Install, launch, and uninstall tests on the tested Windows version(s). SmartScreen behaviour disclosed if the release is unsigned (DP-02).

  **D3 status (PR #121 completion): runner-only build route added, result pending.** `.github/workflows/d0-windows-prototype.yml` (dispatch-only, read-only permissions, pinned actions) builds the Tauri 2 prototype under `desktop/`, produces an unsigned NSIS installer, runs a silent install, launches it and checks that the bundled page loaded from the app origin, then uninstalls it. It publishes nothing: no tag, no GitHub Release, no Pages deploy, and the installer is a 7-day workflow artifact. It does not satisfy the release-blocking D3 criterion until the hosted run is green and the artifact is judged against the exit criteria; signing stays with DP-02.
- **D4 Update mechanism (release-blocking).** Web: service-worker lifecycle. Android: wrapper update vs website update. Windows: signed update artifacts when signing is in place; until then, notify-only with a download link. In every case: notify, user downloads, install only after permission, SHA-256 verification, rollback path (answer 44; DP-15).
- **D5 Other native platforms (optional).** macOS `.dmg` (notarised), Linux AppImage/`.deb`/`.rpm`, iOS. Each needs a prototype, an install test, an update path, and a signing decision before it is listed as shipped. macOS and iOS enrolment needs owner approval (DP-14a).
- **D6 Android alternative (spike only).** Tauri 2 Android, evaluated only if the TWA route is blocked.

Entry: Phase C clearance gate passed for packaged content; B3 complete (for D2); D1 format frozen (for D3).
Exit criteria:
- Android package installs and runs on the test device; core flows work offline (device acceptance needs DP-04 details). **Owner waiver (PR #121 completion, DP-04): the device install and offline test are waived, not performed. The TWA build itself is still not produced.**
- Windows `.exe` install, run, and uninstall on the tested Windows version(s); `.msi` only if PL-06 includes it.
- Export and import round-trip works on each packaged platform; import validation rejects tampered or malformed bundles.
- Update path verified: notify, user-initiated download, install only after permission, SHA-256 check, rollback on failure.
- Each optional target is either built, install-tested and listed, or recorded as not shipped with its reason.

### Phase E — Personalisation and gamification (P2, optional per §7)
> **Status note (owner, 2026-12-24; plan §11):** E1 and E2 leagues (GM-01) are DEFERRED to a named v1.1.x update (OWNER-1a). E1, E2 and GM-01 stay PARTIAL for that component only.


Goal: deeper learning support that the learner controls.

- **E0 Evidence protocol (Track 6).** Offline simulation on existing review data; a labelled study design for any scheduler change. Repository holds no real learner-usage data (DP-24).

  **E0 status (2026-12-19): DONE — protocol written, harness runs, no scheduler change
  authorised.** `docs/v1.1.0/E0_EVIDENCE_PROTOCOL.md` fixes the question, the primary
  metric (review cost at equal mastery), the secondary metrics, the design (randomised
  within-subject two-arm crossover), the hypotheses H1–H3 and the stopping rules
  *before* any data exists, and states the five conditions E4 would need. The harness is
  `scripts/evidence_protocol_sim.mjs` → `docs/v1.1.0/evidence/e0-scheduler-simulation.json`,
  guarded by `tests/e0-evidence-protocol.test.mjs` (18 tests). It drives the **shipped**
  scheduler (`updateProgress`, `isDue`, `deriveStudiedState` imported from
  `src/app/domain/scheduler.js`, not copied) over seeded synthetic histories under three
  forgetting models. Measured: **4/4 controls pass, verdict `SIMULATION_ONLY`,
  `canLicenseReplacement: false`** — the shipped scheduler dominates a never-graduating
  policy under every model, a probe carrying a fixed advantage is registered under every
  model, a replay of the shipped policy reproduces itself exactly, and the daily review
  cap does not bind, so the run measures the scheduler rather than the cap. The oracle
  that reads the model's own answer key is reported as an **observation**, not a control:
  it strictly beats the shipped scheduler under `steep` forgetting, while under
  `baseline` and `flat` the shipped scheduler already masters the whole deck and an upper
  bound has no headroom. **Not established, and not establishable here:** that any policy
  is better for learners — the histories are synthetic, the forgetting model is an
  assumption rather than an observation, and DP-24 is right that the repository holds no
  real learner-usage data. The shipped scheduler is unchanged and E4 remains
  post-release.
- **E1 Component toggles.** Each gamification and personalisation component individually toggleable. Defaults off unless evidence supports on.

  **E1 status (2026-12-21): PARTIAL — every component except leagues now has a switch of its
  own.** `COMPONENT_PREF_KEYS` holds nine keys: `panelSignals`, `panelActivity`,
  `panelWeakSpotlight`, `panelXp`, `panelLevels`, `panelBadges`, `panelStreaks`,
  `celebrations`, `speech`. The two added today close a real gap found by reading the source
  rather than the register: the **level** figure was printed inside the XP panel, so
  `panelXp: false` took the level with it, and the **study streak** metric card was rendered
  unconditionally with no switch that could reach it. They are now gated independently — with
  XP off the section re-titles itself `Cấp độ`, renders only the level and its progress bar,
  and never leaks the XP number into a different element. Both default to **`true`**, which
  follows the rule written beside `DEFAULT_PREFS` when E1 landed: *defaults off for anything
  NEW, unchanged for anything already shipped*. Both gate components that already ship
  visible, so switching them off by default would hide numbers learners see today — the
  evidence-free behaviour change that rule refuses. `panelSignals` remains the only
  default-off entry because its panel did not exist before this release.

  The wiring is pinned rather than trusted: `tests/study-signals.test.mjs` extracts
  `COMPONENT_PREF_KEYS` and requires an exact match, requires every key to have a default,
  requires `Object.keys(PREF_TYPES)` to equal `Object.keys(DEFAULT_PREFS)`, requires every key
  to appear exactly once in `COMPONENT_SWITCH_ROWS` and to render through the shared
  `switchRow` helper, and requires the dashboard to contain `prefs.<key> !== false` for each
  gate. Measured: `settings-view` 50, `dashboard-view` 19, `study-signals` 36, `static-app`
  158, `learner-stores` 25, `backup-preview` 14, `learner-import` 7, `app-initial-state` 24;
  Node CI list **1330 / 1325 pass / 0 fail / 5 skipped**; Python **585 OK**; module graph
  **66 modules / 724 names / 0 cycles**; `index.html` **14,107,398 bytes**, byte-identical
  across two consecutive builds.

  **Not done, and not stubbed: leagues.** FR-6.2 and GM-01 both list them. A league compares
  the learner against *other* learners; v1.1.0 is offline-first with optional accounts and no
  server (DP-29, DP-05), so the only league this repository could ship is invented opponents,
  which the standing rules forbid. No toggle was added for a component that does not exist —
  a switch that controls nothing is worse than an honest gap. **Owner action:** decide whether
  leagues belong in v1.1.0 at all given DP-29's offline-first baseline. E1 stays PARTIAL with
  `leagues` named as the missing component.
- **E2 Gamification.** XP, levels, badges, streaks, leagues, and animations, each optional. Rewards follow genuine recall, not answer volume (answer 71). No reward for spamming practice; no daily-streak pressure; XP never shown as a skill level (answer 72). Animation is purposeful and respects reduced motion.

  **E2 status (2026-12-18, corrected 2026-12-24): PARTIAL — recall-only XP implemented; GM-02 reopened 2026-12-24 (award lost on the no-history path, fixed under T-05, not closed until hosted CI passes on the final head),
  leagues not built, retention half of FR-6.5 recorded as open.** XP is now one award
  per word, on its first correct, unassisted, first-pass recall of a due word (see GM-02's row).
  The per-answer term and the session bonus were removed on 2026-12-18 by owner decision. XP, levels, badges
  and streaks already shipped with their own toggles under E1, and animations are gated by
  `celebrations` with reduced motion always respected. **Not built: leagues** — a league compares
  learners against each other and v1.1.0 is offline-first with optional accounts (DP-29, DP-05),
  so shipping one would mean inventing opponents; recorded, not stubbed. **Open: FR-6.5's
  "retention" half** — the remaining reward still scales with `correctCount`; the reason the
  stricter form was not shipped is in the DESIGN_LOG entry for this date (it makes the session's
  XP delta able to go negative, which breaks the summary figure) and needs a decision about what
  the summary shows when a session loses retention. **Owner action:** FR-6.2 leagues.
- **E3 Personalisation signals.** Forgotten words, recurring mistakes, false mastery. Each signal shows its evidence, can be dismissed, and can be disabled (answer 73).

  **E3 status (2026-12-21): DONE.** `src/app/domain/study-signals.js` ships four kinds —
  `overdue`, `recurringMiss`, `falseMastery`, `dormant` — covering forgotten words, recurring
  mistakes and false mastery (plus the studied-once-then-left-alone case), each derived only from
  counters the app itself recorded, so a learner can check every sentence against the card. Every
  row shows the evidence it rests on and dismisses **by that evidence**: the dismissal stores the
  fingerprint, not the word, so the signal returns by itself when the numbers move — which is why
  there is no "restore dismissed signals" control to build. The panel is gated by `panelSignals`,
  which is one of the new keys under DP-18 and therefore **default off**, and it can be turned off
  in Settings like every other component (E1). Dismissals live in their own device-local key and
  are deliberately outside the v1 progress backup, so shipping E3 needed no schema change, no
  migration and no rollback document. **Verified:** `tests/study-signals.test.mjs` **36/36** —
  every rule and its boundary, fingerprint coverage (a sentence may not quote a number the record
  does not hold), hostile stored shapes including a bogus `__proto__` record, the dismiss/reappear
  cycle, the switches' defaults and types, an old v1 backup still importing, and the render tests
  for the switch, the dismiss button's focus move and the empty state. Recorded here because the
  workstream was implemented and changelogged but never given a status; nothing was missing.
- **E4 Scheduler change (post-release).** Only with offline evidence and a labelled prototype study that show the new scheduler beats the current one. Not a v1.1.0 deliverable unless that evidence exists (DP-24).

Entry: B2 complete (toggle UI); A exit criteria met.
Exit criteria: each component has an on/off toggle; defaults off; every signal shows its evidence and can be dismissed; no scheduler change ships without the E4 evidence.

### Phase F — Optional accounts and opt-in sync (P1, mandatory-gated per §7)
> **Status note (owner, 2026-12-24; plan §11):** Phase F is DEFERRED to a named v1.1.x update. v1.1.0 is local-only with sync off (OWNER-5b). F0 stays DONE as a simulation only. No cloud write has been made.


Goal: optional accounts and synchronisation across devices, without making sign-in mandatory (answers 48–54).

- **F0 Data model and conflict prototype (Track 5).** In a test harness, not production. Compare event-level merge (review events, exam attempts) with last-write-wins for preference fields only, under two-device offline scenarios. Output: the per-class rule table in `ARCHITECTURE_PROPOSAL_V1.1.0.md` §7, confirmed or revised by test results.

  **F0 status (2026-12-19): DONE — table CONFIRMED, no revision.** `scripts/sync_conflict_prototype.mjs`
  (test harness only; a test asserts no file under `src/` and not `index.html` references it) with
  `tests/sync-conflict-prototype.test.mjs` (14 tests) and verdict artifact
  `docs/v1.1.0/evidence/f0-conflict-prototype.json`. Measured: **6 two-device offline scenarios, 0 losses
  under the DP-23 rules, 6 losses under universal last-write-wins** (the control, so no scenario passes
  because it is too weak to lose), 0 convergence-property failures (commutative, associative, idempotent,
  earliest-clock event survives). Every DP-23 class has a passing scenario: append-only review events;
  write-once exam attempts where a differing payload is *reported* and the submitted record survives;
  favourite tombstones; scheduler state derived by replay; per-field preference LWW; unclassified withheld.
  The one question DP-23 left open is answered: **a concurrent add and remove on a favourite resolve to
  add-wins**, while a remove that *saw* the add still removes. Full result table and limitations:
  `ARCHITECTURE_PROPOSAL_V1.1.0.md` §7.3; DP-23's gate line is marked run. **Not established:** this is a
  simulation on synthetic histories (DP-24 — the repository holds no real learner-usage data, no server is
  contacted), it is not a sync engine (F2 still owes idempotent upload, server dedup, a restart-surviving
  queue and conflict UI), and Phase F's entry gate additionally needs C4's exam-result schema.
- **F1 Optional accounts.** Sign-in methods chosen from agent research (answer 49E; ACC-02), validated against current Supabase Auth documentation (`(unverified)` until checked). Learning works signed out.
- **F2 Sync engine.** Per-class rules from F0. Idempotent upload keyed by client-generated IDs; server-side deduplication; a sync queue that survives restarts; conflict UI only where data cannot merge automatically. Covers all meaningful user data (answer 51).
- **F3 Account controls.** Export all data; delete account and cloud data; sign out of all devices; sync status and history (answer 53).
- **F4 Privacy and consent.** Answer 54 principles. Per-category sync toggles. Exam results (scores, dates, section scores, profile): synced under sync opt-in with clear disclosure (DP-05a agent resolution). Per-item answers and written responses: a separate explicit toggle, off by default (answer 54 consent for answer content). No real name or date of birth unless needed. Telemetry stays opt-in and separate.
- **F5 Infrastructure audit and rollback.** Audit the Supabase and Vercel stack: row-level security, function exposure, access control, retention, and backups. Disabling sync leaves local data authoritative and intact. A documented rollback removes or disables the sync schema without touching local data (answer 50).

Entry: A5 complete; D1 format frozen (sync uses the same data model); C4 exam-result schema frozen; the F0 prototype passes.
Exit criteria:
- Sync off by default; the app works offline with sync disabled.
- Two-device offline tests pass for each data class; no review event or exam attempt is silently lost or overwritten.
- Every F3 control works end to end; deletion removes cloud data (verified in the database, not only the UI).
- Disabling sync and the rollback leave local data intact.
- F5 audit findings resolved or accepted with evidence.

---

## 10. Acceptance criteria and gates

### 10.1 Planning readiness (this PR)
1. The nine documents exist, agree with each other, and cross-link without duplicating large content (checked by `check_planning_package.py`).
2. Every approved requirement maps to a phase, workstream, acceptance criterion, and release class (`evidence/REQUIREMENTS_TRACEABILITY.md`).
3. Every phase has measurable entry and exit criteria, and each criterion names a verification method.
4. Dependencies are ordered; high-risk work has a rollback procedure.
5. Privacy and copyright rules are consistent across documents.
6. Decision IDs and risk IDs have no duplicates, and every reference resolves.
7. Owner-required decisions are separated from delegated engineering decisions; each lists what it blocks.
8. Benchmark and prototype claims cite a reproducible script and a result file.
9. `git diff main` for this PR touches only `docs/v1.1.0/` (no production file).
10. PR #102 remains open and unmodified; PR #90 remains open and unmodified; PR #103 remains unmerged.

### 10.2 Implementation readiness (per phase)
- **Phase A:** tests green; firefox shard failure resolved or documented; axe gate blocking; perf protocol reproducible.
- **Phase B:** redesign implemented; three WCAG layers recorded for core flows; PWA offline verified; static-app rules updated explicitly.
- **Phase C:** provenance complete; clearance gate passed before packaging; listening labelled; mock modes, timer, and filters tested on real papers; C7 report published.
- **Phase D:** Android and Windows packages install and run; export/import round-trip passes; update path verified; other targets built or recorded as not shipped.
- **Phase E:** toggles present; defaults off; signals show evidence and can be dismissed.
- **Phase F:** two-device tests pass per data class; controls and deletion verified in the database; rollback verified.

### 10.3 Release readiness (complete v1.1.0 product)
Release-blocking set (§7): A, B, C1–C6, D1–D4.

- All release-blocking exit criteria met.
- WCAG 2.2 AA verified on core flows across all three layers: automated scan; manual keyboard and accessibility testing (including contrast of 4.5:1 for normal text, 3:1 for large text, reflow, and target size); manual screen-reader testing. Automated scanning alone is not sufficient.
  - **Owner amendment (OWNER-2b, 2026-12-24):** the manual keyboard and screen-reader layers are a named v1.1.x deferral. v1.1.0 release notes must state that they were not performed. The automated layer is the only one verified. No WCAG conformance claim is made.
- Performance budgets confirmed on reference devices, not Node RSS alone.
  - **Owner waiver (PR #121 completion, DP-04):** device acceptance on the Redmi 13C (install, offline launch, budgets) is waived by the owner. No device result exists. The v1.1.0 release notes must state this gap (`docs/v1.1.0/RELEASE_NOTES_V1.1.0_DRAFT.md`). This is a recorded waiver, not a pass; the criterion stays unmet.
- Clearance gate passed for every distributed artifact.
- Optional items either pass their exit criteria and are included, or are recorded as moved to a named v1.1.x update.
- **Owner amendments (2026-12-24):** F1–F5 and E1–E2 leagues are named v1.1.x deferrals; C2 and C3 are named v1.1.1 deferrals (plan §11.2). Each deferral is recorded here, in the matrix, and in the release criteria before the release-readiness gate is evaluated.
- No `v1.1.0` tag, GitHub Release, or production deployment is created by planning work. Those require explicit owner authorisation.

No extra stress-test campaign is required (answer 76). Existing correctness tests and narrowly scoped tests for each approved feature are required. v1.0.0 data migration is not a merge precondition (answer 77); the export, validation, and rollback requirements in §8.4 are.

---

## 11. Milestones and lifecycle

| Milestone | Content | Gate |
|---|---|---|
| M1 | Phase A complete | §9 Phase A exit |
| M2 | Phase B complete (redesign, PWA offline, three-layer WCAG on core flows) | §9 Phase B exit |
| M3 | Phase C complete (content, Exam Engine, mock modes, timer, filters; C7 report) | §9 Phase C exit |
| M4 | Phase D release-blocking packages: Android TWA, Windows `.exe` (plus `.msi` if PL-06 includes it), D1 and D4 | §9 Phase D exit |
| M5 | Phase E (optional) | §9 Phase E exit |
| M6 | Phase F (mandatory-gated) | §9 Phase F exit |
| Release candidate | Assembled only after §10.3 passes and the owner authorises it | §10.3 |

**Development lifecycle:** v1.1.0 is developed through approved PRs on `main`. `v1.1.0-dev1` is the first development milestone label (owner answer in the original table, row "Phiên bản đầu"). It labels development work only; it is not a tag, release, or deployment. No tag, release, or deployment is made by this planning PR.

---

## 12. Rollback and recovery per workstream

| Workstream | Failure | Rollback or recovery |
|---|---|---|
| A1–A2 | Gate flakes or false positives | Fix the test; never loosen an assertion or add `continue-on-error`; re-run only after root cause |
| B2–B3 | Redesign regression; bad service-worker cache | Redeploy the previous `index.html`; service-worker version bump with cache clearing; user can clear site data |
| C4–C6 | Scoring change or mock error | Protected Chuyên Anh path unchanged; new profiles can be disabled by flag; regression tests before enabling |
| C7–C8 | Rights problem with a source | Remove the source's content; keep metadata and links only |
| D1 | Import corrupts data | Backup before import; user confirmation; import is reversible from the backup |
| D2–D3 | Bad package | Withdraw the package asset; publish the previous version; never overwrite a published asset |
| D4 | Failed or interrupted update | Keep the installed version; verify SHA-256 before install; rollback path documented per platform |
| F2 | Sync corrupts or duplicates data | Disable sync; local data stays authoritative; restore from the export made before first sync |
| F5 | Infrastructure exposure | Disable the sync endpoints; revoke tokens; documented schema rollback that leaves local data intact |

---

## 13. What this revision does NOT do

- No changes to `index.html`, `data/`, `scripts/`, tests, workflows, or release scripts on this PR (Phase A code on PR #103 is preserved as it was).
- No tag, GitHub Release, Pages deployment, APK/AAB, or `.exe` produced or published.
- No paid account, signing credential, or Apple enrolment created. No spend.
- No cloud sync, Exam Engine, or external-exam content implemented here. Only planning, research, prototypes, and benchmarks are in scope for this revision.
- PR #102 is not merged or modified. PR #90 is not closed or modified. PR #103 is not merged.

---

## 14. Evidence references

- Repository baseline: `main` at `2035df8`. Phase A head on PR #103: `7af810b`.
- Payload: `docs/v1.1.0/evidence/benchmarks/results/payload_breakdown.json` (10 fresh-page runs, desktop Chromium; byte counts from `index.html`).
- UX prototypes: `docs/v1.1.0/evidence/prototypes/` (three layouts, same controls); results `docs/v1.1.0/evidence/benchmarks/results/prototype_tasks.json` (axe-core 4.14.0; Chromium 158).
- Traceability: `docs/v1.1.0/evidence/REQUIREMENTS_TRACEABILITY.md`.
- Tauri 2 platform and bundle formats (Windows: NSIS `-setup.exe` cross-buildable, WiX `.msi` Windows-only, Windows 10+; macOS `.app`/`.dmg`; Linux AppImage/deb/rpm; Android; iOS): v2.tauri.app and tauri-apps/tauri README (accessed 2026-12-03).
- Apple Developer Program listed at USD 99/year (developer.apple.com/programs, accessed 2026-12-03; re-verify before any spend).
- IELTS official sample questions: ielts.org sample test pages (accessed 2026-12-03, search results). Free practice from the British Council and IDP described in third-party summaries (`(unverified)` against official pages).
- TOEFL iBT free practice tests and practice sets: ETS official pages (ets.org TOEFL practice tests, accessed 2026-12-03, search results).
- VSTEP sample tests: university-published samples (for example Cần Thơ University, Hà Nội University of Languages and International Studies, Đồng Tháp University) listed on third-party sites (accessed 2026-12-03). No official Ministry sample set was located (`(unverified)`).
- Platform research (accessed 2026-12-02): Bubblewrap and PWABuilder, Google Play $25 one-time fee, Digital Asset Links (progressivewebapps.com, buildnatively.com); code-signing cost and SmartScreen notes (dev.to, sslinsights.com); Electron versus Tauri footprint (licenseseat.com, forasoft.com).
- WCAG 2.2 AA: target size minimum 24×24 CSS px; 44×44 CSS px is a preferred mobile target, not the AA requirement (W3C WCAG 2.2).

---

**End of roadmap.** Related: `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `DECISIONS_PENDING.md`, `RISK_REGISTER.md`, `evidence/REQUIREMENTS_TRACEABILITY.md`.

---

## 15. Task register (revision 4)

Built from the owner's answers in `evidence/OWNER_ANSWERS_RECORD.md` (verbatim) and the independent audit in `TECHNICAL_DEBT_AUDIT.md` §9. IDs are stable; existing IDs were kept so earlier references still resolve.

**Columns.** *Why* states the owner answer or audit evidence that makes the task necessary. *Class* is the release class: **Mandatory** (required for v1.1.0 release, may be gated), **Optional** (in scope, can ship without it if the owner agrees), **Post-release**. *Answers* lists the owner answers the task traces to; "agent" means the owner delegated the decision. **Priority:** P0 blocks its phase; P1 must be fixed or explicitly accepted before release; P2 quality; P3 optional.

**Scope rule.** Cloud sync, IELTS, TOEFL and VSTEP are in v1.1.0 scope (standing instruction). They may be gated, but they are not deferred. The DP-19 proposal (§7) therefore applies only to sub-items inside Phases E and F, never to the scope of sync or external exams. This tension is recorded in DP-19.

**Critical path.** A7 (DEF-01 fix) → A3 (PERF-01 trace) → B1 (UX-01 flows) → DP-17 owner choice → B2 (UX-03 redesign) → B3 (DEF-03 PWA, offline) → D1 (data safety, PL-05) → D2 (PL-01 Android) → D4 (PL-04 update) → M4. Exam Engine path: C4 (EX-04 core, AR-03) → C5 (DEF-02 timer, EX-01 mocks, EX-08 timer options) → C7/C8 (EX-05, EX-06, EX-07 gating) → M3. Parallel from the start: A10 (DEF-04), A11 (SEC-01), B6 (ARCH-01, TS-01 benchmark), C2 (CQ-01, CQ-02, CQ-03, CQ-06, CQ-07), F0 (SY-01 conflict prototype, ACC-02 research) which needs no UI redesign. No task waits on DP-04 except device-specific acceptance (PERF-02).

### 15.1 Defects and gaps verified in revision 3

| ID | Problem and evidence | Why | Approach | Pri | Class | Phase / depends | Deliverables and measurable acceptance | Verification | Risk and rollback | Answers |
|---|---|---|---|---|---|---|---|---|---|---|
| **DEF-01** | Backup import rejects the whole file for one malformed entry for a word outside the current deck. `validateImportPayload` (`index.html` line 551316) throws before the `validIds` filter. Reproduced: stale ID with invalid state → REJECTED; same ID with valid state → accepted (`evidence/audit/repro_import_validation.mjs`). | Users cannot restore valid progress after a deck change. Stability is owner priority 1. | Filter by `validIds` first; report skipped unknown IDs with a count; keep fail-closed for malformed entries inside the current deck. | P1 | Mandatory | A (A7) / none | Repro prints accepted for stale-invalid; in-deck malformed still rejected; regression test in `critical-path-invariants`; skipped count shown. | Node tests; repro script. | Single-function change; rollback by revert. | Stability priority; Q77 (backup kept, not a migration gate) |
| **DEF-02** | Exam countdown, per-section timer, pause/resume and auto-submit are not wired. `createExamAttempt` (line 555007) and `examClockState` (line 555036) have no call site; only unit tests (`tests/static-app.test.js` line 623) run them. The only running timer is the learn-session timer (lines 556191, 556200). | Owner answer 61 requires these features; the shipped exam practice has none. | Wire the existing model into the exam UI; add pause state and section timers in EX-08. | P0 (Exam Engine) | Mandatory | C (C5) / C4, B2 | Remaining time shown per section; expiry submits and marks expired; pause excludes elapsed time; timer-off records elapsed time; scoring unchanged; browser test for expiry. | Node and browser tests. | Hide timer behind a flag; attempts remain valid. | Q61 |
| **DEF-03** | No service worker and no web-app manifest. Zero `serviceWorker` references; no manifest link in `index.html` (TD-06 confirmed). | Offline launch and install are needed for PWA and the Android path. | Service worker with versioned cache and a safe update path; manifest. | P0 (offline) | Mandatory | B (B3) / B2 shell decisions | Offline cold-cache launch verified in a browser; a failed update never leaves the app unusable. | Browser offline test. | Unregister worker; redeploy previous `index.html`. | Q74 (device); Q45 |
| **DEF-04** | Hosted CI on `662362c` (run `47049796648`, job `144058549489`): `browser (webkit shard 3)` cancelled at "Install webkit for Playwright". 16 of 17 jobs succeeded. **ROOT-CAUSED 2026-12-18** from the job's own check-run annotation (reachable through `api.github.com` even though the log host is not): `The job has exceeded the maximum execution time of 9m0s`, `Install webkit for Playwright` → cancelled, `Run browser shard (webkit part 3)` → **skipped** — the shard never executed and no test failed; the job's `timeout-minutes: 9` was reached during install. **Still open:** `browser (firefox shard 4)` failed on `d564141` (run `47028583473`); its artifacts are expired (`total_count: 0`) and its log is served from `productionresultssa3.blob.core.windows.net`, outside this sandbox's allowlist, so the download ends in `EOF`. A new occurrence on `4abe51f` (run `50990062295`, webkit shard 4) failed in the same install step with the step's own named annotation (`apt stayed locked`); the job was re-run, the cause was traced to `apt_free` gating its wait on the attempt number, and `bba91d0` (concurrent, `copilot-swe-agent[bot]`) then landed the fix — every attempt runs the bounded wait and the step bound goes 7 → 8 minutes, with `tests/ci-install-retry.test.mjs` rewritten around the new rule. | A flaky gate weakens merge confidence. | Read logs or reproduce; do not rerun as the fix. | P1 | Mandatory | A (A10) / none | Root cause recorded, or gate recorded as blocked; a hosted run with all 17 jobs completing a test step. | Run inspection; local reproduction. | Test-infrastructure only. | Stability priority |
| **DEF-05** | Readiness counts are hand-maintained. `7af810b` `checks` failed (run `47038950723`) on a stale count; `662362c` corrected it and `checks` succeeded (run `47049796648`). | Red CI from documentation drift. | Derive counts from test sources and generate the row. | P2 | Mandatory | A (A9) / none | Totals generated by a script; a test compares them with the generated values. | `test_ci_gate_coverage`. | Revert script. | Stability priority |

### 15.2 Architecture, performance and security

| ID | Problem and evidence | Why | Approach | Pri | Class | Phase / depends | Deliverables and measurable acceptance | Verification | Risk and rollback | Answers |
|---|---|---|---|---|---|---|---|---|---|---|
| **ARCH-01** | Architecture model not chosen. Candidates: single file (current), modular source built to one HTML, modular source with a bundler emitting one HTML plus PWA assets, and TypeScript on selected modules. Payload is 97.0% embedded data (28,280,948 bytes; `evidence/benchmarks/results/payload_breakdown.json`). | Owner answer 39: agent researches and proposes after the audit. Answer 47: agent decides by offline performance and deployability. | Identical-workload benchmark in a real browser on startup, CPU, memory, offline, maintainability, sync readiness and packaging; median and p95; limitations stated. Production unchanged until decided. | P1 | Mandatory (decision) | B (B6) / A3, AR-01 | Decision record with all seven criteria measured on the same workloads; no candidate adopted without its numbers. | Benchmark harness in `evidence/`. | Measurement only. | Q39 (agent), Q47 (agent), Q79 |
| **TS-01** | TypeScript vs JavaScript ES Modules not decided. | Answer 46 lets the agent weigh benefit against migration cost. | Evaluate on selected modules with the same tests; record migration cost in hours and in test changes. | P2 | Mandatory (decision) | B (B6) / ARCH-01 | Recorded decision with cost; TypeScript adopted only where benefit and migration cost are shown. | Build and test measurement. | Keep JavaScript if unproven. | Q46 (agent) |
| **AR-01** | Tests import the inline `<script id="app-script">` as a data URL (`tests/static-app.test.js` line 12; `tests/critical-path-invariants.test.js` lines 9–10). | Coupling limits the architecture options. | Count entry points per candidate in ARCH-01; a module build must keep a testable entry. | P1 | Mandatory | B (B6) / ARCH-01 | Benchmark records entry-point changes per candidate. | Benchmark report. | Benchmark only. | Q39 (agent) |
| **AR-02** | 17 storage keys match `chuyen-anh.*.v1` (probe). Each has its own sanitiser; no registry. | Sync (F2) and export (D1) need stable schemas. | Schema registry listing key, version, validator, migration; a validator test per key. | P2 | Mandatory | D (D1) / none | Registry generated or checked against code; each key has a validator test. | Node tests. | Keep v1 readers. | Q51, Q53 |
| **AR-03** | Exam parsing, scoring and rendering share one script with UI state. | The Exam Engine (Q59) needs separate scoring, timer, question type and grading policy per profile. | Define engine boundaries before EX-04; keep scoring functions pure so existing scoring tests stay unchanged. | P2 | Mandatory | C (C4) / AR-01 | Engine boundary documented; scoring tests unchanged and passing. | Mutation matrix re-run. | Revert the refactor commit. | Q59, Q62 |
| **PERF-01** | Startup breakdown unknown. Cold-ready median 832 ms (committed baseline, n=10; superseded 2026-12-18 by a runner re-measure of 656 ms median, n=10) and 1121.5 ms (earlier PR run, different environment). Desktop JSON.parse ≈ 47 ms combined (vocabulary 27.9 ms; exam 19.0 ms). Remaining time unexplained. | Owner priority 4 (performance). | CDP performance trace on one environment: parse, data init, first render, search index. Decide only after the trace. | P1 | Mandatory | A (A3, open) / none | Per-phase median and p95 over ≥10 runs in one environment; largest phase identified. | Protocol in `docs/perf/`. | Measurement only. | Owner priority 4 |
| **PERF-02** | Low-end Android behaviour unmeasured. A device exists (Q74: yes) but model, OS and RAM are not supplied (DP-04). | Device acceptance needs real hardware data. | Record RAM, startup and size on that device once details are supplied. | P0 for device acceptance | Mandatory (device acceptance) | D (D2) / DP-04 | Device record with RAM and startup; blocked until details are supplied; other work not blocked. | On-device protocol. | Blocks only device-specific acceptance. | Q74 |
| **SEC-01** | 31 `innerHTML` assignments. Some interpolations carry data without escaping on the same line. Not traced to sources; XSS neither confirmed nor ruled out. | Stability and privacy of imported and exam text. | Classify each site by data source; escape or use DOM APIs; hostile-string tests for imported and user fields. | P1 | Mandatory | A (A11) / none | All 31 sites classified; no data-derived interpolation without escaping; hostile-string tests pass. | Node tests; manual review. | Revert per site. | Owner priority 1 |

### 15.3 Exam Engine and content

| ID | Problem and evidence | Why | Approach | Pri | Class | Phase / depends | Deliverables and measurable acceptance | Verification | Risk and rollback | Answers |
|---|---|---|---|---|---|---|---|---|---|---|
| **EX-04** | Exam profiles not implemented as data. | Owner answer 59: one engine for several exams; each profile keeps its own scoring, timer, question type and grading policy. | Declarative profiles: Grade-10 Chuyên Anh; IELTS Academic; IELTS General Training; TOEFL; VSTEP. Each profile defines sections, question types, timer, scoring and grading. | P0 | Mandatory | C (C4) / AR-03 | Five profiles validated by schema; the Grade-10 profile reproduces v1.0.0 scoring exactly (test). | Node tests; profile schema check. | Profile flag off returns to v1.0.0 behaviour. | Q59 |
| **EX-05** | IELTS not supported. | Owner answers 55 (Academic and General), 56 (four skills and simulation; Writing may be excluded with a stated reason). | Profiles for Listening, Reading, Writing, Speaking; simulation mode. Writing excluded only with a documented reason and an alternative. | P0 for gated release | Mandatory-gated | C (C8) / EX-04, EX-06, EX-07 | Each skill has a profile and a test; any excluded skill has a recorded reason and alternative. | Profile tests; sample review. | Gate by rights (EX-07); never ship unlicensed material. | Q55, Q56 |
| **EX-06** | TOEFL and VSTEP not supported. | Owner answer 55D: research TOEFL, VSTEP and similar exams. Scope is in v1.1.0 (gated). | Research official formats from primary sources; build profiles only where format is verified; record sources and dates. | P1 | Mandatory-gated | C (C7) / EX-04 | Each profile cites its official format source with access date. | Source audit. | Link-only where rights unclear. | Q55D, Q59 |
| **EX-07** | Rights status of external-exam material unresolved. | Answer 57B: metadata and external links are allowed when redistribution is not permitted. | Three tiers per source: redistributable; metadata and link only; user-supplied with confirmed rights. Default link-only. Owner confirms rights (DP-09a). | P0 | Mandatory-gated | C (C7) / DP-09a | Each external source has a tier and evidence; no material redistributed without a rights record. | Rights audit script. | Remove material on rights challenge. | Q57 |
| **EX-01** | ~~Mock modes not built.~~ **Engine built 2026-12-21; screen shipped 2026-12-22 (`11dfca3`); the consumer clause is satisfied.** | Owner answer 60D: three modes (random across papers; by skill and difficulty; real structure and ratios). | `src/app/exam/mock-composition.js` implements all three modes as a pure, seeded function. Duplicate prevention is global and counted; every item records `sourceQuestionId`/`sourceRecordId` plus the record's own `source`/`quality`/`answers`; the denominator is the profile's `scorable-items` counted with `exam-view.js`'s own `key.scorable !== false` rule, and any other profile denominator is refused. Difficulty is **derived and labelled** (`MOCK_DIFFICULTY_BASIS`, `publishedByExamAuthority: false`) because no record carries one, and returns `unknown` for ungradable items. Real-structure mode takes section order/counts from a named template paper and the section vocabulary + denominator from the profile (`EX-01`'s "profile's ratios" is reconciled in the C5 status entry: a ratio the profile invented would be an unverified claim about an exam system). | P0 | Mandatory | C (C5) / EX-04 | Each mode: duplicate prevention test; denominator test; provenance shown; mock label shown. **Delivered 2026-12-21** — `tests/mock-composition.test.mjs` **19/19**, the last composing all three modes from the **106 papers embedded in `index.html`**. | `node --test tests/mock-composition.test.mjs` (19 pass, 0 fail); module graph 66 modules / 724 names / 0 cycles; Node CI list **1330 / 1325 pass / 0 fail / 5 skipped**. **Satisfied 2026-12-22 (`11dfca3`)** — `src/app/exam/mock-screen.js` + `renderExamMock` render the label (`assembled-practice-material`, `officialPaper: false`) and the full provenance block (composition parameters, scoring denominator, difficulty basis with `publishedByExamAuthority: false`, every source record, every item's `sourceQuestionId`/`sourceRecordId`) on the `exam-mock` view, then append the existing practice region with the composed keys so the mock is practised and not merely previewed; `tests/exam-mock-screen.test.mjs` 11/11. | Hide mode behind flag. | Q60 |
| **EX-08** | Timer options not built beyond the model. | Answer 61: B, C, F, D, E, A (and adjustable). | Custom duration; timer off; per-section remaining time; pause and resume; automatic submission on expiry; authentic duration default. DEF-02 is the wiring. | P0 | Mandatory | C (C5) / DEF-02 | Each option has a test; the default is the authentic duration; auto-submit works with timer off too (answer 61). | Node and browser tests. | Option-level flags. | Q61 |
| **EX-09** | Scoring change rules not enforced. | Answer 62: B (change allowed when accuracy improves, with migration tests) and A (change only when an error is proven). | Gate: a scoring change needs a demonstrated error or measured accuracy gain, a regression suite, and a migration test. The current v1.0.0 policy is kept unless the gate passes. | P1 | Mandatory (rule) | C (C4) / EX-04 | Written gate in the repository; any scoring change PR lists the evidence; migration test present. | Review checklist; tests. | No change without evidence. | Q62 |
| **EX-02** | Explanation status not shown. | Answer 63C: pre-verified content combined with compiled explanations, each labelled with status. | Attach a status label to every explanation (verified source; compiled and reviewed; editorial). | P1 | Mandatory | C (C3) / C1 schema | Every explanation carries a status; a test checks the label. | Node tests. | Label-only change. | Q63 |
| **EX-03** | Archive coverage gap. Corpus has 106 papers from 2022 to 2026; none from 2020 or 2021 (`evidence/audit/audit_probe_results.json`). | Answer 58: 2020 onwards. | Source 2020–2021 only from verifiable material with provenance; otherwise record unavailable. Do not claim nationwide completeness (agent proposal in Q58; no owner answer). | P1 | Mandatory | C (C1) / DP-09a | Each year 2020 and 2021 is sourced or recorded as unavailable. | Provenance script. | Never fabricate. | Q58 |
| **CQ-01** | CEFR evidence weak in places. 8,928 senses: 2,238 disputed; 1,846 editorial estimates; 1,945 need independent validation (probe). | Answer 67: agent analyses and proposes; no default change before data. | Stratified review by CEFR level and evidence class; agreement rate; recommendation to owner. | P1 | Mandatory (analysis) | C (C2) / none | Report with sample sizes and agreement; no default change without it. | Script in `evidence/audit/`. | Keep current data. | Q67 |
| **CQ-02** | Vietnamese glosses include phonetic-style substitutes (example: `carbon → các-bon`). | Answer 64: delete an entry if it cannot be given a natural, real Vietnamese term; never invent or transliterate. | Confirmed scope (DP-32): audit every gloss; keep natural, real Vietnamese terms; delete a phonetic or invented gloss where no natural Vietnamese term corresponds, logging each deletion with its source. Do not apply option D (keep standardised terms and add explanations) unless the owner selects it. | P1 | Mandatory | C (C2) / none | Deletion log per entry; zero transliterated glosses left; every replacement sourced. | Audit script; review. | Log lets any deletion be reverted. | Q64 |
| **CQ-06** | English definitions: simple definition plus advanced usage note required. | Answer 65C. | Two fields per sense; advanced note only where evidence supports it. | P1 | Mandatory | C (C2) / DP-08 | Every sense has a simple definition; advanced notes sourced. | Data validation. | Keep existing field. | Q65 |
| **CQ-03** | Phrase bank: expand with idioms and phrasal verbs first. Standing rule: no new headwords. | Answer 66A. Interpretation: phrase entries may be added; vocabulary headwords may not (DP-31). | Add sourced phrase entries; headword count unchanged (confirmed scope, DP-31). | P2 | Mandatory | C (C2) / DP-31 | Headword count unchanged; every new phrase sourced; idioms and phrasal verbs prioritised. | `scripts/validate_phrases.py`. | Revert additions. | Q66 |
| **CQ-04** | Listening is a transcript fallback (TD-07). | Rights for audio not established. | Full listening only where audio rights allow; otherwise metadata and links. | P1 | Mandatory-gated | C (C3) / EX-07 | No audio without a rights record. | Rights audit. | Keep fallback. | Q57 |
| **CQ-05** | 22 HTML/OCR papers with low-confidence transcription (TD-09). | Quality of exam content. | Label source confidence per paper; do not reconstruct missing content. | P2 | Mandatory | C (C1) / none | Each paper labelled. | Existing exam audits. | Label only. | Owner priority 1 |
| **CQ-07** | Standing content rules: natural Vietnamese only; no invented headwords; logo reused. | Standing instructions; answer 70. | Enforce in the content validator; logo: reuse `branding/logo-lockup.png`. | P1 | Mandatory | C (C2) / none | Validator checks; no logo redesign task opened. | Validator. | — | Q70; standing rules |

### 15.4 UX, accessibility and redesign

| ID | Problem and evidence | Why | Approach | Pri | Class | Phase / depends | Deliverables and measurable acceptance | Verification | Risk and rollback | Answers |
|---|---|---|---|---|---|---|---|---|---|---|
| **UX-01** | Prototypes cover exam setup only. | Answer 69E: agent researches UX and presents 2–3 prototypes; answer 69 asks for representative flows. | Comparable prototypes for dashboard and navigation, vocabulary and phrase learning, exam setup, exam execution and review, and mobile navigation. Same content, tasks and viewports. | P0 for DP-17 | Mandatory | B (B1) / none | Structural measurements (scroll, interactions, keyboard presses, axe) for every flow and design; labelled structural. | Prototype harness. | Prototypes are not product code. | Q69, Q79 |
| **UX-02** | No usability study. | Only needed for usability claims. | Study protocol with participants; owner approves any recruitment. | P3 | Optional | B (B1) / UX-01 | Protocol and results, or none claimed. | — | — | Q69 |
| **UX-03** | Classic and Studio redesign not started. | Answer 68A: keep both, redesign comprehensively. | Full redesign of both modes against the baseline, not colour changes only. | P0 | Mandatory | B (B2) / DP-17, UX-01 | Both modes redesigned; flows measured against baseline; three WCAG layers recorded. | B4 layers. | Gate by redesign flag; keep current UI until accepted. | Q68 |
| **UI-01** | Logo: existing logo must be used. | Answer 70: "Logo đã có để vào ứng dụng." | Reuse `branding/logo-lockup.png`; no new logo design. | P2 | Mandatory | B (B2) / none | Logo appears in the app shell; no new logo asset added. | Visual check. | — | Q70 |
| **A11Y-01** | Accessibility: automated layer only. Axe gate: 27 states, 0 violations. Keyboard and screen-reader layers not run. | Answer 75: all three layers required. | Record manual keyboard and screen-reader results per core flow, with tester, device and version. | P0 | Mandatory | B (B4) / B2 | Three layer records per core flow. | Manual records. | Automated pass is not conformance. | Q75 |

### 15.5 Platforms, distribution and updates

| ID | Problem and evidence | Why | Approach | Pri | Class | Phase / depends | Deliverables and measurable acceptance | Verification | Risk and rollback | Answers |
|---|---|---|---|---|---|---|---|---|---|---|
| **PL-01** | Android product not chosen. | Answer 45D: agent chooses lowest RAM and highest stability. | Compare TWA, a WebView wrapper, a native shell and PWA-only, on the device once supplied. | P0 for Android | Mandatory | D (D2) / B3, PERF-02 | Measured comparison; choice recorded with numbers. | On-device protocol. | Keep PWA if wrapper not better. | Q45 |
| **PL-02** | Windows framework and OS floor not chosen. | Answers 40D and 42D: agent proposes after comparison and checks compatibility. | Prototype each viable option; install-test; compatibility stated only for versions tested. | P1 | Mandatory | D (D0, D3) / DP-03 | Per-format build and install record. | Install tests on a Windows host (not available in this sandbox). | Keep Web only if desktop fails. | Q40, Q42 |
| **PL-03** | Native packages across platforms: feasibility of macOS, iOS and Linux unverified. | Answer 41: "native đa platform nếu được" (native across platforms where feasible). | Research build and distribution constraints from official documentation; non-distributable prototypes allowed; enrolment, spend and public distribution need owner approval (DP-14a). | P2 | Mandatory (research); Optional (distribution) | D (D0, D5) / DP-14a | Feasibility notes with dated sources; no support claim without a build. | Research record. | No spend. | Q41 |
| **PL-04** | Update model: notify; user downloads; install after permission. | Answer 44B with the owner's addition: the user may install after giving permission. | Checksum verified before install; failed install keeps previous version; no silent install. | P0 | Mandatory | D (D4) / D2, D3 | Tests show no install without permission; checksum failure blocks install; recovery tested. | Update tests. | Previous version retained. | Q44 |
| **PL-05** | Stored data across platforms: web and desktop use separate storage origins. | Answer 77: migration is not a merge precondition, but backup, validation, confirmation and rollback are kept. | Export and import with validation (DEF-01 fix); first-run note; no silent loss. | P0 | Mandatory | D (D1) / DEF-01 | Export-import round trip on each platform; user sees the migration option. | Round-trip tests. | Rollback is kept. | Q77 |
| **PL-06** | `.msi` evaluation for Windows. | Standing correction F: `.exe` objective with `.msi` evaluated. The owner did not explicitly answer the `.msi` sub-question of Q41. | Evaluate `.msi` (WiX; Windows host needed) against NSIS `.exe` on install, uninstall and update behaviour; record the decision. | P1 | Mandatory (evaluation) | D (D3) / PL-02 | Recorded decision; `.msi` included only if the evaluation supports it. | Install tests. | Ship `.exe` only if not supported. | Standing F; Q41 |

### 15.6 Accounts, sync and privacy

| ID | Problem and evidence | Why | Approach | Pri | Class | Phase / depends | Deliverables and measurable acceptance | Verification | Risk and rollback | Answers |
|---|---|---|---|---|---|---|---|---|---|---|
| **ACC-01** | Accounts must be optional. | Answer 48A: learning works without an account; sign-in only for sync. | Account is created only for sync; core learning complete when signed out. | P0 | Mandatory-gated | F (F1) / F0 | Tests: every core flow works signed out. | Browser tests. | Disable sync if accounts fail. | Q48 |
| **ACC-02** | Sign-in methods not chosen. | Answer 49E: agent researches and proposes. | Compare email and password, Google, passkey and their costs and failure modes; propose; owner approves before build. | P1 | Mandatory-gated | F (F0) / none | Research record with dated sources; proposal approved before F1. | Research record. | No spend. | Q49 (agent) |
| **SY-01** | Conflict rules: last-write-wins must not be universal. | Answer 52D: agent researches reliable mechanism; owner note rejects overwrite by latest timestamp; option C (keep both, user resolves) is the fallback for meaningful conflicts. | Per-class rules (DP-23); idempotent client-generated event IDs; two-device offline tests before F2. | P0 | Mandatory-gated | F (F0, F2) / AR-02 | Tests for duplicates, offline edits, concurrent updates, recovery per class; no universal timestamp overwrite. | Test harness. | Local-only if prototype fails. | Q52 |
| **SY-02** | Supabase and Vercel reuse and rollback. | Answer 50A with clear rollback. | Audit row-level security, anon exposure, secrets in client, deletion paths; written rollback plan before any new write path. | P0 | Mandatory-gated | F (F5) / none | Audit document; RLS tests with two accounts; no anonymous write; rollback steps tested on a copy. | Audit and tests. | Disable sync endpoints. | Q50 |
| **SY-05** | Sync scope: all meaningful user data. | Answer 51E. | Map every data category: vocabulary progress, phrase progress, exam history, favourites and flags, settings. Each category has a sync toggle and a rule from SY-01. | P0 | Mandatory-gated | F (F2, F4) / AR-02 | Each category listed with rule, toggle and test. | Category test. | Per-category rollback. | Q51 |
| **SY-03** | Account controls. | Answer 53E: export, delete account and cloud data, sign out of all devices, sync status and history. | Implement and test each control end to end. | P0 | Mandatory-gated | F (F3) / SY-01 | Each control tested with two accounts. | Tests. | Disable control on failure. | Q53 |
| **SY-06** | Sync status and history visibility. | Answer 53D. | Status and history screen fed from sync log; no data beyond what the category shows. | P1 | Mandatory-gated | F (F3) / SY-01 | Status and history shown; verified on test accounts. | Browser test. | Hide screen. | Q53 |
| **SY-04** | Privacy and consent. | Answer 54 (agreed principles). | No real name or birth date unless needed; disclosed purpose and consent before any answer or lookup term leaves the device; diagnostics opt-in and off by default; strict access control. | P0 | Mandatory-gated | F (F4) / none | Consent and default-off tests; data-minimisation review. | Tests and review. | Consent gate can be rolled back to local-only. | Q54 |
| **SY-07** | Diagnostics and telemetry. | Standing: keep corrected privacy text; no scheduled purge; opt-in default off. | Keep current telemetry; add opt-in toggle default off; document purge during ingest only. | P1 | Mandatory-gated | F (F4) / SY-04 | Default-off test; text matches behaviour. | Telemetry tests. | Revert to current text. | Q54; standing |

### 15.7 Personalisation and gamification

| ID | Problem and evidence | Why | Approach | Pri | Class | Phase / depends | Deliverables and measurable acceptance | Verification | Risk and rollback | Answers |
|---|---|---|---|---|---|---|---|---|---|---|
| **GM-01** | ~~Independent toggles for each component.~~ **All except `leagues` shipped 2026-12-21; leagues recorded not built.** | Answer 72: toggle per component. | One toggle per component (XP, levels, badges, streaks, leagues, animations); no global-only switch. `panelLevels` and `panelStreaks` were added on 2026-12-21: the level was printed inside the XP panel (so hiding XP took the level with it) and the streak metric had no switch at all. Both default `true` under the rule beside `DEFAULT_PREFS` — unchanged for anything already shipped, off only for anything new — because both gate figures that already ship visible. **`leagues` is NOT BUILT:** a league compares learners against each other and v1.1.0 is offline-first with optional accounts (DP-29, DP-05), so shipping one would mean inventing opponents. | P1 | Optional (DP-19) | E (E1) / B2 | Each toggle tested alone. **Delivered 2026-12-21 for XP, levels, badges, streaks, animations, signals, activity, weak-spotlight and speech** — `tests/study-signals.test.mjs` extracts `COMPONENT_PREF_KEYS` and requires an exact match, every key to have a default, `PREF_TYPES` to equal `DEFAULT_PREFS`, every key to have exactly one `switchRow` row, and the dashboard to gate each key. | `node --test tests/study-signals.test.mjs tests/settings-view.test.mjs tests/dashboard-view.test.mjs` (36 + 50 + 19 pass, 0 fail); Node CI list **1330 / 1325 pass / 0 fail / 5 skipped**. **Not satisfied:** the `leagues` toggle. | Default off for new components. | Q72 |
| **GM-02** | ~~Rewards must reflect genuine recall.~~ **PARTIAL 2026-12-24 (owner answer: recall-only, one award per word). Reopened: the T-05 fix (award markers persist across reload and import) passes unit tests but has no browser preview→stable→preview round-trip evidence yet. Earlier hosted CI `51540503186` on `4ee49a6` covers the pre-T-05 model only.** | Answer 71F; owner decision 2026-12-18. | XP is **one award per word**, earned on the word's first correct, unassisted, first-pass recall of a word that is due for review (`earnsRecallXp`, `src/app/domain/scheduler.js`). Hints, revealed answers, self-assessed answers, practice retries, consolidation turns, match boards, wrong answers and new words earn nothing. The award is a count (`xpAwards`) on the word's own record: it survives reloads, backups (`carryRecallAwards` keeps the higher count on import, so an import cannot lower XP), family folding (counts add) and later wrong answers. No per-answer term and no session bonus remain (`XP_RULES` = `recallAward` 10, `levelStep` 500). Migration: records written before this change carry no award and earn none retroactively, because their old counts cannot show the recall conditions; their next qualifying recall earns one award. Evidence: build-bound artifacts re-measured in hosted CI (`878c678`) and `evidence_manifest.py --check` passes; the browser suites (`tests/browser-learning.cjs` among them) passed in hosted CI on `4ee49a6`. Tests: `tests/recall-xp.test.mjs` (14), `tests/static-app.test.js`, `tests/dashboard-view.test.mjs`, `tests/insights-view.test.mjs`. | — | — |
| **GM-04** | ~~Purposeful animation, not clutter.~~ **Budget recorded 2026-12-21; "one motion per event" PARTIAL with two recorded exceptions.** | Answer 71: animation should be attractive, not crowded. | Limit animation to one purposeful motion per event; reduced-motion respected; each animation toggleable (GM-01). `docs/v1.1.0/evidence/motion-budget.json` now records the built page's full inventory — **9 `@keyframes`, 17 animated rules**, each paired with its selector and surface (session card, answer feedback, handoff, session timer, match exercise, session summary, toast, view entry, navigation, plus the Modern interface's six overrides) — and `tests/motion-budget.test.mjs` re-derives it from `index.html` and requires an exact match on keyframes, per-keyframe rule counts and selector pairs, with four controls that feed broken CSS through the same function so the check can fail. Reduced motion is pinned twice: the global `* { animation-duration: 0s !important }` neutralisation, which reaches everything including the Modern `shake` the Modern block does not list, and the Modern interface's stronger `animation: none !important` (a zero-duration animation with `both` fill still applies its final frame). ~~Not claimed: two events carry two motions each.~~ **Resolved 2026-12-23.** The second motion was removed from each pair rather than the rule being relaxed: `.feedback` lost `card-in` (and the Modern interface's `studio-pop` override that grouped it with `.reveal`), so a wrong answer's one motion is `.option.wrong shake`; `.summary-mark` lost `pop`, so a newly earned badge keeps the only pop on the summary. The JSON's `exceptions` array is `[]` and a `resolutions` array records what changed, when, and why. `tests/motion-budget.test.mjs` gained a ninth case that fails if either element animates again or if an unresolved exception returns, so "one purposeful motion per event" is **claimed**. | P2 | Optional (DP-19) | E (E2) / GM-01 | Motion budget per screen recorded; reduced-motion test. **Delivered 2026-12-21** — budget JSON + `tests/motion-budget.test.mjs` (8, including four negative controls); the reduced-motion test also exists in `tests/a11y-wcag22-gate.cjs`, which runs every core state with `reducedMotion: 'reduce'`. | `node --test tests/motion-budget.test.mjs` (9 pass, 0 fail). One motion per event: **satisfied** — both pairs resolved, see above. | Disable animation. | Q71 |
| **PERS-01** | Personalisation signals: forgotten words, recurring mistakes, false mastery. | Answer 73E: all three, with user control and evidence that the new scheduler is better. | Signals shown to the learner, who can accept, change or hide them. | P1 | Optional (DP-19) | E (E3) / E0 | Each signal has an on/off control and an explanation. | Tests; user-control test. | Hide signals. | Q73 |
| **GM-03** | Scheduler replacement needs evidence. | Answer 73E: only with evidence that the new scheduler is better. | Offline simulation on existing review data (E0); no replacement without a labelled study (DP-24). | P2 | Post-release (replacement); Mandatory (evidence) | E (E0, E4) / none | Simulation report; scheduler unchanged unless evidence. | Simulation. | Keep current scheduler. | Q73 |

### 15.8 Documentation and process

| ID | Problem and evidence | Why | Approach | Pri | Class | Phase / depends | Deliverables and measurable acceptance | Verification | Risk and rollback | Answers |
|---|---|---|---|---|---|---|---|---|---|---|
| **DOC-01** | Documentation structure. | Answer 78: nine-document structure approved. | Keep the nine documents plus evidence. | P1 | Mandatory | — | Checker passes. | `check_planning_package.py`. | — | Q78 |
| **DOC-02** | Owner decisions not recorded in one place. | Standing: decisions separate from delegated research. | DECISIONS_PENDING lists every answer with status. | P1 | Mandatory | — | Every answer 39–79 has a decision row. | Checker. | — | Q39–Q79 |

### 15.9 Phase exit additions (revision 4)

- Phase A exit: DEF-01 closed or accepted; DEF-04 root cause or documented block; SEC-01 audit complete; PERF-01 trace recorded.
- Phase B exit: UX-01 covers every flow before DP-17 is presented as a complete choice; ARCH-01 and TS-01 decisions recorded.
- Phase C exit: DEF-02 and EX-08 closed before any Exam Engine release claim; EX-09 gate in place for any scoring change; EX-05 gated by EX-07 rights tiers.
- Phase D exit: PL-04 update tests pass; PL-06 `.msi` decision recorded; PL-01 measured on the device once DP-04 is supplied.
- Phase F exit: SY-01 tests pass for every data category (SY-05); SY-02 audit and rollback tested; ACC-01 proves core flows work signed out.
- Release classification in §7 is unchanged for Phases A–D. **DP-19 is now the owner's decision** (A–D release-blocking, E release-optional but fully implemented, F mandatory-gated); it does not reduce the scope of sync or external exams.

### 15.10 What changed in this register on the `v1.1.0-beta1` branch (2026-12-15)

- **DEF-02 — closed on this branch.** The exam practice screen runs a real clock. `createExamAttempt`
  no longer sits unused: `src/app/exam/exam-clock.js` is the single clock model, the practice view is
  wired to it, and the duplicate `examClockState` that lived in `exam/attempts.js` was removed (the
  build shares one scope, so one name may be declared once). Evidence: `tests/exam-clock.test.mjs`
  (14 tests) and `tests/browser-exam-clock.cjs` (21 real-browser checks, registered in
  `tests/run-browser-suites.sh`).
- **EX-08 — closed on this branch, with one deliberate limit.** Every option answer 61 asked for is
  built and tested: countdown, count-up, hidden, adjustable duration, pause/resume, per-section
  remaining time, automatic submission on expiry (including with the timer hidden). The
  "authentic duration default" is **derived from the paper** rather than an official figure, because no
  verified per-paper duration exists in the archive; the UI says so. **DP-37** records that and the
  other three decisions the wiring forced.
- **Phase C exit is still not claimed.** These two rows are Phase C items (`C5`), and the exit also
  requires the EX-09 scoring gate and the EX-05/EX-07 rights tiers. Nothing here claims a Phase C exit.
- **What this branch still owes the register:** `DEF-04` (the hosted `checks` job fails at the
  evidence-manifest freshness step with 21 findings and 0 unbound — measured against an older build);
  `PERF-01` needs re-measurement on this build. *Corrected 2026-12-18:* the third item named a file
  that does not exist — `tests/browser-pwa-update.cjs` has never existed in this repository
  (`git log --all` finds no such path). The service-worker update scenario it describes is
  `tests/browser-pwa.cjs` (in-session worker discovery, the update prompt, decline leaving the worker
  waiting), which is registered in both suite lists of `tests/run-browser-suites.sh` and therefore runs
  in the hosted browser matrix. See §15.12.

### 15.11 What changed in this register on the `v1.1.0-beta1` branch (2026-12-16)

- **PERF-01 — advanced, not closed.** The shipped single file dropped from **15,416,621 to 13,716,266
  bytes (−11.0 %)** by interning the repeated answer-key prose inside `#exam-data`
  (10,849,195 → 9,146,634 bytes, −15.7 %, over a 3,634-entry string table). The change is provably
  lossless against the build it replaces — same 106 records, same 6,708 answer-key entries, same
  `contentSha256` list, so no `paperKey`, history entry or recorded score moves — and a damaged
  envelope is refused rather than guessed. **DP-38** records the scope decisions, including what was
  deliberately left uncompressed and why two decoders exist.
  The bound artifacts were re-run on this build and `docs/evidence/MANIFEST.json` re-bound from those
  runs — **0 findings, 0 unbound** — including the 30-minute exam soak (2,045 cycles, 0 action failures,
  heap slope −0.01 MB/min) and the mutation matrix (34/34 killed at the time of that soak; 41/41 on the current head). Measured on the alternating A/B, not
  across sessions: page boot **−9.3 %** (184.99 → 167.78 ms median, non-overlapping intervals), exam-open
  loader path **−0.42 %** (within noise, so the new decode step costs nothing resolvable), node module
  parse **0 %**. `PERF-01` is still **not** closed: every one of those numbers is desktop Chromium in a
  2-core sandbox, and the roadmap's PERF-01 acceptance needs a real low-end Android run, which has not
  happened on any build.
- **Register hygiene, from the same round.** `tests/exam-archive-interning.test.mjs` (9 tests) joined the
  Node suite list in both workflows, and `audit/v100/FINAL_READINESS_CHECKLIST.md` plus the changelog
  figures were regenerated by `scripts/readiness_counts.py --write` rather than typed.
- **DEF-04 — closed on this branch by the re-bound manifest.** The `checks` job's blocking freshness step
  reported 22 findings across 12 artifacts at `8f77eeb`; after every generator was re-run against the
  current build, `scripts/evidence_manifest.py --check` reports **0 findings, 0 unbound** and the bindings
  in `docs/evidence/MANIFEST.json` were rewritten from those runs (12 entries). The hosted confirmation is
  the run of the commit that carries this text.
- **What this branch still owes the register:** `DEF-04` is green for the `checks` job (manifest at 0
  findings on `5c04681`) but **not** for the browser matrix: `browser (firefox shard 5)` failed that run
  in `tests/browser-exam-clock.cjs`'s axe phase with `color-contrast (4)` on three timed-view selectors,
  while chromium and webkit passed the same suite on the same ref, and the identical annotation
  reproduced on the following docs-only run — stable per engine, not a flake. **Now closed, and the cause
  was the harness:** the phase audited the view during its `opacity: 0 → 1` entrance animation
  (`app.css:1373`), and pausing those animations at their midpoint reproduces the same four nodes with the
  same ratios (3.89 / 3.91 / 3.89 / 3.89) in chromium. The audit waits for the fade to settle and asserts
  it did; no axe rule was demoted, no selector excluded, no colour changed. See `AGENTS_LOG.md` item 18.
  Phase A and Phase C exits are not claimed (PERF-01 in particular has no device run);
  `DEPLOY_HOLD` still names `v1.0.0`. The `browser-pwa-update.cjs` sentence that used to sit here named a
  file that does not exist; corrected in §15.12.

### 15.12 What changed in this register on the `v1.1.0-beta1` branch (2026-12-18)

- **The review ledger is closed.** `docs/v1.1.0/REVIEW_FINDINGS_LEDGER.md` re-fetched all 76 PR #120
  review threads (every inline comment, reply and review body) and deduplicated them to **42 finding
  rows**. Every row is now `FIXED-VERIFIED` (40), `ACCEPTED LIMIT` (1 — `T38`, a speaker inside a
  match-board button would be a nested interactive control) or `folded` (1 — `T45b`, superseded).
  **Zero rows are `OPEN`.** Each fixed row records the test that fails without the fix, and the claims
  that had been made in replies were checked against the tree rather than taken on trust.
- **A1 / CI reliability — the apt-lock investigation is closed by evidence, not by reruns.** The three
  install steps that ran `sudo fuser` (which is not installed in the Ubuntu image, so the probe always
  "succeeded" by never finding the lock) now use `fuser` itself with 18 probes × 5 s, the browser install
  wait is 7 minutes and the remeasure install 13, both inside their job timeouts, and
  `tests/test_ci_workflow_integrity.py` (58 tests) pins the privileged probe, the install-inside-job
  bound and the job timeout. `remeasure-evidence.yml` also gained `actions: write`, a `rebind` step that
  reports `pushed=true`, and a `workflow_dispatch` of `ci.yml` on the commit it just pushed — so a green
  re-measure now starts the checks on its own new head instead of leaving the next run to be triggered by
  hand. That path is no longer theoretical: run `50255247593` ("Static checks" on `0e135e9`, dispatched
  by the re-measure of `cfefdc8`) completed **successfully**.
- **Correctness findings closed with regression tests.** `T72` — exam section deadlines are counted
  cumulatively and the view passes `scorableIds` through (`tests/exam-clock.test.mjs`, 21 tests).
  `T73`/`T36` — term highlighting now splits the query and caches its patterns so reordered terms still
  match, and fuzzy rows are labelled rather than marked (`tests/search-view.test.mjs`, 19 tests).
  `T46` — `validate_release_channels.gh_json()` shares the `raw_decode` loop with the release gate, so a
  paginated release list is read instead of raising "Extra data" (`tests/test_validate_release_channels.py`,
  22 tests). `T50` — the pull-request step derives the root identity from the deployed build's own
  `LATEST_STABLE_VERSION`, fetched at the deployed SHA, not from the checkout and not from release state,
  and fails closed when a prerelease's declared stable is unpublished (`tests/test_pages_smoke.py`,
  `tests/test_app_release_gate.py`). `T12`, `T35`, `T23` — the hostile-progress loop passes its own payload,
  the browser suite registers its server closer before the navigation that can fail (with an order test),
  and PRIVACY's Vietnamese no longer claims a voice *name* is stored.
- **SEC-01 register regenerated** from the current sources: 33 classified sites, `tests/sec01-static-interpolations.test.mjs` 5/5.
- **Readiness counts are measured, not typed.** `scripts/readiness_counts.py --write` re-ran the whole
  universe against this head and both generated blocks are green: Python **502 declared / 502 pass**,
  Node **1323 declared / 1318 pass / 5 skipped / 0 fail**, archive **5/5**, and the hand-ticked
  "Dual release/deploy gates" row re-measured at **137**.
- **What this branch still owes the register:** the evidence manifest must be re-bound against this head
  (the re-measure was in flight when this section was written); `PERF-01` has no low-end Android run and
  stays **BLOCKED** — `adb` is not installed in this sandbox, so no device claim is made; the manual
  keyboard and screen-reader layers of B4 are **not run**, so no WCAG 2.2 AA conformance is claimed
  (the axe gate is one of three layers); **Phase A and Phase C exits are still not claimed**;
  `DEPLOY_HOLD` still names `v1.0.0`.

### 15.13 What changed in this register on the `v1.1.0-beta1` branch (2026-12-22)

- **C5 is end-to-end, not just composed.** `composeMockPaper` now reaches a learner-facing screen:
  route `exam-mock` → `src/app/exam/mock-screen.js` → `ExamPractice`, with provenance and the mock
  label rendered in view, `tests/exam-mock-screen.test.mjs` at 11 tests covering composition,
  provenance, navigation, keyboard, mobile, persistence, reload and failure. Two defects were found
  and fixed on the way rather than papered over: `dashboard-view.js` was the one screen still
  interpolating a raw attribute, and it was added to the SEC-01 register instead of being left as an
  exception; the C5 record's `items[]` were metadata-only, so `itemFrom` now maps `sourceQuestionId`
  through `resolveMockItems` and `null`s it rather than carrying an `answer` the learner-facing
  session never read.
- **C6's two filters are built, not just derived.** `scripts/exams/build_content_index.mjs` derives
  the `skill` and `questionType` axes from the same archive the app loads and writes
  `data/exam-content-index.json` (106 records, 7 skills, 4 question types) with a `--check` that
  byte-compares and refuses a stale `contentSha256`. `embed_archive.py` merges it into the catalogue
  and rejects a missing `contentSha256` outright rather than falling back to a guess.
  `renderExams` gained the two labelled dropdowns, and the filter is now exercised through the real
  screen (`tests/exam-filters.test.mjs`, 10 tests) instead of the domain function alone. A missing
  index record still means `unknown` and matches only an explicit `unknown` filter — the shape is
  fixed, so a future unindexed paper can never masquerade as a measured one. `ci.yml` runs
  `build_content_index.mjs --check` beside the other archive gates.
- **PERF-01's unattributed quarter is now named.** `perf_trace_startup.mjs` keeps a per-event-type
  distribution of the self time outside its category list and reports it as `otherBreakdown`. The
  275.8 ms that used to sit in one unlabelled bin is `RunMicrotasks` 208.0 ms, `v8.evaluateModule`
  36.6 ms and the GC workers — against `ParseHTML` 184.5 and `RunTask` 147.5. That removes the
  remainder **without** producing a dominant phase (26 % / 23 % / 19 % of busy), so the register
  still claims none, still records no device reading (DP-04), and the measurement is a better
  decomposition of an unchanged workload rather than an improvement. The startup trace also gained
  its protocol section in `docs/perf/README.md`, which the roadmap's "Protocol in `docs/perf/`"
  asked for and which had documented every other instrument except this one.
- **An external commit was merged, not rebased.** `dd9ad7b` ("Extend bounded WebKit apt retry wait")
  advanced the branch while two commits were local; merging it kept both histories and preserved the
  `build_content_index` gate and the extended `INSTALL_RETRY_WAIT_PROBES` bound in the same
  `ci.yml`. **No rebase and no force-push.**
- **What this branch still owes the register:** the evidence manifest must be re-bound after any
  generator or artifact change — the blocking CI step caught exactly that on `24fc12f` and it was
  re-written before the next push; `PERF-01` stays **PARTIAL** with no low-end Android run; the
  manual keyboard and screen-reader layers of B4 are still **not run**, so no WCAG 2.2 AA conformance
  is claimed; **Phase A and Phase C exits are still not claimed**; `DEPLOY_HOLD` still names
  `v1.0.0`.
