# Chuyên Anh — v1.1.0 Implementation Roadmap

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Branch:** `arena/f399620a-chuyen-anh` (current session branch; PR #102 open, unmerged)
**Baseline commit:** `main` = `origin/main` = `2035df820004fa3532a3c1092c790b99435be903` (`Merge pull request #101 from coderunknow/release/v100-docs-corrections`)
**Current stable release:** `v1.0.0` — tag `ed5057472f0f9a92e087db61617ba5f359f1ca08` → commit `d9731a2`, published as stable GitHub Release #463461055 (2026-11-30), deployed to GitHub Pages (deployment `8185529764`), live at `https://coderunknow.github.io/Chuyen-Anh/`
**Working tree:** clean; only `docs/v1.1.0/` modified relative to `main`

**Document origin:** Phase 1 planning package, delivered on PR #102. Its planning-only status and baseline tables below are historical snapshots; implementation is now proceeding on stacked PR #108 (`arena/d87cffde-chuyen-anh`). The roadmap itself authorizes no release, tag, or production deployment.

---

## 1. Purpose and how to read this package

This package is the Phase 1 (audit + roadmap) deliverable for Chuyên Anh v1.1.0. It is implementation-ready: another engineering team should be able to execute the approved roadmap without re-discovering the product.

The package lives in `docs/v1.1.0/` and cross-links rather than duplicating content:

| Document | Purpose |
|---|---|
| `ROADMAP_V1.1.0.md` (this file) | Overall roadmap, priorities, phases, milestones, acceptance criteria, release strategy |
| `PRODUCT_SPEC_V1.1.0.md` | User-facing product specification, audiences, user journeys, functional requirements |
| `ARCHITECTURE_PROPOSAL_V1.1.0.md` | Current vs. recommended architecture, platform strategy, module boundaries, data flow, offline model, PWA, cloud-sync, migration |
| `TECHNICAL_DEBT_AUDIT.md` | Prioritized verified technical debt, defects, obsolete code, remediation |
| `PERFORMANCE_AUDIT.md` | Measured baseline, bottlenecks, memory, loading, profiling methodology, targets, regression strategy |
| `UX_ACCESSIBILITY_AUDIT.md` | UX findings, Classic/Studio redesign, responsive behavior, animation principles, WCAG 2.2 AA gap analysis |
| `CONTENT_QUALITY_PLAN.md` | Exam provenance/coverage, assessment reliability, listening, explanations, vocabulary, translation, CEFR, phrase bank, copyright, validation workflow |
| `RISK_REGISTER.md` | Material risks, severity, likelihood, impact, mitigation, owner, rollback/contingency |
| `DECISIONS_PENDING.md` | Decisions requiring user approval, with recommendation, evidence, and decision point |

**Evidence convention:** Every significant claim cites a repository path, commit, test result, GitHub record, or external source with an access date. Unverified findings are explicitly marked `(unverified)`.

---

## 2. Readiness levels (planning vs. implementation vs. release)

The roadmap package establishes **planning readiness**; implementation and release readiness are tracked separately and may progress via later PRs. The readiness levels below distinguish those states:

| Readiness level | Meaning | What this PR provides |
|---|---|---|
| **Planning readiness** | Documentation is complete, consistent, evidence-backed, and implementation-ready. | ✅ Provided by this PR (#102). |
| **Implementation readiness** | Production changes for a phase have passed their phase gate (tests green, behavior verified). | In progress on PR #108; Phase A/B items and hosted cross-browser checks remain open. |
| **Release readiness** | The complete v1.1.0 product satisfies all release-critical acceptance criteria across all phases. | Not yet; requires Phases A–E implementation and verification. |

**Consequence:** This documentation PR does **not** require APK/AAB builds, `.exe` builds, WCAG 2.2 AA sign-off, completed content audits, or any production implementation to be merge-ready as a *planning* artifact. Those are implementation/release gates for later phases.

---

## 3. Baseline — verified repository state

The following figures were independently re-verified against the actual checkout (not inherited from older summaries):

| Item | Verified value | Source / method |
|---|---|---|
| Branch / HEAD | `arena/f399620a-chuyen-anh` == `main` == `origin/main` = `2035df8` | `git rev-parse`, `git status -sb` (clean) |
| Working tree | clean | `git status` |
| `index.html` | 28,279,108 bytes (~28.3 MB) | `wc -c index.html` |
| `APP_VERSION` | `'v1.0.0'` | `grep` in `index.html` |
| `DEPLOY_HOLD` | `v1.0.0` | `cat DEPLOY_HOLD` |
| Vocabulary entries | 8,852 (8,112 headwords + 740 merged word-family rows) | `data/vocabulary.json` aggregation |
| Vocabulary senses | 8,928 total; evidence: `source_supported` 3,174 · `cross_validated` 1,670 · `disputed` 2,238 · `editorial_estimate` 1,846 | `data/vocabulary.json` aggregation (recomputed) |
| Multi-sense rows | 75 | `data/vocabulary.json` aggregation |
| Phrase entries | 1,094 | `data/phrases.json` |
| Exam records | 106 | `data/exam-answer-keys.json` |
| Exam questions | 6,708 total; 5,155 scored; 1,553 exempt | `data/exam-answer-keys.json` aggregation |
| Confidence distribution | HIGH 0 · MEDIUM 4,281 · LOW 1,031 · VERY_LOW 1,396 | `data/exam-answer-keys.json` aggregation |
| Listening items | 868 | `data/exam-answer-keys.json` aggregation |
| Writing/open-ended items | 157 `essay` + 1 `text` typed as text by the protected parser = 158 exempt | `data/exam-answer-keys.json` aggregation |
| Curated answer-key entries | 2,146 (1,407 curated_verified scorable + 739 formal exemptions) | `data/exam-curated-keys.json` summary |
| Official answer keys cross-checked | 0 (`official_verified = 0`) | `docs/exam-provenance-audit.md` |
| Anomalous sentences (unique questions) | 937 questions in 92 papers | `docs/exam-anomaly-classification.json` `totals.questionsWithAnomalies` |
| Anomaly-category occurrences (summed) | 1,133 (truncated_prompt 520 + instruction_only 198 + shared_prompt 400 + option_overflow 15 + incomplete_option 0) | `docs/exam-anomaly-classification.json` `totals` |
| Python tests | 360 run, OK (9 skipped) | `python -m unittest discover -s tests -p 'test_*.py'` |
| Node static-app tests | 151 run, 151 pass, 0 fail | `node --test tests/static-app.test.js` |
| v1.0.0 tag | `ed505747` → `d9731a2`, annotated | `git rev-parse v1.0.0` |
| v1.0.0 GitHub Release | #463461055, stable, published, not draft, not prerelease | `gh release view v1.0.0` |
| v1.0.0 Pages deployment | `8185529764`, success | CHANGELOG.md § "v1.0.0 stable" |
| PR #90 | OPEN, head `b609997` (branch `arena/fc6ec3be-chuyen-anh`), base `main`, `mergeStateStatus: DIRTY` | `gh pr view 90` |

### Content-statistic inconsistencies resolved

- **`editorial_estimate` = 1,846**, not 1,945. The 1,945 figure appeared in an older audit snapshot; direct aggregation of current `data/vocabulary.json` yields 1,846 `editorial_estimate` senses, and the four evidence classes sum exactly to 8,928 senses (3,174 + 1,670 + 2,238 + 1,846 = 8,928). The roadmap uses 1,846 as authoritative.
- **937 unique questions with anomalies vs. 1,133 summed anomaly-category occurrences.** A single question can carry more than one anomaly type (e.g. `truncated_prompt` + `shared_prompt`), so 1,133 is the total category assignments and 937 is the count of distinct affected questions. Both figures are correct; they measure different things. See `CONTENT_QUALITY_PLAN.md`.

### What is true about v1.0.0 vs. what the older handoff claimed

The `HANDOFF_NEXT_AGENT.md` (prepared 2026-11-08) described `main` at `f12b4bc5` shipping `APP_VERSION = 'v1.0.0-rc10'`. That is **stale**. The current `main` (`2035df8`) already ships `APP_VERSION = 'v1.0.0'`, `DEPLOY_HOLD = v1.0.0`, and `v1.0.0` is published and deployed. The handoff document should be treated as historical context only; this roadmap is grounded in the current checkout.

---

## 4. PR #90 investigation (Section 12 of the mandate)

PR #90 ("Fail-closed stable release SHA guard") is **open**, head `arena/fc6ec3be-chuyen-anh` (`b609997`), base `main`, `mergeStateStatus: DIRTY`.

- Its **intent** (a fail-closed SHA guard for the stable release path) is already implemented more rigorously by merged **PR #91** (`d9731a2`), an ancestor of current `main`.
- PR #90's **diff is not redundant**: it removes `deployed_commit()`, `deployed_application()`, `release_application_sha()`, and `stable_tag_matches_deployment()` from `scripts/app_release_gate.py`; it hardcodes `version == 'v1.0.0'`; it uses a weaker SHA regex; and it deletes `audit/v100/stable-rebuild/CUTOVER_EVIDENCE.md`, `audit/v100/stable-rebuild/evidence/cutover-2026-11-30/CUTOVER_STATUS.md`, and `tests/test_stable_release_path.py` (all present in `main`). Merging it as-is would regress `main`'s release gate and remove audit evidence.
- **Recommendation (DP-01):** close PR #90 as **abandoned**, documenting that its intent is covered by PR #91 and that its remaining implementation should not be merged. **This PR (#102) must not close PR #90 itself** — closing is a user action and is outside the scope of this planning PR.

See `DECISIONS_PENDING.md` (DP-01).

---

## 5. Product priorities (reconciled)

The mandate orders engineering priorities:

1. Stability, correctness, and reduction of technical debt (foundational — applies to every workstream).
2. Sensible refactoring and modular architecture.
3. Performance and resource efficiency (memory, avoiding RAM exhaustion).
4. Accessibility and usability.
5. Professional visual and interaction redesign.
6. Meaningful educational features and content improvements.
7. Platform expansion and distribution.

Strategic product priorities: major product improvements first; content expansion/reorganization second; quality/polish third. **Stability and technical correctness are foundational throughout, not postponable.**

The roadmap below honors this: Phase A is the reliability/engineering foundation; Phase B is the web UX/PWA redesign; Phase C is content and assessment integrity; Phase D is platform expansion; Phase E is optional personalization. Cloud synchronization, IELTS, TOEFL, and VSTEP are **explicitly deferred** beyond v1.1.0.

**Do not optimize for feature count.** Optimize for demonstrable user value, reliability, and maintainability.

---

## 6. Prioritization framework

Every workstream item is scored against these criteria (user impact, correctness/reliability, security/privacy, learning value, performance benefit, accessibility impact, technical-debt reduction, implementation effort, regression risk, dependencies, ongoing maintenance/infrastructure cost) and placed into one of three phase priority bands:

| Band | Meaning | Phases |
|---|---|---|
| **P0** | Foundational; required for a trustworthy v1.1.0 web product | Phase A, Phase B |
| **P1** | High user/learning value; builds on the P0 foundation | Phase C, Phase D |
| **P2** | Optional; deeper personalization/gamification | Phase E |
| **Deferred** | Not an implementation commitment for v1.1.0; research documented for a later roadmap | Cloud sync, IELTS, TOEFL, VSTEP |

Release-critical acceptance criteria are defined per phase and aggregated in §10.

---

## 7. Scope exclusions (explicit)

Per the mandate, unless a compelling documented dependency arises:

- **Do not add new vocabulary headwords.** (Phrase-bank additions are permitted; headword expansion is not.)
- **Do not introduce new exercise types.** Improve the existing eight types first.
- **Do not prioritize teacher/classroom management** for v1.1.0.
- **Do not force account creation, cloud sync, gamification, or animation.**
- **Do not silently collect learner data.** Telemetry stays opt-in.
- **Do not distribute content without adequate permission.** Exam materials keep provenance; nothing is labeled official without evidence.
- **Do not claim exam authenticity without provenance.**
- **Do not make IELTS Writing a required feature** unless reliable assessment can be justified (feasibility study; may be excluded).
- **Do not add statistics without actionable educational value.**
- **Do not change established scoring/learning behavior without evidence and regression tests.**
- **Do not copy another product's protected design or assets.**

**Explicitly deferred beyond v1.1.0:** cloud synchronization, IELTS, TOEFL, VSTEP. Their research requirements are documented in `DECISIONS_PENDING.md` (DP-05, DP-09) and `RISK_REGISTER.md` for a subsequent roadmap.

---

## 8. Recommended architecture & platform strategy (summary)

Full detail in `ARCHITECTURE_PROPOSAL_V1.1.0.md`. Key recommendations:

- **Web (core delivery):** keep the single-file `index.html` on GitHub Pages (zero build, single deployable unit). Add a PWA manifest + service worker so it is installable and works offline. The application logic remains in `index.html`; PWA supporting assets (manifest, service worker, icons) are static files served alongside it. The static-app validation rules are updated to permit these necessary PWA assets while preserving the single-file application-logic contract.
- **Android (priority platform):** PWA → Trusted Web Activity (TWA) APK/AAB via Bubblewrap or PWABuilder; publish to Google Play ($25 one-time developer fee, subject to eligibility — see DP-04 and `ARCHITECTURE_PROPOSAL_V1.1.0.md`). Reuses the web app; no new UI code. Requires HTTPS (GitHub Pages) and a `/.well-known/assetlinks.json` Digital Asset Links file. A website content update does **not** require a new APK/AAB; only wrapper changes require a new package.
- **Windows:** Tauri v2 wrapper loading the local `index.html`, WebView2 runtime, NSIS/MSI installer producing `.exe` (+ portable option). Avoid Electron (80–150 MB, high RAM) given the memory-efficiency priority. Conditional on an actual Windows prototype and storage-migration verification (see `ARCHITECTURE_PROPOSAL_V1.1.0.md`).
- **Language:** stay with vanilla JavaScript for the app (no bundler, single file). Do not add TypeScript/build unless modularization work demonstrates a real benefit.
- **Code signing:** Windows unsigned `.exe` triggers SmartScreen. Options: Microsoft Store MSIX (Store re-signs, free individual registration), Azure Artifact Signing (~$10/month, US/Canada eligibility), OV certificate (~$200–400/yr). No spending or credential creation in Phase 1. Unsigned internal/testing builds are possible but must disclose SmartScreen behavior. Consolidated in `DECISIONS_PENDING.md` (DP-02/DP-06).
- **Cloud sync:** **deferred beyond v1.1.0** (DP-05). Not an implementation commitment. Existing telemetry stack (Vercel function + Supabase) remains opt-in telemetry only; no learning-record sync scope is assumed for v1.1.0.

---

## 9. Phase plan and workstreams

### Phase A — Reliability and engineering foundation (P0)

Goal: harden the existing v1.0.0 web product so v1.1.0 ships on a trustworthy base. Protects learning, grading, scheduler, and exam correctness.

Workstreams:
- **A1. Test effectiveness & CI reliability.** Investigate why 11/12 behavior-changing mutants survived the original suites; extend meaningful mutation testing to critical paths (scheduler transitions, exam scoring/exemptions, persistence, import/export, data validation, answer-key integrity, telemetry contracts). Use exact behavioral assertions and test collectability. No arbitrary 100% mutation score; do not weaken tests to obtain green CI. Separate fast correctness checks from slow browser benchmarks; no flaky tests in the release gate.
- **A2. Accessibility release gate.** Introduce automated WCAG 2.2 AA checking (axe-core applicable ruleset) as a CI release gate on core flows; supplement with keyboard, focus, contrast, reflow, screen-reader, and reduced-motion verification. Never claim full conformance from automated scanning alone.
- **A3. Performance & memory measurement.** Establish a reproducible browser-based measurement protocol (cold/warm startup, time to interactive, search latency, peak memory, long-session memory growth, median/p95 across repeated runs) on actual reference devices. Separate Node data-parsing measurements from browser performance. Budgets remain provisional until measurements justify them.
- **A4. Technical-debt remediation.** Fix verified defects with regression tests; no behavior change without evidence (`TECHNICAL_DEBT_AUDIT.md`).
- **A5. Privacy, telemetry, storage integrity & rollback.** Audit opt-in telemetry scope, data minimization, storage integrity, and rollback; no expansion of telemetry without consent.
- **A6. Stale documentation refresh.** Refresh `HANDOFF_NEXT_AGENT.md` baseline (mark superseded, preserve history) when implementation is approved.

Entry criteria: roadmap approved by user; `main` baseline green (360 Python / 9 skip; 151 Node pass).
Exit criteria for Phase A:
- All Python + Node test suites green; no new flaky tests; mutation testing extended on critical paths.
- WCAG 2.2 AA automated gate present; keyboard/focus/contrast/reflow/screen-reader/reduced-motion verification plan defined (not necessarily fully executed at documentation stage).
- Performance measurement protocol defined; baseline measured on reference device(s); budgets marked provisional.
- Zero release-critical defects open; storage-integrity/rollback design documented.
- Handoff documentation refreshed.

### Phase B — Web UX, PWA and offline experience (P0)

Goal: redesign the entire application, not merely its colors; prioritize examination practice.

Workstreams:
- **B1. UX redesign (Classic & Studio retained).** Redesign navigation, information architecture, dashboard, exam setup/execution/review, vocabulary/phrase learning, listening, statistics, and progress. Separate exam setup, execution, and review screens. Reduce excessive scrolling; improve mobile navigation. Preserve Classic and Studio as distinct interfaces on the same DOM/logic.
- **B2. Responsive behavior & interaction design.** Meaningful interaction design; animation quality over quantity; respects `prefers-reduced-motion`.
- **B3. PWA + offline.** Web app manifest, service worker, caching, offline recovery. Cache installation/activation/versioning/quota handling/recovery defined. First-install network requirements documented. Test offline launch after successful caching. Prevent a failed update from leaving users with an unusable application.
- **B4. Single-file architecture preserved.** Application logic remains in `index.html`; no unjustified build system introduced. Static-app validation rules updated to permit PWA supporting assets (manifest, service worker, icons).

Entry criteria: Phase A exit criteria met; roadmap approval for Phase B scope.
Exit criteria for Phase B:
- UX redesign implemented for learn, exam, settings; exam setup/execution/review separated.
- PWA manifest + service worker built; offline launch verified after caching; failed-update recovery documented.
- Static-app tests still pass with the updated validation rules.
- WCAG 2.2 AA verification on core flows (keyboard, focus, contrast, reflow, screen-reader, reduced motion).
- Performance budgets re-checked against measured baseline.

### Phase C — Content and assessment integrity (P1)

Goal: improve exam reliability and listening without adding headwords.

Workstreams:
- **C1. Exam-content provenance & copyright.** Traceable provenance (source/page, publisher, year, region, retrieval date, reliability, verification status, copyright/redistribution status, modifications) for every item; never label unverified material official; separate provenance, answer-key verification, and copyright as distinct properties; 2020+ priority; curated answer keys remain SHA-256 bound.
- **C2. Listening module.** Play available audio where redistribution is legally permitted; preserve audio provenance/licensing; transcript fallback clearly labeled as a substitute, not a complete listening experience; offline audio only where redistribution rights are established.
- **C3. Answer explanations.** Editorial or source-backed; no unverified AI-generated explanations presented as authoritative; review/quality-control workflow defined.
- **C4. Vocabulary quality.** CEFR classification audit (1,846 `editorial_estimate` senses flagged for review); learner's-dictionary English-definition style; Vietnamese translation audit — no invented glosses, no phonetic substitutes; defective glosses removed or flagged, never replaced by invention; no new headwords.
- **C5. Phrase bank.** Improve idioms/phrasal verbs/collocations; organize by topic/skill/exam relevance; no low-quality filler.
- **C6. Mock-exam composition.** Precise rules: source question IDs, duplicate prevention, section composition, timer behavior, scoring denominator, exemption handling, authenticity labeling ("assembled practice material, not an official paper"), provenance display.
- **C7. External examinations (research only).** IELTS/TOEFL/VSTEP feasibility documented; IELTS Writing excluded unless reliable assessment can be justified. **Deferred beyond v1.1.0** (no implementation commitment).

Entry criteria: Phase A exit criteria met; content schema stable (do not re-schema exam data mid-phase); independent content work may proceed in parallel with Phase B — Phase C does not require the full Phase B exit to begin.
Exit criteria for Phase C:
- Every exam item carries provenance fields; zero items labeled official without evidence.
- Copyright/redistribution status established before any item is embedded into downloadable artifacts (Windows/Android packages) — clearance gate.
- Listening module plays available audio; transcript fallback labeled.
- Vocabulary/phrase quality audit report published in-repo.
- Mock-exam composition rules defined.

### Phase D — Platform expansion (P1)

Goal: ship native-installable packages; verify storage migration between web and desktop origins.

Workstreams:
- **D1. Android TWA package.** APK/AAB via Bubblewrap/PWABuilder; test on the available Android device (model/version/RAM pending — `DECISIONS_PENDING.md` DP-04 blocks only device-specific acceptance, not unrelated web work). Distinguish APK/AAB build success from public publishing eligibility (Google Play account age, identity verification, app signing, closed testing).
- **D2. Windows Tauri wrapper.** `.exe` installer + portable option; WebView2 runtime. Conditional on an actual Windows prototype and storage-migration verification.
- **D3. Storage migration & recovery.** Versioned export/import format; integrity validation; backup before import; conflict handling; duplicate detection; explicit user confirmation; recovery/rollback; tests covering every important existing `localStorage` store. Windows release acceptance includes a successful round-trip migration test between the web application and desktop application.
- **D4. Platform-specific update mechanisms.** Web: service-worker update lifecycle. Android TWA: website updates vs. native wrapper updates (website content update does not require a new APK). Windows Tauri: signed application-package updates. Every platform notifies before installing updates; no silent installation; integrity verification; recovery from interrupted/failed updates.

Entry criteria: Phase C exit criteria met; Windows prototype + storage-migration verification completed.
Exit criteria for Phase D:
- Android TWA installs/runs on the test device; core flows work offline (device-specific acceptance gated on DP-04 device info).
- Windows `.exe` installs/runs; SmartScreen behavior documented/disclosed (signing route per DP-02/DP-06).
- Round-trip migration test (web ↔ desktop) passes; migration/rollback documented.
- Update notify-before-install behavior verified on each platform.

### Phase E — Optional personalization (P2)

Goal: deeper personalization to reduce forgetting; user-controlled gamification.

Workstreams:
- **E1. Scheduler improvement.** Improve the existing spaced-repetition scheduler only where evidence supports it; user can disable/adjust.
- **E2. Gamification.** Individually configurable components (XP, levels, badges, streaks); none forced.
- **E3. Statistics.** Actionable metrics only.

Entry criteria: Phase D exit criteria met.
Exit criteria for Phase E:
- Each gamification component has an individual on/off toggle and defaults off unless evidence supports it.
- Personalization behavior is understandable and disable-able.

---

## 10. Acceptance criteria (three readiness levels)

### 10.1 Planning readiness (this PR)
1. All nine planning documents exist under `docs/v1.1.0/`, are internally consistent, and cross-link without duplicating large content.
2. Every phase has measurable entry and exit criteria.
3. Every release gate has an objective verification method.
4. Dependencies are correctly ordered; high-risk work has a rollback strategy.
5. Privacy and copyright rules are consistent across documents.
6. Product scope matches architecture and roadmap.
7. Decision IDs (DP-01…DP-11) are consistent across documents.
8. Performance and content statistics agree everywhere (1,846 `editorial_estimate`; 937 unique vs. 1,133 summed anomaly occurrences).
9. All claims have repository or authoritative external evidence; unverified claims are explicitly labeled.
10. Deferred features (cloud sync, IELTS, TOEFL, VSTEP) are not described as release commitments.
11. `git diff main` contains documentation-only changes under `docs/v1.1.0/`; no protected application files changed.
12. PR #102 remains open and unmerged.

### 10.2 Implementation readiness (per phase, gated before the next phase)
- Phase A: tests green; mutation testing extended; a11y gate present; performance protocol defined; budgets provisional.
- Phase B: UX redesign + PWA offline verified; static-app tests pass; a11y verification on core flows.
- Phase C: provenance complete; clearance gate passed before packaging; listening labeled; vocab/phrase audit published; mock rules defined.
- Phase D: Android/Windows packages install & run; round-trip migration test passes; update notify-before-install verified.
- Phase E: gamification toggles; personalization disable-able.

### 10.3 Release readiness (complete v1.1.0 product)

**Core release readiness (Phases A–D; Phase E is optional and non-blocking):** its absence must not block the core v1.1.0 release.

- All Phase A–D exit criteria met.
- Full WCAG 2.2 AA verification on core flows (keyboard, focus, contrast ≥4.5:1 normal / ≥3:1 large text, reflow, target size minimum 24×24 CSS px, screen-reader, reduced motion) — automated scanning alone is not sufficient.
- Performance budgets confirmed on reference devices (not Node RSS alone).
- Content-rights clearance for all distributed artifacts.
- No `v1.1.0` tag, GitHub Release, or production deployment in Phase 1.

**Phase E (optional personalization):** may ship in v1.1.0 or a later update. If included, its Phase E exit criteria must be met; if omitted, the core release is unaffected.

---

## 11. Milestones (development & release lifecycle, no tags/releases)

| Milestone | Content | Readiness gate |
|---|---|---|
| M1 | Phase A complete; web core hardened; test & CI reliability; a11y gate; performance protocol | Planning approval; Phase A exit criteria |
| M2 | Phase B complete; UX redesign + PWA offline; static-app contract preserved | Phase B exit criteria |
| M3 | Phase C complete; content provenance + clearance gate; listening; vocab/phrase audit; mock rules | Phase C exit criteria |
| M4 | Phase D complete; Android TWA + Windows Tauri `.exe`; round-trip migration; update mechanisms | Phase D exit criteria |
| M5 | Phase E complete; personalization + gamification toggles | Phase E exit criteria (optional; may ship with or after the core release) |
| Release | v1.1.0 core release candidate assembled (documented lifecycle) | Core release-readiness criteria (§10.3, Phases A–D); Phase E optional and non-blocking; user approval |

**Development/release lifecycle:** v1.1.0 is developed as a documented candidate on `main` via approved PRs. **No `v1.1.0` tag, no GitHub Release, and no production deployment are created in Phase 1.** The `v1.1.0-dev1` label from the previous report is replaced by this explicit lifecycle: a core release candidate is assembled only after Phases A–D (core) pass their exit criteria and the user authorizes release; Phase E may ship with the core release or in a later update without blocking it.

**Dependencies/critical path (justified graph, not a rigid sequence):**
```
Phase A (reliability foundation)
      |
      +---> Phase B (web UX + PWA)  ----\
      |                                  \
      +---> Phase C (content/assessment) --> Phase D (platform expansion) --> Phase E (optional, non-blocking)
                                          (needs stable schema + clearance gate)
                                                |
                                                +-- needs storage-migration verification + code-signing decision (Windows)
                                                +-- needs live HTTPS PWA (Android TWA, satisfied by GitHub Pages)
```

- Cloud sync, IELTS, TOEFL, VSTEP are **deferred** and not on the critical path.
- Phase B depends on Phase A being green.
- Phase C depends on a stable content provenance schema; content work may proceed in parallel with Phase B where independent (it does not depend on the UX redesign).
- Phase D (platform expansion, incl. Android TWA + Windows `.exe`) depends on Phase C exit criteria (clearance gate passed) plus platform-specific gates: storage-migration verification and code-signing/update decision for Windows; a live HTTPS PWA for Android TWA.
- Device-specific Android acceptance is gated on DP-04 device information; unrelated web work is not blocked.
- Phase E is optional and non-blocking; it may follow Phase D or ship later without blocking the core release.

---

## 12. What this phase explicitly does NOT do

- No changes to `index.html`, `data/`, `scripts/`, tests, GitHub workflows, or release scripts.
- No `v1.1.0` tag, no GitHub Release, no Pages deployment.
- No APK/AAB/`.exe` published (built only as research artifacts or in later phases, if approved).
- No vocabulary headwords added; no new exercise types; no forced accounts/sync/gamification/animation.
- Cloud sync, IELTS, TOEFL, VSTEP are not implementation commitments for v1.1.0.
- PR #102 is **not merged**; PR #90 is **not closed** by this PR.

---

## 13. Evidence references

- Repository checkout: `2035df8` (`main`/`origin`/HEAD), clean working tree; PR #102 head `46d3d06`.
- Counts recomputed from `data/vocabulary.json` (8,852 entries; 8,112 heads / 740 merged; 8,928 senses; evidence 3,174/1,670/2,238/1,846; 75 multi-sense), `data/phrases.json` (1,094), `data/exam-answer-keys.json` (106 records; 6,708 / 5,155 / 1,553; confidence 0/4,281/1,031/1,396; listening 868; writing 157 → 158 exempt), `data/exam-curated-keys.json` (2,146 entries), `docs/exam-anomaly-classification.json` (937 unique questions; 1,133 summed category occurrences).
- `index.html` size: 28,279,108 bytes; `APP_VERSION = 'v1.0.0'` at line 547074.
- `DEPLOY_HOLD` = `v1.0.0`.
- Tests: Python 360 OK (9 skipped); Node `static-app.test.js` 151 pass.
- v1.0.0: tag `ed505747` → `d9731a2`; GitHub Release #463461055 stable/published; Pages deployment `8185529764`.
- PR #90: `gh pr view 90` → OPEN, head `b609997`, base `main`, `DIRTY`; 24 files, 186 insertions / 1,667 deletions vs `main`; intent covered by merged PR #91 (`d9731a2`).
- Platform research (accessed 2026-12-02): Bubblewrap/PWABuilder, Google Play $25 one-time, Android 16 (API 36) target from 2026-08-31, Digital Asset Links (progressivewebapps.com, buildnatively.com); Tauri vs Electron installer size/RAM (licenseseat.com, forasoft.com, newstack.dev); code signing Trusted Signing ~$10/mo (US/CA), OV ~$200–400/yr, EV no instant SmartScreen since 2024, certs capped 459 days since 2026-02-27, Store MSIX re-signing free (dev.to, sslinsights.com, daqifi/app#342).
- WCAG 2.2 AA: Target Size Minimum 24×24 CSS px; 44×44 CSS px is a preferred mobile usability target, not the AA requirement (W3C WCAG 2.2).

---

**End of roadmap.** Related: `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `DECISIONS_PENDING.md`, `RISK_REGISTER.md`.

---

## Implementation tracking — 2026-12-10 (work in progress)

This status supersedes the planning-only state above; the original baseline/evidence tables remain historical snapshots.

- **Phase A progress:** compacted embedded vocabulary/phrase payloads and added canonical-data regressions; added a frozen, counterbalanced Node parse benchmark; introduced a serialized mutation-audit lock and wired mutation controls into CI; repaired release-gate asset identity, redirect-aware smoke URL handling, theme/update assertions, and diagnostics wording. Python discovery counts **365 tests**: dependency-free **356 pass / 9 skipped** (PyYAML-dependent telemetry workflow gates), and with `tests/requirements.txt` installed **365/365 pass**; separate archive suite **5/5**. Local primary Node CI command **335/335**; telemetry **23/23**; scanner/shard/fresh-world gates **31/31**; mutation audits killed **10/10** and **14/14** mutants. CodeRabbit identified a stale-reclamation race, benchmark total contamination by GC, and additional PWA/smoke-test edge cases; fixes, regression tests, and corrected benchmark evidence have passed the latest hosted checks. The bot's current check is skipped on this stacked PR, so no fresh review verdict is claimed.
- **Phase B progress:** manifest, SVG icon, service worker, explicit update-consent prompt, partial-cache repair, network-first navigation, and cached offline fallback are implemented. Cache writes are registered synchronously with `waitUntil` but do not gate the returned navigation response; the response clone is now made before the first asynchronous cache operation. The offline harness stops its local origin before navigation reload rather than using WebKit's failing `BrowserContext.setOffline` path. The PWA browser suite now also covers a newly discovered worker whose install message arrives before its `installed` state, verifying the open page still offers the update. At hosted implementation/test head `397247771df7764431b3e1ddb0a43ce9d366aff4`, all **15/15** browser cells passed, including WebKit shard 5 and the deterministic early-message update-prompt regression; local Chromium reproduced the race six times, and removing the `updatefound` listener caused the regression to fail. The larger UX redesign and manual accessibility checks remain open.
- **Reproducible size/parse comparison:** frozen baseline `c8f19fec3ba716415f1eda957eac69666b215e29`; Node v22.22.3, `--expose-gc`, two reverse-order trials of 21 rounds each, with GC excluded from parse totals. Candidate HTML at `acf46f7571038364eb2fdefa8cf1aad2b8659100` is 23,824,313 B vs. 28,279,108 B (−4,454,795 B, −15.75%). Parse medians vary materially by trial order and observed ranges overlap; no speed improvement or regression is claimed. Full protocol and raw summaries are in `PERFORMANCE_AUDIT.md`.
- **Hosted verification:** implementation/test head `397247771df7764431b3e1ddb0a43ce9d366aff4` passed Static checks, all 15 browser cells across Chromium, Firefox, and WebKit, and the Pages content smoke test in runs `48512343763` / `48512343795`. Coverage includes the parallel stale-lock reclamation race and deterministic in-session service-worker update prompt; local combined Node tests passed 354/354, Python 365/365 with dependencies, and archive conversion 5/5. The PWA update race passed six consecutive local Chromium runs; removing `updatefound` caused the regression to fail. All verified CodeRabbit threads are resolved, though its current check is skipped on the stacked PR. PR remains open/draft; keep `APP_VERSION` and `DEPLOY_HOLD` unchanged, and do not merge, tag, release, or deploy without authorization.
- **Phases C–E:** content provenance/listening, Android/Windows builds and migrations, and optional personalization have not been completed in this implementation pass. DP-02/DP-04 remain owner inputs for signing/device-specific acceptance; work not requiring those inputs should continue.
- **Release identity:** `APP_VERSION` and `DEPLOY_HOLD` have not been changed; no release, tag or Pages deployment is authorized by this worktree change alone.
- **Storage integrity & rollback design (Phase A A5 exit criterion, 2026-12-10):** `docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md` documents all 17 persistent `localStorage` keys (contract/optional/device/exam/telemetry classes, including the telemetry-consent flag and the separate `exam-history` store), the transient `__chuyen-anh.import.probe` with its best-effort restoration, the `HISTORY_LIMIT = 50` round-trip invariant, read/write failure semantics, the 14-of-17 cross-tab sync scope, both backup contracts (export always-ship vs. import-required blocks distinguished: only `progress`/`favorites`/`history`/`streak` are import-required; `prefs` falls back to `DEFAULT_PREFS`), the RT-07 staged all-or-nothing import with snapshot rollback, a failure-mode matrix, and the learner/app rollback runbook limited to the blocks a file actually contains; design-only items are labelled as Phase D3 scope. New `tests/storage-inventory.test.cjs` (4 tests) pins the document to `index.html` by sweeping every `'chuyen-anh.*.v1'` literal independently of the constant groups, resolving `SYNCED_STORAGE_KEYS` from its defining expression, and checking backup columns against `exportProgressBundle`/`validateImportPayload`, plus `HISTORY_LIMIT` and the probe key — with a verified removal control (deleting an inventory row fails 2 tests). CodeRabbit's five Minor findings on PR #109 were verified against the code and fixed before merge. It is wired into the `ci.yml` primary Node command (primary command now **335/335**).
