# Chuyên Anh — v1.1.0 Technical Debt Audit

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`, `index.html` 28,279,108 bytes)
**Branch:** `arena/f399620a-chuyen-anh` (PR #102 open, unmerged)
**Status:** planning only (revision 2). No production code changes changes in this document.

This is a prioritized, evidence-based inventory of verified technical debt, defects, architectural limitations, and obsolete/contradictory items. Each entry states: evidence (repository path / test / commit), impact, recommended remediation, implementation cost, regression risk, and rollback strategy.

Related: `ROADMAP_V1.1.0.md` (phases/acceptance criteria), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (target architecture), `PERFORMANCE_AUDIT.md` (measured performance constraints), `UX_ACCESSIBILITY_AUDIT.md` (a11y debt), `CONTENT_QUALITY_PLAN.md` (content debt).

---

## 0. How to read

- **Priority buckets:** `Release-critical` (must be fixed before v1.1.0 ships), `High` (Phase A/B), `Deferrable` (Phase C or post-v1.1.0), `Out of scope` (explicitly excluded).
- **Verification status:** `verified` (checked against the current checkout/tests/GitHub), `partially verified`, or `unverified` (marked explicitly).
- No entry here authorizes a production change. Remediation is gated on the roadmap approval and on regression tests.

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
- Answer-key integrity (SHA-256 bound curated keys, `scripts/exams/verify_curated_keys.mjs`).
- Telemetry contracts (filtered payload, rate limits, fail-closed).

Use exact behavioral assertions (not loose bounds like `<=`) and ensure test collectability (no test definitions hidden inside `__main__` guards). **Do not impose an arbitrary 100% mutation score** and **do not introduce expensive mutation campaigns into every CI run without justification**. **Do not weaken existing tests to obtain green CI.** Separate fast correctness checks from slow browser benchmarks; no flaky tests in the release gate.

**Cost:** Medium (test authorship, one-time).
**Regression risk:** Low (tests only).
**Rollback:** Revert test files; production behavior untouched.

**Status (2026-12-24, PR #121 P2-08).** TD-01 is **PARTIAL**. On the current tree `node scripts/mutation_critical_paths.mjs` reports `mutants: 41, killed: 41, survived: 0, inconclusive: 0` (exit 0; run in the `checks` job on every CI run; committed output `docs/phase-a/evidence/mutation-critical-paths-after.json`). The matrix covers eight areas (scheduler 13, scoring 5, exam-archive 2, persistence 6, telemetry 7, review-exercise 1, import-export 5, answer-key 2), not the seven named above as a whole. Import/export and answer-key integrity now have their own mutants (M51–M57, PR #121 P2-08): the backup size cap, the version gate, the favourite and history refusals, the history trim, the archive asset SHA-256 guard and the paper-key identity. Each is killed by `tests/import-export-answer-key-invariants.test.mjs`. TD-01 stays PARTIAL: the matrix is a targeted set, not a whole-program score, and the other remaining areas (persistence beyond M30–M35, data validation of exam history and correction candidates, and the answer-key verifier script `scripts/exams/verify_curated_keys.mjs`, which is not in the mutated copy) are not claimed as covered.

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

**Remediation:** No action. The owner has decided to keep PR #90 open, as it is (`DECISIONS_PENDING.md` DP-01). This audit does not close, merge or edit it.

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

**Status note (2026-12-12).** TD-04 is closed. `HANDOFF_NEXT_AGENT.md` keeps its historical body
(marked superseded) and its pointer now names the real `main` (`dde95a9`, the merge of PR #117), the
real version pins (`APP_VERSION = 'v1.0.0'`, `DEPLOY_HOLD = v1.0.0`) and the real branch topology:
**the v1.1.0 Phase A implementation is on `main`**, so the branch the pointer used to name as
"unmerged" is merged, and the only open branch is `arena/9210d2c0-chuyen-anh` (PR #118). The
historical content was preserved, not rewritten, per the append-only convention.

---

**Verification of §1 items (PR #121 P2-08, item by item).** Each item was checked against the code on `cb15043` and the status above; no item is closed by assertion.

| Item | Result | Evidence |
|---|---|---|
| TD-01 test effectiveness | **PARTIAL** (targeted matrix, 41 mutants; import/export and answer-key areas added) | `scripts/mutation_critical_paths.mjs`; `docs/phase-a/evidence/mutation-critical-paths-after.json`; `tests/import-export-answer-key-invariants.test.mjs` |
| TD-02 accessibility in the release gate | **CLOSED as an automated gate** | Blocking `accessibility` job in `.github/workflows/ci.yml` runs `tests/a11y-wcag22-gate.cjs` (axe-core, tags `wcag2a`/`wcag2aa`/`wcag21a`/`wcag21aa`/`wcag22aa`); no `continue-on-error` in the workflow; artifact `docs/phase-a/evidence/a11y-wcag22-chromium.json`. The manual keyboard and screen-reader layers are a named v1.1.x deferral (OWNER-2b). **No WCAG conformance is claimed.** |
| TD-03 PR #90 divergent gate | **OPEN, unmodified** (owner decision DP-01, no action) | `gh pr view 90`: state OPEN, head `b6099976f27beed9b76fd04ab3d04fbc4d298cda`, base `main`, `mergeStateStatus` DIRTY. Not closed, merged or edited by this audit. |
| TD-04 stale handoff | **CLOSED** | `HANDOFF_NEXT_AGENT.md` carries a SUPERSEDED banner dated 2026-12-03 and a TD-04 note that names the real `main`, the version pins and the branch topology. The historical body is preserved. |

## 2. High priority (Phase A/B)

### TD-05 — Single-file `index.html` (28.3 MB): parse/render & memory cost unmeasured on low-end devices

**Evidence:** `index.html` = 28,279,108 bytes; all vocabulary (8,852 entries), phrases (1,094), exams (106/6,708) embedded. No performance baseline exists for low-end Android (see `PERFORMANCE_AUDIT.md`).

**Impact:** Startup and memory usage on low-end RAM devices are unknown; risk of RAM exhaustion is the product's stated #3 engineering priority but is unmeasured.

**Remediation:** Measure baseline (startup, JSON parse, peak RSS/heap, time-to-interactive) on a reference low-end device; if needed, add lazy loading of data blocks or code splitting while preserving the single-file deployable contract (re-bundle to one `index.html` for deploy). Do not introduce a build step unless data justifies it.

**Cost:** Medium–High.
**Regression risk:** Medium (any change to data embedding must keep the three `script id=` blocks and validation passing).
**Rollback:** Restore the previous `index.html` blob (byte-identical redeploy).

**Status note (2026-12-11, `arena/47ecffb3-chuyen-anh`).** Two of this entry's premises were wrong and
are corrected here rather than silently: the page is **15,457,662 bytes**, not 28.3 MB (the size in the
Evidence line predates the compact-embed build), and the cost that was "unmeasured" turned out not to be
the parse at all. The interleaved A/B and CPU profiles in `PERFORMANCE_AUDIT.md` §8 show the measurable
render cost sits in the study pool: one redraw asked for the CEFR-filtered view 8–15 times and each ask
rebuilt it, so switching interface mode took 241.30 ms of rendered latency, 192.10 ms of that inside the
click handler. After memoising the pool view, its id set, the whole-bank counts and one shared candidate
rule, the same interaction measured **131.90 ms rendered / 82.50 ms dispatch (−45.3% / −57.1%)** against
the pre-change artifact in alternating rounds — beyond the round-to-round noise of both sides, while
Node parse, page boot and exam-open A/Bs stayed inside theirs. Startup, low-end-device memory and the
payload size remain open items; the boot/parse half of TD-05 is unchanged by this branch.

### TD-06 — No PWA manifest / service worker: app is not installable, no offline launch cache

> **Status correction (2026-12-25, debt audit on `arena/27fc588f-chuyen-anh`): the original record below is STALE.**
> The shipped `index.html` links `manifest.webmanifest` (1 reference) and references `service-worker.js` (2
> references). `src/app/app/pwa-updates.js` registers the worker at `./service-worker.js` with scope `./`. The
> manifest, worker and registration exist in the repo, so "no PWA manifest / service worker" is no longer true.
> What is still open is verification of installability and offline launch on a device (not run here), and the
> record of how the worker caches `index.html`. The text below is kept as the historical record.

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

**Evidence:** `api/telemetry.js` + Supabase migrations are opt-in, rate-limited, 90-day expiry deleted by write-triggered cleanup (no scheduled purge; DP-25, OWNER-3), RLS with no policies, security-definer function. README documents the current opt-in telemetry. Cloud sync is **in v1.1.0 scope** (Phase F, DP-05); the design in `ARCHITECTURE_PROPOSAL_V1.1.0.md` §7 is a starting point, and the rollback and audit are Phase A5 and F5 work.

**Impact:** If cloud sync is added without an audit, learner data could be over-collected or mishandled (privacy risk, minors in audience).

**Remediation:** Complete the Supabase/Vercel audit (auth, RLS, API security, backups, rate limits, vendor lock-in); define opt-in sync scope and rollback (local-first, export/import escape hatch) before any sync code is written. Do not expand telemetry silently.

**Cost:** Medium–High.
**Regression risk:** None if no sync code is added in Phase 1.
**Rollback:** N/A (no sync implemented yet).

---

## 3. Evaluated, not deferred (benchmark-gated)

### TD-11 — No modular build / TypeScript

**Evidence:** Production is a single HTML file with no bundler; Node is used only for tests (AGENT.md). No TypeScript.

**Impact:** None today; adding a build step would add complexity and a new dependency without a measured benefit.

**Remediation:** Evaluate, do not reject. Benchmark the single file against modular source built back into one offline HTML and TypeScript for suitable modules (`ARCHITECTURE_PROPOSAL_V1.1.0.md` §8; DP-12, DP-13; roadmap B6). Adopt only on measured benefit.

**Cost:** Benchmark effort in Phase B6; migration cost to be measured.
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
- Cloud synchronization, IELTS, TOEFL, VSTEP are in v1.1.0 scope (DP-05, DP-09); they are features, not technical-debt items, so they are tracked in the roadmap and not here.

---

## 5. Debt items already fixed in v1.0.0 (for context, not to reopen)

These were resolved during v1.0.0 and are listed so they are not mistaken for open debt:

- D1–D14: CEFR sense parsing, seed levels, POS aliases, self-masking glosses, count pins, Chromium outline pin, skip-rotation pin, exam provenance, Oxford POS levels, seed POS/gloss mismatches, reference pinning, axe rule coverage.
- D15–D39: stable-release SHA guard (PR #91), sense-gloss mappings, inference-lexicon removal, paper-level cross-check removal, history merge/snapshot/canonical-JSON fixes (D48–D51), XSS hardening (D37–D38), test collectability (D39).
- D40–D46: test effectiveness (D40), readiness-checklist count consistency (D44–D46), `tests/core-invariants.test.js` (D40).
- See `audit/v100/DEFECTS.md` for full disposition; all entries marked FIXED/VVERIFIED/MITIGATED with commit references.

---

## 6. Prioritized remediation backlog (summary)

| Rank | ID | Bucket | Item | Cost | Risk | Phase |
|---|---|---|---|---|---|---|
| 1 | TD-01 | Release-critical | Strengthen tests; extend mutation testing on critical paths | Medium | Low | A |
| 2 | TD-02 | Release-critical | Add a11y CI gate (WCAG 2.2 AA ruleset) | Medium | Low | A |
| 3 | TD-03 | Release-critical | PR #90 kept open by owner decision (DP-01); do not merge without review | Low | None | A |
| 4 | TD-04 | Release-critical | Refresh HANDOFF_NEXT_AGENT.md baseline | Low | None | A |
| 5 | TD-05 | High | Measure + optimize single-file load/memory | Medium–High | Medium | A |
| 6 | TD-06 | High | Add PWA manifest + service worker (static-app rules updated) | Medium | Low | A/B |
| 7 | TD-07 | High | Listening module feasibility + audio licensing | High | Low | C |
| 8 | TD-08 | High | Exam provenance; never label unofficial as official | High | None | C |
| 9 | TD-09 | High | Review 22 OCR papers | Medium | Low | C |
| 10 | TD-10 | High | Telemetry/sync audit + rollback design | Medium–High | None | A |
| 11 | TD-11 | Evaluated | Modular build / TypeScript (benchmark) | Benchmark effort | Medium | B6 |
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

## 9. Independent audit findings (revision 3)

Method: read the application script (`index.html` lines 547056–558493) and the test entry points; ran `evidence/audit/audit_probe.py` (CEFR corpus statistics, call-site counts, storage keys, line numbers) and `evidence/audit/repro_import_validation.mjs`. Classifications: **Confirmed defect** (reproduced), **Confirmed gap** (feature missing or unwired, verified by call-site search), **Verified debt** (verified by measurement or inspection), **Unverified risk** (needs investigation; not claimed as a bug), **Architecture improvement**, **Optional**. Each finding has a task in `ROADMAP_V1.1.0.md` §15.

| ID | Location | Evidence | Class | Severity and impact | Existing test coverage | Fix, cost, regression risk | Task, phase |
|---|---|---|---|---|---|---|---|
| DEF-01 | `index.html` line 551316 (`validateImportPayload`) | Repro: one malformed entry for an unknown word makes the whole backup fail (`docs/v1.1.0/evidence/audit/repro_import_validation.mjs`, output in `docs/v1.1.0/evidence/audit/audit_probe_results.json`) | Confirmed defect | Medium: a valid backup cannot be restored after the deck changes | Import error messages tested; this case not tested | Filter before validating; low cost; low risk with regression test | DEF-01, A7 |
| DEF-02 | Exam UI: `createExamAttempt` line 555007, `examClockState` line 555036 | No call site in the application script (probe); unit test line `static-app.test.js:623` only | Confirmed gap (unwired model; unit tests pass on code the UI never reaches) | High: answer 61 unmet (no countdown, pause, auto-submit in exam practice) | Unit tests only | Wire model into exam UI; medium cost; medium regression risk in exam flow | DEF-02, C5 |
| DEF-03 | App script: 0 `serviceWorker` references; no manifest link | Probe | **Superseded 2026-12-25:** manifest linked, SW registered (see TD-06 status correction). Original probe was stale. | High for offline and install | None | Service worker and manifest; medium cost | DEF-03, B3 |
| DEF-04 | Hosted CI (`662362c` run `47049796648`, job `144058549489`; `7af810b` run `47038950723`; `d564141` run `47028583473`) | `webkit shard 3` cancelled at "Install webkit for Playwright" (16 of 17 jobs succeeded); `firefox shard 4` failed on `d564141`; cause not established | Unverified risk | Medium: merge confidence | Shards themselves tested | Read logs or reproduce; no rerun as fix | DEF-04, A10 |
| DEF-05 | `audit/v100/FINAL_READINESS_CHECKLIST.md` | `7af810b` `checks` failure (run `47038950723`) caused by a stale readiness count; `662362c` `checks` succeeded | Verified debt (process) | Low–medium (red CI) | `test_ci_gate_coverage` now detects it | Generate totals from source | DEF-05 / A9 |
| SEC-01 | App script: 31 `innerHTML` assignments | Probe count; some interpolate data without `escapeHtml` on the same line; not traced to sources | Unverified risk (XSS not confirmed) | Potentially high if user-controlled text reaches markup | Escape helper tested; sites not individually tested | Audit each site; tests with hostile strings | SEC-01, A11 |
| AR-01 | `tests/static-app.test.js` line 12; `tests/critical-path-invariants.test.js` lines 9–10 | Tests extract the inline script and import it as a data URL | Architecture improvement (coupling evidence) | Medium for B6 | n/a | Benchmark counts entry points; module build must keep them | AR-01, B6 |
| AR-02 | 17 keys matching `chuyen-anh.*.v1` in app script (probe) | Each key has its own sanitiser; no registry | Verified debt | Medium for sync and export | Per-key tests vary | Schema registry and migration tests | AR-02, D1 |
| PERF-01 | Startup; cold ready 832 ms median (committed, n=10) and 1121.5 ms (earlier run) | Two environments; breakdown absent | Unverified risk (bottleneck unknown) | Medium on low-end devices (unmeasured) | Protocol exists; no trace | CDP trace before any change | PERF-01, A3 |
| CQ-01 | `data/vocabulary.json` (probe) | 2,238 disputed, 1,846 editorial, 1,945 needing validation (8,928 senses) | Verified debt (content evidence) | Medium: CEFR accuracy | Source-locator checks exist | Stratified review; no default change without report | CQ-01, C2 |
| EX-03 | `data/exam-data` (probe: 106 papers, 2022–2026) | None from 2020 or 2021 | Verified gap | Low–medium vs answer 58 | n/a | Source verifiable papers only | EX-03, C1 |

### 9.1 Reconciliation of TD-01 to TD-12 (revision 3)

| Item | Status on `662362c` | Note |
|---|---|---|
| TD-01 test effectiveness | Partly addressed | Mutation score 29/29 on the curated matrix (PR #103 body). Not a whole-program score. |
| TD-02 a11y gate | Automated layer in place | Manual keyboard and screen-reader layers not run (A11Y-01). |
| TD-03 PR #90 | Open, unmodified | Owner decision DP-01. |
| TD-04 handoff | Not re-audited in revision 3 | Handoff document still needs a current-state check. |
| TD-05 performance | Protocol and baseline exist | Startup trace not done (PERF-01). |
| TD-06 PWA | Superseded: manifest and SW exist (2026-12-25) | DEF-03 record was stale. Device install and offline launch not verified. |
| TD-07 listening | Open | CQ-04. |
| TD-08 answer keys | Open | Verification continues; no official key claim. |
| TD-09 HTML/OCR papers | Open | CQ-05. |
| TD-10 telemetry and sync audit | Telemetry text corrected (PR #103); sync audit not started | SY-02. |
| TD-11 modular and TypeScript | Not benchmarked | AR-01, B6. |
| TD-12 native access | Not evaluated | PL-01 to PL-03. |

### 9.2 Audit coverage (revision 3): what was and was not examined

- **Examined and recorded:** import validation (DEF-01, reproduced); exam timer wiring (DEF-02, call-site search); PWA files (DEF-03); CI job results for `662362c`, `7af810b`, `d564141` (DEF-04); `innerHTML` count and interpolation sources (SEC-01, partial); storage-key count (AR-02); test entry points (AR-01); corpus years and CEFR evidence counts (EX-03, CQ-01).
- **Not yet examined in revision 3:** scheduler correctness (SM-2 variant and its tests); answer parser and exam-data parsing edge cases; scoring implementation beyond the existing tests; persistence and migration paths in full; export/import beyond the validation function; telemetry ingest and the Supabase schema, RLS and secrets (SY-02 covers the planned audit); Vercel configuration; the Firefox shard-3 failure on `46583868042`. Each unexamined area is an open audit task, not a finding of "no defect".

### 9.3 Release gate per finding (revision 4)

Every finding is one of three kinds: **Defect** (reproduced or confirmed in code; fix required), **Strategic evaluation** (a decision that needs a benchmark, prototype or research record), or **Optional improvement** (valuable, not required for the release). The gate names the phase exit that the finding must satisfy.

| ID | Kind | Acceptance criterion (measurable) | Release gate |
|---|---|---|---|
| DEF-01 | Defect | Repro prints accepted for stale-invalid entry; in-deck malformed entries still rejected; regression test passes | A exit (or explicit owner acceptance) |
| DEF-02 | Defect (unwired feature) | Expiry submits and marks the attempt; pause excludes elapsed time; timer-off records elapsed time; browser test passes | C exit before any Exam Engine release claim |
| DEF-03 | Defect (missing capability) | Offline cold-cache launch passes in a browser; failed update leaves app usable | B exit |
| DEF-04 | Defect (CI gate reliability) | Root cause recorded, or gate recorded as blocked; hosted run completes all 17 jobs with test steps | A exit |
| DEF-05 | Defect (process) | Totals generated from source; test compares them | A exit |
| SEC-01 | Defect candidate (unverified) | All 31 innerHTML sites classified; hostile-string tests pass; any confirmed issue becomes a separate defect | A exit |
| PERF-01 | Strategic evaluation | Per-phase median and p95 over ≥10 runs in one environment; largest phase identified | A exit (measurement); no restructuring before it |
| PERF-02 | Strategic evaluation (device) | Device record with RAM, startup, size | D2 device acceptance; blocked by DP-04 only for that acceptance |
| ARCH-01 | Strategic evaluation | Decision record with seven criteria measured on identical workloads | B6 |
| TS-01 | Strategic evaluation | Decision with migration cost in hours and test changes | B6 |
| AR-01 | Strategic evaluation | Entry-point change count per candidate | B6 |
| AR-02 | Defect-prevention (schema registry) | Registry generated or checked; validator test per key | D1 (before export format change) and F2 |
| AR-03 | Strategic evaluation | Engine boundaries documented; scoring tests unchanged | C4 |
| CQ-01 | Strategic evaluation (content evidence) | Report with sample sizes and agreement; no default change without it | C2 |
| CQ-02 | Defect (content) | Deletion log per entry; zero transliterated glosses remain | C2 |
| EX-03 | Defect (coverage gap) | Each of 2020 and 2021 sourced or recorded unavailable | C1 |
| CQ-05 | Optional improvement | Source-confidence label per paper | C1 (optional) |
| UX-02 | Optional improvement | Protocol and results, or none claimed | Optional |

## 8. Session 2026-12-09 findings (branch `arena/55bace8b-chuyen-anh`)

Every entry below is a defect found by reproducing a failure or by reading the code, with the
fix and the test that pins it in this branch. Nothing here is a re-run of an existing test.

### DEF-06 — A boot failure left the learner on the loading splash forever (fixed)

**Symptom.** `createApp` replaces `#app`'s children only after the vocabulary has loaded. Any
error thrown between the first module statement and `renderShell()` — a module-level throw, a
rejected storage write, a shell-render fault — left the page on `Đang tải kho từ vựng…` for as
long as the tab stayed open, with `#content` empty and the only trace a `console.error`. A
learner sees a spinner that never resolves and has no way to tell a slow phone from a broken
boot. This is also the *shape* of the blank-main-pane symptom in RT-04's report, which is why
it is fixed first: whatever else happened in that shard, a boot that fails must say so.

**Root cause.** The shell had no failure surface of its own. Everything that could report a
problem lived inside the module that had just failed to finish.

**Fix.** The shipped shell now carries a recovery panel *outside* `#app` (so application code
cannot hide it) with a classic-script watcher that needs no module to execute: `error`,
`unhandledrejection` and a `chuyen-anh:boot-failed` event reveal it; `chuyen-anh:boot-ready`
hides it; a 15 s stalled-boot timer catches a boot that neither finishes nor throws. The app
announces both outcomes with a message-only detail (no storage or user data in the panel).

**Evidence.** `tests/boot-recovery.test.mjs` at the 8-case revision: 8 cases — 4 static assertions against the built
page, 4 real-browser injections (module-level throw, shell-render throw, rejected `createApp`,
stalled boot). Fail-before: **0/8** against the pre-fix build; pass-after **8/8** with no
environment variables. The fix's own end-to-end proof arrived by accident: a benchmark
candidate that emitted a classic script containing `export` produced a genuine
`SyntaxError: Unexpected token 'export'`, and the panel surfaced it with the reason instead of
a second silent splash.

### DEF-07 — A fresh-world browser scenario had no time bound (fixed)

`tests/browser-learning.cjs` wraps each fresh-world scenario in `withFreshWorldScenario`, which
launches its own browser and runs real timed-practice waits (one is a 60 s session by design).
Nothing bounded how long a scenario could sit inside a wait. Run `47028583473`, shard 4, ended
after 111 s while a *passing* shard on the same commit takes 5 m 40 s — the shape of an early
exit on one wait, with no named cause in the log (the failing step's assertion is still
unreachable here; see `docs/phase-a/RT04_ROOT_CAUSE.md`).

**Fix.** `boundedScenario()` races every scenario against `FRESH_WORLD_DEADLINE_MS` (120 s,
≈4× the measured 32 s cost of the RT-04 phase on the reference Chromium), clears its timer in a
`finally`, and throws an error naming the bound so a log alone is enough to diagnose the next
occurrence. Shard 4 still passes (139.3 s instrumented). Pinned by two cases in
`tests/shard-browser-suite.test.mjs` that fail on the pre-fix source (verified: 5 pass / 2 fail
before, 7/7 after).

### DEF-08 — The readiness generator understated two totals (fixed)

`scripts/readiness_counts.py` named each Node suite by its **pass** count while the checklist
row is read as *suite size*, so a suite that skips a case under one environment read smaller
than it is: `workflow-injection-scan.test.mjs` skips two parsed-walk cases without PyYAML, which
is exactly how CI runs it, so the row said 20 where the file declares 22. The Python row had
the mirror problem: it added the four checklist-reading tests to the numerator but not to the
stated total, so the row disagreed with `discover` (368 stated vs 378 collected) — and the
gate that compares them, `test_the_python_total_in_the_report_matches_the_discovered_suite`,
failed on `main`. `readiness_counts.py --check` was therefore red before this branch.

**Fix.** A suite's size is what it declares (`pass + skipped + fail`, computed in
`parse_node_output` and carried as `total`); the Python row states the collected total and
counts every collected test that did not fail. `--write` then `--check` both pass, and the
stale `FAIL (371/374)` row is now `PASS`.

### DEF-09 — A CI-integrity test pinned one string and let its guard rot (fixed)

`test_ci_workflow_integrity.py` asserted the literal string
`"}, scenario, captureFailureScreenshot);"`. That string was the *old* shape of the shared
wrapper — the one that had no deadline. Pinning it meant the deadline fix could not land without
editing the test, which is correct, but the assertion also never checked that the behavioural
guard it exists for (the scenario, not the world factory, is what gets bounded) was in place.
It now asserts the wrapper call shape, the `boundedScenario` definition, the `Promise.race` and
the named constant, so removing any one of them fails the gate.

### TD-13 — Build-bound evidence must be re-generated whenever the page changes (process)

`scripts/evidence_manifest.py` binds 9 artifacts to `index.html`'s exact sha256. The boot fix
changes the page by +6,136 bytes, so every bound artifact went stale at once and the
`evidence --check` step in `ci.yml` turned red — correctly. The manifest's own instructions say
not to re-record a binding for an artifact that was not re-run, so each generator is being
re-executed against the new page in this branch rather than re-bound: `perf_protocol`,
`perf_trace_startup`, `perf_interaction_latency`, `perf_ab_*`, the a11y gate and the mutation
matrix. The reason this is debt and not a one-off: the binding is all-or-nothing, so a
one-character change to the shell invalidates nine independent measurements, including a 30-minute
soak. That is the right *direction* (stale evidence must not pass) and the wrong *granularity*
(a shell-only change does not alter the exam loader). Recorded for the B5 perf-budget work with a
proposed narrower input digest (the module + data blocks the artifact actually exercised).

**Status note (2026-12-11).** TD-13 reproduced on the very next source change, and got more expensive:
the manifest now binds **11** artifacts (the new `docs/perf/PERF_AB_RENDER_LATENCY_2026-12-11.json` is
the eleventh), and an 8,214-byte change to the page — almost entirely comments — invalidated all of them,
including the 30-minute soak and the ~30-minute mutation matrix. Every generator was re-run against the
new page in the order recorded in `AGENTS_LOG.md`; nothing was re-bound without re-running, per the
manifest's own rule. The proposed fix is unchanged and now has a second data point: the digest should be
the input set the artifact actually exercised (a service-worker or documentation change needs no soak;
a `src/app/domain/cefr.js` change needs the render-latency A/B but not the exam-open one).

## 10. Debt audit 2026-12-25 (branch `arena/27fc588f-chuyen-anh`, base `17658d0`)

Scope: non-feature debt across the repo (defects, debt, maintainability, performance, reliability, CI, release
readiness). Method: lint pass with ESLint 9 (correctness rules) over `src/**/*.js`, `api/**/*.js`,
`scripts/**/*.mjs` (112 files, 21 with findings); module-graph and build validators; baseline and after-change
Node and Python suites; a Node benchmark for each P3 candidate. Every finding has a class, and nothing is claimed
PASS or optimised without a reproducible command.

### 10.1 Findings and dispositions

| # | Location | Class | Mechanism and reachability | Evidence | Priority | Disposition |
|---|---|---|---|---|---|---|
| F1 | `src/app/storage/learner-data.js` (`version` getter) | **Confirmed defect (latent)** | The getter called `fingerprint`, which the module only re-exports (no local binding). Native ESM throws `ReferenceError` on read. The shipped `index.html` is unaffected: the build flattens all modules into one scope. | `tests/learner-data-version.test.mjs` fails before the fix (`ReferenceError: fingerprint is not defined`), passes after. Repro before fix: `THREW ReferenceError`. `build_app.py --check` passes, bundle unchanged (14,208,791 bytes). | P2 (latent) | **Fixed**: import `fingerprint` into the module scope. |
| F2 | `scripts/validate_module_graph.py` | **Confirmed defect in a control** | The validator treated `export {x} from` as an import binding, so it accepted F1. The module-graph check could not catch its own bug class. | New negative control `test_a_re_export_does_not_bind_the_name_locally` fails on the pre-fix tree (`learner-data.js:308: uses 'fingerprint' which is only re-exported ...`), passes after. Validator passes on the fixed tree (71 modules, 0 findings). | P2 | **Fixed**: a re-export is recorded only as a re-export; re-export targets are still validated (step 2b). |
| F3 | `scripts/check_app_modules.mjs` | **Architectural limitation** | It links and evaluates each module, but does not call lazy getters, so it passes on the pre-fix tree too. | Ran on the pre-fix tree: passes. | P3 | Recorded. Fixed indirectly by F2. A getter-level smoke check is deferred (not a v1.1.0 gate). |
| F4 | `src/app/i18n/english-ui.js:676` and `:701` | **Verified debt** | Identical duplicate key with identical value. No conflicting translation, no runtime effect. | `grep` shows both entries, same English text. | P4 | Deferred: remove the second entry in a separate cosmetic pass. |
| F5 | `scripts/mutation_lock.mjs:63` (`finally` rethrows non-ENOENT `rmdirSync` error) | **Unverified risk (narrow)** | A non-ENOENT failure in the `finally` could replace the "another audit holds" error. Needs a filesystem fault on a directory the function just created. | Could not construct the fault in the sandbox without root-level permission tricks; the scenario is fault-only. | P4 | Deferred; recorded as a hazard. Not changed without a reproduction. |
| F6 | 21 `no-unused-vars` hits (`scripts/*.mjs` ~17, `src/app/app/dashboard-view.js:101`, `initial-state.js:1`, `word-detail-view.js:22`, `domain/grading.js:4`, `domain/study-signals.js:76`) | **Verified debt (maintainability)** | Dead imports and locals. No behaviour. | `/tmp/lint/report.json`. | P4 | Deferred: cleanup in a separate pass, with the bundle diff checked. |
| F7 | `scripts/perf_*.mjs` `no-undef` on `window`/`document` | **False positive** | Names are inside `page.evaluate` bodies that run in the browser. | Lint scope only. | — | Rejected as a finding. |
| F8 | `docs/v1.1.0/TECHNICAL_DEBT_AUDIT.md` TD-06 and DEF-03 | **Stale record** | Record said no manifest or service worker. The shipped `index.html` links `manifest.webmanifest` (1) and references `service-worker.js` (2); `pwa-updates.js` registers it. | `grep` on `index.html`. | P3 | **Corrected** (status note added; original kept). Installability and offline launch on a device are not verified here. |
| F9 | Readiness counter (`scripts/readiness_counts.py`) | **Verified: not a counter defect** | I first suspected a counter bug (`590/589`). The real cause in my local runs: `scripts/exams/test_archive.py` needs PyMuPDF (`fitz`), which the sandbox lacked; two archive tests errored, so the row read `FAIL`. Installing `scripts/exams/requirements.txt` fixed the archive tests. No counter code was changed. | `scripts/exams/test_archive.py`: `ModuleNotFoundError: fitz` before, `OK` after. | — | Closed. The counter fix I had been approved to make was not needed. |
| F11 | Hosted `Check readiness checklist counts (DEF-05)` on `24db2b7` | **Confirmed process defect (fixed)** | The checklist and changelog were written by `--write` in a richer environment (venv with PyYAML, no `CI=true`). The hosted `checks` job measures in its own environment (`tests/requirements.txt` and exam requirements installed, `CI=true`, `NODE_PATH` with `yaml@2.9.1`), so the file went stale and the gate failed. The generator's own message says so. | Reproduced under the hosted conditions: `--check` exit 1 ("generated test counts are stale"); after `--write` under the same conditions, `--check` exit 0. CI-parity measure: Python 594 pass / 0 skipped; Node 1621 pass / 5 skipped / 0 fail of 1626. | P2 (CI gate) | **Fixed by regenerating in the CI environment.** Rule: regenerate counts only in the CI-parity environment. |
| F10 | `api/telemetry.js`, `api/app.js` | **Reviewed, no defect found** | Body cap 16384 bytes, origin allowlist, rate limit, SECURITY DEFINER-only DB path. | Source read. No cloud write made (Supabase and Vercel not written to). | — | No change. |

### 10.2 P3 candidates: revalidated decisions

Benchmark: `scripts/bench_p3_aggregates.mjs` (seeded synthetic state on 8,852 deck rows and 3,520 pool rows; 200 iterations;
Node v22.22.3; Node figures only, not browser-measured). Evidence file: `docs/perf/P3_AGGREGATES_2026-12-25.json`.

| Candidate | Ledger row | Measured per call (median / p95 ms, heap per call) | Calls per dashboard redraw (traced) | Decision |
|---|---|---|---|---|
| Mock-pool allocation | 21 | not in this bench (earlier `poolStats` cache already keyed by a progress generation) | — | **Deferred, unchanged** (no new measurement; existing cache covers the repeated walk). |
| Study-signal memoisation | 24 | `evaluateStudySignals` pool walk 1.89 / 2.94, ~102 KB | 1 | **Rejected for now**: 1.9 ms median on a 3,520-row pool; a memo would add a second invalidation path for little gain. Revisit only with a browser redraw measurement showing it matters. |
| Insights partial redraw | 25 | not measurable in Node (DOM work) | — | **Deferred**: needs browser measurement; no evidence it is the bottleneck. |
| XP aggregation | 26 | `calculateXp` 0.20 / 0.27, ~327 KB | 1 (dashboard) | **Rejected**: 0.2 ms per redraw. |
| Dashboard activity aggregation | 28 | heatmap + summary 3.19 / 3.77, ~146 KB | 1 (dashboard) | **Declined with evidence**: ledger row 28's "aggregates activity twice" is not reproduced. `dashboard-view.js:128` calls `studyActivity` once; the two `main.js` providers (467, 598) belong to separate shells. The bench previously counted 2, corrected to 1. |
| Daily-goal progress walk (review thread on `dashboard-view.js:128`) | 28 | `dailyGoalProgress` (`wordsStudiedOnDay`) 2.01 / 2.34, ~27 KB | 1 (dashboard) | **Declined with evidence**: sharing one pass with the heatmap would save at most this walk, about 2 ms per redraw (Node). Not worth the coupling. Revisit with a browser redraw measurement. |

Accounting: about 7.3 ms of Node-measured aggregate work per dashboard redraw (1.9 + 0.2 + 3.2 + 2.0). This is an estimate
from per-call medians, not a measured redraw. The 82.5 ms figure in `PERFORMANCE_AUDIT.md` is the interface-switch
dispatch browser measurement, a different path; it is not a per-redraw baseline for these aggregates.

### 10.3 Verification (this turn)

- Node: `node --test` over every `tests/*.test.js|mjs` (108 files), local run without `CI=true`: 1626 declared, **1619 pass, 0 fail, 7 skipped**, exit 0. CI-parity measure (the readiness gate's run): **1621 pass, 5 skipped, 0 fail of 1626**.
- Python `discover`: 589 tests, OK. Local (no `CI=true`): 11 skipped. CI parity (`CI=true`, `tests/requirements.txt`, exam requirements, `NODE_PATH` with `yaml@2.9.1`): 589 OK, 0 skipped.
- `readiness_counts.py --check` under CI parity: exit 0 (`ok: readiness counts match the measured suites`). Generated rows regenerated through `--write` in that environment, not hand-edited.
- `build_app.py --check`: OK, bundle unchanged. `check_app_modules.mjs`: 71 modules link and evaluate.
- `validate_module_graph.py`: 0 findings; the new control fails on the pre-fix state.
- Baseline before this turn: Node 1625 declared, 1618 pass, 7 skipped, 0 fail (`17658d0`).

| F12 | Hosted `checks` job, step `Check evidence manifest freshness (blocking)` on `7150de3` | **Confirmed (fixed)** | The manifest binds `index.html` to `src/` and the mutation artifact to `tests/`. My source fix and two new test files changed those inputs, so the blocking check failed, as designed. | `scripts/evidence_manifest.py --check` before: `FAIL index.html` and `FAIL mutation-critical-paths-after.json` ("declared inputs changed"). Re-measured the mutation matrix locally with the CI command: 41 mutants, 41 killed, 0 survived, 0 inconclusive; the output is byte-identical to the committed artifact. `index.html` bytes are unchanged (`build_app.py --check`). `--write` then changed exactly those two entries' input hashes; `--check`: 0 failures. | P2 (CI gate) | **Fixed** by re-measurement, not by re-binding alone. |
| F13 | Hosted `Re-measure browser evidence artifacts` (`remeasure-evidence.yml`) on `24db2b7` | **Unverified: blocker** | The run failed at `Re-measure the evidence artifacts` after about 50 minutes; its diagnostics commit also failed. Step logs cannot be read from the sandbox, so the failing record is not identified. The browser records (perf protocol, startup trace, interaction latency, exam soak (30 min), a11y gate) cannot run here: no Playwright and no browser in the sandbox. | Check-run annotations give only the exit code. | P2 | **Open blocker.** Not claimed fixed. Next step: identify the failing record from the run, or re-run the workflow on the final head. |
| F14 | Hosted `browser (webkit shard 4)` on `7150de3` | **Known flake (unchanged)** | `Install webkit for Playwright` failed: "apt stayed locked" (same class as the WebKit apt-lock blocker). | Check-run annotation. | P3 | Not a code failure. Rerun the failed job on the final head. |

### 10.4 Open items (not claimed done)

- F3 getter-level smoke check, F4 duplicate key, F5 mutation-lock hazard, F6 dead code: deferred, classified above.
- Device install and offline launch of the PWA: not verified here (TD-06 now records what the repo has, not device proof).
- Release readiness: unchanged. NOT READY (see `docs/v1.1.0/RELEASE_READINESS_CONCLUSION.md`).
