# DEF-04 — browser install timings and the open Firefox and WebKit questions

Status: **measurement recorded; root cause not established.** A green rerun is not a root-cause fix,
and none of the runs below is claimed as one.

Reproduce the table with `scripts/def04_install_timings.py` (read-only, needs an authenticated `gh`).

## Sources used

- Actions API step timings (start and completion per step) for every browser job in the runs below.
  These are accessible. Step logs are **not**: `gh run view --log-failed`, `gh api …/jobs/<id>/logs`
  return EOF, and the results-receiver and blob hosts are unreachable from this sandbox (HTTP 000).
- Actions cache entries (`gh api …/actions/caches`): `playwright-1.55.1-Linux-{chromium,firefox,webkit}`,
  all created 2026-12-05 04:01–04:03 UTC on the `refs/pull/103/merge` ref, by run `47476218903`.
  Hence `47476218903` is the cold-cache run for every engine. Later runs restore those caches.

## Install step durations (`Install <engine> for Playwright`, seconds)

`playwright install --with-deps <engine>` downloads the browser and installs its system packages with apt.
The cache step restores the browser directory only; apt packages are not cached.

| Measurement | Engine | n | Median | Min–max | Per-shard values |
|---|---|---|---|---|---|
| Cold (run 47476218903) | chromium | 5 | 21 | 20–49 | 20, 21, 21, 35, 49 |
| Cold (run 47476218903) | firefox | 5 | 31 | 19–38 | 19, 20, 31, 37, 38 |
| Cold (run 47476218903) | webkit | 5 | 44 | 27–66 | 27, 39, 44, 61, 66 |
| Warm (8 runs, 47478105052 … 47524535863) | chromium | 40 | 27 | 11–41 | |
| Warm | firefox | 40 | 16.5 | 11–41 | |
| Warm | webkit | 40 | 32 | 22–75 | |

Reading the table, as measured:

- Warm WebKit is not uniformly faster than cold WebKit (median 32 s against 44 s), and its maximum (75 s)
  is above the cold maximum. Warm Chromium is slower in median than cold Chromium (27 s against 21 s).
  The binary cache therefore does not explain the install time, and the remainder is consistent with apt
  system packages plus runner variance. **Hypothesis**; the per-step logs that would confirm it are unreachable.
- The restore step itself takes 0–1 s in both cold and warm runs. Its "success" does not show hit or miss.

## The 9-minute WebKit install stall (run 47049796648, shard 3)

| Fact (from the API) | Value |
|---|---|
| Run | 47049796648, 2026-12-03 06:24 UTC, before the browser cache existed |
| Failing step | `browser (webkit shard 3)` → `Install webkit for Playwright`, cancelled after 9 m 05 s |
| Same run, WebKit shard 1 | `Install webkit for Playwright` completed in 64 s |
| Same run, Firefox shards 1, 2, 3, 5 | 38 s, 40 s, 15 s, 38 s |
| Timeouts at that commit (`662362c`) | job `timeout-minutes: 9`; no step-level timeout (the 5-minute install bound was added in `a132731`) |

Facts: the browser job's 9-minute limit ended the stalled install step at 9 m 05 s, so the job was cancelled, not failed by its own step. One WebKit shard stalled in its install step while another WebKit shard in the same run finished in
64 s. The stall is therefore not a fixed per-engine cost. The log that the earlier notes recorded
(137 MB apt downloads, 181 new packages) identifies apt as the largest transfer, but its stall point is not
established.

Hypotheses (not proven): an apt or mirror stall on that runner; a slow download of the WebKit bundle from the
Playwright CDN. Unknown: which of these, and why it happened once.

## What was changed and what was not

- Changed earlier (`058d6d9`, `a132731`): the browser cache per engine, a 5-minute install bound, and an
  install-log upload. These make a stall fail visibly rather than cancel at the job limit. They do not
  remove the stall. No retry and no `continue-on-error` was added.
- Not changed: `--with-deps` is still used. Removing it would change the install contract, and this
  sandbox cannot run the hosted runner to verify the replacement.

## Firefox (open)

The Firefox failure that prompted DEF-04 has no reproduced cause:

- Shard 4 of the failing run (`d564141`) reconstructed from `git archive`: Chromium part 4 passes locally
  (146 s). No local Firefox binary exists; the npm and PyPI Firefox packages were unusable with Playwright 1.55.1
  (`firefox-binary` is ESR 60; PyPI `firefox-bin` returns 404) and the Playwright download host is blocked.
- RT-04 (the `[data-session="priority"]` wait) was probed on Chromium with fixed clocks and 20 of 20 visible.
  It does not reproduce on Chromium. The seven RT-04 waits were given diagnostics in `339d235`.
- Firefox-specific root cause: **unknown**. Next observable: a Firefox failure on a hosted run with the
  diagnostics from `339d235` in the step output.

## WebKit cold-cache timing

Measured from hosted step timings above (cold median 44 s, n=5, one run). Measured locally: not possible,
because the WebKit download host is blocked from this sandbox. The cold number therefore comes from one hosted
run, and the browser-cache contribution is not separated from the apt contribution by any direct measurement.
