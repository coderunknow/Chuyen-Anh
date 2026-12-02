# Chuyên Anh — v1.1.0 Architecture Proposal

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`)
**Status:** Phase 1 planning only. No production code changes in this phase.

This document describes the current architecture, evaluates alternatives, and recommends a target architecture for v1.1.0. It is implementation-ready: module boundaries, data flow, offline model, cloud-sync design, and migration considerations are specified.

Related: `ROADMAP_V1.1.0.md` (phases/priorities), `PRODUCT_SPEC_V1.1.0.md` (requirements), `TECHNICAL_DEBT_AUDIT.md` (what to fix), `PERFORMANCE_AUDIT.md` (measured constraints), `CONTENT_QUALITY_PLAN.md` (data/content).

---

## 1. Current architecture (audited, v1.0.0)

### 1.1 Deployment unit

The entire application is a **single self-contained HTML file**, `index.html` (28,279,108 bytes ≈ 28.3 MB), containing:

- HTML shell and CSS (custom properties, light/dark themes, Classic and Modern/Studio UI on the same DOM).
- One ES module (`<script type="module" id="app-script">`, ≈ 731 KB of source) with the app logic: scheduler, session selection, exercise grading, exam parsing/grading, persistence, UI rendering, telemetry entry point.
- Three embedded JSON data blocks:
  - `<script id="vocabulary-data">` — 8,852 vocabulary entries (8,112 headwords + 740 merged word-family rows) with senses, CEFR, evidence, sources.
  - `<script id="phrase-data">` — 1,094 phrase entries.
  - `<script id="exam-data">` — 106 exams / 6,708 questions with answer keys.

No bundler, no npm build step, no external runtime fetch. The app opens directly in a browser or served statically (e.g. GitHub Pages).

### 1.2 Data model (runtime)

- Vocabulary entry: `id`, `word`, `pos`, `meaning`, `examples`, `tags`, `difficulty`, `createdAt`, `wordFamily`, `synonyms`, `antonyms`, `collocations`, `register`, `connotation`, `notes`, `sources`, `familyHead`, `senses[]` (each with `senseId`, `meaning`, `pos`, `cefr`, `evidence`, `confidence`, `sources`, `rationale`).
- Progress record (per headword): `correctCount`, `wrongCount`, `streak`, `nextReview`, `interval`, `ease`, `difficulty`; states `new`/`learning`/`weak`/`review`/`mastered`.
- Phrase progress: separate key `chuyen-anh.phrases.v1` (does not touch progress).
- Exam results: `chuyen-anh.exam-results.v1` (separate from flashcard/phrase progress).
- Storage keys: `chuyen-anh.progress.v1`, `.prefs.v1`, `.favorites.v1`, `.history.v1`, `.streak.v1`, `.study.v1`, `.flagged.v1`, `.theme.v1`, `.badges.v1`, `.cefr.v1`, `.language.v1`, `.presentation.v1`, `.telemetry`, `.telemetry-consent`.

### 1.3 Scheduler & learning

- `updateProgress(progress, correct, responseTimeMs, now)` — deterministic state/ease/interval/nextReview transitions (interval capped at 180 days).
- `isDue(progress, now)` — due iff `nextReview <= now`; never-studied `new` cards excluded.
- Session selection: `selectSession` (due/weak/new/random/favorites/mixed), `selectSprintSession` (retrieval ladder recognition→recall→spelling, consolidation gap 3, `firstPass` accuracy separated from bounded practice).
- First-look introduction of new cards before testing (not stored).

### 1.4 Exam engine

- `parseExamQuestions` and `extractExamAnswerKeys` — **protected functions** (never modify per HANDOFF rules).
- Questions carry `verificationStatus`, `sourceStatus`, `confidence`, `scorable`, `exempt`, `exemptionCategory`, `stimulusFallback`.
- Curated keys in `data/exam-curated-keys.json` (2,146 entries) bound fail-closed to `promptSha256`/`optionsSha256`; verified by `scripts/exams/verify_curated_keys.mjs`.
- 0 official answer keys cross-checked (`official_verified = 0`); all keys are reposted-transcription or curated-domain-verified, never official.
- Listening items use transcript fallback when audio is missing; `listening-audio-unavailable` flag; confidence lowered to LOW/VERY_LOW.
- Exam results stored separately; import validated before write; no exam data in telemetry.

### 1.5 Server side (optional telemetry only)

- `app.js` + `api/telemetry.js` — a plain Node.js service on Vercel (`vercel.json`, framework `node`, one route `POST /api/telemetry`).
- `supabase/migrations/20261029_telemetry_ingest.sql` + `20261031_telemetry_hardening.sql` — `telemetry` schema (not exposed via PostgREST), RLS enabled with no policies, single `security definer` ingest function, 90-day retention, rate limits (10/client/10min, 5 missing-key, 120 global).
- Telemetry is **opt-in**, max 200 entries in `localStorage`, filtered before send (no answers, typed text, IP stored, etc.).

### 1.6 CI / release

- `.github/workflows/ci.yml` — static checks (vocab/phrase/exam sync + validation), Python unit tests (360), Node app-logic tests, browser matrix (chromium/firefox/webkit × 5 shards) with Playwright + axe-core, telemetry contract tests. Immutable 40-char action SHAs; ubuntu-24.04.
- `.github/workflows/deploy.yml` — deploys only `index.html` to GitHub Pages, gated by `DEPLOY_HOLD` + `scripts/deploy_gate.py` + `scripts/app_release_gate.py`.
- `.github/workflows/release-artifacts.yml` — builds `chuyen-anh-<tag>.html/.zip/-checksums.txt` from the tagged commit.
- `DEPLOY_HOLD = v1.0.0`; `APP_VERSION = 'v1.0.0'`; v1.0.0 published and deployed.

---

## 2. What works, what is incomplete, what is undocumented (traceable inventory)

| Area | Works | Incomplete / unreliable | Documented? |
|---|---|---|---|
| Single-file runtime | Loads, runs offline, all data embedded | 28.3 MB parse/render cost unmeasured on low-end devices | Partially (README) |
| Vocabulary + scheduler | 8,852 entries; deterministic scheduler; CEFR filter | Long-term retention not empirically measured; intervals not redesigned | Yes (README, DESIGN_LOG) |
| Phrases | 1,094 entries; separate progress key | Phrase learning path separate from words (lower priority) | Yes (README) |
| Exams | 106 papers; 5,155 scored; SHA-256 curated keys | 0 official keys; 22 HTML/OCR papers need format review; transcript fallback not a full listening experience | Yes (EXAM_AUDIT_LEDGER, audits) |
| Listening | Transcript fallback; `listening-audio-unavailable` flag | No embedded audio; offline audio legality unverified | Partially (README) |
| Telemetry | Opt-in; Vercel + Supabase; RLS; 90-day retention | Scope audit pending; rollback strategy not documented | Partially (PRIVACY, README) |
| Accessibility | focus-visible, reduced motion, Classic/Modern | WCAG 2.2 AA not verified; no automated a11y in release gate | Partially |
| PWA / offline install | None (no manifest, no service worker) | Not installable; no service worker | No |
| Platform packages | None | No APK, no .exe | No |
| Accounts / sync | None (localStorage only) | Not implemented | N/A |

**Implemented but undocumented:** the exact field-level synchronization rules between `Learned_Vocabulary_List.md` → `data/vocabulary.json` → embedded HTML are documented in AGENT.md/README, but the exam archive embed pipeline (`scripts/exams/embed_archive.py`) and answer-key build pipeline are only partially summarized.

**Documented but not fully implemented:** listening module as a complete experience (transcript fallback is a documented fallback, not a substitute); IELTS four-skills support (Writing feasibility open); cloud sync/accounts (not implemented).

---

## 3. Platform strategy evaluation

### 3.1 Options considered

| Platform | Option A (recommended) | Option B | Option C |
|---|---|---|---|
| **Web (core)** | Single-file `index.html` on GitHub Pages + PWA manifest/service worker | Modular build (Vite/etc.) — rejected (adds build complexity, no benefit for a single deployable unit) | — |
| **Android** | PWA → Trusted Web Activity (TWA) APK/AAB via Bubblewrap/PWABuilder; Google Play | Capacitor/Cordova WebView wrapper | Android Studio native WebView |
| **Windows** | Tauri v2 WebView2 wrapper → `.exe` (NSIS/MSI) + portable | Electron `.exe` | WebView2-native (C#/Win32) |
| **Shared code** | Single `index.html` shared by web/Android TWA/Windows Tauri | Separate platform UIs + shared JS core | Separate codebases per platform |
| **Language** | Vanilla JavaScript (no build) | TypeScript + build step | — |

### 3.2 Evaluation criteria (measured where available)

| Criterion | Web (single-file) | Android TWA | Windows Tauri | Windows Electron |
|---|---|---|---|---|
| Runtime performance / memory | Good; one renderer | Shares Chrome (TWA) — small APK | Low; system WebView | High; bundled Chromium (~150–400 MB RAM) |
| Startup time | Fast (static HTML) | Fast (Chrome resident) | Fast (WebView2 resident) | Slower (Chromium cold start) |
| App size | 28.3 MB HTML | APK ~1–5 MB (TWA loads from URL) | ~3–10 MB | 80–150 MB |
| Offline | Yes (embedded) | Yes (cached PWA) | Yes (local HTML) | Yes |
| Native OS integration | Minimal | Good (TWA: push, caching, asset links) | Good (file system, notifications) | Full |
| Mobile suitability | Good responsive layout | Excellent (full-screen) | N/A | N/A |
| Accessibility | Browser a11y + WCAG work | Inherits Chrome a11y | WebView2 a11y | Chromium a11y |
| Security / updates | GitHub Pages HTTPS | Play signing + asset links | Code signing / SmartScreen | Code signing / SmartScreen |
| DX / testability | No build; existing tests | Build tooling (Bubblewrap) | Rust toolchain | Node ecosystem |
| Maintenance burden | Low | Low (reuses web) | Medium (Rust + webview drift) | Medium (Chromium updates) |
| Distribution cost | Free (Pages) | $25 one-time Play fee | Free (direct download) | Free (direct) |
| Code signing | N/A | Play signing managed | Required for clean Windows | Required for clean Windows |

Sources (accessed 2026-12-02): progressivewebapps.com (TWA/Bubblewrap/PWABuilder, Play $25 one-time, Android 16 API 36 from 2026-08-31), buildnatively.com, licenseseat.com (Tauri vs Electron sizes/RAM), forasoft.com, newstack.dev, dev.to + sslinsights.com + daqifi/app#342 (code signing: Trusted Signing ~$10/mo US/CA, OV ~$200–400/yr, EV no instant SmartScreen since 2024, certs capped at 459 days since 2026-02-27, MSIX Store re-signing free individual).

### 3.3 Recommendation

**Web core (kept):** single-file `index.html` + PWA manifest + service worker. Rationale: zero build, single deployable unit, works offline, already deployed; the cost is the 28.3 MB parse which is a performance workstream (`PERFORMANCE_AUDIT.md`), not a reason to rebuild.

**Android (priority):** PWA → TWA via Bubblewrap/PWABuilder, publish to Google Play. Rationale: reuses the web app unchanged (no new UI code), smallest APK, Chrome keeps the engine updated, Play Store distribution, $25 one-time fee. Requires HTTPS (Pages, satisfied) and `/.well-known/assetlinks.json`.

**Windows:** Tauri v2 wrapper loading the local `index.html`, WebView2 runtime, NSIS/MSI installer producing `.exe` (+ portable option). Rationale: 3–10 MB vs Electron's 80–150 MB and 150–400 MB RAM, which matters for the product's memory-efficiency priority and lower-end devices; auto-update plugin supports notify-then-install. Trade-off: introduces a Rust build chain and three-webview testing (WebView2/WKWebView/WebKitGTK) — acceptable because Windows is the only desktop target initially. If the Rust toolchain is unacceptable, fall back to a WebView2-native wrapper or Electron with size/RAM accepted.

**Shared codebase:** the single `index.html` is the shared UI/logic; platform wrappers are thin (TWA launcher, Tauri webview loader). No separate platform UIs.

**Language:** stay with vanilla JavaScript. Do not add TypeScript/build unless modularization work (Section 6) demonstrates a real benefit; adding a build step contradicts the "single deployable file" contract and the no-production-dependency rule for Phase 1.

---

## 4. Recommended target architecture

```
┌─────────────────────────────────────────────────────────────┐
│ Platform shells (thin, no UI logic)                          │
│  Web:       index.html @ GitHub Pages (+ PWA)               │
│  Android:   TWA wrapper → index.html URL (Bubblewrap/PWA)   │
│  Windows:   Tauri v2 WebView2 → local index.html (.exe)     │
└─────────────────────────────────────────────────────────────┘
                              │ loads
┌─────────────────────────────────────────────────────────────┐
│ Shared application (single-file index.html)                 │
│  ├─ UI shell: Classic + Modern/Studio (same DOM)            │
│  ├─ Learn engine: scheduler, sessions, 8 exercise types     │
│  ├─ Exam engine: parse/grade (protected), curated keys      │
│  ├─ Persistence: localStorage keys (progress, phrases, …)   │
│  ├─ PWA: manifest + service worker (offline, installable)   │
│  └─ Telemetry: opt-in, local-only unless consent            │
└─────────────────────────────────────────────────────────────┘
                              │ optional sync (opt-in)
┌─────────────────────────────────────────────────────────────┐
│ Cloud (Supabase) — accounts + sync, opt-in                  │
│  └─ Vercel function /api/telemetry → telemetry schema       │
└─────────────────────────────────────────────────────────────┘
```

### 4.1 Module boundaries (within index.html)

| Module | Responsibility | Can be tested standalone |
|---|---|---|
| Data layer | Embedded JSON blocks; load + sanitize; schema validation | Yes (Node) |
| Vocabulary engine | senses, CEFR filter, search, family folding | Yes (Node) |
| Scheduler | `updateProgress`, `isDue`, `ensureProgress`, `createInitialProgress` | Yes (Node) |
| Session engine | `selectSession`, `selectSprintSession`, first-look, practice queue | Yes (Node) |
| Exercise engine | 8 types, answer normalization, grading, distractors | Yes (Node) |
| Exam engine | `parseExamQuestions` (protected), `extractExamAnswerKeys` (protected), `gradeExamQuestion`, result schema | Yes (Node) |
| Persistence | `readJson`/`writeJson`/`memorySafeStorage`, staged writes, import/export validation | Yes (Node) |
| UI shell | Classic/Modern theming, focus, reduced motion, language | Browser tests |
| PWA shell | manifest, service worker, offline cache | Browser |
| Telemetry | opt-in consent, filtered payload, Vercel POST | Contract tests (Node) |

### 4.2 Data flow

- **Read:** embedded JSON blocks → in-memory indexes → UI. No network for content.
- **Write (learning):** mutations staged via `createWriteStaging`/`commitStagedWrites` → `localStorage` single-key writes; write result checked (report failure, never claim success on failed write).
- **Write (exam):** results appended to `chuyen-anh.exam-results.v1`; history trimmed to 50; merge trims + prunes; import validated before write, never overwrites good backup.
- **Sync (future, opt-in):** local-first; on consent, deltas pushed to Supabase; conflicts resolved by last-write-wins with user-visible resolution for divergent progress; user can pause/disable/export/delete.
- **Telemetry:** opt-in toggle; max 200 entries; filtered payload; POST to `/api/telemetry`; fail-soft (keep locally on failure).

---

## 5. Offline model

- All content (vocabulary, phrases, exams) is embedded in `index.html`; fully offline by design.
- PWA service worker caches `index.html` so an installed PWA launches offline.
- Listening audio: not currently embedded. Offline audio supported **only** where redistribution/licensing permits; otherwise audio is streamed from the source URL when online, and transcript fallback is used offline with a clear "audio unavailable" label.
- Exam data is read-only in the app; no exam content is sent to telemetry or sync.

---

## 6. Modularization considerations (refactoring principles)

The mandate forbids refactoring for aesthetics. A future modular split (extracting the ES module from `index.html` into separate `.js`/`.css` files + a build step) is **only** justified if:

1. A measured benefit exists (e.g. parse-time improvement on low-end devices, or team velocity), and
2. The single-file deployable contract can be preserved (a build step re-bundles into one `index.html` for deployment), and
3. Regression tests prove identical behavior, and
4. Rollback is trivial (redeploy the previous `index.html`).

Current recommendation: **do not modularize in v1.1.0.** Keep the single file; optimize within it (code splitting at load time, lazy indexes) if performance data demands it. This preserves the existing stable deployment and avoids introducing a build toolchain (no new production dependency, per Phase 1 rules).

---

## 7. Cloud-sync design (optional, opt-in)

### 7.1 Scope (recommended)

Synced data (user-selectable): vocabulary progress, phrase progress, favorites, flags, study config, CEFR selection, theme/language/presentation preferences.
Not synced: exam content (read-only, embedded), telemetry (local-only), raw exam results (recommend syncing only if user opts in; store separately).

### 7.2 Architecture

- Local-first: all writes hit `localStorage` immediately; app works offline.
- On sign-in + opt-in sync: deltas pushed to Supabase (existing stack, audited).
- Schema: existing Supabase telemetry migrations are for telemetry only; new learning-sync tables would need new migrations with RLS, row-level ownership (`auth.uid()`), and no `anon`/`authenticated` schema exposure (following the telemetry pattern: schema not exposed, single security-definer function).
- Conflict resolution: last-write-wins by `updatedAt`; divergent progress (same item updated on two devices offline) flagged for user choice.
- Rate limits, backups, and 90-day-style retention policy to be defined (roll-back strategy: disable sync, keep local data as source of truth).

### 7.3 Rollback strategy

- Sync is opt-in and disable-able at any time; disabling stops new pushes and leaves local data intact.
- Local `localStorage` remains the authoritative source until the user explicitly trusts sync.
- Export/import (JSON v1) provides an independent escape hatch outside Supabase.
- Existing telemetry stack is not expanded to learning data without a separate privacy review.

---

## 8. Migration considerations

v1.0.0 → v1.1.0:

- **Storage format:** v1 keys unchanged; v1.1.0 may add optional keys (e.g. sync consent, CEFR version). Old clients ignore unknown keys; new clients sanitize missing/corrupt keys to defaults (existing `sanitizeCefrSelection`, `sanitizeStudyConfig` pattern).
- **Data migration:** not a hard merge gate (per mandate). Provide export/import; one-time optional migration only where a concrete material risk is identified. No automatic migration of every v1.0.0 record required.
- **Exam data:** schema unchanged; curated keys stay SHA-256 bound; no re-scoring without evidence + regression tests.
- **Deploy:** `DEPLOY_HOLD` and release gates unchanged unless the user approves (PR #90/#91 context documented).

---

## 9. Risks (summary; full detail in RISK_REGISTER.md)

- Introducing a build toolchain (TypeScript/bundler) breaks the single-file contract and adds maintenance — mitigated by not modularizing in v1.1.0.
- Tauri Rust toolchain adds a new skill/dependency — mitigated by evaluating WebView2-native fallback.
- Unsigned Windows `.exe` triggers SmartScreen — mitigated by code-signing evaluation + user disclosure.
- Android TWA requires domain verification (assetlinks.json) and Play account — mitigated by early setup.
- Cloud sync scope creep / privacy risk — mitigated by opt-in scope + audit + rollback.

---

## 10. Evidence references

- `index.html`: 28,279,108 bytes; `APP_VERSION = 'v1.0.0'` (line 547074); embedded blocks at lines 1736 / 516609 / 547044.
- Storage keys & scheduler: `index.html` lines 547045–548981 (`STATES`, `MODES`, `STORAGE_KEYS`, `STUDY_STORAGE_KEYS`, `updateProgress`, `isDue`, `selectSession`, `selectSprintSession`, `RETRIEVAL_LADDER`, `SPRINT_CONSOLIDATION_GAP`).
- Exam engine & protected parsers: `index.html` + `data/exam-answer-keys.json`, `data/exam-curated-keys.json`; `scripts/exams/verify_curated_keys.mjs`; `parseExamQuestions`/`extractExamAnswerKeys` protected per HANDOFF_NEXT_AGENT.md §2.2.
- Telemetry: `api/telemetry.js`, `app.js`, `vercel.json`, `supabase/migrations/20261029_telemetry_ingest.sql`, `20261031_telemetry_hardening.sql`; `PRIVACY.md`; README "Quyền riêng tư".
- CI/deploy: `.github/workflows/ci.yml`, `deploy.yml`, `release-artifacts.yml`; immutable 40-char SHAs enforced by `tests/test_deploy_gate.py` and `tests/test_ci_workflow_integrity.js`.
- Counts: `data/vocabulary.json` (8,852 / 8,112 heads / 740 merged), `data/phrases.json` (1,094), `data/exam-answer-keys.json` (106 / 6,708 / 5,155 / 1,553).
- Platform research (accessed 2026-12-02): progressivewebapps.com, buildnatively.com, licenseseat.com, forasoft.com, newstack.dev, dev.to/christoskv, sslinsights.com, daqifi/app#342.

---

**End of architecture proposal.** Related: `TECHNICAL_DEBT_AUDIT.md`, `PERFORMANCE_AUDIT.md`, `ROADMAP_V1.1.0.md`.
