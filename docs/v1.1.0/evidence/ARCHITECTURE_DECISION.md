# B6 architecture decision record (DP-12, DP-13, ARCH-01, TS-01, AR-01)

**Status:** decision recorded from measurement; production unchanged by this record.
**Date:** 2026-12-09 (UTC).
**Measurement file:** `docs/v1.1.0/evidence/benchmarks/results/architecture_benchmark.json`
(cite it by that path and by its `generatedAt` / `finishedAt`; the harness rewrites it on
every run).
**Harness:** `docs/v1.1.0/evidence/benchmarks/architecture_benchmark.mjs`.
**Frozen baseline:** `docs/v1.1.0/evidence/benchmarks/results/BASELINE_FROZEN_2026-12-09.md`
(base commit `51d49eb`, `index.html` sha256 `adf3248236cb0dd4…`).

---

## 1. The question, and what the roadmap requires

The roadmap (§9, B6) requires the architecture to be chosen from measured results on
identical workloads, with median and p95 reported, and production left unchanged until the
decision is recorded. Four candidates are named (§9 Phase B, §15 ARCH-01) and the payload
finding (§8.1: 97.0% of the page is embedded data) requires the benchmark to include
**data-delivery options**, not only code layout.

The implementation in the repository already satisfies part of the candidate list: the app
is 51 ES modules under `src/app/` (DAG-validated, `modules.json` ordered) and
`scripts/build_app.py` deterministically concatenates them into one inline module script
in `index.html`. That is candidate B's *build shape*; the harness measures it as written.

## 2. Candidates, exactly as measured

| Id | Candidate | What the harness builds |
|---|---|---|
| A | Single file (shipped baseline) | `index.html` byte for byte (15,447,491 bytes at the measured head) |
| B | Modular source → one classic script | `build_app.py --out … --classic-script`: the same modules, export syntax flattened, emitted as one classic `<script>` instead of `type="module"` |
| C | Single file + PWA assets | A + `manifest.webmanifest` + a pre-caching service worker that serves the page cache-first (the B3 shape, measured here, not shipped) |
| D | Data delivery: fetch at boot | The page with the four JSON blocks emptied; boot fetches `data/*.json`, waits, then evaluates the app module |

Every candidate was verified to boot **the same application**: the harness records an app
fingerprint per sample (`navCount`, session keys, hero metrics, brand line, priority
summary, and the parsed counts of the vocabulary, phrase, exam-catalogue and exam blocks).
All four candidates produced the same fingerprint on **15 of 15 samples**
(`appFingerprintStable: true`, `matchesBaselineFingerprint: true` in the JSON):
8,852 vocabulary entries, 1,094 phrases, 106 catalogue records, 106 exam records. A
candidate that boots a different app is not a candidate; that is why the guard exists.

## 3. Environment and workload

| Item | Value |
|---|---|
| Browser | Chromium 133.0.6943.0 (headless, `@sparticuz/chromium@133.0.0`) |
| Driver | `playwright-core@1.55.1` |
| Host | Linux x86_64, Intel Xeon @ 2.60 GHz, **2 vCPU and 3940 MB** exactly as the harness recorded (`cpuCount`, `totalMemMb`) |
| Samples | **15 per candidate**, candidates rotated per sample so position and drift hit each equally |
| Workload | cold navigation to the Learn home (`[data-session="priority"]` present) → warm reload in the same context → (C only) offline launch after one warm-up navigation |
| Seeding | CEFR "all levels + unclassified" written before any page script runs, as the browser suites do |
| Timings | navigation start → the priority button is present, measured in the harness (wall clock); the page's own `performance.now()` at ready is also recorded per sample |

**Limits, recorded and not worked around:** desktop Chromium only; no Android/low-end
device (DP-04 details are not supplied); Firefox and WebKit cannot be downloaded in this
sandbox (the Playwright CDN refuses the connection — see `BASELINE_FROZEN_2026-12-09.md`),
so service-worker behaviour is a Chromium result only. Numbers are comparable **within**
this session, not to CI's Playwright Chromium.

## 4. Results (15 samples per candidate)

Cold = first navigation in a fresh context. Warm = reload in the same context. All times ms.

| Id | Cold median | Cold p95 | Cold min–max | Warm median | Warm p95 | Offline median | Heap median (MB) | Bytes needed to boot | ms per MB |
|---|---|---|---|---|---|---|---|---|---|
| A | 1000.0 | 1122.0 | 915–1122 | 1006.0 | 1062.0 | n/a | 33.5 | 15,447,491 | 67.9 |
| B | 1108.0 | 1168.0 | 976–1168 | 1032.0 | 1141.0 | n/a | 35.6 | 15,444,549 | 75.2 |
| C | 998.0 | 1174.0 | 928–1174 | 958.0 | 1170.0 | **1052.0** | 31.6 | 15,448,537 | 67.7 |
| D | 947.0 | 1220.0 | 881–1220 | 894.0 | 1336.0 | n/a | **61.0** | 15,465,317 | 64.2 |

Paired per-sample comparison against A (same sample index, same machine, rotated order):

| Candidate | Δ cold (mean, 95% CI) | Δ warm (mean, 95% CI) | Samples faster than A (cold / warm) | Δ bytes |
|---|---|---|---|---|
| B | **+93.4 ms** [+55.1, +131.7] | **+40.1 ms** [+13.2, +66.9] | 3/15 / 4/15 | −2,942 (−0.02%) |
| C | −6.3 ms [−39.8, +27.3] | **−52.5 ms** [−93.3, −11.7] | 10/15 / 13/15 | +1,046 (+0.01%) |
| D | −37.1 ms [−80.7, +6.5] | **−64.0 ms** [−125.1, −2.9] | 12/15 / 13/15 | +17,826 (+0.12%) |

C's cold interval crosses zero (−39.8 … +27.3 ms): **no cold-start separation was shown**.
That is reported as "no difference shown", not as "no difference". C's warm and D's warm
intervals exclude zero and at least 12 of 15 paired samples favoured them, which is a real
improvement of roughly 40–65 ms on the reload path. D's cold interval also crosses zero
(+6.5 ms upper bound).

## 5. Decision

**Keep the shipped architecture: candidate A — modular sources under `src/app/`, built by
`scripts/build_app.py` into one self-contained `index.html` with one inline module script,
deployed as the single file.** Add the PWA assets of candidate C **beside** it for B3, and
reject candidate D's data-delivery change for v1.1.0.

### 5.1 Why A, and why not B

B is the same application with the module boundary removed, and it is **measurably worse**:
+93 ms cold (+9.3%) and +40 ms warm, with 12 of 15 and 11 of 15 paired samples slower (its cold p95 is +46 ms over A and its warm p95 is +79 ms over A). A
classic script is parser-blocking where a module is deferred, which is exactly the cost the
measurement shows. There is no upside to trade: the build already flattens the modules, so
B delivers no reduction in bytes (−0.02%) and no packaging benefit. **Rejected on
measurement.**

### 5.2 Why not D (the DP-12 data-delivery option)

D moves 15.4 MB of embedded JSON out of the page and into four fetches. On a localhost
server that costs 37 ms *less* cold on the median but the paired interval includes zero
(+6.5 ms), and it costs **+27.5 MB of retained JS heap** (61.0 vs 33.5 MB, n=15, all
samples higher) because the fetched text and the parsed structures are both live at boot.
It also breaks the single-file contract that the whole deployment rests on (GitHub Pages
publishes `index.html` only; offline copy-the-file behaviour; the exam archive tier logic
that reads the embedded block), and it adds a failure mode (a fetch that fails at boot).
**Rejected for v1.1.0.** If data delivery is revisited, the decision must be re-measured on
a real network profile (the localhost server here has no latency or bandwidth limit, which
flatters D) and must show a net win in heap as well as time.

### 5.3 Why C is kept as an addition, not a replacement

C is the shipped page plus two static assets. It shows **no cold-start cost** (median
−0.2%, paired CI includes zero), a **real warm-path improvement** (−52.5 ms, CI excludes
zero, 13/15 samples faster — the service worker serves the page and the shell renders from
cache), and it is the **only candidate that launches offline**: 1,052 ms median with the
network disabled, working today, measured. It costs ~1 KB of page bytes and two files that
GitHub Pages can publish next to `index.html`.

The one cost that must be stated: `bytesServed` for C is 46.3 MB against A's 30.9 MB in the
harness, because the worker pre-caches the whole 15 MB page on install and the benchmark
then navigates several times. That is a **first-load, once-per-version** cost on the real
deployment (the page is already 15 MB; the cache stores what was already downloaded), not a
per-navigation cost. It is recorded here rather than described as free.

### 5.4 TypeScript (TS-01) — evaluated, not adopted

TypeScript compiles to the JavaScript the app already ships, so it is not a runtime
candidate and cannot be measured on the axes above. On the build axis the repository gives
a concrete cost: the single-file build relies on real ES module syntax being concatenated
in `modules.json` order and validated by `scripts/validate_module_graph.py` and
`scripts/check_app_modules.mjs` (51 modules, 511 top-level names, 0 cycles); the browser
suites and every Node unit test import the built script directly (`tests/static-app.test.js`
imports the inline module as a data URL). A TypeScript migration would add a compile step,
change 51 source files' extension and 40+ test entry points, and must keep the dependency-free
"no bundler in production" rule. **No benefit on any measured axis was shown, and the
migration cost is concrete; TypeScript is not adopted for v1.1.0.** The roadmap's own rule
(answer 46: adopt only where benefit and migration cost are shown) is therefore satisfied by
*not* adopting it.

## 6. Reproduce

```bash
npm install --no-save --package-lock=false playwright-core@1.55.1
BROWSER_EXECUTABLE=/path/to/chromium \
  node docs/v1.1.0/evidence/benchmarks/architecture_benchmark.mjs \
  --samples 15 --json docs/v1.1.0/evidence/benchmarks/results/architecture_benchmark.json
```

The harness writes the environment, workload, per-sample values, medians, p95, minima,
maxima and the equivalence fingerprints into the JSON, so every figure in §4 can be
recomputed from it. It never writes to `index.html`; candidate B is built with `--out` into
a scratch directory (`.work/`, removed at the end of the run) and the build refuses
`--classic-script` without `--out`, so the deployable page cannot become a classic script by
accident.

## 7. Consequences for the Phase B work

* **B2 (redesign)** stays inside the existing module + single-file build. No architecture
  migration is a prerequisite.
* **B3 (PWA + offline)** proceeds along candidate C: manifest + service worker beside
  `index.html`, cache-first with a versioned cache. This record is the measurement that
  justifies it, and C's offline launch is the benchmark B3's acceptance test will re-run.
* **DP-12/DP-13** are answered by this record: the modularisation question is settled in
  favour of the current build, and the data-delivery question is answered by measurement
  (rejected for v1.1.0, with the reason and the condition for revisiting).
* **ARCH-01 / TS-01** decisions are recorded here with the entry-point count (AR-01): A/B/C/D
  keep exactly one app-script entry (`<script type="module" id="app-script">`, or the
  classic equivalent in B); the data-URL import in `tests/static-app.test.js` is unaffected
  by A, C and D, and B would break it — one more cost against B.
