# Chuyên Anh — v1.1.0 Performance Audit

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`, `index.html` 28,279,108 bytes)
**Branch:** `arena/f399620a-chuyen-anh` (PR #102 open, unmerged)
**Status:** v1.1.0 implementation in progress on `arena/d87cffde-chuyen-anh`; the embed-minification change is measured below. This audit distinguishes reproducible Node parse measurements from unavailable browser/device measurements.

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

### 1.3 Browser-based measurements (historical, NOT re-verified on current build)

The following figures come from README.md (rc9-era harness, Chromium 133, local HTTP, 5 runs/build). They are **historical reference only**; they were not re-measured on the current `main` (`2035df8`) and the README itself notes several were "within noise of the machine."

| Metric | Historical value | Status |
|---|---|---|
| Search open (first, index prewarmed) | 86 → 34 ms | Historical (unverified current) |
| DOMContentLoaded (startup) | 698 → 688 ms | Historical; within noise |
| Typing latency | 9.6 → 9.0 ms | Historical; within noise |
| Open session | 20 → 20 ms | Historical; within noise |
| Sprint session (10 words, 21 turns) | 20.984 ms median / 999 ms per turn | Historical |
| Sprint vs normal session cost | sprint −21.5% per turn, +49.7% per session | Historical |

**No current browser-based baseline exists.** A browser executable/automation tool was not available in this sandbox for the current build (per AGENTS_LOG.md precedent). Re-measuring these in a real browser (Chromium, on a reference low-end device) is a required step of Phase A (see §4).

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
- The baseline audit did not have a comparable browser-performance run. A bundled Chromium executable is now available for correctness E2E in this implementation pass, but no reference-device startup, RSS, or latency benchmark has been established; those remain Phase A measurements.
- `DEPLOY_HOLD = v1.0.0`; `APP_VERSION = 'v1.0.0'` — unchanged by performance work.

---

## 8. v1.1.0 implementation-candidate measurement (2026-12-10)

### Change and frozen comparison

The vocabulary and phrase JSON blocks in `index.html` were pretty-printed even though the application consumes them only via `JSON.parse`. `scripts/embed_vocabulary.py` and `scripts/embed_phrases.py` now serialize embedded payloads with compact separators; canonical `data/*.json` files remain pretty-printed. Exam archive serialization was already compact and was not changed.

- **Frozen pre-change input:** commit `c8f19fec3ba716415f1eda957eac69666b215e29`; HTML SHA-256 `0fc13854569aea3565cd84a0152642885d9bad699a5291c5ec918f78c327d1f2`.
- **Latest candidate input:** commit `acf46f7571038364eb2fdefa8cf1aad2b8659100` (same `index.html` blob as measured `4c2c215`); HTML SHA-256 `d99764a8aa7cc68e9145200c462256e01c000618d434e6c0a19c640f84132b44`. Canonical JSON sources are byte-identical between the baseline and candidate commits.
- **Benchmark source:** corrected `scripts/perf_parse_benchmark.cjs` at `acf46f7571038364eb2fdefa8cf1aad2b8659100`, SHA-256 `014c01d180d568f751aa35e94cd42c5855505da6c2fc776076118c78143fb626`. Per-round group totals now sum only individual `JSON.parse` intervals; forced-GC and harness elapsed time are excluded. Each result records exact input/source commit IDs, input hashes, canonical-file hashes, per-round totals and execution order.
- **Configuration:** Node v22.22.3; `--expose-gc`; 21 rounds for each input per trial; `global.gc()` between samples; canonical and embedded groups alternate first, and each group's payload order reverses on alternating rounds. Trial 1 measured baseline then candidate; trial 2 reversed that order to expose process/order sensitivity. These are separate Node processes with no intentional concurrent benchmark. Canonical files (four, including the curated-key manifest) and actual embedded blocks (three) are reported separately; only the latter is browser-embedded. This is not a browser startup or renderer-memory benchmark.
- **Raw evidence:** baseline/candidate trial 1: [`parse-benchmark-baseline-c8f19fec.json`](../../audit-evidence/v1.1.0/parse-benchmark-baseline-c8f19fec.json), [`parse-benchmark-candidate-4c2c215.json`](../../audit-evidence/v1.1.0/parse-benchmark-candidate-4c2c215.json); reverse-order trial 2: [`parse-benchmark-baseline-c8f19fec-repeat2.json`](../../audit-evidence/v1.1.0/parse-benchmark-baseline-c8f19fec-repeat2.json), [`parse-benchmark-candidate-4c2c215-repeat2.json`](../../audit-evidence/v1.1.0/parse-benchmark-candidate-4c2c215-repeat2.json).
- **Correctness:** `node --test tests/embedded-data.test.cjs` deep-compares parsed embedded vocabulary and phrases with canonical data, checks the three-block inventory, and asserts group totals exclude forced-GC pauses.

| Metric | Trial 1 baseline min / median / max | Trial 1 candidate min / median / max | Trial 2 baseline min / median / max | Trial 2 candidate min / median / max |
|---|---:|---:|---:|---:|
| `index.html` bytes (lower is better) | 28,279,108 | 23,824,313 | 28,279,108 | 23,824,313 |
| Three embedded blocks, combined parse (ms) | 110.83 / 145.13 / 217.62 | 89.05 / 94.99 / 172.70 | 87.39 / 95.81 / 148.44 | 86.17 / 89.27 / 109.65 |
| `vocabulary-data` median parse (ms) | 86.39 | 57.88 | 59.28 | 53.32 |
| `phrase-data` median parse (ms) | 3.68 | 2.27 | 2.36 | 2.24 |
| `exam-data` median parse (ms) | 52.76 | 34.75 | 34.69 | 33.42 |

**Interpretation:** the verified size reduction is **4,454,795 bytes (15.75%)** for `index.html`. Parse timing is visibly order-sensitive: the combined median differences vary substantially between the two reverse-order trials, and all per-trial ranges overlap. The smallest observed combined latency is 87.39 ms for baseline and 86.17 ms for candidate; these minima are not a reliable performance comparison. No speed improvement or regression is claimed. The compact embed reduced measured bytes, but these Node samples do not establish compressed transfer, browser startup, peak renderer memory, or search latency.

**Reproduction:**

```sh
BASELINE_SHA=c8f19fec3ba716415f1eda957eac69666b215e29
CANDIDATE_SHA=acf46f7571038364eb2fdefa8cf1aad2b8659100
git diff --quiet "$BASELINE_SHA" "$CANDIDATE_SHA" -- data/vocabulary.json data/phrases.json data/exam-answer-keys.json data/exam-curated-keys.json
git show "$BASELINE_SHA:index.html" > /tmp/baseline-index.html
git show "$CANDIDATE_SHA:index.html" > /tmp/candidate-index.html
node --expose-gc scripts/perf_parse_benchmark.cjs --rounds 21 --html /tmp/baseline-index.html --input-commit "$BASELINE_SHA" --benchmark-commit "$CANDIDATE_SHA"
node --expose-gc scripts/perf_parse_benchmark.cjs --rounds 21 --html /tmp/candidate-index.html --input-commit "$CANDIDATE_SHA" --benchmark-commit "$CANDIDATE_SHA"
# Repeat in reverse order to reveal process/order sensitivity.
node --test tests/embedded-data.test.cjs
```

For lower-is-better metrics the minimum is the best observed value, and all minima, medians, maxima, and both run orders are retained rather than selecting one favorable trial. The baseline remains the exact pre-change commit above until a later comparable run is explicitly established as the new baseline.

**Candidate byte inventory at `acf46f7571038364eb2fdefa8cf1aad2b8659100` after PWA support and review fixes (direct `wc -c`, not a timing benchmark):** `index.html` 23,824,313 B; `manifest.webmanifest` 481 B; `service-worker.js` 5,097 B; `assets/pwa-icon.svg` 495 B; total **23,830,386 B**. Compared with the frozen pre-change `index.html` alone, this support-asset-inclusive set is 4,448,722 B (15.73%) smaller. This is uncompressed size and does not imply lower HTTP transfer after compression, browser memory, or cache-storage overhead.

---

**End of performance audit.** Related: `TECHNICAL_DEBT_AUDIT.md` (TD-05), `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `ROADMAP_V1.1.0.md`.
