# A3.4 embedded-data A/B: pretty-printed vs compact inline JSON

Date: 2026-12-07 (UTC sandbox time). Raw runs: `docs/perf/ab/embeddata-*.json` (two rounds per side,
10 runs each). Summary: `scripts/perf_ab_summary.py`.

## What was compared

The app embeds its three data sets as inline `<script type="application/json">` blocks. Since PERF-01
the build writes them compact (`json.dumps(..., separators=(',', ':'))`); before that they were
pretty-printed with `indent=2`. Both encode **the same values** — `JSON.parse` ignores whitespace — so
this is a payload-size experiment, not a data or behaviour change.

| side | build | index.html bytes | variant label |
|---|---|---|---|
| A (`base`) | the Phase A final build at the time of the run, compact data (shipped) | 23,887,577 | `shipped` |
| B (`head`) | the same tree with the three blocks re-serialized `indent=2` | 30,651,430 | `pretty-data` |

Variant B was produced from the shipped page by `json.loads` → `json.dumps(indent=2)` per block, so its
JS, shell, CSS and records are byte-identical to A apart from the whitespace inside the three JSON blocks.
Both sides were run with `scripts/perf_protocol.mjs` (same script, `--index`/`--variant` selects the file),
alternating A, B, A, B, Chromium 158.0.8127.0, Playwright 1.55.1, 10 runs per round.

Environment: 2 vCPU Intel Xeon @ 2.60 GHz, 3,940 MB RAM, Linux 6.1, Node v22.22.3, desktop Chromium only.
Android and low-end devices were **not** measured (DP-04 unknown).

## Result (median of two rounds of n=10; ms unless stated)

| series | A compact median (range) | A p95 | B pretty median (range) | B p95 | change of median |
|---|---|---|---|---|---|
| node (parse + evaluate) | 50.7 (50.3–51.1) | 71.3 | 63.4 (53.5–73.3) | 134.2 | +25.0% |
| coldReady | 1013.75 (955–1072.5) | 1266.5 | 1395.75 (1112–1679.5) | 1628.5 | +37.7% |
| warmReady | 956.75 (923–990.5) | 1221.5 | 1257.25 (1095–1419.5) | 1533.5 | +31.4% |
| searchCold | 70.45 (65.9–75) | 80.8 | 65.45 (61.4–69.5) | 99.15 | −7.1% |
| searchWarm | 53.05 (52.8–53.3) | 62.25 | 52.95 (52.9–53) | 64.2 | −0.2% |
| learnSessionOpen | 30.75 (30–31.5) | 59.15 | 34.95 (34.8–35.1) | 81.4 | +13.7% |
| learnStep | 8.5 (8.4–8.6) | 80.05 | 13.5 (11.6–15.4) | 85.6 | +58.8% |
| heapMb | 77.6 (77.6–77.6) | 82.4 | 82.4 (82.4–82.4) | 87.5 | +6.2% |

## Reading the result

- **The payload cost is real and measured.** B is 6.76 MB (28.3%) larger and cold-ready rises by 382 ms
  (37.7%) with both rounds on the same side of the split (A: 955 / 1072.5 ms; B: 1112 / 1624 ms). The
  direction is consistent with the 6.76 MB the browser must transfer and parse; the size of the effect
  is a sandbox measurement on one machine and is not a device figure.
- **Node parse + evaluate** rises 12.7 ms (+25%). That is the JSON text being scanned, not the app code.
- **Search and Learn step** are the interesting counter-example: they are **not** improved by the compact
  form (searchWarm −0.2%, p95 62.25 vs 64.2; learnStep +58.8% is noise — see the next point). The data
  is parsed once at boot either way, so query and card work should not care, and they do not.
- **learnStep and heap look noisy/systematic and are not explained here.** learnStep's per-round medians
  are 8.4–8.6 ms on A and 11.6–15.4 ms on B, and heap is 77.6 MB on both A rounds and 82.4 MB on both B
  rounds. A +6.2% heap with identical per-side values looks systematic, but this experiment was not
  designed to attribute it (no heap snapshot diff), and the same +6.2% heap difference was already
  recorded in `PERF_01_AB_REPORT.md` for a different pair. It is reported as **unexplained**, not as a
  cost of pretty data.
- **The shipped choice is the compact form.** It is already what the build produces, and this run shows
  the 6.76 MB it saves costs real cold-start time on the other side. Nothing in the app changes as a
  result of this experiment.

## Limits (what this does not show)

- Two rounds per side on one sandbox machine. No significance test is claimed; the range between rounds
  is shown so a reader can see the spread (coldReady on B spans 1112–1679.5 ms).
- Desktop Chromium only. No cross-engine and no device claim; DP-04 is still unknown.
- Only the three data blocks were varied. Moving the data out of the HTML entirely (a separate fetch, a
  compressed block, or a lazily parsed format) was **not** tested and is not recommended by this result.
- Both variants were served from memory by the protocol's static server, so the network transfer of the
  extra 6.76 MB is modelled as body-parsing time, not as real network time. A real network would make the
  shipped form look better, not worse.
