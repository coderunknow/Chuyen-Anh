# Chuyên Anh — v1.1.0 Performance Audit

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`, `index.html` 28,279,108 bytes)
**Branch:** `arena/f399620a-chuyen-anh` (PR #102 open, unmerged)
**Status:** planning only (revision 2). No production code changes changes in this document.

Performance is a stated product requirement (memory usage and avoiding RAM exhaustion on lower-end devices). The user has not specified numeric budgets; this document establishes a **measured baseline** and proposes **realistic, evidence-derived budgets** for validation. All unverified figures are marked.

**Critical distinction:** Node data-parsing measurements are **not** browser performance/memory measurements. Node RSS after parsing JSON files does **not** prove browser RSS. Browser measurements require a real browser on reference devices and are a Phase A to-measure item.

Related: `TECHNICAL_DEBT_AUDIT.md` (TD-05), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (single-file constraint, PWA), `ROADMAP_V1.1.0.md` (Phase A performance workstream).

---

## 1. Measured baseline (verified on this checkout)

### 1.1 File and payload sizes (verified, `wc -c` / `ls`)

| Asset | Size | Verified |
|---|---|---|
| `index.html` | 28,279,108 bytes (~28.3 MB) | `wc -c index.html` |
| `data/vocabulary.json` | 15,759,348 bytes (~15.0 MB) | `ls -la data/` |
| `data/phrases.json` | 829,281 bytes (~0.8 MB) | `ls -la data/` |
| `data/exam-answer-keys.json` | 9,179,482 bytes (~8.8 MB) | `ls -la data/` |
| `data/exam-curated-keys.json` | 1,626,326 bytes (~1.6 MB) | `ls -la data/` |

`index.html` embeds all three main data payloads (vocabulary-data, phrase-data, exam-data script blocks at lines 1736 / 516609 / 547044) plus ≈ 558,472 lines of HTML/CSS/JS.

### 1.2 JSON parse baseline (Node only — NOT browser)

Measured with `JSON.parse` on the data files in a Node process. This isolates data size from browser DOM/JS-execution cost:

| File | Entries/records | Parse time | Heap after (all three, Node) |
|---|---|---|---|
| `data/vocabulary.json` | 8,852 entries | 146.7 ms | — |
| `data/phrases.json` | 1,094 entries | 6.6 ms | — |
| `data/exam-answer-keys.json` | 106 records | 70.9 ms | — |
| **All three combined** | — | ~224 ms | heapUsed 80.1 MB, heapTotal 99.2 MB, RSS 127.3 MB |

Method: `process.hrtime.bigint()` around each `JSON.parse`; single run on the sandbox Node. These are **lower bounds** for browser cost: the browser must also parse HTML, compile/execute the ≈ 731 KB app module, build the DOM, and retain the parsed structures in the renderer process.

**Do not claim** that the Node RSS (~127 MB) equals browser RSS. Browser RSS will be higher (renderer process + DOM + Blink + V8). The browser baseline is unmeasured.

### 1.3 Browser-based measurements

**Current browser baseline (Phase A protocol, committed).** `docs/perf/PERF_BASELINE_PHASE_A.json` (protocol v1, 10 runs, reload in the same context): cold ready median 832 ms, p95 945 ms; warm ready median 784.5 ms, p95 844 ms. Environment: Chromium 158.0.8127.0; Node v22.22.3; Linux x64 sandbox, 2 vCPU, 3.9 GB RAM. **Device: desktop Linux sandbox only; no Android or low-end device was measured (DP-04).** The PR #103 description reports a different earlier run (cold ready median 1121.5 ms, p95 1262). Environments differ, so the two runs are not averaged and the spread is a measurement caveat.

**Budgets are provisional** (`budgets` in the baseline: cold 4000 ms, warm 2000 ms median) and are reported, not enforced as a gate (DP-11).

**Payload breakdown** (`evidence/benchmarks/results/payload_breakdown.json`, 10 runs): vocabulary JSON.parse median 27.9 ms (p95 31.7); exam JSON.parse median 19.0 ms (p95 21.3). These are desktop measurements.

**Historical figures** (rc9-era harness, Chromium 133, 5 runs per build; kept for reference, not re-verified on the current build):

The following figures come from README.md (rc9-era harness, Chromium 133, local HTTP, 5 runs/build). They are **historical reference only**; they were not re-measured on the current `main` (`2035df8`) and the README itself notes several were "within noise of the machine."

| Metric | Historical value | Status |
|---|---|---|
| Search open (first, index prewarmed) | 86 → 34 ms | Historical (unverified current) |
| DOMContentLoaded (startup) | 698 → 688 ms | Historical; within noise |
| Typing latency | 9.6 → 9.0 ms | Historical; within noise |
| Open session | 20 → 20 ms | Historical; within noise |
| Sprint session (10 words, 21 turns) | 20.984 ms median / 999 ms per turn | Historical |
| Sprint vs normal session cost | sprint −21.5% per turn, +49.7% per session | Historical |

The Phase A protocol above supersedes these for the current build. A low-end device measurement is still required (DP-04); re-measuring these metrics on that device is a required step of Phase A (see §4).

---

## 2. Bottleneck hypotheses (unverified until measured)

Ordered by suspected impact, to be validated in Phase A:

1. **Single-file parse cost.** The browser parses 28.3 MB of HTML (mostly embedded JSON text nodes) plus compiles/executes the app module on every load. Likely the dominant startup cost on low-end devices. *Unverified.*
2. **DOM size.** The app renders lists (vocabulary search, exam archive) into the DOM; pagination is capped at 50 rows, but large initial renders could bloat the DOM. *Unverified.*
3. **Repeated computation on storage events.** `reloadLearnerStores()` re-reads config when another tab writes `localStorage`; could cause redundant recomputation. *Unverified.*
4. **Vocabulary search index.** Built on first Search open (idle, `shouldPrewarmSearchIndex`); not prewarmed everywhere. Search latency (86→34 ms historically) is good but cold-start cost unknown. *Unverified.*
5. **JSON payload held in memory.** All three data blocks are parsed and retained for the session (~80 MB heap in Node; more in browser). On a 1–2 GB RAM Android device this is material. *Unverified.*
6. **No service worker.** Every (re)load fetches/parses the full 28.3 MB from the network (or disk cache). An installed PWA with a service worker could serve from cache. *Unverified benefit.*

---

## 3. Proposed performance budgets (provisional)

These are **proposed targets**, not yet validated against hardware. They must be confirmed or adjusted in Phase A after measurement on reference devices. Each budget is stated as "target (baseline to beat / unknown)".

| Area | Proposed budget | Basis |
|---|---|---|
| Cold startup (time to interactive, reference desktop) | ≤ 2.5 s | Current unknown; historical DCL ~0.7 s on desktop (within noise) |
| Cold startup (low-end Android, reference device) | ≤ 5 s | Proposed; must be measured (Android device model/version/RAM pending — `DECISIONS_PENDING.md` DP-04) |
| JSON parse of embedded data (browser) | ≤ 300 ms total | Node baseline ~224 ms; browser will be slower |
| Search open (cold) | ≤ 200 ms | Historical 86 ms warm; cold unknown |
| Typing / per-turn interaction | ≤ 50 ms | Historical ~9–20 ms; headroom for low-end |
| Session open | ≤ 100 ms | Historical 20 ms |
| Peak RSS (browser, low-end Android) | ≤ 150 MB | Unknown; 28 MB payload + renderer overhead |
| Memory growth over a 30-minute session | ≤ 20% | Leak check; no baseline |

**Budgets are provisional.** They will be replaced with measured values after Phase A establishes the baseline. Do not treat these as commitments. Do not optimize based solely on file size or arbitrary RAM limits.

---

## 4. Reproducible measurement protocol

Phase A will establish a repeatable protocol so budgets are evidence-based, not arbitrary:

1. **Reference devices:** one desktop (CI-runner class) and one low-end Android (the available test device — model/Android version/RAM to be supplied, `DECISIONS_PENDING.md` DP-04). Device details are pending; do not invent them.
2. **Instrumentation:** use `performance.now()` / `PerformanceObserver` (navigation timing, long tasks) inside the app, plus Node `process.hrtime` for data-only parse. Log to console; capture in browser tests where available.
3. **Scenarios:**
   - Cold startup (first load, empty cache): time to interactive.
   - Warm startup (service-worker cache hit): time to interactive.
   - Search latency (cold and warm index).
   - Per-turn interaction (typing, answer selection).
   - Session open.
   - Peak memory (RSS/heap) after loading and after a 30-minute session.
4. **Repetition:** N runs per scenario; report **median and p95**; drop outliers only with a documented rule.
5. **Baseline first, then optimize:** measure the current `index.html` (28.3 MB) before any change; every optimization must demonstrate a regression-free improvement against the baseline.
6. **CI separation:** keep fast correctness checks in every CI run; run targeted performance experiments (device/long-run) separately, not on every commit (per mandate: no expensive benchmark jobs in every CI run without justification).
7. **Regression detection:** pin the baseline metrics (after measurement); compare each candidate change's metrics to the baseline; reject changes that exceed a budget without user-value justification.

---

## 5. Regression-detection strategy

- Pin baseline metrics (after measurement) in a committed baseline file.
- CI: fast correctness suite on every PR; performance suite on `main` pushes and on demand (not per-PR, to control CI cost).
- Any change to `index.html` data embedding or the app module must re-run parse/startup benchmarks and be compared to the baseline before merge.
- Rollback: any performance regression is reverted; the previous `index.html` blob is redeployable byte-for-byte.

---

## 6. Platform-specific constraints

- **Android low-end:** 1–2 GB RAM class devices are the concern; the 28 MB payload + browser renderer is the risk. The PWA/service worker and lazy-loading are the main mitigations.
- **Windows desktop:** RAM less constrained; startup less critical; Electron (if ever chosen) would add ~150–400 MB RAM — another reason the Tauri/WebView2 recommendation (3–10 MB, low RAM) in `ARCHITECTURE_PROPOSAL_V1.1.0.md` fits the performance priority.
- **Web (GitHub Pages):** served over HTTPS, single file; no CDN edge tuning in scope.

---

## 7. Evidence references

- `index.html`: 28,279,108 bytes; 558,472 lines; embedded blocks at lines 1736 / 516609 / 547044.
- `data/vocabulary.json` 15,759,348 B (8,852 entries); `data/phrases.json` 829,281 B (1,094 entries); `data/exam-answer-keys.json` 9,179,482 B (106 records).
- Node parse baseline: vocabulary 146.7 ms, phrases 6.6 ms, exams 70.9 ms; combined heapUsed 80.1 MB / RSS 127.3 MB (measured on this checkout; Node only, not browser).
- Historical browser figures: README.md (rc9 harness, Chromium 133) — marked historical, unverified current.
- No browser automation available in this sandbox for current build (AGENTS_LOG.md precedent) — browser baseline is a Phase A to-measure item.
- `DEPLOY_HOLD = v1.0.0`; `APP_VERSION = 'v1.0.0'` — unchanged by performance work.


## 8. Study-pool render-path optimisation (2026-12-11, branch `arena/47ecffb3-chuyen-anh`)

Everything in §1–§7 describes the payload. This section describes the other half of the cost —
**render CPU** — which is where the measured win in this branch is, and it corrects two claims in the
earlier document that the code did not support.

### 8.1 Corrections to the figures this document carried

| Claim here before | Verified now |
|---|---|
| `index.html` = 28,279,108 bytes (§1.1, §7) | **15,457,662 bytes** before this change, **15,465,876 bytes** after (`wc -c`, `build_app.py --check`). The 28.3 MB figure describes the pre-compact-embed page and is ~1.83× the real payload. |
| "8,852 vocabulary entries" (§1.1) | The embedded `vocabulary-data` block is a top-level array of **8,852** rows; **8,112** are headwords without a `familyHead`, **1,271** of those are archived, so the learner-facing focus deck is **6,841**, and the default B2+C1 selection narrows it to **3,020** pool rows / 3,394 in-scope senses. All five figures are pinned by `tests/static-app.test.js` and were re-derived here from the shipped page. |
| `docs/phase-a/PHASE_A_REPORT.md` §33.2 records `cefrDeck()` as memoised | **Not present in `src/app/app/main.js` at `23e2747`** — `grep` found no memo in the tree. The report describes the Phase A branch, not `main`. §8.3 below ships the memo for real. |

### 8.2 Where the render time actually went (measurement, not inference)

V8 CPU-profile sampling at 150 µs through CDP, on the committed pre-change build (`18884fcd…`), four
phases (numbers are self-time share of sampled JS):

| Phase | Total | Top self-time |
|---|---|---|
| Boot | 894 ms | `(program)` 49.4%, `normalize` 13.8%, `normalizeTyped` 2.8%, `senseViewEntry` 2.3%, `sanitizeCefrSelection` 2.2% |
| Navigate → Learn | 941 ms | `normalize` 6.7%, `filterVocabularySensesByCefr` 3.7%, `filterVocabularyByCefr` 3.1% |
| Re-render Learn | 842 ms | `normalize` 4.94%, `countDistractorCandidates` 4.11%, `normalizeTyped` 2.53% |
| Navigate ×5 | 2,793 ms | `normalize` 7.80%, `countDistractorCandidates` 4.52%, `senseMatchesNormalized` 4.45%, `normalizeTyped` 3.80%, `senseViewEntry` 3.36%, 55.5% idle |

Two conclusions the profiles forced:

1. **The exam tab is not CPU-bound** (list 315 ms, detail 1,831 ms at 89.7% idle, answer loop 526 ms
   at 96.3% idle). Optimising it would have been the surface-level move; the bottleneck is the study
   pool.
2. One redraw asks for the CEFR study view **8–15 times** (`study-config-view.js` ×6,
   `dashboard-view.js` ×4, `learn-view.js` ×2, `main.js` ×2) and each request rebuilt the whole view.

### 8.3 The five changes, each with its root cause

| # | Root cause | Fix |
|---|---|---|
| 1 | `cefrDeck()` called `filterVocabularySensesByCefr` on every request: O(rows) plus one allocated sense view per in-scope row, 8–15× per redraw. Because it returned a **new array of new row objects each time**, every identity-keyed cache missed together on each ask — `entrySensesCache`/`senseViewCache` and `optionKeyCache` on the row, `distractorPoolCache` on the deck array; each of them does hit when handed the same objects again, so the win came from building once, not from cheaper keys. | `cefrDeck()` memoised on `cefrSelectionSignature(cefrSelection)` — a content key, so an import that assigns an equal-but-fresh record reuses the view and an in-place mutation cannot read a stale deck. `tests/cefr-deck-memo.test.mjs` (11 tests) pins both directions. |
| 2 | `filterVocabularySensesByCefr` normalised the selection and rebuilt the cache key **per row** (~6,800× per call). | One normalisation and one signature per pass; the per-row entry goes through `senseViewEntryNormalized`. |
| 3 | `cefrLevelCounts()` / `cefrSenseCounts()` walked the whole 6,841-row bank on every redraw that shows the study panel. | One frozen `cefrCounts()` memo — both are pure functions of the immutable `deck`. |
| 4 | `studyPoolIds()` rebuilt a `Set` of every pool id on each call; `renderShell` called it twice (stats, deck size) and `learn-view.js` a third time. | Cached on the identity of the memoised pool; `renderShell` walks the pool once and feeds both consumers; `learn-view.js` uses the shared accessor. |
| 5 | `countDistractorCandidates` and `distractors()` each spelled out the candidate rule, **and the two spellings differed** (count keyed on `normalize()`, generator on `optionKeys()` = `normalize()` + `normalizeTyped()`). A deck holding ids 838/1505 — one gloss with a trailing period, one without — is counted as 3 distractors but generates 2: the planner promises a turn the generator returns as `unavailable`, and `session-flow.js` drops the card ungraded. | One exported `createDistractorRule(current, field, usable)` consumed by both (`claim()` records the keys a picked row removes). Equivalence proven on real data, not asserted: pool 3,020 and 6,841 rows — **0** per-field count differences vs the old rule, **0** mismatches against the generator's uncapped count, **0** crossings of the `>=3` availability threshold. `tests/distractor-availability.test.mjs` (8 tests) drives the two functions against each other and fails against the pre-fix implementation (verified by reverting the count and re-running: 3 failures). |

Two further defects were found while hardening the tests, both fixed with the tests that pin them:

- **The offline cache name had drifted.** `service-worker.js` hardcoded
  `chuyen-anh-offline-v1.1.0-dev1` while `src/app/core/constants.js` declares `APP_VERSION = 'v1.0.0'`
  — the string that decides whether an installed learner keeps the previous release offline. The name
  is now derived (`${CACHE_PREFIX}${APP_VERSION}`), `README.md` states the new bump rule, and
  `tests/service-worker.test.cjs` (3 new tests) + `tests/embedded-data.test.cjs` +
  `tests/browser-pwa.cjs` read the value from the sources instead of pinning a literal that must be
  hand-edited every release.
- **A memo was claimed by a comment.** `question-builder.js` asserted the count and the generator
  "cannot disagree"; they did. Any invariant comment that no test enforces is a claim, not a guard —
  this branch now tests the ones it relies on.

### 8.4 Benchmark method, and the flaw in the previous one

`scripts/perf_ab_node_parse.mjs` already documents the defect it was written to fix: comparing two
builds with two separate `perf_protocol.mjs` invocations attributes machine drift to the change — on
this repository that produced an 11.8% "regression" for a 4,316-byte difference, then 5–10%
"improvements" for the same pair depending on the session. The recorded Phase A baseline series was
built that way, so **it is not usable as an A/B**, and this branch does not use it as one.

Frozen baseline for this change, recorded before implementing:

| Field | Value |
|---|---|
| Pre-change commit | `23e2747b77fdcb97ac43c692f5d646a65be4b1f1` (branch base, `main` tip) |
| Pre-change artifact | `index.html` sha256 `18884fcde297c282d121092ce14e0c69d3dd5057afcc46150fc53904fb381adb`, 15,457,662 bytes |
| Post-change artifact | sha256 `af0f2019711e491b759d5e281f7910d9f3438f2b761718244711b55dbc04c49c`, 15,465,876 bytes (+8,214, essentially the new comments) |
| Comparison builds | `/tmp/base.html` (pre) vs `/tmp/candidate.html` (post) — byte-identical to the committed artifacts |
| Config | interleaved A/B: `perf_ab_*` 21/31/31 samples; new `perf_ab_render_latency.mjs` 4 rounds × 10 runs per side, first side alternating per round; Chromium 133.0.6943.0; nothing else on the host |
| Direction | all latency metrics are lower-is-better; the A/B verdict rule is "a shift counts only when it exceeds the worst single-round deviation either side showed from its own median" |

`scripts/perf_ab_render_latency.mjs` is new. It drives the real protocol
(`scripts/perf_interaction_latency.mjs`, extended with `--index`/`--variant`) instead of
reimplementing it, and it **refuses to write an artifact when fewer than two comparable rounds
survived**. Two harness bugs were found the hard way while building it, and both are now pinned by
`tests/perf-ab-render-latency.test.mjs` (5 tests): an `--index=PATH` token is silently ignored by
`flag()` (the first 18-minute run measured the candidate twice and reported "no change"), and
`files.map(resolve)` passes `(value, index, array)` into a variadic path function.

### 8.5 Results (interleaved A/B — the evidence the speed claim rests on)

`docs/perf/PERF_AB_RENDER_LATENCY_2026-12-11.json`, 4 rounds × 10 runs, medians in ms:

| Interaction (metric) | Before | After | Shift | Round noise | Beyond noise? |
|---|---|---|---|---|---|
| **interface switch click → rendered shell** | 241.30 | **131.90** | **−45.3%** | 3.9% | **yes** |
| **interface switch click (dispatch only)** | 192.10 | **82.50** | **−57.1%** | 4.5% | **yes** |
| **learn next-card click → rendered prompt** | 70.55 | **63.80** | **−9.6%** | 2.4% | **yes** |
| **learn next-card click (dispatch only)** | 15.60 | **8.60** | **−44.9%** | 5.8% | **yes** |
| search keystroke → rendered results | 105.25 | 104.95 | −0.3% | 5.7% | no |
| search keystroke (dispatch) | 23.90 | 23.95 | +0.2% | 1.3% | no |
| learn answer click → rendered feedback | 128.20 | 126.40 | −1.4% | 11.9% | no |
| learn answer click (dispatch) | 55.00 | 56.45 | +2.6% | 9.3% | no |
| exam search keystroke → rendered catalogue | 47.40 | 47.40 | 0.0% | 0.6% | no |
| exam search keystroke (dispatch) | 23.55 | 23.55 | 0.0% | 1.1% | no |

4 of 10 series moved beyond their own noise floor, **all four in the improving direction**; no series
regressed beyond its noise floor. Per-side round medians, before → after: interface shell
[234.9, 238.3, 244.3, 245.1] → [129.6, 130.9, 132.9, 137.0], interface dispatch
[186.4, 189.5, 194.7, 196.1] → [78.8, 82.3, 82.7, 83.2], next-card [69.8, 70.1, 71.0, 71.0] →
[62.3, 63.8, 63.8, 64.4], next-card dispatch [15.5, 15.6, 15.6, 15.8] → [8.2, 8.5, 8.7, 9.1]. The two biggest effects are exactly the paths the root causes
predicted (the shell redraw asks for the pool 8–15×; the next-card turn rebuilds the question options
from the pool). Search/learn-answer sit inside their bands — reported, not dropped.

The three pre-existing interleaved A/B harnesses, re-run on the same pair (`--samples 21/31/31`),
confirm the change does not touch what they measure:

| Series | Before | After | Shift | 95% CI overlap |
|---|---|---|---|---|
| Node cold parse + evaluate | 46.89 ms | 46.71 ms | −0.38% | overlap → no claim |
| Page boot (extract+parse+boot) | 185.21 ms | 183.81 ms | −0.76% | overlap → no claim |
| Exam open (extract+parse+validate) | 60.15 ms | 61.07 ms | +1.53% | overlap → no claim |

### 8.6 Single-invocation series: recorded, and why they are not the claim

`docs/perf/PERF_BASELINE_PHASE_A.json` and `docs/perf/PERF_INTERACTION_LATENCY_PHASE_A.json` were
re-run against `af0f2019…` (all budgets `within`, `learnIncomplete 0`, `searchIncomplete 0`,
`noPaintingChange []`). Their medians versus the pre-change run of the same scripts:

| Metric | Pre-change run | Post-change run | |
|---|---|---|---|
| `coldReady` | 872 ms | 762 ms | −12.6% |
| `warmReady` | 841.5 ms | 769.5 ms | −8.6% |
| `learnStep` | 13.3 ms | 8.0 ms | −39.8% |
| `learnSessionOpen` | 35.7 ms | 31.0 ms | −13.2% |
| `heapMb` | 48.1 MB | 40.1 MB | −16.6% |
| `interface switch → rendered` | 237.7 ms | 133.5 ms | −43.8% |
| `node` | 46.2 ms | 50.3 ms | **+8.9%** |
| `search keystroke → rendered` | 91 ms | 104.2 ms | **+14.5%** |

Read as a set these numbers are incoherent — the same change that shows −45% on the shell also shows
+8.9% on a Node-only parse that the change does not touch at all, and the interleaved A/B for that
same parse says −0.38%. **That incoherence is the point**: these two series were produced by separate
invocations on a host that restarted mid-session, and they are recorded here only because
`evidence_manifest.py` binds them to the build. The §8.5 table is what this branch claims.

A widened pass of the page-boot A/B on the same pair (`scripts/perf_ab_page_boot.mjs --samples 45`,
artifact sha256 `be2ee5a81f332c1e…`, its own `payload` block recording 15,457,662 → 15,465,876 bytes)
makes the point twice over. The absolute medians moved from 185.21 / 183.81 ms to **191.82 / 191.43 ms**
between two passes of the *same* harness on the *same* files — a 3.6% drift of the host — while the
shift stayed inside the intervals: −0.2%, 95% CIs 189.35–194.30 vs 189.51–193.35,
`distinguishableFromNoise: false` at 45 samples per side as well as at 31. That is why no startup claim
is made in either direction, and why the interleaved §8.5 series — where both sides are measured in the
same alternation, so host drift cannot be attributed to the change — carry the speed claim instead.

### 8.7 Limits, honestly stated

- One desktop-class Linux sandbox, headless Chromium 133.0.6943.0. **No Android or low-end device
  measurement** (DP-04 remains open); "rendered" is the first animation frame after a DOM mutation in
  the watched region, not an INP or a pixel-diff timestamp.
- 4 rounds per side is a noise-floor comparison on this host, **not a p-value**. The `exam search`
  series had 28% round spread and cannot resolve anything smaller.
- Firefox/WebKit binaries are not obtainable in this sandbox (CDN TLS failure); the hosted matrix
  covers them on the PR. Hosted Actions job logs/artifacts are unreachable from here, so CI is read
  through the check-report API only.
- Not done, with reasons: **comment stripping in the build** — standalone comments are ~170.8 KB,
  20.8% of module text but only **1.10% of the page**, against ~200 KB of data-block reduction per
  1% gain; not worth a JS parser in the audited build path. **A global string memo for `normalize()`**
  (13.8% of boot self-time) — unbounded cache over an input the app does not control, and after the
  pool memo the same fold no longer runs 8–15× per redraw; the callers that mattered now memo per row
  (`optionKeyCache`, `posTokenCache`, `glossEqualityCache`, `senseViewCache`). Re-evaluate only with a
  bounded, keyed design.
- Source-level old-vs-new, same input bytes, same machine, one process each — the pre-change sources
  taken from `git archive HEAD` and driven through the app's own `loadVocabulary` → deck 6,841 → pool
  3,020 path against the pre-change page:

  | Call | Pre-change `src/` | This branch |
  |---|---|---|
  | `filterVocabularySensesByCefr(deck, sel)`, first call | 56.66 ms | 30.66 ms |
  | the same call repeated with the identical selection | 20.63 ms | **2.48 ms** |
  | the same membership with the level order reversed | 19.28 ms | **7.03 ms** |
  | row object reused across the reversed-order call | **no** | **yes** |
  | eight-type availability sweep immediately after | 193.9 ms | 178.7 ms |

  The reused row identity is the mechanism: when every consumer receives the same sense-view objects,
  the `WeakMap` caches downstream (`optionKeyCache`, `distractorPoolCache`, the gloss memos) stay warm,
  which is what the ~4.5% `countDistractorCandidates` share of the navigation profile was paying for.
  `filterVocabularySensesByCefr` itself still returns a new array per call — the identity guarantee
  lives in `cefrDeck()`, and `tests/cefr-deck-memo.test.mjs` pins that function, not this one.
- The remaining big item is the **availability sweep**: over the app's own pool it costs **299.8 ms
  cold and 38.9 ms warm** (eight exercise types × 3,020 rows, Node, no browser). The cold half is
  filling the per-row caches for freshly allocated views, which happens on a selection change rather
  than on every redraw. A per-row availability memo would take most of the 38.9 ms warm path (up to
  ~47% of the post-change interface-switch dispatch) and none of the cold one. It is the next lever and
  was deliberately **not** added here: a source change after the A/B rounds would invalidate all 11
  build-bound artifacts, and shipping it unmeasured would be the kind of claim this section exists to
  avoid.
- `poolStats()` still walks every stored progress record 3–4× per redraw (~2–3 ms of the 82.5 ms
  dispatch, estimated from the row counts, not measured as a standalone series). Removing it needs a
  progress-generation counter threaded through the controllers; recorded as the next lever rather than
  done half-way in this branch.

### 8.8 Review round (CodeRabbit, PR #115): three harness defects, and a re-measurement

Five actionable findings. Four were valid and are fixed; the fifth was directionally right but wrong
about a mechanism, and the wording it objected to has been replaced with the verified statement.

| Finding | Verdict | What happened |
|---|---|---|
| `stats()` took the upper middle value for an even round count, unlike the protocol it measures (`scripts/perf_interaction_latency.mjs:77`) | **valid** | With `--rounds 4` that is every median the harness reports. Now averages the middle pair, and a test greps the child protocol for the rule so the two cannot drift apart. |
| Samples were pushed before the round-completeness check | **valid** | A round whose second side died added an unpaired value, so the two medians described different moments. Replaced by `createRoundCollector()`: a round stages, and commits only when both sides reported. |
| The comparable-series guard counted array length | **valid** | `NaN` is a declared missing sample (the child returns null medians when its timed actions did not finish), so it could satisfy the two-round minimum. `usableSeries()` counts finite values only. |
| CHANGELOG overstated the pre-change cache behaviour | **partly wrong** | The review's premise — that `optionKeyCache` was string-keyed and hit on repeated calls — is not what the code says: it is a `WeakMap` keyed on the row (`src/app/domain/question-builder.js:142`). The wording it objected to was still loose, so §8.3 and the CHANGELOG now name each cache and its key, and say plainly that the win came from building the pool once, not from cheaper key computation. |
| README's deploy instructions should rebuild the page after bumping both `APP_VERSION` declarations | **valid** | Added: run `python3 scripts/build_app.py` to regenerate `index.html` before `python3 scripts/build_app.py --check`, because the generated page embeds `src/app/**` and a stale page trips the source/page equality check. |

The median finding exposed a second problem the review did not name: §8.5's Before/After cells had
been transcribed with a different aggregation than the artifact's own `median` fields. The table is now
generated from the artifact, and the A/B was **re-run** with the corrected harness rather than the
numbers being adjusted in place — 4 rounds × 10 runs, the same two files (`18884fcd…` before,
`af0f2019…` after), 0 failed rounds, `docs/perf/PERF_AB_RENDER_LATENCY_2026-12-11.json`
sha256 `969d0969…`, superseding the artifact committed at `17b0542` (sha256 `60b04553…`).

What moved, and what did not: interface switch −44.3% → **−45.3%** rendered, −57.0% → **−57.1%**
dispatch; learn next-card −13.8% → **−9.6%** rendered, −45.1% → **−44.9%** dispatch. The next-card
rendered shift is the one figure the correction genuinely reduced, and it is still separable from its
2.4% round noise. The same 4 of 10 series remain beyond noise, still all improving; the series that
were reported as unchanged are unchanged again, with `exam search` now at 0.0% on a 0.6% floor.

No file under `src/app/**` changed in this round, so the shipped page is still `af0f2019711e…` and the
soak, mutation matrix, a11y gate and single-invocation series remain valid as measured. The evidence
manifest was regenerated, not hand-edited, for the one artifact that changed bytes.

## 9. Startup trace: what the main thread actually did (2026-12-22)

§2 lists six hypotheses and marks every one *unverified*. This section records the first of them
being measured rather than reasoned about, and it does not touch the other five.

**Re-measure, 2026-12-18.** The trace was re-run in hosted CI run `51525940182` (commit `1a785d4`; the re-measure job committed its artifacts as `878c678`) against `index.html` 14,200,111 bytes
(`3ce07412…`) on an Azure runner (Chromium 140, 4 vCPUs). Window 660.6 ms median / 747.4 p95; the top exclusive
components are `other` 33 %, `ParseHTML` 25 % and `RunTask` 24 % of busy time. No component exceeds half, so the
conclusion below (no dominant phase) still holds on the new run. The tables that follow are the earlier sandbox
run and are kept for history; they are not the current measurement.

**Method** (`docs/perf/README.md` § *Startup trace*): `scripts/perf_trace_startup.mjs` drives
headless Chromium through CDP `Tracing`, starts the trace clock at `navigationStart` and stops it on
the harness mark once the search view is visible, then reports the **exclusive self time** of every
traced event type in that window — children subtracted, so no category double-counts work another
category already owns. Recorded run: `docs/perf/PERF_TRACE_STARTUP_PHASE_A.json` (**n = 10, 0 failures**). The artifact's own
metadata is the source for these numbers: `html` = `index.html` 14,207,976 bytes (sha256 `c9fbd1b9…`), and
`environment` = GitHub-hosted Linux x64, 4 vCPU, Chromium 140.0.7339.186. That build is the one the artifact
was measured against; the current `index.html` differs, so the artifact is stale until the hosted re-measure
regenerates it (review thread 22: earlier prose named a different size, sandbox and CPU count, which were not
this artifact's).

| | median | p95 |
|---|---:|---:|
| window | 842.9 ms | 922.1 ms |
| busy | 791.9 ms | 874.2 ms |
| idle | 54.1 ms | 75.9 ms |

Exclusive self time by event type (ms):

| event | median | p95 | share of busy |
|---|---:|---:|---:|
| `other` (see below) | 330.8 | 362.6 | 42 % |
| `ParseHTML` | 184.5 | 209.2 | 23 % |
| `RunTask` | 147.5 | 172.4 | 19 % |
| `FunctionCall` | 70.8 | 100.2 | 9 % |
| `v8.evaluateModule` | 36.6 | 42.9 | 5 % |
| `Layout` | 30.1 | 35.7 | 4 % |
| `v8.compileModule` | 14.6 | 18.1 | 2 % |
| `EvaluateScript` | 12.0 | 17.7 | 2 % |
| `UpdateLayoutTree` | 6.2 | 7.0 | 1 % |
| `Paint` | 1.9 | 2.3 | <1 % |

`other` is every event type the instrument's category list does not name, and it is now itself
decomposed: `RunMicrotasks` 208.0 / 244.7, `v8.evaluateModule` 36.6 / 42.9,
`V8.GC_SCAVENGER_SCAVENGE_PARALLEL` 25.1 / 38.5, `V8.GC_MC_INCREMENTAL` 7.0 / 18.4,
`V8.HandleInterrupts` 5.2 / 12.6, then a tail below 1.5 ms. Per-name medians are not summed — medians
are not additive — and the breakdown note says so.

**What this settles about §2.** Hypothesis 1 (single-file parse cost, "likely the dominant startup
cost") is now **measured on this desktop host**: `ParseHTML` is 23 % of busy time, second to the
named microtask drain and ahead of `RunTask`, so on this machine HTML parsing is a large cost and not
the dominant one. Hypothesis 4's script-evaluation side is likewise visible and bounded —
`v8.evaluateModule` 36.6, `v8.compileModule` 14.6, `EvaluateScript` 12.0 ms median, about 8 %
together. Hypotheses 2, 3, 5 and 6 are untouched by this instrument and stay *unverified*.

**What it does not settle.** The dominant-cost claim for **low-end Android** is still unverified —
that was the wording of hypothesis 1 and it needs DP-04's device, which does not exist in this
sandbox. No single component exceeds half of busy time (the top three are 26 %, 23 % and 19 %), so
no dominant phase is claimed, and `RunMicrotasks`' self time is by construction the V8 work no other
traced event claims rather than a pipeline stage you could point at. This is a decomposition of an
unchanged workload: **no performance improvement is claimed anywhere in this section**, and the
A3.4 size/parse work recorded in §8 is a separate measurement on a separate build.

---

**End of performance audit.** Related: `TECHNICAL_DEBT_AUDIT.md` (TD-05, TD-13), `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `ROADMAP_V1.1.0.md`.
