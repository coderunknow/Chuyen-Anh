# Chuyên Anh — v1.1.0 Architecture Proposal

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`)
**Branch:** `arena/f399620a-chuyen-anh` (PR #102 open, unmerged)
**Status:** Phase 1 planning only. No production code changes in this phase.

This document describes the current architecture, evaluates alternatives, and recommends a target architecture for v1.1.0. It is implementation-ready: module boundaries, data flow, offline model, PWA design, cloud-sync design, and migration considerations are specified.

Related: `ROADMAP_V1.1.0.md` (phases/priorities/readiness levels), `PRODUCT_SPEC_V1.1.0.md` (requirements), `TECHNICAL_DEBT_AUDIT.md` (what to fix), `PERFORMANCE_AUDIT.md` (measured constraints), `CONTENT_QUALITY_PLAN.md` (data/content).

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

**Important constraint:** the project's `static-app` validation prohibits certain HTML constructs (notably `<link>` tags for external assets, per `branding/README.md`). Any PWA supporting assets must be introduced without violating the single-file application-logic contract; see §4.3.

### 1.2 Data model (runtime)

- Vocabulary entry: `id`, `word`, `pos`, `meaning`, `examples`, `tags`, `difficulty`, `createdAt`, `wordFamily`, `synonyms`, `antonyms`, `collocations`, `register`, `connotation`, `notes`, `sources`, `familyHead`, `senses[]` (each with `senseId`, `meaning`, `pos`, `cefr`, `evidence`, `confidence`, `sources`, `rationale`).
- Progress record (per headword): `correctCount`, `wrongCount`, `streak`, `nextReview`, `interval`, `ease`, `difficulty`; states `new`/`learning`/`weak`/`review`/`mastered`.
- Phrase progress: separate key `chuyen-anh.phrases.v1` (does not touch progress).
- Exam results: `chuyen-anh.exam-results.v1` (separate from flashcard/phrase progress).
- User-owned learning/preference stores (in scope for export/import and migration): `chuyen-anh.progress.v1`, `chuyen-anh.phrases.v1`, `chuyen-anh.exam-results.v1`, `chuyen-anh.exam-history.v1`, `chuyen-anh.favorites.v1`, `chuyen-anh.history.v1`, `chuyen-anh.streak.v1`, `chuyen-anh.study.v1`, `chuyen-anh.flagged.v1`, `chuyen-anh.badges.v1`, `chuyen-anh.cefr.v1`, `chuyen-anh.theme.v1`, `chuyen-anh.language.v1`, `chuyen-anh.presentation.v1`.
- Diagnostic / consent / transient (excluded from learning-record migration; consent never changed silently): `chuyen-anh.telemetry.v1`, `chuyen-anh.telemetry-consent.v1`, and the transient probe `__chuyen-anh.import.probe`.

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
| Accounts / sync | None (localStorage only) | Not implemented; deferred beyond v1.1.0 | N/A |

**Implemented but undocumented:** the exact field-level synchronization rules between `Learned_Vocabulary_List.md` → `data/vocabulary.json` → embedded HTML are documented in AGENT.md/README, but the exam archive embed pipeline (`scripts/exams/embed_archive.py`) and answer-key build pipeline are only partially summarized.

**Documented but not fully implemented:** listening module as a complete experience (transcript fallback is a documented fallback, not a substitute); IELTS four-skills support (Writing feasibility open); cloud sync/accounts (not implemented; deferred).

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
| Distribution cost | Free (Pages) | $25 one-time Play fee (eligibility gated) | Free (direct download) | Free (direct) |
| Code signing | N/A | Play signing managed | Required for clean Windows | Required for clean Windows |

Sources (accessed 2026-12-02): progressivewebapps.com (TWA/Bubblewrap/PWABuilder, Play $25 one-time, Android 16 API 36 from 2026-08-31), buildnatively.com, licenseseat.com (Tauri vs Electron sizes/RAM), forasoft.com, newstack.dev, dev.to + sslinsights.com + daqifi/app#342 (code signing: Trusted Signing ~$10/mo US/CA, OV ~$200–400/yr, EV no instant SmartScreen since 2024, certs capped at 459 days since 2026-02-27, MSIX Store re-signing free individual).

### 3.3 Recommendation

**Web core (kept):** single-file `index.html` + PWA manifest + service worker. Rationale: zero build, single deployable unit, works offline, already deployed; the cost is the 28.3 MB parse which is a performance workstream (`PERFORMANCE_AUDIT.md`), not a reason to rebuild.

**Android (priority):** PWA → TWA via Bubblewrap/PWABuilder, publish to Google Play (eligibility gated — see DP-04). Rationale: reuses the web app unchanged, smallest APK, Chrome keeps the engine updated, Play Store distribution, $25 one-time fee. Requires HTTPS (Pages, satisfied) and `/.well-known/assetlinks.json`. **A website content update does not require a new APK/AAB; only wrapper changes require a new package.**

**First-launch connectivity (Finding A):** the TWA opens the hosted `index.html` URL, so the service-worker cache cannot help before that URL has been fetched once. The first TWA launch (and first PWA install) requires Internet connectivity for bootstrap and complete cache warm-up; the app is offline-ready only after all required resources are cached successfully. A hosted TWA is insufficient if the product requires offline operation on the very first launch — in that case evaluate a locally bundled Android alternative. Subsequent launches work offline (airplane mode) from the verified cache.

**Windows:** Tauri v2 wrapper loading the local `index.html`, WebView2 runtime, NSIS/MSI installer producing `.exe` (+ portable option). Rationale: 3–10 MB vs Electron's 80–150 MB and 150–400 MB RAM, which matters for the memory-efficiency priority. Trade-off: introduces a Rust build chain. Conditional on an actual Windows prototype and storage-migration verification (see §5). If Rust is unacceptable, fall back to WebView2-native.

**Shared codebase:** the single `index.html` is the shared UI/logic; platform wrappers are thin (TWA launcher, Tauri webview loader). No separate platform UIs.

**Language:** stay with vanilla JavaScript. Do not add TypeScript/build unless modularization work justifies it; adding a build step contradicts the "single deployable file" contract.

---

## 4. Recommended target architecture

```
┌─────────────────────────────────────────────────────────────┐
│ Platform shells (thin, no UI logic)                          │
│  Web:       index.html @ GitHub Pages (+ PWA assets)        │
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
                              │ optional sync (deferred beyond v1.1.0)
┌─────────────────────────────────────────────────────────────┐
│ Cloud (Supabase) — accounts + sync, opt-in, NOT a v1.1.0    │
│         implementation commitment (DP-05, deferred)         │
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
- **Sync (future, opt-in, deferred):** local-first; on consent, deltas pushed to Supabase; conflicts resolved by last-write-wins with user-visible resolution; user can pause/disable/export/delete.
- **Telemetry:** opt-in toggle; max 200 entries; filtered payload; POST to `/api/telemetry`; fail-soft (keep locally on failure).

---

## 4.3 PWA design (technically valid within static-app constraints)

The application logic remains in `index.html`. A PWA requires three supporting static assets served alongside `index.html`:

- `manifest.webmanifest` — web app manifest (name, icons, start_url, display).
- `service-worker.js` — service worker for caching and offline recovery.
- Icon files (PNG/SVG) referenced by the manifest.

**Static-app constraint:** the existing `static-app` tests prohibit certain HTML constructs (notably `<link>` tags for external assets, per `branding/README.md`). Therefore:

- The PWA manifest and service worker must be wired without adding forbidden `<link>`/`<script>` external references to `index.html` unless the static-app validation rules are explicitly updated to permit them.
- **Recommended approach:** update the static-app validation rules to allow the specific, necessary PWA supporting assets (manifest, service worker, icons) as an explicit exception to the single-file rule, while keeping all application logic in `index.html`. Do **not** use an unverified data-URI workaround and do **not** silently weaken existing tests.
- Document that a PWA deployment requires supporting static assets even though the application logic remains single-file.

**Service worker requirements (cache the complete application, not a shell):**

- **Complete-cache installation:** cache the entire `index.html` plus every PWA asset required to launch and run the app offline (manifest, service worker, icons) as one coherent offline application on install. There are no separate runtime payloads to fetch — `index.html` embeds all vocabulary, phrases, and exam data.
- **All-or-nothing installation:** treat cache installation as successful only when every required resource has been fetched and verified. Do not activate a new cache version until its required resources are available and verified.
- **Preserve the working cache:** do not activate a new cache version until its resources are verified; if an update fails, preserve the previous working cache so the user keeps a usable application.
- **Quota and failure handling:** explicitly handle storage-quota errors, browser cache eviction, missing cache entries, and interrupted downloads. If the complete document cannot be cached, show an honest recovery/online-required state — never label the installation offline-ready, and never leave the user with a half-empty shell.
- **No guaranteed persistence:** do not claim guaranteed offline persistence beyond what browser storage actually provides; document that cached data may be evicted under storage pressure.
- **Activation:** activate the new worker and claim clients only after verification; delete obsolete caches.
- **Versioning:** cache key tied to `APP_VERSION`/cache version; bump on each deploy so users get the updated shell.
- **First-install network:** the first PWA install (and the first TWA launch) requires network to fetch `index.html` and assets; subsequent launches can be offline from cache after successful warm-up.
- **Offline launch test:** verify the app launches and core flows (flashcard review, exam reading) work offline after successful caching.
- **Failed-update recovery:** if a service-worker update fails, the previous cached version remains usable; the update is retried on next load.
- **Single-file contract preserved:** do not silently introduce data splitting, external runtime fetches, a bundler, or a new deployment architecture. Any such change requires measured justification and explicit documentation of the single-file trade-off.

**Objective acceptance criteria (PWA/offline):**
- **Successful full-cache installation:** installing the PWA/TWA caches `index.html` and all required PWA assets; installation is reported successful only when every required resource is present and verified.
- **Offline launch:** after warm-up, the app launches in airplane mode and core flows (flashcard review, exam reading) work from cache.
- **Cache failure:** if the initial download or cache warm-up fails, the app shows an online-required/recovery state with retry; it never claims offline-ready and never shows a half-empty shell.
- **Update failure:** if a service-worker update fails, the previous cached version remains usable and the update is retried on next load.
- **Recovery:** a failed or interrupted update never leaves the user without a usable application; the last verified cache is preserved.

---

## 4.4 Platform updates

Distinct update behavior per platform; **every platform notifies before installing updates; no silent installation**; integrity verification and recovery from interrupted/failed updates:

| Platform | Update mechanism | Wrapper vs. content |
|---|---|---|
| **Web (GitHub Pages)** | Service-worker update lifecycle: new `index.html` detected on load, cached, activated on next visit | Content updates are immediate (same URL); no wrapper |
| **Android TWA** | Website content updates via the cached PWA (no new APK required); native wrapper updates via a new APK/AAB through Play Store | A website change does **not** require a new APK/AAB |
| **Windows Tauri** | Signed application-package update (new `.exe`/MSI), user-notified before install | Wrapper + content update together |

**Integrity & recovery:** each platform verifies the package/hash before installing; if an update is interrupted or fails, the previous installed version remains usable and the update is retried; the user is notified of success or failure.

---

## 4.5 Module boundaries (within index.html)

[Content consolidated into §4.1 above.]

---

## 4.6 Data flow

[Content consolidated into §4.2 above.]

---

## 5. Offline model

- All content (vocabulary, phrases, exams) is embedded in `index.html`; fully offline by design once cached.
- PWA service worker caches the complete `index.html` plus required PWA assets so an installed PWA launches offline **after successful warm-up**. The app is offline-ready only when every required resource has been fetched and verified; the first install/launch requires network for bootstrap (see Finding A). Until warm-up succeeds, the app shows an online-required/recovery state, never an offline-ready claim.
- Listening audio: not currently embedded. Offline audio supported **only** where redistribution/licensing permits; otherwise audio is streamed from the source URL when online, and transcript fallback is used offline with a clear "audio unavailable" label.
- Exam data is read-only in the app; no exam content is sent to telemetry or sync.

---

## 6. Tauri + data migration (storage-origin risk)

This is a **critical risk**: GitHub Pages serves `index.html` from `https://coderunknow.github.io/Chuyen-Anh/` (an `https://` web origin), while Tauri on Windows loads `index.html` from a local application origin (typically `file://` or a Tauri custom scheme). Browsers scope `localStorage` by origin, so **progress stored on the web is not automatically accessible to Tauri**, and vice versa. Never assume Windows Tauri can automatically access browser progress.

### Migration design

**Authoritative storage-key inventory (from current `index.html`).**

User-owned learning/preference stores — included in the versioned export/import allowlist:
- `chuyen-anh.progress.v1` (flashcard progress)
- `chuyen-anh.phrases.v1` (phrase progress)
- `chuyen-anh.exam-results.v1` (exam results — kept separate from flashcard/phrase progress)
- `chuyen-anh.exam-history.v1` (exam attempt history — separate from the v1 flashcard backup contract)
- `chuyen-anh.favorites.v1`
- `chuyen-anh.history.v1` (session history)
- `chuyen-anh.streak.v1`
- `chuyen-anh.study.v1` (study configuration)
- `chuyen-anh.flagged.v1` (flagged items)
- `chuyen-anh.badges.v1`
- `chuyen-anh.cefr.v1`
- `chuyen-anh.theme.v1`
- `chuyen-anh.language.v1`
- `chuyen-anh.presentation.v1`

Excluded from learning-record migration (diagnostic / consent / transient — never silently migrated, consent never changed):
- `chuyen-anh.telemetry.v1` (telemetry — diagnostic, local-only)
- `chuyen-anh.telemetry-consent.v1` (consent state — respected, not overwritten by migration)
- `__chuyen-anh.import.probe` (transient probe — not user-owned state)

**Allowlist rule:** exactly the user-owned stores above are exported/imported. Every other key is excluded by design; migration must not silently discard or adopt an unknown key.

- **Versioned export/import format:** export bundle carries a format version, source origin, timestamp, and the allowlisted user-owned stores only.
- **Integrity validation:** validate the import bundle schema and checksums before applying; reject corrupt or tampered bundles.
- **Backup before import:** automatically back up the current `localStorage` state (all stores) before overwriting; restore the backup on failure.
- **Conflict handling:** if the same store exists in both source and target, prompt the user with explicit conflict options (keep local, keep imported, merge where safe) rather than silently overwriting.
- **Duplicate detection:** detect duplicate progress records (e.g. same headword ID from different origins) and present them for user resolution.
- **Explicit user confirmation:** import/migration only proceeds after explicit user confirmation; never automatic; never overwrite local progress silently.
- **Recovery & rollback:** keep the pre-import backup available for restore; document rollback steps.
- **Exam results preserved separately:** exam results (`chuyen-anh.exam-results.v1`) and exam history (`chuyen-anh.exam-history.v1`) remain distinct from flashcard/phrase progress throughout migration; they are never merged into the flashcard progress store.
- **Tests to be written (gate for migration acceptance):**
  - Prove every user-owned key in the allowlist is preserved (values round-trip intact).
  - Prove no excluded key (telemetry, consent, probe) is migrated or adopted.
  - Prove no unknown key is silently discarded or written.
  - Test both directions: web → Tauri and Tauri → web.
  - Corruption: malformed or tampered import bundle is rejected.
  - Partial import: a bundle missing some allowlisted stores is handled without clobbering existing local data for the missing stores.
  - Backup restoration: pre-import backup restores the previous state on failure.
  - Conflicts: duplicate/same-store records prompt explicit user resolution.
  - Duplicates: same headword from different origins detected and presented.
  - Schema upgrades: older bundle versions handled with a defined upgrade path or rejection.
  - Rollback: failed migration leaves the target in its pre-import state.
- **Windows release acceptance:** a successful round-trip migration test between the web application and the desktop application is required before Windows release acceptance.

---

## 7. Cloud-sync design (optional, opt-in, deferred beyond v1.1.0)

Cloud synchronization is **deferred beyond v1.1.0** (DP-05) and is not an implementation commitment. The design below is documented for a subsequent roadmap.

### 7.1 Scope (recommended, if ever implemented)

Synced data (user-selectable): vocabulary progress, phrase progress, favorites, flags, study config, CEFR selection, theme/language/presentation preferences.
Not synced: exam content (read-only, embedded), telemetry (local-only), raw exam results.

### 7.2 Architecture

- Local-first: all writes hit `localStorage` immediately; app works offline.
- On sign-in + opt-in sync: deltas pushed to Supabase (existing stack, audited).
- Schema: new learning-sync tables with RLS, row-level ownership (`auth.uid()`), and no `anon`/`authenticated` schema exposure (following the telemetry pattern).
- Conflict resolution: last-write-wins by `updatedAt`; divergent progress flagged for user choice.
- Rollback strategy: sync is opt-in and disable-able at any time; disabling stops new pushes and leaves local data intact; local `localStorage` remains authoritative; export/import provides an independent escape hatch.

---

## 8. Modularization considerations (refactoring principles)

The mandate forbids refactoring for aesthetics. A future modular split (extracting the ES module from `index.html` into separate `.js`/`.css` files + a build step) is **only** justified if:

1. A measured benefit exists (e.g. parse-time improvement on low-end devices, or team velocity), and
2. The single-file deployable contract can be preserved (a build step re-bundles into one `index.html` for deployment), and
3. Regression tests prove identical behavior, and
4. Rollback is trivial (redeploy the previous `index.html`).

Current recommendation: **do not modularize in v1.1.0.** Keep the single file; optimize within it if performance data demands it. This preserves the existing stable deployment and avoids introducing a build toolchain (no new production dependency, per Phase 1 rules).

---

## 9. Risks (summary; full detail in RISK_REGISTER.md)

- Introducing a build toolchain (TypeScript/bundler) breaks the single-file contract and adds maintenance — mitigated by not modularizing in v1.1.0.
- Tauri Rust toolchain adds a new skill/dependency — mitigated by evaluating WebView2-native fallback and requiring a prototype before Windows commitment.
- Unsigned Windows `.exe` triggers SmartScreen — mitigated by code-signing evaluation + user disclosure.
- Android TWA requires domain verification (assetlinks.json) and Play account — mitigated by early setup; eligibility gated (DP-04).
- `localStorage` origin mismatch between GitHub Pages and Tauri — mitigated by explicit migration design (§5) and round-trip test.
- Cloud sync scope creep / privacy risk — mitigated by deferring sync beyond v1.1.0 (DP-05).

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
