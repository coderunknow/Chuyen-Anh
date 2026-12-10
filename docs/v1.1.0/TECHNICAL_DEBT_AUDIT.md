# Chuyên Anh — v1.1.0 Technical Debt Audit

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`, `index.html` 28,279,108 bytes)
**Audit baseline:** `arena/f399620a-chuyen-anh` / PR #102 (planning snapshot; PR #102 remains the parent of implementation PR #108).
**Current status (2026-12-10):** remediation is underway on `arena/d87cffde-chuyen-anh`; candidate fixes and tests are documented in the implementation tracking section of `ROADMAP_V1.1.0.md`. This audit's baseline observations remain historical unless explicitly updated below.

This is a prioritized, evidence-based inventory of verified technical debt, defects, architectural limitations, and obsolete/contradictory items. Each entry states: evidence (repository path / test / commit), impact, recommended remediation, implementation cost, regression risk, and rollback strategy.

Related: `ROADMAP_V1.1.0.md` (phases/acceptance criteria), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (target architecture), `PERFORMANCE_AUDIT.md` (measured performance constraints), `UX_ACCESSIBILITY_AUDIT.md` (a11y debt), `CONTENT_QUALITY_PLAN.md` (content debt).

---

## 0. How to read

- **Priority buckets:** `Release-critical` (must be fixed before v1.1.0 ships), `High` (Phase A/B), `Deferrable` (Phase C or post-v1.1.0), `Out of scope` (explicitly excluded).
- **Verification status:** `verified` (checked against the current checkout/tests/GitHub), `partially verified`, or `unverified` (marked explicitly).
- This audit records debt and recommendations; remediation must be delivered through reviewed implementation PRs with regression tests. It is not release or deployment authorization.

---

## 1. Release-critical (must be resolved before v1.1.0 ships)

### TD-01 — Test-suite ineffectiveness: 11/12 behavior-changing mutants survived all four suites

**Evidence:** `audit/v100/DEFECTS.md` D40 (verified): twelve one-token mutants applied to the core learning/grading engine; 11 altered real behavior and all 11 survived `static-app`, `exam-scoring`, `rc10-cefr`, `v100-senses`. A green CI proved the suites ran, not that the engine was correct. Partially remediated by `tests/core-invariants.test.js` (11/11 mutants killed, 11/11 pass), but the underlying pattern (weak assertions that accept mutated behavior) remains a regression risk across the codebase.

**Impact:** Silent regressions in scheduler, scoring, NFC folding, essay bands, history limit, import cap — exactly the areas v1.1.0 must not change without evidence.

**Remediation:** Extend meaningful mutation testing to critical paths:
- Scheduler transitions (`updateProgress`, `isDue`, state/ease/interval/nextReview).
- Exam scoring and exemptions (`gradeExamQuestion`, scorable denominator, `exempt_open_ended`, transcript-fallback LOW-confidence semantics).
- Persistence (`readJson`/`writeJson`/`memorySafeStorage`, staged writes, write-failure reporting).
- Import/export (validate-before-write, backup protection, history trim to 50).
- Data validation (exam result history, correction candidates, paper snapshots).
- Answer-key integrity (SHA-256 bound curated keys, `verify_curated_keys.mjs`).
- Telemetry contracts (filtered payload, rate limits, fail-closed).

Use exact behavioral assertions (not loose bounds like `<=`) and ensure test collectability (no test definitions hidden inside `__main__` guards). **Do not impose an arbitrary 100% mutation score** and **do not introduce expensive mutation campaigns into every CI run without justification**. **Do not weaken existing tests to obtain green CI.** Separate fast correctness checks from slow browser benchmarks; no flaky tests in the release gate.

**Cost:** Medium (test authorship, one-time).
**Regression risk:** Low (tests only).
**Rollback:** Revert test files; production behavior untouched.

### TD-02 — No automated accessibility testing in the release gate

**Evidence:** `.github/workflows/ci.yml` browser job runs Playwright + axe-core, but axe is invoked in `browser-exams.cjs`/`browser-learning.cjs` as part of browser suites, not as a dedicated release-gate a11y step; WCAG 2.2 AA not claimed or verified in CI (see `UX_ACCESSIBILITY_AUDIT.md`). Historical defect D14 (fixed) added `wcag21a,wcag21aa` to the exam suite, but there is no gate that blocks a release on a11y regressions.

**Impact:** Accessibility regressions can ship undetected; WCAG 2.2 AA target unverified.

**Remediation:** Add a dedicated CI step that runs axe-core with the WCAG 2.2 AA ruleset on core flows (learn, exam, settings) and fails on `wcag22aa` violations; supplement with keyboard-only and screen-reader spot checks (manual, documented). Never claim full conformance from automated scanning alone.

**Cost:** Medium.
**Regression risk:** Low.
**Rollback:** Remove the CI step.

### TD-03 — PR #90 open with a divergent, weaker release gate (process debt)

**Evidence:** PR #90 is OPEN (`arena/fc6ec3be-chuyen-anh`, head `b609997`, base `main`, `mergeStateStatus: DIRTY`). Its intent (fail-closed stable-release SHA guard) is already implemented more rigorously by merged PR #91 (`d9731a2`). PR #90's diff vs `main`: 24 files, 186 insertions / 1,667 deletions; it removes `deployed_commit()`, `deployed_application()`, `release_application_sha()`, `stable_tag_matches_deployment()` from `scripts/app_release_gate.py`, hardcodes `version == 'v1.0.0'`, uses a weaker SHA regex, and deletes `audit/v100/stable-rebuild/CUTOVER_EVIDENCE.md`, `audit/v100/stable-rebuild/evidence/cutover-2026-11-30/CUTOVER_STATUS.md`, `tests/test_stable_release_path.py` (all present in `main`).

**Impact:** If merged, PR #90 would regress main's release gate and delete audit evidence. Leaving it open is process clutter but not a production risk.

**Remediation:** Document the disposition (recommend closing as abandoned — see `DECISIONS_PENDING.md` DP-01). **This audit does not close PR #90** (closing is a user action outside this planning PR's scope).

**Cost:** Low.
**Regression risk:** None if left unmerged.
**Rollback:** N/A.

### TD-04 — HANDOFF_NEXT_AGENT.md is stale relative to current `main`

**Evidence:** HANDOFF_NEXT_AGENT.md (prepared 2026-11-08) describes `main` at `f12b4bc5` shipping `APP_VERSION = 'v1.0.0-rc10'` and `DEPLOY_HOLD = v1.0.0-rc10`. Current `main` (`2035df8`) ships `APP_VERSION = 'v1.0.0'`, `DEPLOY_HOLD = v1.0.0`, and `v1.0.0` is published and deployed.

**Impact:** A new agent acting on the handoff would form an incorrect baseline (wrong version, wrong release state).

**Remediation:** Replace or annotate HANDOFF_NEXT_AGENT.md with a current baseline note; preserve historical content but mark it superseded. Do not rewrite or delete historical entries (append-only log convention).

**Cost:** Low.
**Regression risk:** None (documentation only).
**Rollback:** Restore previous file from git.

---

## 2. High priority (Phase A/B)

### TD-05 — Single-file `index.html` (28.3 MB): parse/render & memory cost unmeasured on low-end devices

**Evidence:** `index.html` = 28,279,108 bytes; all vocabulary (8,852 entries), phrases (1,094), exams (106/6,708) embedded. No performance baseline exists for low-end Android (see `PERFORMANCE_AUDIT.md`).

**Impact:** Startup and memory usage on low-end RAM devices are unknown; risk of RAM exhaustion is the product's stated #3 engineering priority but is unmeasured.

**Remediation:** Measure baseline (startup, JSON parse, peak RSS/heap, time-to-interactive) on a reference low-end device; if needed, add lazy loading of data blocks or code splitting while preserving the single-file deployable contract (re-bundle to one `index.html` for deploy). Do not introduce a build step unless data justifies it.

**Cost:** Medium–High.
**Regression risk:** Medium (any change to data embedding must keep the three `script id=` blocks and validation passing).
**Rollback:** Restore the previous `index.html` blob (byte-identical redeploy).

### TD-06 — No PWA manifest / service worker: app is not installable, no offline launch cache

**Evidence:** `index.html` contains no `service-worker` registration and no `manifest.webmanifest` link; branding/README notes deferred favicon/og wiring because the static-app test forbids `<link>`.

**Impact:** Users cannot install the app; offline launch relies on browser cache only; no add-to-home-screen. Blocks Android TWA packaging (a PWA is a prerequisite).

**Remediation:** Add a web app manifest and a service worker that caches `index.html`; update the static-app validation rules to permit the necessary PWA supporting assets (manifest, service worker, icons) as an explicit exception; keep application logic in `index.html`. Define cache installation/activation/versioning/quota/recovery; first-install network requirements; offline launch test; failed-update recovery. Verify the static-app single-file test still passes with the updated rules.

**Cost:** Medium.
**Regression risk:** Low (additive; test-locked).
**Rollback:** Remove manifest/service-worker code.

### TD-07 — Listening is transcript fallback, not a complete listening experience

**Evidence:** `index.html` exam data: listening items flagged `listening-audio-unavailable`; README: "File nghe: không nhúng vào Markdown... Audio nghe không được nhúng"; 868 listening items, 325 transcript fallback, 543 missing both audio and transcript (exempt `missing_stimulus`).

**Impact:** Listening practice is incomplete; users cannot actually listen. The mandate lists a dedicated listening module as a priority.

**Remediation:** Feasibility study for embedding or legally redistributable audio; preserve audio provenance/licensing; clearly label transcript fallback as a substitute, not a full listening experience. Do not assume an external audio link is a valid substitute.

**Cost:** High (content licensing + media pipeline).
**Regression risk:** Low (additive fallback).
**Rollback:** Keep transcript fallback.

### TD-08 — Zero official answer keys cross-checked (exam authenticity limit)

**Evidence:** `docs/exam-provenance-audit.md`: `0/106` papers cross-checked against an official primary source; `official_verified = 0`; all keys are reposted-transcription or curated-domain-verified. One source domain only (`tailieudieuky.com`, a repost); 0 Sở/trường official sources.

**Impact:** No item can be labeled official; users must not be misled into thinking scores are official. This is a content honesty requirement, not a code defect.

**Remediation:** Keep provenance fields on every item; never set `official_verified = true` without a primary source; label all scores "application-calculated, not official". Pursue official sources as a content workstream (not a v1.1.0 release blocker). Separate provenance, answer-key verification, and copyright as distinct properties.

**Cost:** High (content acquisition, outside code scope).
**Regression risk:** None.
**Rollback:** N/A.

### TD-09 — 22 HTML/OCR exam papers need format/content review

**Evidence:** README: "22 bản HTML/OCR còn cần rà soát định dạng/nội dung"; `docs/exam-anomaly-classification.md` lists 937 unique questions with anomalies in 92 papers; summed anomaly-category occurrences are 1,133 (categories overlap — one question can have multiple anomaly types).

**Impact:** Rendering and scoring may be wrong on OCR papers; items carry `ocr-structural-defect` / `stimulus-incomplete` exemptions but are not individually reviewed.

**Remediation:** Continue the anomaly-classification pipeline; review OCR papers; do not rewrite content (fabrication risk); mark unreviewed items with clear provenance.

**Cost:** Medium (content review).
**Regression risk:** Low.
**Rollback:** N/A.

### TD-10 — Telemetry scope audit pending; no documented rollback for expanded sync

**Evidence:** `api/telemetry.js` + Supabase migrations are opt-in, rate-limited, 90-day retention, RLS with no policies, security-definer function. README documents the current opt-in telemetry. Cloud sync is **deferred beyond v1.1.0** (DP-05); there is no documented design or rollback for extending this to learning-record cloud sync.

**Impact:** If cloud sync is added without an audit, learner data could be over-collected or mishandled (privacy risk, minors in audience).

**Remediation:** Complete the Supabase/Vercel audit (auth, RLS, API security, backups, rate limits, vendor lock-in); define opt-in sync scope and rollback (local-first, export/import escape hatch) before any sync code is written. Do not expand telemetry silently.

**Cost:** Medium–High.
**Regression risk:** None if no sync code is added in Phase 1.
**Rollback:** N/A (no sync implemented yet).

---

## 3. Deferrable (Phase C or post-v1.1.0)

### TD-11 — No modular build / TypeScript

**Evidence:** Production is a single HTML file with no bundler; Node is used only for tests (AGENT.md). No TypeScript.

**Impact:** None today; adding a build step would add complexity and a new dependency without a measured benefit.

**Remediation:** Defer. Reconsider only if performance or team-velocity data justifies it (see `ARCHITECTURE_PROPOSAL_V1.1.0.md` §8).

**Cost:** Deferred.
**Regression risk:** N/A.

### TD-12 — No native code access (file system, hardware) in the web app

**Evidence:** Single-file browser app; no APIs.

**Impact:** Not needed for core learning; needed only if future features require local file processing beyond import/export.

**Remediation:** Deferred; the Tauri wrapper (Windows) or TWA (Android) can provide native access if a real need emerges.

**Cost:** Deferred.

---

## 4. Out of scope (explicitly not debt to fix in v1.1.0)

- Vocabulary headword expansion (no new headwords permitted).
- New exercise types (improve the existing eight).
- Teacher/classroom management.
- Mandatory accounts / forced cloud sync / forced telemetry.
- IELTS Writing as required (feasibility study only; may be excluded).
- Copying protected designs/assets from another product.
- Cloud synchronization, IELTS, TOEFL, VSTEP (deferred beyond v1.1.0; DP-05, DP-09).

---

## 5. Debt items already fixed in v1.0.0 (for context, not to reopen)

These were resolved during v1.0.0 and are listed so they are not mistaken for open debt:

- D1–D14: CEFR sense parsing, seed levels, POS aliases, self-masking glosses, count pins, Chromium outline pin, skip-rotation pin, exam provenance, Oxford POS levels, seed POS/gloss mismatches, reference pinning, axe rule coverage.
- D15–D39: stable-release SHA guard (PR #91), sense-gloss mappings, inference-lexicon removal, paper-level cross-check removal, history merge/snapshot/canonical-JSON fixes (D48–D51), XSS hardening (D37–D38), test collectability (D39).
- D40–D46: test effectiveness (D40), readiness-checklist count consistency (D44–D46), `core-invariants.test.js` (D40).
- See `audit/v100/DEFECTS.md` for full disposition; all entries marked FIXED/VVERIFIED/MITIGATED with commit references.

---

## 6. Prioritized remediation backlog (summary)

| Rank | ID | Bucket | Item | Cost | Risk | Phase |
|---|---|---|---|---|---|---|
| 1 | TD-01 | Release-critical | Strengthen tests; extend mutation testing on critical paths | Medium | Low | A |
| 2 | TD-02 | Release-critical | Add a11y CI gate (WCAG 2.2 AA ruleset) | Medium | Low | A |
| 3 | TD-03 | Release-critical | Disposition PR #90 (recommend close as abandoned; do not merge) | Low | None | A |
| 4 | TD-04 | Release-critical | Refresh HANDOFF_NEXT_AGENT.md baseline | Low | None | A |
| 5 | TD-05 | High | Measure + optimize single-file load/memory | Medium–High | Medium | A |
| 6 | TD-06 | High | Add PWA manifest + service worker (static-app rules updated) | Medium | Low | A/B |
| 7 | TD-07 | High | Listening module feasibility + audio licensing | High | Low | C |
| 8 | TD-08 | High | Exam provenance; never label unofficial as official | High | None | C |
| 9 | TD-09 | High | Review 22 OCR papers | Medium | Low | C |
| 10 | TD-10 | High | Telemetry/sync audit + rollback design | Medium–High | None | A |
| 11 | TD-11 | Deferrable | Modular build / TypeScript | Deferred | N/A | Post |
| 12 | TD-12 | Deferrable | Native code access | Deferred | N/A | Post |

---

## 7. Verification commands (baseline, unchanged by this audit)

```bash
# Python suite (360 tests, 9 skipped, OK on baseline)
python -m unittest discover -s tests -p 'test_*.py'

# Node app-logic suite (151 tests, 0 fail on baseline)
node --test tests/static-app.test.js

# Vocabulary/phrase/exam sync checks (read-only)
python scripts/build_vocabulary.py --check
python scripts/validate_vocab.py
python scripts/embed_vocabulary.py --check
node scripts/exams/verify_curated_keys.mjs
node scripts/exams/classify_anomalies.mjs --check
```

These produce the baseline against which any future remediation is compared. No command above modifies production data.

---

## 8. Evidence references

- `audit/v100/DEFECTS.md` — D1–D51 with dispositions (D40 test ineffectiveness; D14 axe rules; D37–D39 history/test hardening; D48–D51 history merge/snapshot/canonical JSON).
- `index.html` — 28,279,108 bytes; `APP_VERSION = 'v1.0.0'` (line 547074); embedded data blocks (lines 1736 / 516609 / 547044); scheduler & storage (lines 547045–548981).
- `data/exam-answer-keys.json` — 106 records; 6,708 / 5,155 / 1,553; `official_verified = 0`.
- `data/exam-curated-keys.json` — 2,146 entries; SHA-256 bound.
- `docs/exam-provenance-audit.md` — 0/106 official cross-checks; one repost source domain.
- `docs/exam-anomaly-classification.md` — 937 unique questions with anomalies; 1,133 summed category occurrences (overlap).
- `.github/workflows/ci.yml` — browser matrix, axe-core, no dedicated a11y release gate.
- `api/telemetry.js`, `app.js`, `vercel.json`, `supabase/migrations/*.sql` — telemetry stack.
- `HANDOFF_NEXT_AGENT.md` — stale baseline (rc10 vs current v1.0.0).
- PR #90 vs `main` — 24 files, 186 insertions / 1,667 deletions; `git fetch origin pull/90/head:pr90-inspect`.
- PR #91 — `d9731a2` fail-closed SHA guard (merged).
- Counts verified by direct aggregation of `data/*.json`.

---

**End of technical debt audit.** Related: `PERFORMANCE_AUDIT.md` (measurement plan for TD-05), `UX_ACCESSIBILITY_AUDIT.md` (TD-02), `ROADMAP_V1.1.0.md` (phase placement).

---

## Implementation update — 2026-12-10 (not final release closure)

- **TD-02 automated gate:** existing axe scans on learning views and exam practice now include axe-core `wcag22aa` in addition to WCAG 2.0/2.1 A/AA tags. The axe 4.14.0 distribution contains that tag. This remains an automated subset, not a claim of full WCAG conformance; browser CI and manual keyboard/screen-reader/reflow checks remain pending.
- **TD-04 handoff:** the historical handoff is marked superseded at its top; old release/branch facts remain preserved below.
- **TD-05 measurement:** `scripts/perf_parse_benchmark.cjs` now compares canonical and embedded parse costs; exact pre-change SHA/config and 21-round A/B results are in `PERFORMANCE_AUDIT.md`. The measured 15.77% HTML-byte reduction is supported; parse-time improvement is not established.
- **TD-06 PWA:** manifest, SVG icon, service worker, staging/deploy workflow support, static contract exception, Node checks, Pages asset probes, and a real-browser offline-launch test were added. Browser CI is required before calling this debt closed; cache quota/recovery behavior is implemented but not locally exercised in a browser.
- **TD-01:** canonical embed regression tests and CI coverage were added. A broad critical-path mutation campaign is not yet complete.
- **TD-10:** diagnostics collection is stored locally and is opt-in; when the learner explicitly chooses Send, the app posts the bounded, scrubbed diagnostic report to the telemetry endpoint. No telemetry scope or automatic transmission was added in this change. The storage-integrity/rollback half of A5 is now documented in `docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md` with a code-drift guard (`tests/storage-inventory.test.cjs`); the telemetry scope audit itself remains open as stated.
