# Chuyên Anh — v1.1.0 Product Specification

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`, `index.html` 28,279,108 bytes)
**Status:** Phase 1 planning only. No product behavior changes in this phase.

This specification describes the user-facing product for v1.1.0. It is grounded in the audited v1.0.0 product (`ARCHITECTURE_PROPOSAL_V1.1.0.md` describes current implementation; `UX_ACCESSIBILITY_AUDIT.md` describes current UX defects). Where a requirement changes current behavior, the change and its rationale are noted.

---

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
- **Windows:** `.exe` installer + portable option (Tauri v2 WebView2 wrapper recommended; Electron alternative if size/RAM tolerance changes). `.exe` asset in the eventual v1.1.0 GitHub Release.
- **Update policy:** notify the user of an available update; install only after explicit user permission; integrity verification + rollback.
- **Accessibility:** WCAG 2.2 AA on core flows (learn, exam practice, settings); keyboard-only navigation; focus visibility; reduced motion.
- **Performance:** measured baseline + budgets for startup, memory, JSON parse; optimization of the largest bottlenecks.
- **Vocabulary:** quality audit (CEFR, definitions, Vietnamese translation accuracy — no invented glosses); **no new headwords**.
- **Phrase bank:** add idioms, phrasal verbs, collocations; organize by topic/skill/exam relevance; no low-quality filler.
- **Exams:** provenance for all items; curated answer keys stay SHA-256 bound; never label unverified material official; 2020+ priority.
- **Listening:** play available audio with provenance/licensing; transcript fallback clearly labeled; offline audio only where redistribution is permitted.
- **Answer explanations:** editorial or source-backed; no unverified AI explanations as authoritative.
- **Scoring integrity:** fix objectively demonstrated defects; change semantics only with evidence + regression tests; preserve transcript-fallback LOW-confidence semantics.
- **Personalization:** spaced-repetition-style queue extending the existing scheduler; user can disable/adjust.
- **Gamification:** XP/levels/badges/streaks each individually toggleable; none forced.
- **Statistics:** only actionable metrics.
- **Privacy:** optional accounts, opt-in sync, data export/deletion, local vs sync vs diagnostics clearly distinguished.

### Out of scope for v1.1.0 (explicit)

- New vocabulary headwords (phrase additions OK).
- New exercise types (improve the existing eight first).
- Teacher/classroom management.
- Mandatory account creation or cloud sync.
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

1. User picks a paper (filter by year 2020+, province, unit, skill); sees provenance badge (reposted, not official; year; source).
2. Timed or untimed mode (configurable; pause/resume; auto-submit option).
3. Answers hidden until submit; listening items play audio if available, otherwise transcript fallback labeled.
4. On submit: score shown as `earned / scorable-denominator`, exemption breakdown, per-item review with key status and confidence.
5. Result saved to `chuyen-anh.exam-results.v1` (separate from flashcard progress); user can view/delete/export.

### J4. Cloud sync (deferred beyond v1.1.0)

Cloud synchronization is **deferred beyond v1.1.0** (`DECISIONS_PENDING.md` DP-05) and is not an implementation commitment for this release. Core learning remains fully functional signed out with data in `localStorage`. If revisited in a later roadmap:

1. User opts in to account (email or provider sign-in — method TBD).
2. User selects which data to sync (progress, flags, prefs — not exam content; not telemetry).
3. Sync is opt-in and can be paused/disabled; user can export or delete account data.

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

- FR-2.1 Web: PWA manifest + service worker; installable; works offline.
- FR-2.2 Android: installable APK/AAB (TWA) from Google Play; core flows work offline.
- FR-2.3 Windows: `.exe` installer + portable option; `.exe` asset in the eventual release.
- FR-2.4 Update: notification only; install after explicit permission; SHA-256 integrity check; rollback on failure.
- FR-2.5 Code-signing decision documented; unsigned `.exe` SmartScreen behavior disclosed.

### FR-3. Accessibility (WCAG 2.2 AA target)

- FR-3.1 Keyboard-only navigation of core flows; visible focus; logical focus order.
- FR-3.2 Color contrast ≥ 4.5:1 normal text / 3:1 large text (AA); non-text contrast 3:1.
- FR-3.3 All interactive controls have accessible names; semantic structure; ARIA where native HTML is insufficient.
- FR-3.4 `prefers-reduced-motion` honored; motion zero-duration when enabled.
- FR-3.5 Text scaling and 320px-wide equivalent reflow; touch targets ≥ 24×24 CSS px (WCAG 2.2 AA Target Size Minimum, with the spec's spacing exceptions); 44×44 CSS px is a recommended mobile-usability target, not the AA minimum.
- FR-3.6 Error identification + suggestions in the user's language.

### FR-4. Vocabulary & phrases

- FR-4.1 No new headwords added in v1.1.0.
- FR-4.2 CEFR audit per sense; definitions precise, level-appropriate, consistent style.
- FR-4.3 Vietnamese translation audit: no invented glosses, no phonetic substitutes (e.g. no "các-bon"); defective glosses removed or flagged, never replaced by another invention.
- FR-4.4 Phrase bank: add idioms/phrasal verbs/collocations; organized by topic/skill/exam; no low-quality filler.
- FR-4.5 Every suspicious translation and CEFR class logged with disposition in `CONTENT_QUALITY_PLAN.md`.

### FR-5. Exams & assessment

- FR-5.1 Every exam item retains provenance: source/page, publisher, year, region, retrieval date, reliability, verification status, copyright/redistribution status, modifications.
- FR-5.2 No item labeled `official_verified` without an official primary source (currently 0).
- FR-5.3 Curated answer keys SHA-256 bound to `promptSha256`/`optionsSha256`; fail-closed verification.
- FR-5.4 Filtering by year, region, exam, skill; review flagged questions; redo incorrect; mock profiles; per-section timing; configurable timer (authentic/custom/disabled; pause/resume).
- FR-5.5 Score = earned / scorable denominator; exempt items never in the objective denominator; advisory rubric for open-ended writing.
- FR-5.6 Listening audio played when available and licensed; transcript fallback labeled; offline audio only where redistribution permitted.
- FR-5.7 Mock exams generated from profiles are **not** labeled official; label as "tự tổng hợp" / "assembled from practice papers".

### FR-6. Personalization & gamification

- FR-6.1 Spaced-repetition-style review queue built on the existing scheduler; user can disable/adjust.
- FR-6.2 Each gamification component (XP, levels, badges, streaks, leagues, animations) has an individual on/off toggle; none forced on.
- FR-6.3 No XP inflation; no rewards disconnected from actual learning; no manipulative streaks/notifications.
- FR-6.4 Statistics limited to actionable metrics (weak skills, due count, accuracy trend, next session plan).

### FR-7. Accounts, sync, privacy

Cloud sync is **deferred beyond v1.1.0** (`DECISIONS_PENDING.md` DP-05); core learning remains fully functional signed out.

- FR-7.1 Accounts optional; core learning fully functional signed out.
- FR-7.2 Sync opt-in; user selects data scope; conflict resolution documented (applies only if sync is reintroduced in a later roadmap).
- FR-7.3 Sign-out, data export, account deletion, session management available **if accounts are introduced in a later roadmap**; while cloud sync remains deferred (DP-05), these controls are not v1.1.0 requirements and no account-deletion decision is needed for this release.
- FR-7.4 No real name/DOB required; telemetry opt-in; local/sync/diagnostics distinguished.
- FR-7.5 Existing Supabase/Vercel telemetry stack audited with rollback strategy; no silent scope expansion.

---

## 6. Non-functional requirements

| Category | Requirement | Source |
|---|---|---|
| Performance | Startup, JSON parse, memory budgets measured; reference device = low-mid Android + desktop | `PERFORMANCE_AUDIT.md` |
| Accessibility | WCAG 2.2 AA core flows | `UX_ACCESSIBILITY_AUDIT.md` |
| Offline | Core learning without network | Product principle |
| Privacy | Opt-in telemetry; no real names/DOB; export/delete | `PRIVACY.md`, this spec |
| Security | RLS, fail-closed gates, integrity-checked updates | `ARCHITECTURE_PROPOSAL_V1.1.0.md` |
| Maintainability | Single shared codebase; no unneeded abstractions | `ARCHITECTURE_PROPOSAL_V1.1.0.md` |

---

## 7. Success measures (how we know v1.1.0 is better)

- All Python + Node test suites green; zero release-critical defects.
- WCAG 2.2 AA automated + keyboard + screen-reader checks pass on core flows.
- Measured performance within budgets on reference devices.
- PWA installs and works offline; Android `.apk`/`.aab` and Windows `.exe` build and install.
- Every exam item carries provenance; zero false "official" claims.
- Each gamification component togglable and defaults off unless evidence supports on.
- No new headwords; phrase additions pass quality review.

---

## 8. Open product decisions and settled recommendations

### Decisions awaiting owner input (not implemented in this PR; no spending or credentials created here)

- **DP-02 — Windows code-signing / distribution route.** Spending, registration, and signing credentials remain owner-controlled. Options: Microsoft Store MSIX (free, Store re-signs), Azure Artifact Signing (~$10/mo, US/Canada eligibility), OV (~$200–400/yr), or unsigned-with-disclosure. Decision needed in Phase D, before any `.exe` is built.
- **DP-04 — Android test device model/version/RAM.** Required to validate the low-end performance baseline and sign off the Android package. Blocks only device-specific Android acceptance; unrelated web work is not blocked.
- **DP-03 awareness — Windows framework (Tauri v2 conditional).** Agent-recommended (Tauri v2 WebView2, subject to a working Windows prototype and storage-migration verification; WebView2-native fallback). Not a blocker for Phase A/B web work.

### Settled agent recommendations (approved planning decisions, not pending user input)

Recorded in `DECISIONS_PENDING.md`; implemented only after roadmap approval, not awaiting a fresh user decision:

- **DP-05 — Cloud sync deferred beyond v1.1.0.** Not an implementation commitment; not pending for this release. No auth provider, sync scope, conflict-resolution, or account-deletion decision is needed for v1.1.0.
- **DP-07 — CEFR default levels:** B2 + C1 default, C2 optional, "Chưa phân loại" never auto-on.
- **DP-08 — English-definition style:** learner's-dictionary style, concise and level-appropriate.
- **DP-09 — External examinations:** IELTS/TOEFL/VSTEP deferred beyond v1.1.0; IELTS Writing excluded unless defensible scoring validity is established.
- **DP-10 — Mock-exam composition rules:** source IDs, duplicate prevention, per-section timing, earned/scorable denominator, exemptions never in denominator, "assembled practice material — not official" labeling, provenance display.
- **DP-11 — Performance budgets:** measurement-first; provisional budgets confirmed or adjusted in Phase A after baseline measurement.

### Documented disposition (no action by this PR)

- **DP-01 — PR #90:** recommend closing as abandoned (intent covered by merged PR #91; its diff regresses the release gate). Closing is a user action; PR #90 is not closed by PR #102.

---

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
