# Phase A STOP AUDITS

These audits cover only items that are genuinely blocked by something outside this sandbox. Every other unfinished item is listed at the end as executable work and is NOT blocked. Each audit has the 11 fields requested by the owner.

---

## SA-01 — DEF-04: Firefox shard 4 failure (run 47028583473, job 143987549496)

1. **Exact unfinished requirement.** Register A1.4: "DEF-04 root cause or documented block with owner action". Report §A10 row: "The historical root cause (`662362c` WebKit cancel; `d564141` Firefox shard 4) is **not established**." The exact mandate wording is not in the repository; the register row is the recorded form.

2. **Current implementation state.**
   - Missing: the root cause of the Firefox shard 4 failure is not known.
   - Exists: step-level timings (`docs/phase-a/DEF04_INSTALL_TIMINGS.md`); a changed CI step that names the failing suite and first assertion in an annotation (documented there, NOT yet verified on a hosted run by me).

3. **Evidence of incompleteness.**
   - Run 47028583473, head `d564141e`, job 143987549496 `browser (firefox shard 4)`: conclusion `failure`. Step `Run browser shard (firefox part 4)` ran 03:34:42 → 03:36:33 (1 min 51 s) and failed. Upload steps succeeded.
   - Artifacts on that run exist and are non-expired: `browser-log-firefox-part-4` (705 bytes), `browser-screenshots-firefox-part-4` (96,683 bytes).
   - The same job passed on runs 47049796648 (`662362cf`), 47795611804 and 47796754627 (current test code).

4. **Attempts made.**
   - `gh run view 47028583473 --job 143987549496 --log-failed` → `failed to get run log: Get "https://results-receiver.actions.githubusercontent.com/...": EOF`.
   - `gh api repos/coderunknow/Chuyen-Anh/actions/jobs/143987549496/logs` → `Get "https://productionresultssa3.blob.core.windows.net/...": ` unreachable.
   - `gh run download 47028583473 -n browser-log-firefox-part-4` → `error downloading browser-log-firefox-part-4: Get "https://productionresultssa3.blob.core.windows.net/..."`.
   - `gh api repos/.../check-runs/143987549496/annotations` → only progress lines, no failure annotation.
   - `gh api repos/.../actions/jobs/143987549496` → step timeline (used above).
   - Comparison with later passing runs on the same test code (done).
   - Not attempted: a local Firefox run. `docs/phase-a/DEF04_INSTALL_TIMINGS.md` records that no Firefox binary is available here (npm package is ESR 60; PyPI `firefox-bin` returns 404; Playwright download host blocked). This was checked in an earlier pass and I did not repeat it.

5. **Exact failure.** The log and artifact fetch fails at the transport layer: `EOF` from `results-receiver.actions.githubusercontent.com`, and the blob download host `productionresultssa3.blob.core.windows.net` is not in the sandbox's allowed hosts (outbound allow list: github.com, codeload.github.com, api.github.com, registry.npmjs.org, pypi.org, files.pythonhosted.org).

6. **Why this proves the task remains incomplete.** The failing assertion is the only evidence that distinguishes a product defect from a runner or network fault. Without it, no fix can be verified against the cause, and the DEF-04 root cause is not established. Passing reruns do not establish a root cause (the report says so too).

7. **Why I am stopping on this item.** The only route to the failure text is the GitHub blob storage that this sandbox cannot reach. Every API route that exposes log content has been tried and returns that same host failure. The item cannot advance without someone who can open the run in a browser.

8. **Why no alternative can complete it.**
   - Re-running the job: rejected by the mandate ("No retry"), and a green rerun is not a root cause.
   - Reproducing locally: no Firefox binary is available (documented). Playwright's Firefox download host is blocked.
   - Reading the annotation: the failure annotation is absent for this run.
   - Inferring the cause from timing: the failure lasted 1 min 51 s; that does not identify the assertion.

9. **Required owner action.** One person with a browser and access to the repository on GitHub:
   - Open https://github.com/coderunknow/Chuyen-Anh/actions/runs/47028583473
   - In job "browser (firefox shard 4)", download the artifacts `browser-log-firefox-part-4` and `browser-screenshots-firefox-part-4`.
   - Paste the first failing assertion line from the log (and attach the screenshot) into this file under SA-01.

10. **Impact.** Blocks A1.4 (DEF-04) and therefore Phase A exit item A1 and the merge-readiness decision. It does not block any other item.

11. **Remaining executable work (not blocked by this item).** Continuing: verify on the next hosted run that the failure annotation names the suite and assertion (per `DEF04_INSTALL_TIMINGS.md`); keep the Firefox RT-04 diagnostics; reconcile the report's DEF-04 numbers with run data (see the WebKit note below).

### SA-01 addendum: the diagnostic itself was broken, and is now fixed

The blocker above says the failure text is reachable only through blob storage. That is true, but
it was not the only reason the cause was unfindable. The annotations for that job **were** readable
through the API, and they contained the shard-partition banner and the browser path — but not the
assertion. The cause was lost twice over:

- **GitHub keeps at most 10 annotations per step.** The old step emitted the cause as one
  `::error::`, then a 60-line log tail as 60 more. The ten that survived were the banner and the
  tail; the assertion was dropped.
- **The `if: failure()` screenshot artifact is produced by a suite that crashed, not one that
  asserted.** For a load-time crash there is no `failedPage`, so the hook exits silently — which is
  consistent with a 96 KB screenshot on a shard where every passing shard writes ~0.7 KB of log.

Fixed in `ci.yml` on this branch:

1. The cause and the log tail are written **once into the job summary**, which is not
   annotation-limited, and the summary labels them (`**Cause:**`, then a collapsed tail).
2. The shard step now exports `BROWSER_FAILED=1` and exits 0; a dedicated step
   `Fail the shard (browser suite failed)` raises the job failure. Nothing competes with it for the
   annotation budget, and the red X sits on a step whose name says what broke.
3. The screenshot hook now records *why* it produced nothing (no page, closed browser, thrown
   error), so an empty artifact stops being ambiguous.

Pinned by two new cases in `tests/test_ci_workflow_integrity.py` (376 total): the summary carries a
labelled cause, the 60-annotation tail is gone, `BROWSER_FAILED` gates a dedicated failure step, and
`grep -m1` runs before the summary is written. Both cases were verified to **fail** against the
previous `ci.yml` text and pass against the new one — a test that cannot fail is not evidence.

What this does and does not settle for A1.4: the next failing shard will now name its assertion in
the job summary, which is readable from this environment through the API. The historical cause for
run `47028583473` is still unavailable, and it is **not** inferred here. A1.4 remains BLOCKED on
that one log; the difference is that the block can no longer recur silently, and the owner action
is now reduced to reading a summary rather than downloading an artifact from a blocked host.

### SA-01 note: WebKit shard 3 cancel (run 47049796648, job 144058549489)

- Status: PARTIAL (mitigation present; cause not proven). Not a separate blocker.
- Measured via API in this session: the install step `Install webkit for Playwright` ran 06:24:42 → 06:33:47 (9 min 5 s), then the job was `cancelled` at 06:33:50 by the 9-minute job limit. Suite step skipped.
- The report (§A10 and "DEF-04 (historical logs)") states "cancelled during the Playwright install after 5 min 56 s". **This conflicts with the API timeline above and I cannot reconcile it from the sandbox.** Both are stated here; the API figure is the one I measured for this run.
- Mitigation in `ci.yml`: per-engine browser cache, install step `timeout-minutes: 5`, job limit unchanged at 9 min. Verified on current runs: WebKit install 25–35 s in 47795611804 and 47796754627.

---

## SA-02 — A2.3: Manual screen-reader scenarios S1–S8

1. **Exact unfinished requirement.** `docs/phase-a/ACCESSIBILITY_VERIFICATION_PLAN.md` §4: "A2 is not complete until, for each of S1–S8 and T1–T4, one recorded session block shows **pass** on a named assistive technology or device, with the build hash of the tested file. A failed task is an open defect, not a pass. No result is substituted from automation." Scenario S1 expected result: "Each nav item and the current view are announced with a name and state". S8: "The confetti layer is not announced and does not trap focus".

2. **Current implementation state.** Missing: no recorded session block for any of S1–S8. Exists: the scenarios and recording template in the plan; the automated WCAG gate (`tests/a11y-wcag22-gate.cjs`), which is explicitly not a substitute.

3. **Evidence of incompleteness.** `docs/phase-a/ACCESSIBILITY_VERIFICATION_PLAN.md` §4 (requirement); no completed session block exists in `docs/phase-a/` (checked by search for "S1" session records; none present).

4. **Attempts made.** Searched the repository for recorded session blocks (`grep -rli` for session block, NVDA, VoiceOver across `docs/`; the only matches are the plan, this file, and reports that state no session was run). Ran the automated gate (PASS on hosted run 47834406052 and locally on Chromium 131). The automated gate does not satisfy S1–S8 by the plan's own rule.

5. **Exact failure.** `which orca`, `which nvda`, `which narrator`, `which voiceover` each return nothing, and `/dev/snd` does not exist (no audio device). The plan requires a named AT running on a named OS.

6. **Why this proves the task remains incomplete.** The plan states that automation cannot substitute for these sessions. Without the sessions, A2 cannot be completed and no WCAG conformance statement can be made.

7. **Why I am stopping on this item.** Running S1–S8 requires a human operating a real screen reader on a real OS and browser. That is not something an automated sandbox can perform.

8. **Why no alternative can complete it.** Headless browsers expose the accessibility tree but do not announce it. Automated AT emulation would not record what a screen reader announces, and the plan forbids substitution. No other route produces the required evidence.

9. **Required owner action.** One tester with a desktop screen reader (for example NVDA with Chrome on Windows, or VoiceOver with Safari on macOS). Run S1–S8 against the Chuyen-Anh build with a recorded file hash, and return pass/fail with the observed announcement text for each failure. Smallest request: S1–S8 on one screen reader and one browser.

10. **Impact.** Blocks A2 exit (manual part) and the Phase A accessibility exit criterion. Blocks the merge-readiness decision.

11. **Remaining executable work (not blocked).** Keep the automated gate blocking; keep the per-element contrast evidence; prepare the session-record template with the build hash field filled in.

---

## SA-03 — A2.4: Touch and mobile scenarios T1–T4

1. **Exact unfinished requirement.** Same §4 rule as SA-02 for T1–T4. T1: "Every interactive control on Learn, Search, Exams, Phrases and Settings" with "Hit area at least 24×24 CSS px (WCAG 2.5.8) and at least 44×44 where the app claims it". T4: "Android low-end device: boot and first Learn question" with "Times recorded with the device model; compared with `docs/perf/PERF_01_AB_REPORT.md` only as a reference, not as a pass".

2. **Current implementation state.** Missing: no recorded device session for T1–T4. Exists: the scenario definitions and the perf measurements from the sandbox browser (which are not device measurements).

3. **Evidence of incompleteness.** `docs/phase-a/ACCESSIBILITY_VERIFICATION_PLAN.md` §4 and the T1–T4 rows; no device session record exists.

4. **Attempts made.** Searched `docs/` for device session records (none; `docs/RC8_TEST_REPORT.md` and `docs/RC8_RELEASE_REPORT.md` state that physical-device verification is still outstanding). Checked for `adb` (`which adb` returns nothing; adb is not installed). Device emulation is not accepted by the plan.

5. **Exact failure.** `which adb` returns nothing, so the Android debug bridge is not installed and no device can be listed. No iOS tooling exists in this container. No device farm host is on the sandbox's allowed outbound list.

6. **Why this proves the task remains incomplete.** The T1–T4 rule requires a named device with a build hash. Emulated touch is not that evidence and is not used as a pass.

7. **Why I am stopping on this item.** Measuring hit areas and boot times on a real device needs physical hardware in the owner's or tester's hands.

8. **Why no alternative can complete it.** Browser device emulation (viewport plus touch flag) does not measure physical hit areas or low-end Android boot time, and the plan does not accept it. A device farm is not reachable from the allowed hosts.

9. **Required owner action.** One tester with a phone (iOS or Android). Run T1–T3 and, for T4, one low-end Android device. Record the device model, OS, browser and build hash, and return the results. Smallest request: T1–T3 on one phone; T4 on one low-end Android.

10. **Impact.** Blocks A2 exit (manual part) and the Phase A accessibility exit criterion. Blocks the merge-readiness decision.

11. **Remaining executable work (not blocked).** Keep the automated 24/44 px checks where they exist; record the perf reference numbers as reference only.

---

## Executable work that is NOT blocked

These are unfinished but are not blocked by any external dependency. They are listed so they are not mistaken for STOP items:

- **A11.3 (PARTIAL):** add a hostile phrase-text browser case for `src/app/app/phrase-view.js` (register site 20, currently query-path-only).
- **A3.1–A3.4 (NOT STARTED):** end-to-end interaction latency; long-session memory reconciliation; WebKit cold-cache measurement (the sandbox cannot reach the WebKit download host, so this one is partly external: see "WebKit download host" below); embedded-data A/B.
- **A4 (PARTIAL):** `createApp` decomposition (861 lines, 39 nested functions, 7 cycles); no extraction done in this pass.
- **A5 (NOT STARTED):** routine-save cross-tab atomicity with two-tab, quota, partial-write, commit-failure, rollback, corrupt-value and reload tests.
- **G2, G3 (NOT STARTED):** stale-output checks beyond `index.html`; documentation sync to the final head (roadmap, report, readiness, PR description, handoff).
- **R (PARTIAL):** reconciliation of all review threads and TODO/FIXME/HACK markers; fresh independent review of the final diff.
- **Mutation "before" (owner decision):** the 16/13 historical artifact cannot be reproduced from git. Decision needed: accept as historical or delete. This is an owner decision, not an external blocker for the work.
- **Final exact-head validation:** full hosted CI on the final SHA after the above.

WebKit download host: the WebKit cold-cache number is measured on hosted runners only (the sandbox cannot reach the download host). This is a measurement limitation for A3.3 and is recorded here as a sandbox limit, not as a STOP item.
