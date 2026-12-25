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

---

## 7. The assertion arrived: the owner-supplied log (2026-12-20)

§6 asked for the first failing assertion line. It has been supplied, and with it the part of
the log that explains the two screenshot lines. The screenshot did not survive:
`gh api repos/coderunknow/Chuyen-Anh/actions/runs/47028583473/artifacts` returns
`total_count: 0` (re-checked 2026-12-20), so the blob recorded as 96,683 B on 2026-12-09 is
gone and §6's second half cannot be satisfied for this run by any owner action.

The log, as supplied:

```text
Error: suite: 3429 lines
Error: prologue: lines 91-124 (34 lines)
Error: helper lines: 207-291 (85 lines)
Error: shard 1: lines 292-959 (668 lines)
Error: shard 2: lines 960-1553 (594 lines)
Error: shard 3: lines 1554-2347 (794 lines)
Error: shard 4: lines 2348-2925 (578 lines)
Error: shard 5: lines 2926-3414 (489 lines)
Error: scenario lines across shards: 3123
Error: every source line is assigned to exactly one region: OK
Error: browser (firefox): /home/runner/.cache/ms-playwright/firefox-1490/firefox/firefox
Error: failure screenshot written to /home/runner/work/_temp/browser-shots
Error: could not capture a failure screenshot: page.screenshot: Target page, context or browser has been closed
Error: locator.waitFor: Timeout 30000ms exceeded.
- waiting for locator('[data-session="priority"]') to be visible
  at tests/.shards/browser-learning.part4.cjs:628:57
  at async withFreshWorldScenario (tests/helpers/fresh_world.cjs:6:12)
  at async main (tests/.shards/browser-learning.part4.cjs:612:7)
Error: Process completed with exit code 1.
```

### 7.1 What it settles

| # | Question | Answer | Evidence |
|---|---|---|---|
| 1 | Which assertion failed? | `[data-session="priority"]` never became visible within Playwright's 30 s default, at `part4.cjs:628:57`, inside `withFreshWorldScenario`, called from `part4.cjs:612:7` | the log itself |
| 2 | Which scenario? | The RT-04 *match* scenario, "A failed match claim resolved later must not extend the streak either" | §1's mapping, independently reproduced: `node scripts/shard_browser_suite.mjs --write` at `d564141` yields `scenario lines across shards: 3123` and `every source line is assigned to exactly one region: OK`, matching the log's banner exactly |
| 3 | Which browser? | `firefox-1490` under `/home/runner/.cache/ms-playwright/` | the log |
| 4 | Did the browser crash? | **No.** The first capture *succeeded* — `failure screenshot written` — so the page existed and was photographable at the moment the scenario failed, and the 30 s timeout then ran to completion against a live page | §7.2 |
| 5 | Why two screenshot lines for one failure? | One failure, two capture attempts. The fresh-world catch photographs the page, its `finally` closes that scenario's browser, and `main()`'s catch then runs the hook again against the closed page | §7.2 |

**Item 4 is the substantive one.** Before this log, the two lines were read as possibly two
events, and §1 records that "the shard's cause could not be separated from a crash". They are
one event plus a doomed retry, and the successful first capture rules the crash out as the
cause of the timeout.

### 7.2 Why the two lines are one failure

Verified against the hook exactly as it existed at `d564141`:

```js
async function captureFailureScreenshot() {
  const dir = process.env.BROWSER_SCREENSHOT_DIR;
  if (!dir || !failedPage) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const engine = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
    await failedPage.screenshot({ path: path.join(dir, `learning-${engine}-failure.png`), fullPage: true });
    console.error(`failure screenshot written to ${dir}`);
  } catch (shotError) {
    console.error(`could not capture a failure screenshot: ${shotError.message}`);
  }
}
```

It is called from two places, and the order in which they run is fixed by the language:

1. `withFreshWorldScenario(..., captureFailureScreenshot)` — its `catch` runs **before** its
   `finally`, so the page is still open. This is the `failure screenshot written` line.
2. `finally { await world.ownBrowser.close(); }` — the scenario's browser is now gone, and
   `failedPage` still points at its page.
3. `main()`'s `catch { await captureFailureScreenshot(); throw error; }` — the same hook, the
   same `failedPage`, now closed. `page.screenshot` rejects with exactly the message in the
   log. This is the `could not capture` line.
4. `main().catch(error => console.error(error))` — the timeout itself, printed last.

Four lines, one failure, in the order the log shows them. The mechanism is not inferred: it is
the control flow of the file that produced the log.

### 7.3 What it does not settle

The **trigger**. A page that stays alive for 30 s without rendering the priority button means
`renderLearn` never ran, because `src/app/app/learn-view.js` emits that button unconditionally
and `main.js` defaults `view` to `'learn'`. §3 reproduced the shape that produces it — a boot
failure after the vocabulary loads, which at `d564141` left the learner on
`Đang tải kho từ vựng…` for ever — and §4 fixed it with `tests/boot-recovery.test.mjs`.
What is not established is *why* that particular fresh Firefox tab failed to finish booting on
2026-12-03, and it cannot be: the screenshot that would show the page state has expired.

This document therefore stops where the evidence stops. The assertion is known, the symptom
mechanism is reproduced and fixed, the crash hypothesis is excluded, and the trigger for that
one run is unrecoverable.

### 7.4 The fix this log justified

The log's second capture line was itself a diagnosis hazard: a crash-shaped sentence in the
failure tail, on a shard whose cause was then called inseparable from a crash. Two changes,
both testable without a browser:

1. `captureFailureScreenshot` moved out of `tests/browser-learning.cjs` into
   `tests/helpers/failure_capture.cjs`, so `tests/fresh-world-failure.test.cjs` exercises the
   shipped hook rather than a copy of it — the same reasoning already recorded at the top of
   `tests/helpers/bounded_scenario.cjs`. `shard_browser_suite.mjs --check` still passes; the
   `LAYOUT` anchors moved by the same −20 lines.
2. A closed target — however Playwright words it, and whether or not `page.isClosed()` agrees —
   is now a **named skip** (`failure screenshot skipped: …`), never
   `could not capture a failure screenshot: …`. A capture that has already succeeded is
   reported as already written instead of being attempted again. A genuine failure (a bad
   directory, a full disk) still surfaces as `could not capture`, so the skip cannot hide one.

Evidence: `tests/fresh-world-failure.test.cjs` 4 → **12 tests, 12 pass, 0 fail**. The two tests
that pin the crash-shaped line fail if the closed-target branch is disabled (mutation checked
by hand: 2 failed, then 12 pass on restore). `shard_browser_suite.mjs --check` OK,
`tests/static-app.test.js` 158/158, `shard-browser-suite` + `boot-recovery` 25 tests, 0 fail.

### 7.5 Owner action, revised

**None for run 47028583473.** §6's request cannot be met — the screenshot blob is expired, and
no owner action restores it. The item's remaining question (the trigger of that one boot
failure) can only be answered by a recurrence, and a recurrence is now diagnosable: the
scenario emits `DIAG priority-session wait failed (…)` with the storage and chip state, the
boot path reports `chuyen-anh:boot-failed` with a visible reason instead of a bare splash, and
the capture hook names every outcome including the retry that used to look like a crash.

§6 is superseded by this section.
