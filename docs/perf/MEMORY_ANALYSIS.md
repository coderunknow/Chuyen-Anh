# Long-session memory analysis (PERF-01 / memory workstream)

Date: 2026-12-05 (UTC sandbox). Build: `index.html` 23,825,481 bytes, from the branch at `53af31a`
(the page itself is unchanged by this work; the change is in the measurement harness).

## Summary

- **The earlier conclusion of growth in the long-session soak was caused by the measurement harness, not by
  the app.** The soak waited for re-rendered elements with Playwright's `waitForSelector` and `locator.waitFor`.
  Those waits kept each old view's DOM alive: about 1,500 DOM nodes per navigation cycle. Replacing the waits
  with an in-page poll of the same selectors, with the same timeouts, removes the growth.
- With the corrected harness, the application is flat over a 30-minute mixed session (search, exam navigation and
  answers, Learn sessions): 2,058 cycles, 0 action failures, 0 page errors, post-GC heap 39.2–39.8 MB after the
  first minute (fitted slope +0.018 MB/min from minute 1 to 30).
- **Not proven:** that the app has no retention at longer durations or on other workloads, and the exact internal
  mechanism in Playwright that keeps the elements alive. Both are stated as limits below.

## Measurements

### 1. Controlled probe: same navigation, different waits

`scripts/memory_wait_probe.cjs`, Chromium 158, 60 cycles of search and Learn navigation, forced GC every 20 cycles.
Raw: `docs/perf/memory/probe-*.json`.

| variant | navigation | waits | DOM nodes at cycle 20 → 60 | listeners at 60 | V8 heap after GC at 60 (MB) |
|---|---|---|---|---|---|
| `evaluate` | `element.click()` in `page.evaluate` | none | 1,818 → 1,818 | 138 | 27.61 |
| `evaluate_wait` | same | `waitForSelector('#search-field:visible')` | 30,818 → 88,818 | 13,818 | 28.57 |
| `locator` | Playwright locator click | `waitForSelector` + locator click | 30,858 → 88,938 | 13,818 | 28.62 |
| `locator_click_only` | Playwright locator click | none | 3,266 → 3,266 | 366 | 27.76 |

Reading: the DOM and listeners grow only when the harness waits with Playwright's wait API on the search field,
which is re-rendered on each visit. Navigation alone does not grow the DOM.

### 2. Soak, same build, same workload, two harnesses (12 minutes)

| harness | cycles | action failures | DOM nodes, first → last | listeners, last | post-GC heap, first → last (MB) | fitted slope (MB/min) |
|---|---|---|---|---|---|---|
| `waitForSelector` (previous) | 807 | 0 | 3,448 → 392,627 | 61,485 | 42.47 → 43.51 | +0.29 |
| polled waits (corrected) | 805 | 0 | 2,586 → 1,548 (range 1,179–3,588) | 266 | 42.41 → 39.68 | −0.02 |

Raw: `docs/perf/memory/soak12-waitForSelector-harness.json`, `docs/perf/memory/soak12-polled-waits.json`.

### 3. Heap snapshots, minute 1 against minute 11 (both taken after a forced collection)

| harness | detached DOM (count) | live objects delta | self size delta | `ShadowRoot` delta | listener-like delta |
|---|---|---|---|---|---|
| `waitForSelector` | 5,053 → 56,295 | +1,182,714 | +68.66 MB | 971 → 10,732 | 20,709 → 227,733 |
| polled waits | 64 → 65 | +40,484 | +1.67 MB | — | 713 → 725 |

The detached-node retainer search on the `waitForSelector` snapshot returned a path that starts at a
`Global handles` root and reaches a detached search-view subtree. That root is the harness-held element
reference; the app holds no long-lived reference to the search field (checked: no module-level element
variables in `src/app`). The search view rebuilds its fields on every render, so its listeners are attached to
fresh elements, not to a persistent one.

### 4. Long run, corrected harness: 30 minutes

| metric | value |
|---|---|
| cycles / action failures / page errors | 2,058 / 0 / 0 |
| post-GC heap, minute 1 → minute 30 | 39.22 → 39.79 MB (range 39.21–39.79) |
| fitted slope, minutes 1–30 | +0.018 MB/min |
| DOM nodes (sampled post-GC, view-dependent) | 1,179–3,588 (oscillates; no upward trend) |
| JS event listeners | 102–266 (view-dependent; no upward trend) |

Raw: `docs/perf/memory/soak30-polled-waits.json` (also committed as `docs/perf/PERF_EXAM_SOAK_PHASE_A.json`,
which previously held the 12-minute `waitForSelector` run; that version is in git history).

The 30-minute run also contains the exam latency section (3 papers, real mouse input, n=55–70 turns per paper).
Medians per paper: next-question dispatch 0.5–1.3 ms, next-question frame 23.5–24.7 ms; answer dispatch 0.5–5.0 ms,
answer frame 21.4–23.2 ms. These are sandbox measurements, not device measurements.

## Changes made

- `scripts/perf_exam_soak.mjs`: the six readiness waits (exam list, exam question heading, search field,
  exams nav button) now use `waitVisible`, an in-page poll. Same selectors, same timeouts, same visibility
  condition (client rects). Existing click and timing measurement is unchanged.
- `scripts/memory_wait_probe.cjs`: the controlled probe, added so the harness effect can be reproduced.
- `docs/perf/PERF_EXAM_SOAK_PHASE_A.json`: replaced by the 30-minute corrected-harness run.
- `docs/perf/memory/`: raw runs and snapshot-diff summaries for every number above.

No application code changed for memory. No test was weakened; the soak still fails on any action failure or
page error (`actionFailures`, `pageErrors`).

## Superseded conclusions (corrected)

- "Post-GC heap grows 0.23–0.29 MB/min; the app retains detached DOM" (12-minute and 30-minute runs on the old
  harness). **Superseded.** The growth is harness-induced by the `waitForSelector` waits (sections 1–3).
- "46,366 detached objects at minute 11, cause not established." **Superseded**: 56,295 in that run; the
  corrected harness gives 65 at minute 11.
- "Forced GC returns DOM to baseline" (earlier note). Does not hold for the `waitForSelector` harness: in the
  probe the DOM counters, sampled after a forced collection, stayed high (they count Blink nodes, which a V8 forced
  GC does not directly release). With the corrected harness the DOM counts stay bounded without any forced reset.

## Limits (what this does not show)

- The workload is the soak's scripted loop, not a human session. Typing patterns, long lists, and very large
  vocabularies are only partly covered.
- 30 minutes is the longest run in this analysis. Longer retention, if any, is not excluded.
- Heap is V8 heap (`Runtime.getHeapUsage`). Blink DOM nodes are counted separately (`Memory.getDOMCounters`),
  so a Blink-only retention would appear in the DOM counters, not in the heap figure.
- Single machine (2 vCPU sandbox), desktop Chromium only.
- The Playwright mechanism is inferred from the controls and the retainer path. It is not proven from Playwright's
  source.
- The post-GC heap figure in `PERF_01_AB_REPORT.md` (`performance.memory` after warm load, +6.2% on head) is a
  separate measurement and is still unexplained; this analysis does not cover it.

## Re-run on the extracted boot state (A4 step)

The 30-minute soak was re-run on the build that moves boot-time state into `src/app/app/initial-state.js`
(`index.html` 23,827,538 bytes). Result: 1,664 cycles, 0 action failures, 0 page errors, post-GC heap 39.13–39.70 MB,
fitted slope +0.016 MB/min, DOM 1,179–3,588, listeners 102–266. Raw: `docs/perf/memory/soak30-refactored-build.json`,
which is also `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` (bound to this build). The earlier 2,058-cycle run is kept as
`docs/perf/memory/soak30-polled-waits.json` and measured the previous build. Cycle totals differ between sandbox sessions;
compare per-cycle figures.

## Re-run on the learner-store controller (A4 step, 17)

The 30-minute soak was re-run on the build with `src/app/app/learner-stores.js` (`index.html` 23,831,774 bytes):
1,705 cycles, 0 action failures, 0 page errors, post-GC heap 39.07–39.63 MB, fitted slope +0.017 MB/min, DOM
1,179–3,588, listeners 102–266. This run is now `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` (bound to that build);
`docs/perf/memory/soak30-learner-stores-build.json` is the raw copy. The run for the previous build is
`docs/perf/memory/soak30-refactored-build.json`.
