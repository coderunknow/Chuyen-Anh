# PERF-01 post-refactor A/B measurement

Date: 2026-12-05 (UTC sandbox time). Raw runs: `docs/perf/ab/` (base2035-r1/r2, head-r1/r2).
Summary generator: `scripts/perf_ab_summary.py`.

## What was compared

| side | app | index.html bytes | protocol |
|---|---|---|---|
| base | `2035df8` (branch base, before PR #103 performance work) | 28,279,108 | `scripts/perf_protocol.mjs` at HEAD, copied unchanged |
| head | `9d42e9f` (this branch, after A4 confetti extraction, A5, SEC-01 work) | 23,825,481 | same script, same run count |

The protocol file did not exist at `2035df8`, so the HEAD copy was run against the base app.
Both sides were served from identical `git archive` copies with the same Playwright 1.55.1 harness and
Chromium 158.0.8127.0 (`BROWSER_EXECUTABLE`). Runs were alternated (base, head, base, head), 10 runs per run.

Environment: 2 vCPU Intel Xeon 2.60 GHz, 3.9 GB RAM, Linux 6.1, Node v22.22.3, desktop Chromium only.
Android and low-end devices were **not** measured (DP-04 unknown).

## Result (medians of two rounds of n=10; ms unless stated)

| series | base median (range) | base p95 | head median (range) | head p95 | change of median |
|---|---|---|---|---|---|
| node | 29.55 (29–30.1) | 33 | 30.55 (30.2–30.9) | 33.95 | +3.4% |
| coldReady | 788.75 (778.5–799) | 868 | 705.75 (700–711.5) | 796 | -10.5% |
| warmReady | 743.75 (731–756.5) | 801 | 675.25 (673–677.5) | 705.5 | -9.2% |
| searchCold | 68.1 (67.8–68.4) | 71.7 | 68.3 (67.7–68.9) | 72.25 | +0.3% |
| searchWarm | 62.3 (62.2–62.4) | 65.35 | 61.9 (61.9–61.9) | 62.7 | -0.6% |
| learnSessionOpen | 23.6 (22.5–24.7) | 56.95 | 22.25 (20.9–23.6) | 63.85 | -5.7% |
| learnStep | 10.85 (10.6–11.1) | 28.05 | 10.25 (10.2–10.3) | 23.95 | -5.5% |
| heapMb | 77.6 (77.6–77.6) | 98.2 | 82.4 (82.4–82.4) | 87.5 | +6.2% |

Environment: {"node": "v22.22.3", "platform": "linux", "release": "6.1.158+", "arch": "x64", "cpuModel": "Intel(R) Xeon(R) Processor @ 2.60GHz", "cpuCount": 2, "totalMemMb": 3940, "browser": "158.0.8127.0", "deviceProfile": "desktop Linux sandbox; Android/low-end device NOT measured (DP-04 unknown)", "appBytes": 28279108}
Base appBytes: 28279108 | head appBytes: 23825481

## Reading the result (what it does and does not show)

- **Cold and warm ready** fell by about 10% and 9%. Most of this comes from the payload reduction (PERF-02,
  28.28 MB to 23.83 MB, parsed data unchanged), not from the createApp extraction, which moved 9 lines of
  confetti code with no runtime effect.
- **Search and Learn step times** are unchanged within noise (search warm 61.9 vs 62.3; Learn step 10.25 vs 10.85).
- **Node parse + evaluate** is 3.4% higher on head (30.6 vs 29.6 ms, ranges touch at 30.2 and 30.1). This is within
  the spread of this sandbox but is reported, not explained away.
- **Heap after warm load** is 82.4 MB on head versus 77.6 MB on base (+6.2%). The per-round values are identical
  within a side, so this looks systematic. Its cause is **not established** here; the memory workstream (heap
  snapshots and retainers) has not yet attributed it.
- **p95 with n=10** is effectively the slowest run, so tail figures are indicative only; `learnSessionOpen` p95
  ranged from 36 to 92 ms on head across rounds.
- Budgets in the protocol are provisional; all series were within them on both sides (see the JSON `budgetStatus`).

## Limits

- Two rounds per side, one machine. No significance test is claimed. Repeat on the same protocol before using any
  single percentage as a target.
- Desktop Chromium only. No cross-browser or device claim.
- Exam per-turn latency and 30-minute memory growth are not part of this protocol (see the exam/soak evidence).
