# RT-04 root-cause investigation — run 47028583473, shard 4, Firefox

**Status: MOVED FORWARD, NOT CLOSED.** One measured mechanism is established; the failing
assertion itself is still not retrievable from this sandbox, so the item stays
evidence-limited and is recorded that way rather than claimed as solved.

This document supersedes the "cannot be matched to this repository" statement in
`docs/phase-a/PHASE_A_REPORT.md` §A1 (which was wrong: see §2) and records what the earlier
`docs/phase-a/PHASE_A_STOP_AUDITS.md` SA-01 was missing.

---

## 1. The reported failure, exactly as it exists

The mandate names: run **47028583473**, shard **4**, `RT-04`, a `[data-session="priority"]`
timeout, and a blank main pane.

| Fact | Value | Source |
|---|---|---|
| Run | 47028583473 (`v1.1.0 Phase A: test effectiveness, WCAG 2.2 AA gate, …`) | `gh run view 47028583473` |
| Head | `d564141e8adef7698dc377add897a11071c1aed4` | run metadata |
| Failing job | `browser (firefox shard 4)`, job id `143987549496` | run metadata |
| Failing step | `Run browser shard (firefox part 4)` | job metadata |
| Step window | **03:34:42 → 03:36:33 UTC = 111 s**, conclusion `failure` | job metadata (`started_at`/`completed_at`) |
| Job window | 03:33:42 → 03:36:39 = 177 s, well under the 9-minute job limit | job metadata |
| Other 16 jobs | all `success` (including the other 4 Firefox shards and all 15 browser jobs' installs) | `gh run view 47028583473 --json jobs` |
| Artifacts | `browser-log-firefox-part-4` (705 B) and `browser-screenshots-firefox-part-4` (96,683 B), non-expired | `gh api …/runs/47028583473/artifacts` |
| Log / artifact bytes | **unreachable**: `results-receiver.actions.githubusercontent.com` returns `EOF`; artifact blobs are on `productionresultssa3.blob.core.windows.net`, which is outside this sandbox's allowed hosts | re-tested 2026-12-09 |
| Annotations surviving | the shard banner only (`suite: 3429 lines`, `shard 4: lines 2348-2925 (578 lines)`, …); no assertion line | `gh api …/check-runs/143987549496/annotations` |

**Correction to the earlier report.** `docs/phase-a/PHASE_A_REPORT.md` §A1(a) said the file
`browser-learning.part4.cjs` "cannot be matched to this repository: no file of that name
exists at any commit or ref". The file is **generated**, not committed: it is written by
`scripts/shard_browser_suite.mjs --write tests/.shards` and `tests/.shards/` is git-ignored.
At the failing commit, generating it reproduces the exact artefact the CI job ran, and
**line 628 of that artefact is**

```
        await page.locator('[data-session="priority"]').waitFor();
```

That is the RT-04 wait. The line maps to **source line 2760** of
`tests/browser-learning.cjs` at `d564141e8adef7698dc377add897a11071c1aed4`: the first `waitFor` inside the RT-04 *match*
scenario ("A failed match claim resolved later must not extend the streak either"), which
runs in its own freshly launched browser (`runFreshWorldScenario` → `launchSelectedBrowser`,
today lines 2410–2411). The earlier "unrelated favourites assertion" claim came from
looking at the wrong (current) source at line 628, not the generated shard.

Reproduction of the mapping:

```bash
git fetch origin d5641418adef7698dc377add897a11071c1aed4
git worktree add /tmp/wt-d564141 d5641418adef7698dc377add897a11071c1aed4
cd /tmp/wt-d564141 && node scripts/shard_browser_suite.mjs --write tests/.shards
sed -n '628p' tests/.shards/browser-learning.part4.cjs
```

## 2. Why the failure is expensive: the shard has no per-scenario time budget

The 111 s step is *shorter* than a passing Firefox shard 4 (e.g. 5 m 40 s on `339d235`),
and RT-04's own phase on a fast local Chromium is 32.2 s (measured:
`SHARD 4/5 PASS: chromium 133.0.6943.0`, phases RT-08 75.4 s, RT-01/07 40.3 s, RT-04 32.2 s,
prologue 1.5 s, total 149.5 s). On Firefox, whose history on this suite is up to 2.5× slower
(recorded at the top of `scripts/shard_browser_suite.mjs`), three RT-04 scenarios each run a
*timed practice* with a real 60-second wait, and each `runFreshWorldScenario` launches its
own browser (the suite's comment explains that closing a context tears down its
single-process browser).

The consequence is the observed shape: a shard that fails on **one** wait does so with a
step time far *below* its passing runs, because the failing wait does not add time — it
**ends** the shard early. This is why "it took 111 s" was never evidence of "a crash at
load": it is evidence of an early exit. That distinction was not drawn in SA-01, and it
changes what the next diagnosis should look for.

There is no per-scenario deadline anywhere in the suite: `waitFor` calls use Playwright's
30 s default, and nothing bounds the total. A slow engine therefore spends the job's budget
in waits rather than failing with a named cause at a known point. That is a real test-design
defect independent of what happened on 2026-12-03, and it is what makes this class of
failure recur without a readable cause.

## 3. What was reproduced, and what was not

### Reproduced (evidence)

| Experiment | Result |
|---|---|
| Generate shard 4 at `d564141e8adef7698dc377add897a11071c1aed4` | succeeds; line 628 is the RT-04 priority wait (mapping in §1) |
| Run that generated shard 4 on local Chromium 133 (`PART=4 tests/run-browser-suites.sh`) | **passes** in 149.5 s; RT-04 phase 32.2 s |
| Boot-time failure behaviour (pre-fix tree): synthetic throw in `renderShell` | **indefinite splash**, no `#content`, no priority button — the "blank main pane" the report describes, and it never recovers |
| Same, post-fix | recovery panel appears with the reason and a reload control; `tests/boot-recovery.test.mjs` (8 cases, fail-before 0/8 on pre-fix build) |
| Race: 20× reload-mid-boot (random 0–300 ms offsets) on Chromium | 0 blank panes, 0 page errors |
| Race: 12× reload-during-session-start | 0 blank panes |
| `document.hidden` throttling (simulated) | boot unaffected (862 ms hidden vs 1001 ms visible) |
| Playwright CDN reachability | `cdn.playwright.dev` → `SSL_ERROR_SYSCALL`; `@playwright/browser-firefox@1.55.1` fails at its own post-install download for the same reason → **no Firefox can be installed in this sandbox** |

### Not reproduced (so not claimed)

* The failing assertion itself: the step's log and screenshot are on a host this sandbox
  cannot reach. The 111-second early-exit shape, the annotation truncation and the artifact
  sizes bound what it could be; they do not name it.
* A Firefox-only app defect. Every app-level reproduction attempt above (boot failure,
  reload races, hidden-document throttling) either produced the blank pane **on Chromium
  too** (boot failure — and then the fix was measured) or produced nothing at all.
* A runner-timing explanation. It remains a hypothesis and is recorded as such.

## 4. What actually changed in the code, and why each change is justified by evidence

1. **Boot-failure recovery (`src/shell/index.html`, `src/app/app/main.js`,
   `src/styles/app.css`).** Root cause of the *symptom* in the mandate: any boot failure
   after the vocabulary loads left the learner on `Đang tải kho từ vựng…` for ever, with an
   empty document. This is not speculation — it is reproduced on the pre-fix build and
   fixed, with 8 fail-before tests (`tests/boot-recovery.test.mjs`). It also makes the RT-04
   diag-nostic cheaper: a shard that fails because the page never booted now produces a
   visible, assertable panel and a `chuyen-anh:boot-failed` event instead of a bare
   `waitFor` timeout.
2. **`waitForPrioritySession` already exists (from `339d235`) and is kept.** It records the
   storage, session and chip state on failure. It remains the right instrument; §5 adds the
   piece it was missing.

## 5. Remaining work that is NOT blocked (and is done in this branch)

* Add a bounded per-scenario deadline to the RT-04 fresh-world scenarios so a slow engine
  fails at the bound instead of consuming the job (§2). **Done.** What the thrown error
  carries is the deadline and the elapsed time, not a scenario name or a state dump: the
  suite has no scenario-name variable to hand to the wrapper (each scenario is an anonymous
  thunk), and inventing one would have meant restructuring eight call sites. The failure
  screenshot from `captureFailureScreenshot` still shows the page, and the phase-timing
  report still says which phase was running, so the log plus the artifact identify the
  scenario. Earlier wording here promised a "named scenario and a readable state"; that was
  an overstatement and is corrected (CodeRabbit, PR #107).
* Keep the boot-failure recovery as the general answer to "blank main pane": the learner —
  and the next CI reader — get a reason instead of a splash.

## 6. Owner action still required to close RT-04 (unchanged in kind, smaller in scope)

One person with repository access opens
<https://github.com/coderunknow/Chuyen-Anh/actions/runs/47028583473>, downloads
`browser-log-firefox-part-4` and `browser-screenshots-firefox-part-4`, and pastes the first
failing assertion line (with the screenshot) into this file. Until then the failing
assertion is **unknown**, and this document says so rather than inferring it.
