# Performance protocol (Phase A, TD-05)

This is the reproducible measurement protocol for the single-file app. It is
measurement only: it sets **provisional** budgets and reports against them. It
does not optimise anything and it is not a CI gate.

## Run it

```bash
# Node parse is always measured. Browser series need playwright-core and a Chromium:
npm install --no-save --package-lock=false playwright-core@1.55.1
BROWSER_EXECUTABLE=/path/to/chromium node scripts/perf_protocol.mjs --runs 10 --json docs/perf/PERF_BASELINE_PHASE_A.json
```

`--runs` must be at least 3. Every series reports `n`, `median`, `p95`
(nearest-rank), `min` and `max`, and the JSON records the environment: Node,
platform, CPU model and count, memory, browser version, and the app byte size.

## What is measured, and what is kept separate

| Series | Scope | Notes |
| --- | --- | --- |
| `node` | Parse + evaluate of the app module in Node | No browser, no layout. **Never** compare it with a browser number. |
| `coldReady` | Navigation start to the app shell's `[data-view="search"]` nav button visible, in a new browser context | "Ready" is a DOM-visible proxy, not a frame-accurate TTI. |
| `warmReady` | Reload in the same context | Same proxy. |
| `searchCold` | First query after each fresh load: input event to DOM settled | DOM-settled = no mutation for 50 ms; elapsed time runs to the moment that quiet period is met. A run that reaches the 5 s cap is counted in `searchIncomplete` and excluded from the statistics. Not a rendered-frame time. |
| `searchWarm` | Three follow-up queries on the same page | |
| `learnSessionOpen` | Click starting a new Learn session to the first actionable control, timed in-page | DOM-state proxy. |
| `learnStep` | Each Learn interaction click (intro, answer, flip, next) to the next valid control, timed in-page; 10 per run | DOM-state proxy; excludes Playwright round-trips. |
| `heapMb` | `performance.memory.usedJSHeapSize` after warm load | Chromium only. |

## Not measured (recorded as limitations, not estimated)

- **Android and low-end devices.** DP-04 (device details) is unknown. No
  Android conformance is claimed and no device figures are invented.
- **Exam next-question latency** is not measured in the soak run (0 turns; see
  `PERF_EXAM_SOAK_PHASE_A.json`). Exam answer latency is measured (below). Learn
  per-interaction latency and session open are measured in `perf_protocol.mjs`,
  but only for new-card sessions and only as in-page DOM-state proxies.
- **Long-session memory** is measured once (30 min, sandbox Chromium). The
  result shows an upward trend that is not explained; see the soak section.
- **Browser process cold start** (launching the browser binary). Only the
  per-context cold load is measured.
- **Firefox and WebKit.** The baseline was run on Chromium only; the sandbox
  cannot download the other engines.

## Budgets (provisional, reported not enforced)

| Budget | Limit |
| --- | --- |
| Node parse, median | 400 ms |
| Browser cold ready, median | 4000 ms |
| Browser warm ready, median | 2000 ms |
| Search warm, median | 300 ms |
| Search warm, p95 | 800 ms |
| Browser JS heap, median | 250 MB |

The budgets are a starting point for discussion. They are not derived from a
low-end reference device and should be revisited once one is available.

## Baseline (this run)

Source: `docs/perf/PERF_BASELINE_PHASE_A.json` (generated 2026-12-03, 10 runs).
Environment: Node v22.22.3, Linux 6.1 x64, Intel Xeon @ 2.60 GHz, 2 vCPU,
3.9 GB RAM, Chromium 158.0.8127.0. App is 28,279,665 bytes.

| Series | n | median | p95 |
| --- | ---: | ---: | ---: |
| Node parse + evaluate (ms) | 10 | 32.7 | 35.7 |
| Browser cold ready (ms) | 10 | 832 | 945 |
| Browser warm ready (ms) | 10 | 784.5 | 844 |
| Search, first query after load (ms) | 10 | 68.9 | 69.6 |
| Search, warm (ms) | 30 | 62.3 | 63.2 |
| Learn session open (ms) | 10 | 22.4 | 45.4 |
| Learn per interaction (ms) | 100 | 10.9 | 25.9 |
| Browser JS heap (MB) | 10 | 85.3 | 98.2 |

All nine provisional budgets are within their limits on this machine. The Learn
series runs 10 interactions per run on new-card sessions. It does not cover Exam
turns or memory growth over 30 minutes. Search times include the 50 ms quiet period (the settle clock stops only after it). An earlier draft stopped the clock at the last mutation and reported about 3 ms; that figure is superseded and not comparable. No search run timed out (`searchIncomplete` = 0). The Node
parse figure is lower than the historical 224 ms in `PERFORMANCE_AUDIT.md`
(PR #102), which measured a different scope (JSON data loads on an earlier
build). The two numbers are not comparable and this document does not claim a
trend.

## Exam latency and memory soak (`scripts/perf_exam_soak.mjs`)

```bash
BROWSER_EXECUTABLE=/path/to/chromium node scripts/perf_exam_soak.mjs --soak-minutes 12 --sample-seconds 30 --snapshot-minutes 1,11 --snapshot-dir /tmp/snap --json docs/perf/PERF_EXAM_SOAK_PHASE_A.json
node scripts/heap_snapshot_diff.mjs /tmp/snap/minute-1.heapsnapshot /tmp/snap/minute-11.heapsnapshot --retainer-of 'nav-button'
```

Run (this record): Chromium 158.0.8127.0, Node v22.22.3, 2 vCPU, 3,940 MB RAM,
sandbox (not a device; DP-04). Single runs.

- **Exam latency** (real mouse input, `page.mouse`; three papers, 191 next-question turns and 191 answer turns): handler dispatch median 1.1 ms (next question) and 0.6-6.5 ms (answer, by paper); first animation frame after the click median 20.6-23.1 ms. The frame figure is mostly display cadence, not handler cost. Previous record (synchronous 4.8 ms, two frames 10.4 ms) used the pre-rewrite script and is not comparable.
- **Soak** (12.0 min, 665 cycles, 0 action failures, 0 page errors): heap slope +0.23 MB/min. DOM nodes 3,448 to 326,779 and listeners 170 to 50,837 across the run, sampled without a forced GC before each read, so these include uncollected garbage. Forced-GC probes return to baseline (1,924 nodes, 111 listeners for navigation; 1,277 nodes, 123 listeners for the exam cycle).
- **Open memory finding:** the minute-11 snapshot still shows 46,366 detached DOM nodes (8.2 MB), about 205 copies of the search shell. One retainer chain ends at a V8 `DevTools console` global handle. Whether old search shells also chain to one another inside the page is not established. The learn-session workload has not been tested with forced GC. This is open, not a leak diagnosis and not a pass.
- **30-minute soak from the pre-rewrite script** (1,858 cycles, +0.29 MB/min): retained under `supersedes` in the JSON for traceability only.
- Latency is measured in-page with `performance.now()` around a real `click()`;
  it is a proxy for interaction cost, not a rendered-frame trace on a device.

