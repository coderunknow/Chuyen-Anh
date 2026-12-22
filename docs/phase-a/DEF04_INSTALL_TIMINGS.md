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

## 2026-12-16 — a webkit launch failure with a readable cause: `libwayland-server.so.0`

Run `49745914970` (head `12bfd89`) failed exactly one job: `browser (webkit shard 1)`, in
`tests/.shards/browser-learning.part1.cjs`. The annotation the suite emitted carried the cause, which is
what the annotation plumbing in `tests/helpers/workflow-annotation.cjs` exists for:

```
browser-learning: browserType.launch: Target page, context or browser has been closed
<launching> /home/runner/.cache/ms-playwright/webkit-2203/pw_run.sh --inspector-pipe --headless ...
[pid=2763][err] .../minibrowser-wpe/bin/MiniBrowser: error while loading shared libraries:
                 libwayland-server.so.0: cannot open shared object file
```

- **This is not the historical DEF-04 class.** The earlier webkit/firefox entries are install-step
  timeouts and cancellations, and their logs were unreachable. Here the install step *succeeded*, the job
  ran for ten more minutes, and the browser binary could not start because a **system shared library was
  missing**. Same family (apt was involved), different mechanism, and this time the mechanism is visible.
- **Why the library can be missing.** `Install ${{ matrix.browser }} for Playwright` retries
  `playwright install --with-deps <engine>` and, when apt stays locked (the runner's own background
  package updates hold `/var/lib/apt/lists/lock`), the last attempt drops `--with-deps`. The step
  justified that fallback with "the ubuntu-24.04 image already carries the browser system libraries".
  For chromium and firefox that has held — those jobs passed in the same run, on the same ref, with the
  same concurrency. **For webkit it is false**: Playwright's webkit needs `libwayland-server.so.0`, and
  the image does not ship it. One shard of fifteen losing the apt race while the others won it is exactly
  the pattern the lock produces.
- **What changed because of it.** The webkit combination is now refused instead of installed broken: the
  matrix step exits with `::error::webkit needs its system packages …` before `DEPS=''` is ever
  assigned to webkit, and `tests/def04-install-log.test.mjs` pins that ordering with a negative control
  that deletes the guard. Root cause is *established for this instance*; the general DEF-04 question
  ("why does a browser job occasionally fail to install") is still open, and the fix is not claimed here —
  the guard converts a misleading red into an honest red, it does not make webkit install without apt.
- **What would make it green rather than honest.** Two candidate follow-ups, neither validated:
  (1) a longer `wait_for_apt` bound for webkit only, which trades step time for the lock; (2) restoring
  webkit's system libraries from the Actions cache instead of apt, which is what the browser directory
  already does and what the cache key does not cover today. Either needs a hosted run to judge, because
  this sandbox cannot install webkit at all.

### Same job, different failure: firefox shard 5 at `5c04681`

Not an install problem. `tests/browser-exam-clock.cjs` failed in its axe phase with
`color-contrast (4)` on `.exam-question-meta`, `.exam-confidence-badge` and
`.exam-question-instruction:nth-child(4)` — on firefox only, with chromium and webkit green on the same
ref. Reproduced on the following run (`2f861ec`, a docs-only commit) with a byte-identical
annotation, so it is a stable per-engine verdict and not a flake. The static palette passes (5.16:1–6.66:1 against AA 4.5:1), so the open question is whether axe is
sampling a transient overlay in the suite's post-deadline page state, or whether the Firefox contrast
path disagrees with the other engines. `AGENTS_LOG.md` item 17 carries the candidate causes and the
discriminating experiment; nothing was silenced, and no colour was changed to make a single engine agree.

**Resolved at `2f0bf66`, and it was neither candidate: the suite sampled a fade.** `.content > *` animates
`opacity: 0 → 1` on every render (`src/styles/app.css:1373`, `view-in .18s`; `studio-rise .26s` under
`data-ui="modern"`), so the audit can land while the whole subtree is painted fainter than the palette.
Reproduced deterministically in chromium by pausing `document.getAnimations()` at half duration: the same
axe configuration then reports the same four nodes at 3.89 / 3.91 / 3.89 / 3.89 — the hosted firefox
signature — while the settled page audits clean. axe reads what is painted at the instant it runs; the
engines differ in whether the fade has finished by then, which is a property of the test, not of the app.
The phase now waits for computed opacity 1 on the audited subtree and for every finite animation to report
`finished`, and asserts both; `.timer-chip.is-low`'s infinite `pulse` is excluded explicitly rather than by
accident, so the wait cannot hang on a page showing a low timer. Nothing was demoted, no selector was
excluded, and `src/styles` is untouched — so no bound artifact was invalidated by a colour edit.

### 2026-12-22 — WebKit retry encountered the apt lock

Run `50990062295`, WebKit shard 4: the first `--with-deps` attempt reached its 135-second bound while
apt was processing dependencies (`181` packages to install and `221 MB` of archives). The retry started
immediately, observed the apt lock, and refused WebKit rather than risk installing it without
`libwayland-server.so.0`. This is a new, directly observed case where the retry needs its own bounded
opportunity for apt to clear, not a reason to weaken WebKit's system-package requirement.

The initial repair applied an 18 × 5-second apt wait to both attempts, while preserving the WebKit
refusal if the lock did not clear. Its 8-minute step bound had a calculated maximum of 470 seconds.
The retry regression test exercised a first failed attempt that left apt locked and verified the retry
kept `--with-deps`; subsequent hosted runs below showed that the wait still needed a larger retry window.

### 2026-12-22 — the WebKit retry wait also needed more time

Run `51077248664`, WebKit shards 1 and 2, repeated the same package-install path. Both first attempts
reached the 135-second bound while apt was still fetching WebKit dependencies; both retries then
observed the lock for the full 90-second wait and refused to continue. The logs show the apt process
was still fetching packages at the end of that wait. This directly demonstrates that the previous
retry window was too short for the apt operation left by the timed-out installer.

The browser installer now allows 30 seconds for an initial apt lock and 160 seconds on the retry,
while keeping the 135-second install bounds, the WebKit system-package refusal, and the 8-minute
step / 9-minute job limits. The maximum step budget is 475 seconds. The retry regression test holds
apt locked for 20 probes (past the old 18-probe window) before releasing it. Local retry and workflow
integrity tests pass; hosted validation on the updated head is pending.
