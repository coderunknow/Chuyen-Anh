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

## Exam latency and 30-minute soak (`scripts/perf_exam_soak.mjs`)

```bash
BROWSER_EXECUTABLE=/path/to/chromium node scripts/perf_exam_soak.mjs --turns 40 --soak-minutes 30 --sample-seconds 60 --json docs/perf/PERF_EXAM_SOAK_PHASE_A.json
```

Run (this record): Chromium 158.0.8127.0, Node v22.22.3, 2 vCPU, 3,940 MB RAM,
sandbox (not a device; DP-04). Single run.

- **Exam answer latency** (40 answers, paper `2025/thai-nguyen/so`): synchronous
  handler median 4.8 ms, p95 5.4 ms, max 6.2 ms; to the next two animation
  frames median 10.4 ms, p95 11.6 ms, max 39.6 ms (one outlier).
- **Exam next-question latency**: not measured in this run (0 turns recorded).
- **Soak** (30.0 min, 1,858 cycles of search, exam navigation and answers, and
  learn sessions; 0 action failures; 0 page errors): JS heap after forced GC,
  sampled each minute, first 41.9 MB, minimum 39.2 MB (minute 1), last 48.1 MB,
  least-squares slope +0.29 MB/min. The series rises almost every minute.
  This run does not show whether the growth levels off, and its cause is not
  established. Treat it as an open finding, not as a confirmed leak and not as
  a pass.
- Latency is measured in-page with `performance.now()` around a real `click()`;
  it is a proxy for interaction cost, not a rendered-frame trace on a device.

