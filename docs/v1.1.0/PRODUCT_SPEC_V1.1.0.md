# Chuyên Anh — v1.1.0 Product Specification

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`, `index.html` 28,279,108 bytes)
**Status:** planning only (revision 2). No product behavior changes changes in this document.

This specification describes the user-facing product for v1.1.0. It is grounded in the audited v1.0.0 product (`ARCHITECTURE_PROPOSAL_V1.1.0.md` describes current implementation; `UX_ACCESSIBILITY_AUDIT.md` describes current UX defects). Where a requirement changes current behavior, the change and its rationale are noted.

---

> **Labels used in this package.** *Owner decided*: the owner answered (see `evidence/OWNER_ANSWERS_RECORD.md`). *Owner requirement*: a recorded owner answer or standing instruction. *Delegated*: the owner asked the agent to research and decide; the result is still a proposal until its evidence is recorded. *Proposal*: an agent recommendation that the owner has not approved; it is not a product commitment. *Unanswered / unresolved*: a question with no answer; nothing is inferred.

## 1. Target audience

Primary:
- Students preparing for **grade-10 specialized English entrance examinations** (Thi tuyển sinh vào lớp 10 THPT Chuyên, Việt Nam), grades 2020 onward prioritized.
- Learners preparing on low-to-mid-range Android devices and Windows PCs, often offline or on metered connections.

Secondary:
- General English-proficiency learners (vocabulary, phrases, CEFR-aligned flashcards).
- Self-study learners who want optional accounts/cloud sync but must **never** be forced to create one.

Constraints from the mandate:
- The audience includes students who may be minors → privacy minimisation, no real name/date of birth required, opt-in telemetry.
- Core learning must work fully offline and without an account.

---

## 2. Product principles

| Principle | Meaning for v1.1.0 |
|---|---|
| Offline-first | The entire app (vocabulary, phrases, exams) is embedded in `index.html`; no network required for core learning. |
| No forced accounts | Cloud sync and accounts are opt-in; local-only use is first-class. |
| No silent data collection | Telemetry opt-in; no real names/DOB; export/delete available. |
| Provenance honesty | No exam item labeled official without evidence; transcription sources are labeled reposted/unverified. |
| Quality over quantity | No new vocabulary headwords; phrase additions permitted only if high quality. |
| User control | Every optional gamification/animation/personalization component has an individual toggle. |
| Accessibility | WCAG 2.2 AA target for core flows. |
| Memory efficiency | The product is explicitly sensitive to RAM pressure on low-end Android devices. |

---

## 3. Scope — in and out

### In scope for v1.1.0 (per roadmap phases)

- **Web core:** single-file `index.html` remains the deployable unit; add PWA manifest + service worker for installability and offline use.
- **Android:** PWA → Trusted Web Activity (TWA) APK/AAB via Bubblewrap/PWABuilder; Google Play distribution ($25 one-time fee).
- **Windows:** NSIS `-setup.exe` is the objective. WiX `.msi` is evaluated (PL-06) and included only if the evaluation supports it. A portable build is an agent proposal only (DP-28). (Tauri v2 WebView2 wrapper recommended; Electron alternative only if measured size/RAM tolerance changes; DP-02, DP-03). `.exe` and `.msi` assets in the eventual v1.1.0 GitHub Release (owner answers 40–41).
- **Other native platforms (feasibility-gated):** macOS `.dmg` (notarized), Linux AppImage/`.deb`/`.rpm`, and iOS, each only after a prototype and an owner decision on spend (DP-14). Owner answer 41: native packages across platforms where feasible.
- **Update policy:** notify the user of an available update; install only after explicit user permission; integrity verification + rollback.
- **Accessibility:** WCAG 2.2 AA on core flows (learn, exam practice, settings); keyboard-only navigation; focus visibility; reduced motion.
- **Performance:** measured baseline + budgets for startup, memory, JSON parse; optimization of the largest bottlenecks.
- **Vocabulary:** quality audit (CEFR, definitions, Vietnamese translation accuracy — no invented glosses); **no new headwords**.
- **Phrase bank:** add idioms, phrasal verbs, collocations; organize by topic/skill/exam relevance; no low-quality filler.
- **Exams:** provenance for all items; curated answer keys stay SHA-256 bound; never label unverified material official; 2020+ priority.
- **Listening:** play available audio with provenance/licensing; transcript fallback clearly labeled; offline audio only where redistribution is permitted.
- **Answer explanations:** editorial or source-backed; no unverified AI explanations as authoritative.
- **Scoring integrity:** fix objectively demonstrated defects; change semantics only with evidence + regression tests; preserve transcript-fallback LOW-confidence semantics.
- **Personalization:** spaced-repetition-style queue extending the existing scheduler; detection of forgotten words, recurring mistakes and false mastery; user can disable/adjust every signal (answer 73; DP-18).
- **Exam Engine:** independent profiles per exam system, separating scoring, timer, question types and grading policy (answer 59; DP-16).
- **Mock exams:** three composition modes — random across papers; by skill and difficulty; preserving authentic structure and ratios (answer 60; DP-10).
- **Exam filters and timer:** filter by year, location, skill and question type; school only where the metadata exists (proposal, DP-26); timer authentic by default, custom, or disabled; per-section remaining time; pause and resume; automatic submission when time expires (answer 61; the timer-disable choice does not turn off automatic submission). A separate control to turn off auto-submit is an engineering proposal requiring owner approval (DP-28).
- **Definitions:** each sense has a simple English definition and an advanced usage note (answer 65; DP-08).
- **Accounts and opt-in sync:** optional accounts; sync optional and opt-in; account data controls (answers 48–54; DP-05).
- **External exams:** IELTS Academic and General Training, TOEFL, VSTEP — feasibility then content where rights allow; IELTS Writing excluded unless reliable (answers 55–57; DP-09).
- **UX prototypes:** 2–3 prototypes compared before the redesign is committed (answer 69; DP-17). Classic and Studio both retained, redesigned (answer 68).
- **Gamification:** XP/levels/badges/streaks/animations each individually toggleable; none forced; rewards follow genuine recall (answers 71–72; DP-18).
- **Statistics:** only actionable metrics.
- **Privacy:** optional accounts, opt-in sync, data export/deletion, local vs sync vs diagnostics clearly distinguished.

### Out of scope for v1.1.0 (explicit)

- New vocabulary headwords (phrase additions OK).
- New exercise types (improve the existing eight first).
- Teacher/classroom management.
- Mandatory account creation or mandatory cloud sync (accounts and sync are optional; answer 48).
- Forced gamification, animation, or data collection.
- IELTS Writing as a required feature unless reliable assessment is justified (feasibility study; exclusion allowed with documented reasons).
- Statistics without actionable educational value.
- Changes to scoring/learning behavior without evidence + regression tests.
- Copying protected designs/assets from another product.

---

## 4. User journeys

### J1. First launch (no account)

The first-launch behavior depends on how the app is delivered:

- **Normal browser / GitHub Pages:** The user opens `index.html`. The app loads entirely from local storage/embedded data; no network request is required for core learning. This path works offline on the very first launch because the HTML is already loaded.
- **First PWA installation (web):** Installing the PWA requires network to fetch `index.html` and the PWA assets (manifest, service worker, icons) once. The app is **not** offline-ready until that fetch and full cache warm-up succeed. After warm-up, subsequent launches work offline (airplane mode) from the cache.
- **First TWA launch (Android `.apk`/`.aab`):** The TWA opens the hosted `index.html` URL. The service-worker cache cannot help before that URL has been fetched once, so the first TWA launch **requires Internet connectivity** for bootstrap and complete cache warm-up. A learner who opens a freshly installed TWA offline cannot satisfy this journey.

Observable offline-ready state: the app is offline-ready only after all required resources (`index.html` plus PWA assets) have been fetched and cached successfully. Until then, the app must show an online-required/recovery state (not a silent failure or a half-empty shell).

Recovery when the initial download or cache operation fails: show a clear, user-facing "online required / cache warm-up failed" message with a retry option; never claim the installation is offline-ready; never leave the user with an unusable application. If the product requires offline operation on the very first launch (airplane mode out of the box), a hosted TWA is insufficient and a locally bundled Android alternative must be evaluated.

1. User is shown language choice (Vietnamese/English) and theme (system/light/dark); no sign-in wall.
2. User starts a flashcard session (due / weak / new / sprint / favorites / 10/20/30/50).
3. Progress is saved to `localStorage` only (`chuyen-anh.progress.v1`, etc.).

### J2. Returning learner, scheduled review

1. App opens to dashboard showing due count, accuracy, mastery, streak.
2. User taps "đến hạn" (due) — only learned cards whose `nextReview` has arrived (never-studied `new` cards are excluded).
3. User studies; scheduler updates `state`, `streak`, `ease`, `interval`, `nextReview`.
4. Incorrect answers get one bounded practice attempt (no progress/schedule change).
5. Session summary separates first-pass accuracy from practice.

### J3. Exam practice

1. User picks a paper using the filters in FR-5.4 (year 2020+ first, location, skill, question type; school only where the metadata exists); sees a provenance badge (reposted, not official; year; source).
2. Timer per FR-5.10: authentic, custom or disabled; per-section countdown; pause/resume; automatic submission at expiry, which the learner can turn off.
3. Answers hidden until submit; listening items play audio if available, otherwise transcript fallback labeled.
4. On submit: score shown as `earned / scorable-denominator`, exemption breakdown, per-item review with key status and confidence.
5. Result saved to `chuyen-anh.exam-results.v1` (separate from flashcard progress); user can view/delete/export.

### J4. Optional accounts and opt-in sync (in v1.1.0 scope; mandatory-gated by owner instruction, see DP-19; gated by DP-05 and Phase F)

Core learning remains fully functional signed out, with data in `localStorage`. Accounts and sync are optional (answer 48).

1. User may create an account or sign in (method per F1 in the roadmap). Nothing is required to keep learning.
2. User chooses to turn on sync and sees exactly which data categories are included (answer 51; DP-05). Exam results and history are a category (DP-05a); per-item answers and written responses need a separate toggle, off by default (answer 54).
3. Sync runs in the background when online. Offline edits are kept locally and merged later by the chosen conflict method (no silent loss of review events).
4. User can pause or disable sync at any time, export all data, delete the account and cloud data, sign out of all devices, and view sync history and status (answer 53).

### J5. Accessibility journey

1. User navigates the entire learn flow with keyboard only (Tab/Space/Enter/1–4).
2. Focus is visible (`outline: 3px`), focus order is logical, all controls have accessible names.
3. User enables reduced motion; animations become zero-duration.
4. User scales text; layout reflows without loss of content.
5. Screen reader announces state, errors, and session progress.

---

## 5. Functional requirements

### FR-1. Core application (unchanged behavior preserved)

- FR-1.1 Single-file `index.html` contains HTML, CSS, JS module, embedded vocabulary (8,852 entries / 8,112 heads / 740 merged), phrases (1,094), exams (106 / 6,708 questions).
- FR-1.2 Offline operation: no API, no backend, no auto-fetch; progress in `localStorage`.
- FR-1.3 Eight exercise types: `MC_EN_VI`, `MC_VI_EN`, `MC4`, `FILL_VI`, `FILL_EN`, `CLOZE`, `MATCH`, `FLASHCARD`; each toggleable.
- FR-1.4 Scheduler: states `new`/`learning`/`weak`/`review`/`mastered`; deterministic due calculation; `new` cards excluded from due sessions.
- FR-1.5 Sprint mode: retrieval ladder (recognition → recall → spelling), consolidation gap, bounded practice, `firstPass` accuracy separated.
- FR-1.6 Import/export JSON v1 backups; validate-before-write; never overwrite a good backup on import error.
- FR-1.7 No production scoring/learning behavior change without evidence + regression tests.

### FR-2. Platform & distribution

- FR-2.1 Web: PWA manifest + service worker; installable; works offline after warm-up.
- FR-2.2 Android: installable APK/AAB (TWA) from Google Play; core flows work offline after warm-up.
- FR-2.3 Windows: NSIS `-setup.exe` (objective). `.msi` only if PL-06 includes it; a portable build only if proposed and approved (DP-28). Release assets in the GitHub Release. OS floor and WebView2 install mode verified on the tested Windows version(s) (DP-02, DP-03).
- FR-2.4 Updates: the app notifies the user; the user downloads; install happens only after explicit user permission (answer 44). SHA-256 integrity check before install; rollback on failure; no silent installation.
- FR-2.5 Code-signing decision documented per DP-02; unsigned `.exe` SmartScreen behaviour disclosed if unsigned.
- FR-2.6 macOS `.dmg` (notarized) and Linux AppImage/`.deb`/`.rpm`: built and install-tested only after the D5 prototype and owner spend decision (DP-14, DP-14a).
- FR-2.7 iOS: feasibility only until the owner decides on Apple Developer enrolment and a macOS build host (DP-14).

### FR-3. Accessibility (WCAG 2.2 AA target)

- FR-3.1 Keyboard-only navigation of core flows; visible focus; logical focus order.
- FR-3.2 Color contrast ≥ 4.5:1 normal text / 3:1 large text (AA); non-text contrast 3:1.
- FR-3.3 All interactive controls have accessible names; semantic structure; ARIA where native HTML is insufficient.
- FR-3.4 `prefers-reduced-motion` honored; motion zero-duration when enabled.
- FR-3.5 Text scaling and 320px-wide equivalent reflow; touch targets ≥ 24×24 CSS px (WCAG 2.2 AA Target Size Minimum, with the spec's spacing exceptions); 44×44 CSS px is a recommended mobile-usability target, not the AA minimum.
- FR-3.6 Error identification + suggestions in the user's language.
- FR-3.7 Verification has three layers, all required (answer 75): (1) automated scan (axe-core WCAG 2.2 AA, blocking in CI); (2) manual keyboard and accessibility testing; (3) manual screen-reader testing on core flows. A passing automated scan is not a conformance claim.
- FR-3.8 Classic and Studio both meet FR-3.1–3.7 after the redesign (answer 68).

### FR-4. Vocabulary & phrases

- FR-4.1 No new headwords added in v1.1.0.
- FR-4.2 CEFR audit per sense; each sense has a simple English definition and an advanced usage note (answer 65; DP-08).
- FR-4.3 Vietnamese translation audit: no invented glosses, no phonetic substitutes (e.g. no "các-bon"); defective glosses removed or flagged, never replaced by another invention.
- FR-4.4 Phrase bank: add idioms/phrasal verbs/collocations; organized by topic/skill/exam; no low-quality filler.
- FR-4.5 Every suspicious translation and CEFR class logged with disposition in `CONTENT_QUALITY_PLAN.md`.
- FR-4.6 Advanced usage notes state register, collocations and common errors where sourced; editorial notes are labelled as such.
- FR-4.7 Vietnamese glosses use natural, real terminology; invented phonetic substitutes (for example transliterations that are not Vietnamese terms) are removed or flagged, never replaced by invention (answer 64). No new headwords.

### FR-5. Exams & assessment

- FR-5.1 Every exam item retains provenance: source/page, publisher, year, region, retrieval date, reliability, verification status, copyright/redistribution status, modifications.
- FR-5.2 No item labeled `official_verified` without an official primary source (currently 0).
- FR-5.3 Curated answer keys SHA-256 bound to `promptSha256`/`optionsSha256`; fail-closed verification.
- FR-5.4 Filters: year, location (province/region), skill, question type; school as an optional filter only if the metadata exists (proposal DP-26, not a requirement). Missing metadata shows "unknown"; it is never guessed. Also: review flagged questions; redo incorrect. (Mock profiles and timer: FR-5.8–5.10.)
- FR-5.5 Score = earned / scorable denominator; exempt items never in the objective denominator; advisory rubric for open-ended writing.
- FR-5.6 Listening audio played when available and licensed; transcript fallback labeled; offline audio only where redistribution permitted.
- FR-5.7 Mock exams are **not** labeled official; label as "tự tổng hợp" / "assembled from practice papers".
- FR-5.8 Exam Engine profiles: one engine, independent profiles per exam system (Chuyên Anh grade-10; IELTS Academic; IELTS General Training; TOEFL; VSTEP). Each profile separates scoring, timer, question types and grading policy. The protected Chuyên Anh grading path is not rewritten (answer 59; DP-16).
- FR-5.9 Mock modes (all required): (a) random questions from multiple papers; (b) composition by skill and difficulty; (c) composition that preserves the authentic structure and ratios of a real exam (answer 60; DP-10).
- FR-5.10 Timer (answer 61): user-set duration or authentic timing; timer can be disabled; countdown shown per section; pause and resume; automatic submission at expiry (learner can turn it off); default is the real exam's timing for a mock.
- FR-5.11 Scoring-semantics changes only if the current semantics are demonstrably wrong or the new semantics are measurably more accurate, with regression tests and a migration test (answer 62).
- FR-5.12 External exams: IELTS Academic and General Training (four skills; simulation mode), TOEFL and VSTEP, each only where content rights allow; otherwise metadata and source links (answers 55–57). IELTS Writing excluded unless reliable scoring or feedback can be justified; the reason is recorded (answer 56; DP-09).
- FR-5.13 Answer explanations are labelled as either source-backed (with citation) or editorial. Unverified generated text is never presented as an official answer or an authoritative score.

### FR-6. Personalization & gamification

- FR-6.1 Spaced-repetition-style review queue built on the existing scheduler. Personalization detects forgotten words, recurring mistakes and false mastery; each signal shows its evidence and the user can dismiss or disable it (answer 73; DP-18).
- FR-6.2 Each gamification component (XP, levels, badges, streaks, leagues, animations) has an individual on/off toggle; none forced on.
- FR-6.3 No XP inflation; no rewards disconnected from actual learning; no manipulative streaks/notifications; no reward for spamming practice; no pressure to study daily; XP is never presented as a proficiency level (answer 72).
- FR-6.5 Rewards follow genuine recall and retention, not answer volume (answer 71).
- FR-6.6 Animations are purposeful and individually toggleable (answer 71); reduced motion always respected.
- FR-6.4 Statistics limited to actionable metrics (weak skills, due count, accuracy trend, next session plan).

### FR-7. Accounts, sync, privacy (in v1.1.0 scope; mandatory-gated by owner instruction, see DP-19; gated by DP-05 and Phase F)

- FR-7.1 Accounts are optional; core learning is fully functional signed out (answer 48).
- FR-7.2 Sync is opt-in; the user chooses the data categories. Conflict rules are per data class (DP-23): review events append-only and deduplicated by ID; exam attempts write-once; favourites and flags as sets with tombstones; scheduler state derived by replaying events; preferences per-field with a hybrid logical clock; unclassified data not synced. Last-write-wins is not used as a universal rule (answers 51–52; DP-05, DP-23).
- FR-7.3 Account data controls (answer 53): export all data; delete account and cloud data; sign out of all devices; view sync history and status.
- FR-7.4 Privacy principles (answer 54, agreed): no real name or date of birth unless needed; no answer content or looked-up words sent to the server without a published purpose and appropriate consent; users can view, export and delete their data; diagnostics stay opt-in and default off; account data is protected by strict access control.
- FR-7.5 Existing Supabase/Vercel telemetry stack audited, with a rollback strategy; no silent scope expansion; reuse of the stack for sync only after the audit (answer 50).

### FR-8. Data safety, export, import (release-blocking for D1)

- FR-8.1 A fresh install (web, Android, Windows, or other packaged target) starts correctly with empty storage.
- FR-8.2 User-initiated export produces a versioned bundle containing only the user-owned stores listed in `ARCHITECTURE_PROPOSAL_V1.1.0.md` §6 (allowlist).
- FR-8.3 Import validates format version, integrity, and structure; rejects tampered or malformed bundles without partial writes.
- FR-8.4 Import creates a backup of existing data first, requires explicit user confirmation, and detects duplicates.
- FR-8.5 Every schema change in this release has a migration with tests and a documented rollback. No change silently deletes user data.
- FR-8.6 Automatic import of existing web-origin data into a desktop app is optional and not a release gate (answer 77).

## 6. Non-functional requirements

| Category | Requirement | Source |
|---|---|---|
| Performance | Startup, JSON parse, memory budgets measured; reference device = low-mid Android + desktop | `PERFORMANCE_AUDIT.md` |
| Accessibility | WCAG 2.2 AA core flows | `UX_ACCESSIBILITY_AUDIT.md` |
| Offline | Core learning without network | Product principle |
| Privacy | Opt-in telemetry; no real names/DOB; export/delete | `PRIVACY.md`, this spec |
| Security | RLS, fail-closed gates, integrity-checked updates | `ARCHITECTURE_PROPOSAL_V1.1.0.md` |
| Maintainability | Code-structure changes (modules, TypeScript, build step) only with benchmark evidence; the deployed artifact stays self-contained unless an exception is justified | `ARCHITECTURE_PROPOSAL_V1.1.0.md` §8; DP-12, DP-13 |

---

## 7. Success measures (how we know v1.1.0 is better)

- All Python + Node test suites green; zero release-critical defects.
- WCAG 2.2 AA automated + keyboard + screen-reader checks pass on core flows.
- Measured performance within budgets on reference devices.
- PWA installs and works offline; Android `.apk`/`.aab` and Windows `.exe` build and install (and `.msi` only if PL-06 includes it); other native targets built and tested, or recorded as not shipped with reasons.
- Every exam item carries provenance; zero false "official" claims.
- Each gamification component togglable and defaults off unless evidence supports on.
- No new headwords; phrase additions pass quality review.

---

## 8. Decisions (summary; full entries in `DECISIONS_PENDING.md`)

### User decisions (recorded)
- **DP-01:** PR #90 kept open, unmodified (owner: "Keep it as it").
- **DP-15:** update notifies; user downloads; installation only after permission (answer 44).
- **DP-21:** extra stress scenarios not required (answer 76); v1.0.0 data migration not a merge precondition (answer 77).
- **DP-22:** nine-document structure (answer 78); agent may prototype and benchmark (answer 79).
- **DP-25:** telemetry retention wording kept; no scheduled purge.

### Owner decisions (none blocks planning; each lists what it blocks)
- **DP-17:** exam setup layout (prototype A recommended; B and C built and measured). Blocks B2 for the exam setup screen only.
- **DP-19:** release status of E and F (revision 4 recommendation: F mandatory-gated, because sync is in v1.1.0 scope and deferral is not allowed; E1–E3 optional; E4 post-release). Blocks the release-readiness gate only for the E items the owner decides.
- **DP-02 / DP-14a:** spending on signing or Apple enrolment. Blocks only the public signed release or macOS/iOS public distribution.
- **DP-04:** Android device model, OS, RAM. Blocks device-specific acceptance only.
- **DP-09a:** confirm rights for any external-exam source the owner holds. Default: link-only.
- **DP-20:** answers 2–38 and 80 only (not in the supplied record). Answers 58, 63, 66 and 70 are recorded and mapped.
- **DP-27:** meaning of the D/C/A selection (unresolved; descriptions not supplied).
- **DP-28:** classification of proposals that are not owner requirements (e.g. school field, auto-submit toggle, portable Windows package, gamification defaults).

### Agent decisions (evidence-based, gated)
- **DP-03:** Tauri 2, conditional on the Windows prototype (D0).
- **DP-05a:** resolved by evidence: exam results and history synced under sync opt-in with disclosure; item answers under a separate toggle, off by default.
- **DP-07:** CEFR defaults: delegated analysis (answer 67). B2 + C1 is the current shipped baseline, not an owner-approved final decision; no default change without evidence.
- **DP-08:** learner's-dictionary style plus advanced usage notes.
- **DP-09:** IELTS, TOEFL, VSTEP in scope, gated by C7; IELTS Writing excluded unless reliable.
- **DP-10:** three mock modes with shared composition rules.
- **DP-11:** measurement-first performance budgets.
- **DP-12 / DP-13:** provisional single file and JavaScript for Phase B; re-evaluated in B6 from payload evidence.
- **DP-14:** native packages per platform; feasibility allowed now, distribution gated.
- **DP-16:** Exam Engine profile design.
- **DP-18:** gamification and personalisation defaults off.
- **DP-23:** sync conflict rules per data class.
- **DP-24:** no scheduler replacement in v1.1.0 (post-release unless evidence exists).
- **DP-26:** school field as an optional proposal, not a requirement.

## 9. Evidence references

- Baseline counts: `data/vocabulary.json`, `data/phrases.json`, `data/exam-answer-keys.json` (verified by direct aggregation).
- `index.html` single-file contract and embedded data blocks (`vocabulary-data`, `phrase-data`, `exam-data` at lines 1736 / 516609 / 547044).
- Storage keys (`chuyen-anh.progress.v1`, `chuyen-anh.phrases.v1`, `chuyen-anh.exam-results.v1`, `chuyen-anh.exam-history.v1`, `chuyen-anh.cefr.v1`, `chuyen-anh.study.v1`, etc.) — `index.html` STORAGE_KEYS (~547190), STUDY_STORAGE_KEYS (~549047), PRESENTATION_STORAGE_KEY (~549470), EXAM_HISTORY_KEY (~551805).
- Exercise types and scheduler constants (`RETRIEVAL_LADDER`, `SPRINT_CONSOLIDATION_GAP`, `STATES`, `MODES`) — `index.html` lines 547045–548981.
- Existing gamification/XP/badge contract — README.md "XP, cấp độ và huy hiệu" section.
- Privacy principles — `PRIVACY.md`; telemetry opt-in — README.md "Quyền riêng tư và nhật ký chẩn đoán".
- Platform research — accessed 2026-12-02 (progressivewebapps.com, buildnatively.com, licenseseat.com, forasoft.com, newstack.dev, dev.to, sslinsights.com, daqifi/app#342).

---

**End of product specification.** Related: `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `UX_ACCESSIBILITY_AUDIT.md`, `PERFORMANCE_AUDIT.md`, `CONTENT_QUALITY_PLAN.md`, `DECISIONS_PENDING.md`.
