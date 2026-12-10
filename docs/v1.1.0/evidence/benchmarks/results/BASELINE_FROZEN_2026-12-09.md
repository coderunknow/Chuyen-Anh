# Frozen performance baseline — session 2026-12-09 (branch `arena/55bace8b-chuyen-anh`)

Recorded **before any edit** in this session, from the untouched base commit
`51d49eb49fc7227382872abfe8868730f429204e` (the merge of PR #105 into `main`), so every
before/after figure in `PERF_BOOT_RECOVERY_AB.md` and the Phase B documents is measured
against exactly this tree.

## Identity

| Item | Value |
|---|---|
| Git commit | `51d49eb49fc7227382872abfe8868730f429204e` |
| `index.html` | 15,441,355 bytes; sha256 `adf3248236cb0dd4…` |
| Built from | `python3 scripts/build_app.py --check` → matches its sources at this commit |
| Working tree | clean (`git status`: nothing to commit) |

## Environment

| Item | Value |
|---|---|
| Runner | Arena sandbox, Linux x86_64, Intel Xeon @ 2.60 GHz, **2 vCPU and 3940 MB** as recorded by the harness itself (`cpuCount`, `totalMemMb` in the result JSON). An earlier draft of this line said "8 vCPU class, ~64 GB": that is the host container's advertised size, not what the benchmark measured on, and it is corrected here rather than left to imply a roomier machine |
| Node | v22.22.3 |
| Python | 3.11.2 |
| Browser | Chromium **133.0.6943.0** (`@sparticuz/chromium@133.0.0`, headless) — *not* the CI Playwright build; see "Environment limits" |
| Harness | `playwright-core@1.55.1`, `axe-core@4.14.0` |
| Timezone | UTC |

## Workload

The measured commands below are the ones that produce the numbers other documents cite.
Every one is reproducible from this commit with the repository's own scripts.

### `scripts/perf_protocol.mjs` (cold/warm ready, search, learn step, heap)

Command: `BROWSER_EXECUTABLE=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/perf_protocol.mjs --runs 8 --index <build> --json <out>`

| Series | Median | p95 | Budget (provisional) |
|---|---|---|---|
| `coldReady` (ms) | 847.0 | 905.0 | within |
| `warmReady` (ms) | 736.0 | 791.0 | within |
| `searchWarm` (ms) | 52.4 | 58.2 | within |
| `searchCold` (ms) | 59.9 | 61.3 | — |
| `learnStep` (ms) | 14.0 | 57.3 | within |
| `learnSessionOpen` (ms) | 36.1 | 62.2 | within |
| `heapMb` | 57.5 | 64.8 | within |
| `node` parse (ms) | 43.5 | 49.2 | within |

Every provisional budget in `budgetStatus` reports `within`. Raw JSON retained at
`docs/v1.1.0/evidence/benchmarks/results/baseline_perf_protocol_51d49eb.json`.

### Node and Python suites

| Suite | Result at this commit |
|---|---|
| `python3 -m unittest discover -s tests -p 'test_*.py'` | 378 tests, OK (9 skipped) |
| `node --test tests/static-app.test.js` | 156 pass, 0 fail |
| `python3 docs/v1.1.0/evidence/check_planning_package.py` | 10 documents, 0 errors, 1 warning (`service-worker.js` planned, not present) |
| `python3 scripts/evidence_manifest.py --check` | 0 failures, 0 unbound artifacts |

### Architecture benchmark (B6) baseline

`docs/v1.1.0/evidence/benchmarks/architecture_benchmark.mjs` did not exist at this commit.

**Candidate A is not this file, and the difference matters.** The B6 run was executed *after*
this branch's boot fix, so its candidate A is the **branch build** (15,447,491 bytes at the time
of the run, sha256 prefix `5e93a5e8c9c71a8c`), not the frozen merge-base page (15,441,355 bytes,
`adf3248236cb0dd4`). All four candidates were measured on the same page contents, which is what
B6 needs - the comparison is between delivery formats of one app, not between two revisions of it.
The frozen merge-base page remains the reference for the *before/after* comparison in this
document and in `boot_ab_51d49eb_vs_branch.json`, where candidate A plays no part. Earlier
wording here called candidate A "the shipped `index.html` from this commit"; it is not, and the
byte and hash figures say so (CodeRabbit, PR #107).

## Reference rules used for every metric

* Higher-is-better: none in the tables above.
* Lower-is-better: every time series, heap, and byte count. The **best verified value in
  the frozen run** is the reference for each (the minimum for lower-is-better metrics);
  the median and p95 are reported beside it so a one-off minimum cannot stand in for a
  regression check.
* Comparison rule: identical conditions only (same harness flags, same browser binary,
  same workloads, same sample count). A number measured with a different browser build or
  sample count is marked as such and is not compared.

## Environment limits (recorded, not hidden)

1. **Firefox and WebKit cannot be downloaded here.** `cdn.playwright.dev` returns
   `SSL_ERROR_SYSCALL` (connection closed) from this sandbox, and `@playwright/browser-firefox`
   (1.55.1) fails at its own `playwright-core install firefox` post-install step for the
   same reason. Every engine-specific claim is therefore BLOCKED in this environment and is
   left to hosted CI, which does install all three engines.
2. **Chromium 133, not the CI Playwright build.** Numbers are comparable *within* this
   session (same binary, same flags) and are not claimed to match CI's Chromium.
3. **No Android / low-end device.** DP-04 details are not supplied; device measurements are
   BLOCKED and nothing is simulated as a device result.
4. `scripts/readiness_counts.py --check` fails at this commit with
   `FAIL: FINAL_READINESS_CHECKLIST.md: generated test counts are stale; run --write` and
   `FAIL: python archive tests failed (exit 1)`. That is a **pre-existing state of `main`**,
   reproduced on the untouched tree before any edit (see `AGENTS_LOG.md` entry for this
   session). It is investigated and fixed in this branch, and the fix is tested by running
   the same gate on hosted CI.
