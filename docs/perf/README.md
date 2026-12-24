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

## Rendered interaction latency (A3.1)

`perf_protocol.mjs` stops at the DOM going quiet or the next control becoming visible: that is
dispatch and DOM time, not what the learner sees. `scripts/perf_interaction_latency.mjs` measures the
rendered result:

```bash
BROWSER_EXECUTABLE=/path/to/chromium node scripts/perf_interaction_latency.mjs --runs 10 \
  --json docs/perf/PERF_INTERACTION_LATENCY_PHASE_A.json
```

Each interaction is a real mouse click or a keystroke through the browser's input pipeline. In-page, the
clock starts at the trusted input event and stops on the **first animation frame after the DOM changed**
(the observer watches `<body>` with `subtree: true`, because the app replaces `#content` and `#app` on
render, so an observer on a content node would be detached by the very render it is measuring). The same
click's dispatch time is reported next to it, so the two are never confused.

Per interaction the artifact reports `n`, median, p95, min and max of the rendered latency, the dispatch
time, and the time to the first DOM mutation. Guards: a click that produces no mutation within 5 s is
counted `incomplete` and never averaged in; a run whose watched region screenshots byte-identically before
and after the interaction is flagged in `noPaintingChange` so a no-op cannot read as fast.

Budgets are provisional and split by class: a localized update (keystroke filtering a list, next card) vs
a **full-shell** rebuild (the interface switch, which rebuilds every view's markup and recomputes the study
plan). Both are reported against and never enforced. One headless Chromium in this sandbox; not a device
measurement, and DP-04 remains unknown.

## Not measured (recorded as limitations, not estimated)

- **Android and low-end devices.** DP-04 (device details) is unknown. No
  Android conformance is claimed and no device figures are invented.
- **Exam next-question and answer latency** are measured by `perf_exam_soak.mjs` with real mouse input
  (dispatch and first frame after dispatch, per paper). Learn per-interaction latency and session open are
  measured in `perf_protocol.mjs` as DOM-state proxies and, rendered, in `perf_interaction_latency.mjs`.
  Every perf artifact records the `index.html` sha256 it measured (the startup trace was missing it and now
  carries it too), so a number can never be quoted against a build it was not taken on. `perf_protocol.mjs`
  also accepts `--index <path>` and `--variant <label>` to measure an alternate build of the same app
  (used by the A3.4 embedded-data A/B, which is why `build.variant` exists).
- **Long-session memory** is measured once (30 min, sandbox Chromium). The
  result shows an upward trend that is not explained; see the soak section.
- **Browser process cold start** (launching the browser binary). Only the
  per-context cold load is measured.
- **Firefox and WebKit.** The baseline was run on Chromium only; the sandbox
  cannot download the other engines.

## Startup trace (`scripts/perf_trace_startup.mjs`, A3 / PERF-01)

The series above answer "how long until the app looks ready". This one answers
"what was the main thread doing while that happened". It drives headless
Chromium through the CDP `Tracing` domain, starts the trace clock at
`navigationStart`, stops it on the harness mark once the search view is visible,
and reports the **exclusive self time** of every traced event type in that
window. Exclusive means children are subtracted, so `ParseHTML` and
`FunctionCall` never double-count the work inside them.

```bash
# Same Chromium requirement as the other browser series:
BROWSER_EXECUTABLE=/path/to/chromium node scripts/perf_trace_startup.mjs \
  --runs 10 --json docs/perf/PERF_TRACE_STARTUP_PHASE_A.json
```

`--runs` is 10 for a recorded run. Each run's window, busy time and idle time
are reported separately, per event type the artifact carries `n`, `median`,
`p95`, `min`, `max` for both duration and exclusive self time, and a `samples`
array with the raw per-run values. The artifact records the `index.html`
sha256 and byte size it measured, so a number can never be quoted against a
build it was not taken on.

**The `other` bucket.** Only the event types the script's `CATEGORIES` list
names are summed into named categories. Everything else is collected into an
`other` bucket, and `otherBreakdown` names it: one distribution per event type
(`RunMicrotasks`, `v8.evaluateModule`, the GC workers, …) over the same runs,
sorted by median. Per-name medians are deliberately **not** summed — medians
are not additive, and a "sum of medians" would be a number no run ever
produced. The `samples.otherSelfMs` array holds the bucket per run so a reader
can check the aggregate against the raw values. A bucket that stays unlabelled
is an unfinished measurement: it is what stopped the roadmap from claiming a
dominant phase, and the breakdown exists so that claim can be made honestly
some day rather than assumed.

**Current recorded run** (`docs/perf/PERF_TRACE_STARTUP_PHASE_A.json`, re-measured 2026-12-18 in hosted CI, run `51525940182` (commit `1a785d4`; the re-measure job committed its artifacts as `878c678`),
`index.html` 14,200,111 bytes, sha256 `3ce07412…`, Azure runner, Chromium 140, n = 10, 0 failures): window 660.6 ms median /
747.4 p95, busy 621.6 / 703.5. Exclusive shares of busy time: `other` 204.9 ms (33 %, of which `RunMicrotasks` 133.6),
`ParseHTML` 153.7 (25 %), `RunTask` 149.8 (24 %), `FunctionCall` 46.6 (7 %). No component exceeds half of busy time.
This runner is not the sandbox used for the earlier run, so the two are not comparable.

**Superseded sandbox run** (`docs/perf/PERF_TRACE_STARTUP_PHASE_A.json` before 2026-12-18, `4ab224e0…`, 14,147,059 bytes,
2026-12-22, desktop sandbox, kept for history only): window 842.9 ms median / 922.1 p95, busy 791.9 / 874.2, idle
54.1 / 75.9. `other` is 330.8 ms exclusive, of which `RunMicrotasks` is 208.0
/ 244.7, `v8.evaluateModule` 36.6 / 42.9, `V8.GC_SCAVENGER_SCAVENGE_PARALLEL`
25.1 / 38.5. Against it: `ParseHTML` 184.5 / 209.2, `RunTask` 147.5 / 172.4,
`FunctionCall` 70.8 / 100.2, `Layout` 30.1 / 35.7. **No single component
dominates** — the top three are 26 %, 23 % and 19 % of busy time — and
`RunMicrotasks`' self time is by construction the V8 work no other traced
event claims, not a pipeline stage. This run therefore removes the
unattributed remainder without establishing a dominant phase, and it claims no
improvement: it is a better decomposition of an unchanged workload.

**Not measured here.** No Android or low-end device (DP-04), no `adb`, no
Firefox or WebKit, and this is not a rendered-frame measurement — see
`perf_interaction_latency.mjs` for that. Nothing in this section is a CI gate.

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
- **Where the earlier "205 detached copies" number came from, and why it is withdrawn.** That reading came
  from a 12-minute run whose DOM counters were read **without a forced GC before the read**; it therefore
  counted uncollected garbage as retention. With `HeapProfiler.collectGarbage` before every snapshot (the
  current `--snapshot-minutes` path), detached DOM never exceeds ~65 nodes across 30 minutes and *falls* over
  the run (62 → 48). The same two soaks show the top grower is `blink::MediaQuery*` — **Chromium's mediated
  CSS objects, not V8 heap**: `heap_snapshot_diff.mjs` now reports `jsHeapGrowth` and `nativeGrowth`
  separately. Over minutes 1 → 30 the JavaScript heap moved **+5.36 KB and LOST 2,081 objects**, while
  **83,548 native objects (+2.08 MB)** appeared. (`jsHeapGrowth` + `nativeGrowth` reconciles exactly with
  the run's total object delta of +81,467; both totals are summed over every aggregated row, not the
  truncated top-N list — the script's earlier truncated sums read +40 KB / +110,451 and were wrong.) The app never exceeds 14 such objects in eight controlled probes and creates no
  `<style>`/`<link>`/`insertRule`, and the soak never reloads the page; a reload resets them to 14. Recorded
  as an open *engine* question, not an app leak.
- **The `node` series is a harness artefact and must not be compared across runs.** `scripts/perf_protocol.mjs`
  imports the app module ten times **in one process**. V8 reuses the compiled code and optimised functions
  after the first import, so sample 1 is ~40 ms and samples 2–10 are ~1.7 ms (measured directly). Whatever
  median that produces is a property of how many repeats happened to run, not of the build — and comparing
  two builds with two separate invocations compounds it with machine drift. On this repository that
  produced an 11.8% "regression" for a build that is 4,316 bytes larger, then 5–10% "improvements" for the
  same pair in another session. Neither was the build.
  **Use `scripts/perf_ab_node_parse.mjs` for any A/B on this path.** It makes every sample its own process
  (cold V8, as a browser parses once on load), alternates the two builds sample by sample, and reports a
  95% interval for each side plus a `distinguishableFromNoise` flag. A/A control (a file compared with
  itself): +0.50%, intervals overlap. Before vs after this branch's change at 31 samples: **+0.96%,
  intervals overlap, not distinguishable** — the change is performance-neutral on this path, and the
  3.1 KB it adds is comments (35 of 58 added lines). Evidence: `docs/perf/PERF_AB_NODE_PARSE_PHASE_A.json`.
- **30-minute soak on the final build, run twice** (`index.html` sha256 `cd259fef19f4…`, 23,888,551 B;
  60 s samples; 1,743 and 1,920 cycles; 0 action failures, 0 page errors in both): post-GC heap 42.31 MB
  first → 39.82/39.90 MB last, 39.21–42.41 MB overall. Global slope 0.0004 / −0.0007 MB/min; after a warm-up
  cut +0.0169 / +0.0159 / +0.0138 MB/min at ≥3 / ≥5 / ≥10 minutes. The global figure is NOT used as flatness
  evidence — the fit includes the warm-up — so the two are reported separately. DOM 1,179–3,588 nodes,
  102–266 listeners. The 30-minute run above also carries heap snapshots at minutes 1, 10 and 30, which is
  what the two deductions above are derived from.
- **30-minute soak from the pre-rewrite script** (1,858 cycles, +0.29 MB/min): retained under `supersedes` in the JSON for traceability only.
- Latency is measured in-page with `performance.now()` around a real `click()`;
  it is a proxy for interaction cost, not a rendered-frame trace on a device.

