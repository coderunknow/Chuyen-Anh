# Chuyên Anh — v1.1.0 Performance Audit

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`, `index.html` 28,279,108 bytes)
**Status:** Phase 1 planning only. No production code changes in this phase.

Performance is a stated product requirement (memory usage and avoiding RAM exhaustion on lower-end devices). The user has not specified numeric budgets; this document establishes a **measured baseline** and proposes **realistic, evidence-derived budgets** for validation. All unverified figures are marked.

Related: `TECHNICAL_DEBT_AUDIT.md` (TD-05), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (single-file constraint), `ROADMAP_V1.1.0.md` (Phase A performance workstream).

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

`index.html` embeds all three data payloads (vocabulary-data, phrase-data, exam-data script blocks at lines 1736 / 516609 / 547044) plus ≈ 558,472 lines of HTML/CSS/JS.

### 1.2 JSON parse baseline (Node, verified)

Measured with `JSON.parse` on the data files (Node process; this isolates data size from browser DOM/JS-execution cost):

| File | Entries/records | Parse time | Heap after (all three) |
|---|---|---|---|
| `data/vocabulary.json` | 8,852 entries | 146.7 ms | — |
| `data/phrases.json` | 1,094 entries | 6.6 ms | — |
| `data/exam-answer-keys.json` | 106 records | 70.9 ms | — |
| **All three combined** | — | ~224 ms | heapUsed 80.1 MB, heapTotal 99.2 MB, RSS 127.3 MB |

Method: `process.hrtime.bigint()` around each `JSON.parse`; single run on the sandbox Node. These are lower bounds for browser cost (browser must also parse HTML, compile/execute the ≈ 731 KB app module, and build the DOM).

### 1.3 Browser-based measurements (historical, NOT re-verified on current build)

The following figures come from README.md (rc9-era harness, Chromium 133, local HTTP, 5 runs/build). They are **historical reference only**; they were not re-measured on the current `main` (`2035df8`) and the README itself notes several were "within noise of the machine" and "not counted as improvement."

| Metric | Historical value | Status |
|---|---|---|
| Search open (first, index prewarmed) | 86 → 34 ms | Historical (unverified current) |
| Search open (cold) | not separately reported | Not measured |
| DOMContentLoaded (startup) | 698 → 688 ms | Historical; within noise |
| Typing latency | 9.6 → 9.0 ms | Historical; within noise |
| Open session | 20 → 20 ms | Historical; within noise |
| Sprint session (10 words, 21 turns) | 20.984 ms median / 999 ms per turn | Historical |
| Sprint vs normal session cost | sprint −21.5% per turn, +49.7% per session | Historical |

**No current browser-based baseline exists.** A browser executable/automation tool was not available in this sandbox for the current build (per AGENTS_LOG.md precedent). Re-measuring these in a real browser (Chromium, on a reference low-end device) is a required step of Phase A (see §5).

### 1.4 Memory context

Node RSS after parsing the three data files: ~127 MB. Browser RSS will be higher (renderer process + DOM + Blink). The product's stated priority is avoiding RAM exhaustion on lower-end Android devices; a 28 MB single-file payload parsed on every load is the primary suspect, but it is **unmeasured** on target hardware.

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

## 3. Proposed performance budgets

These are **proposed targets**, not yet validated against hardware. They must be confirmed or adjusted in Phase A after measurement on reference devices. Each budget is stated as "target (baseline to beat / unknown)".

| Area | Proposed budget | Basis |
|---|---|---|
| Cold startup (time to interactive, reference desktop) | ≤ 2.5 s | Current unknown; historical DCL ~0.7 s on desktop (within noise) |
| Cold startup (low-end Android, reference device) | ≤ 5 s | Proposed; must be measured (Android device model/RAM pending — `DECISIONS_PENDING.md`) |
| JSON parse of embedded data (browser) | ≤ 300 ms total | Node baseline ~224 ms; browser will be slower |
| Search open (cold) | ≤ 200 ms | Historical 86 ms warm; cold unknown |
| Typing / per-turn interaction | ≤ 50 ms | Historical ~9–20 ms; headroom for low-end |
| Session open | ≤ 100 ms | Historical 20 ms |
| Peak RSS (browser, low-end Android) | ≤ 150 MB | Unknown; 28 MB payload + renderer overhead |
| Memory growth over a 30-minute session | ≤ 20% | Leak check; no baseline |

**Budgets are provisional.** They will be replaced with measured values after Phase A establishes the baseline. Do not treat these as commitments.

---

## 4. Optimization proposals (candidate backlog, prioritized)

| # | Proposal | Expected benefit | Cost | Risk | Phase |
|---|---|---|---|---|---|
| P-1 | Measure baseline on reference devices (desktop + low-end Android) | Establishes true budgets | Medium | Low | A |
| P-2 | Add service worker + cache `index.html` (PWA) | Offline launch; avoid re-parse on repeat loads | Medium | Low | A/B |
| P-3 | Lazy-load embedded data blocks (parse vocabulary/phrases/exams on demand) | Reduce initial parse & memory | Medium | Medium (must keep the 3 `script id=` blocks & validation) | A/B |
| P-4 | Cap/paginate all long-list renders at 50 rows (already done for search; verify exams) | Bound DOM size | Low | Low | A |
| P-5 | Debounce/storage-event coalescing for `reloadLearnerStores()` | Avoid redundant recomputation | Low | Low | A |
| P-6 | Profile and hot-path optimize the scheduler/session selectors | Reduce per-turn latency | Medium | Medium (scheduler correctness must keep regression tests green) | A |

Only P-1 is release-critical (you cannot set valid budgets without measuring). P-2–P-6 are candidates pending P-1 results.

---

## 5. Benchmark methodology

To avoid inventing numbers, Phase A will:

1. **Define reference devices:** one desktop (CI runner class) and one low-end Android (the available test device — model/Android version/RAM to be supplied, `DECISIONS_PENDING.md`).
2. **Instrument:** use `performance.now()` / `PerformanceObserver` (navigation timing, long tasks) inside the app, plus Node `process.hrtime` for data-only parse. Log to console; capture in browser tests where available.
3. **Repeat:** N runs per scenario, report median + p95; drop outliers only with a documented rule.
4. **Baseline first, then optimize:** measure the current `index.html` (28.3 MB) before any change; every optimization must demonstrate a regression-free improvement against the baseline.
5. **CI separation:** keep fast correctness checks in every CI run; run targeted performance experiments (device/long-run) separately, not on every commit (per mandate: no expensive benchmark jobs in every CI run without justification).
6. **Regression detection:** compare each candidate change's metrics to the pinned baseline; a change that exceeds a budget without a user-value justification is rejected.

---

## 6. Regression-detection strategy

- Pin the baseline metrics (after measurement) in `PERFORMANCE_AUDIT.md` or a committed `benchmarks/baseline.json`.
- CI: fast correctness suite on every PR; performance suite on `main` pushes and on demand (not per-PR, to control CI cost).
- Any change to `index.html` data embedding or the app module must re-run the parse/startup benchmarks and be compared to the baseline before merge.
- Rollback: any performance regression is reverted; the previous `index.html` blob is redeployable byte-for-byte.

---

## 7. Platform-specific constraints

- **Android low-end:** 1–2 GB RAM class devices are the concern; the 28 MB payload + browser renderer is the risk. The PWA/service worker (P-2) and lazy-loading (P-3) are the main mitigations.
- **Windows desktop:** RAM less constrained; startup less critical; Electron (if ever chosen) would add ~150–400 MB RAM — another reason the Tauri/WebView2 recommendation (3–10 MB, low RAM) in `ARCHITECTURE_PROPOSAL_V1.1.0.md` fits the performance priority.
- **Web (GitHub Pages):** served over HTTPS, single file; no CDN edge tuning in scope.

---

## 8. Evidence references

- `index.html`: 28,279,108 bytes; 558,472 lines; embedded blocks at lines 1736 / 516609 / 547044.
- `data/vocabulary.json` 15,759,348 B (8,852 entries); `data/phrases.json` 829,281 B (1,094 entries); `data/exam-answer-keys.json` 9,179,482 B (106 records).
- Node parse baseline: vocabulary 146.7 ms, phrases 6.6 ms, exams 70.9 ms; combined heapUsed 80.1 MB / RSS 127.3 MB (measured on this checkout).
- Historical browser figures: README.md (rc9 harness, Chromium 133) — marked historical, unverified current.
- No browser automation available in this sandbox for current build (AGENTS_LOG.md precedent) — browser baseline is a Phase A to-measure item.
- `DEPLOY_HOLD = v1.0.0`; `APP_VERSION = 'v1.0.0'` — unchanged by performance work.

---

**End of performance audit.** Related: `TECHNICAL_DEBT_AUDIT.md` (TD-05), `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `ROADMAP_V1.1.0.md`.
