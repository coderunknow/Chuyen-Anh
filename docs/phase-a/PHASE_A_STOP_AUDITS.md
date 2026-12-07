# Phase A STOP AUDITS

Each genuinely blocked item has one audit. Field names follow the mandate §7 purpose; the audit records what was
checked and what is still unknown. Statuses use the mandate vocabulary only.

Note on field names: this file was written from the mandate's purpose statement. Confirm the field list against
the mandate §7 text before the MERGE-READY decision.

---

## SA-01 — DEF-04: browser shard failures on the historical head

1. **Item ID:** A1.4 (DEF-04)
2. **Status:** BLOCKED (Firefox shard 4 root cause not determined). WebKit shard 3 — PARTIAL (mitigation in place, root cause not proven).
3. **Blocker claimed:** The failing Firefox job's log text cannot be read from this sandbox, so the failure reason is unknown.
4. **Evidence (API, read 2026-12-07):**
   - Run 47028583473, head `d564141e`, job 143987549496 `browser (firefox shard 4)`: conclusion failure. Step `Run browser shard (firefox part 4)` ran 03:34:42 → 03:36:33 (1 min 51 s) and failed. The install step passed. Upload steps passed.
   - Artifacts present on that run: `browser-log-firefox-part-4` (705 B) and `browser-screenshots-firefox-part-4` (96,683 B). Both are unreadable from the sandbox.
   - Annotations on the job contain only progress lines (no error annotation).
   - Run 47049796648, head `662362cf`, job 144058549829 `browser (firefox shard 4)`: success.
   - Runs 47795611804 and 47796754627 (current code): `browser (firefox shard 4)` success; the suite step took about 2 min 30 s.
5. **What was tried:**
   - `gh run view --log-failed`, `gh api .../jobs/{id}/logs`, `gh run download -n browser-log-firefox-part-4`: all fail because the blob / results host is outside the sandbox's allowed hosts (`EOF`, `failed to get run log`).
   - Step-level timeline and annotations via the REST API (done).
   - Comparison with later successful runs on the same test code (done).
6. **Root cause:** Undetermined. The failure is not reproduced on any later run (two current runs and one earlier run pass), so it is treated as intermittent. No code change is claimed as the fix.
7. **External dependency:** GitHub job log and artifact download (blob storage). Not reachable from the sandbox.
8. **Owner action needed:** Open run 47028583473 in the GitHub UI, download `browser-log-firefox-part-4` and `browser-screenshots-firefox-part-4`, and attach the failing assertion to this audit.
9. **Unblock criteria:** (a) the failing assertion is identified from the artifact and fixed with a regression test, or (b) the failure is classified as infrastructure with the evidence attached, and the decision is written here. No retry and no `continue-on-error`.
10. **Impact on MERGE-READY:** Blocks the A1 gate item for DEF-04 until (a) or (b). Does not change the hosted result of the final head unless the failure recurs.
11. **Unblocked work done in this audit:** Timeline and artifact inventory; WebKit mitigation verified (below); the audit records the exact run and job IDs for the owner.

### WebKit shard 3 (run 47049796648, head `662362cf`)

- Job `browser (webkit shard 3)` conclusion cancelled at 06:33:50. Step `Install webkit for Playwright` ran 06:24:42 → 06:33:47 (9 min 5 s); the job limit was 9 minutes. The suite step was skipped, so no WebKit test ran.
- Mitigation in `.github/workflows/ci.yml` (job unchanged at 9 min): per-engine browser cache, and the install step has its own `timeout-minutes: 5`, with its log uploaded.
- Verified on current runs: WebKit install 25–35 s in runs 47795611804 and 47796754627; all WebKit shards pass.
- Root cause of the original stall (runner network or download stall during `playwright install --with-deps webkit`) is **not proven**. Its recurrence is bounded, not excluded. Status: PARTIAL.

---

## SA-02 — A2.3 Manual screen-reader scenarios S1–S8

1. **Item ID:** A2.3
2. **Status:** BLOCKED
3. **Blocker claimed:** No assistive technology or tester is available in this sandbox.
4. **Evidence:** The sandbox is Linux, headless, with no screen reader installed. The verification plan (`docs/phase-a/ACCESSIBILITY_VERIFICATION_PLAN.md`) requires named AT, browser, OS and build SHA.
5. **What was tried:** Automated WCAG 2.2 AA gate run (PASS, 27 states). No manual scenario could be executed.
6. **Root cause:** Not a code defect. Missing human tester and AT.
7. **External dependency:** A tester with a screen reader on a real OS/browser.
8. **Owner action needed:** Run S1–S8 on the final SHA and record AT name/version, browser, OS and the SHA.
9. **Unblock criteria:** All eight scenarios recorded with pass/fail and AT details. Automation alone does not satisfy this.
10. **Impact on MERGE-READY:** Blocks A2 completion. The WCAG conformance claim is not made.
11. **Unblocked work done:** Automated gate kept blocking; per-element rendered-pixel evidence recorded.

---

## SA-03 — A2.4 Touch and mobile scenarios T1–T4

1. **Item ID:** A2.4
2. **Status:** BLOCKED
3. **Blocker claimed:** No physical touch device is available.
4. **Evidence:** Sandbox has no device. Emulated touch is not the same as real hardware, so it is not claimed as T1–T4.
5. **What was tried:** None that counts as the required evidence.
6. **Root cause:** Missing hardware.
7. **External dependency:** Real touch devices.
8. **Owner action needed:** Run T1–T4 on named devices and record device, OS, browser and SHA.
9. **Unblock criteria:** T1–T4 recorded with results.
10. **Impact on MERGE-READY:** Blocks A2 completion.
11. **Unblocked work done:** None beyond the automated gate.
