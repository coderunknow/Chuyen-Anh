# v1.1.0 — Repository, Roadmap and PR Audit, and Master Completion Plan

Status: **Owner decisions recorded 2026-12-18** (see §11). Items still open are listed in §10. Written 2026-12-18 on branch `arena/27fc588f-chuyen-anh`,
head `0dd909c`, `origin/main` `0216470`. Audit findings are inputs, not conclusions. Nothing in
this file has been merged, tagged, released or committed to a release path. This file is
uncommitted until the owner approves.

## 0. Verdict

**PR #121 is not merge-ready.** The hosted CI on the current head is not green, several phases are
blocked by owner decisions and missing evidence, the matrix and roadmap contain internal
contradictions, and PERF-01's measurement is tied to a build that no longer exists.

Two things are in better shape than the earlier notes suggested:

- All 41 review threads on #121 are **resolved**. The release-rights hold and the release-identity
  lookup fail-open defect both appear **fixed in code** (see §3). I did not re-verify every
  SEC-01 and exam-archive finding at the current head; those need a targeted re-check (§6, W1).
- PR #120 is **fully contained in #121**. Its head `72d9dc3` is an ancestor of `0dd909c`, and
  `0` commits of #120 are missing from #121.

## 1. Repository and branch state

| Item | Value |
|---|---|
| Branch | `arena/27fc588f-chuyen-anh`, local = remote = `0dd909c`, worktree clean at start |
| `origin/main` | `0216470`; branch is 99 ahead, 1 behind (main has one commit not in branch) |
| Diff vs `origin/main` | 266 files changed |
| Index | `index.html` is **14,198,898 bytes**, sha256 prefix `3bee0c4f`, from the current working tree |

**Date anomaly.** Several committed records carry dates after today (2026-12-18): the
`PERF_TRACE` section is dated 2026-12-22, the review-fix commits are dated 2026-12-22, and the
roadmap section 15.13 is dated 2026-12-22. These must be reconciled to real dates before merge,
because a matrix that cites future-dated evidence cannot be audited.

## 2. Pull requests

| PR | Branch | Head | State | Assessment | Recommendation (owner decides) |
|---|---|---|---|---|---|
| **#121** | `arena/27fc588f-chuyen-anh` | `0dd909c` | OPEN, MERGEABLE, UNSTABLE; 100 commits; no approving review | Working PR; hosted CI red (§4) | Keep; finish per §6 |
| **#120** | `arena/10842686-chuyen-anh` | `72d9dc3` | OPEN, CLEAN; 82 commits | **Fully contained in #121** (ancestor; 0 commits missing) | Close as superseded **after** #121 merges (not before, so the history link stays) |
| **#104** | `brand/2026-convergent-aperture` | `d12785a` | OPEN, CLEAN; 1 commit; 11 files (`branding/2026/*`, README); last updated 2026-12-06 | Stale, unrelated to v1.1.0 release gates | Owner decision: keep as a brand proposal or close |
| **#90** | `arena/fc6ec3be-chuyen-anh` | `b609997` | OPEN, DIRTY (conflicts); 1 commit; 8 files incl. `scripts/app_release_gate.py`, `scripts/release_artifacts.py` | Blocked; overlaps the release-gate files #121 already changed | Owner decision (DP-01 keeps it open unmerged). Before any close, confirm #121 already contains its fail-closed stable-SHA guard (`release_application_sha` exists in #121; the equivalence is not yet verified) |

No open issues.

## 3. Review findings on #121 (status vs current code)

- **41 review threads: 0 unresolved** (GraphQL `reviewThreads`, PR #121). Many reviews were
  posted against older heads (`879f77b`, `dd54ae8`, `6bd2b77`); findings were resolved against
  those heads. Resolution is a claim; the code is the evidence.
- Copilot reviews failed on every head with "insufficient remaining quota". **No Copilot review
  exists for the current head.** Treat that as no automated external review.
- **Release-rights hold (6bd2b77 finding): fixed in code.** `scripts/app_release_gate.py` holds
  both the root and the `/preview/` outputs when `distribution_rights_cleared()` is false, and
  clears `stable_tag` with the preview. Fail-closed registry read is present.
- **Release-identity fail-open (6bd2b77 finding): fixed in code.** `release_lookup()` returns
  `published` / `absent` / `lookup-error` and only `absent` may feed the untagged preview path.
- **Not re-verified in this audit:** the P1 in exam archive serialization (`dd54ae8`), the
  SEC-01 classifier bypasses (`dd54ae8`, `6bd2b77`: `join()` separator, `reduce` accumulator,
  helper-return, escaper-wrapper, numeric-parameter, sink inventory, shorthand/spread at
  `scripts/sec01_invariants.mjs:615`), the backup-import persistence defect, and the validator's
  malformed-JSON defect. Each needs its own regression test at the current head before the matching
  thread can be called closed in substance. (W1.)
- **Kilo Code Review:** the earlier snapshot reported it failing on `0dd909c`. The current check-run
  list for `0dd909c` (20 runs) contains no Kilo entry. Its status is therefore unknown and must
  be re-read on the live PR before anything is claimed about it.
  **Recorded 2026-12-24 (PR121_COMPLETION_PLAN P0-05):** no Kilo entry exists on the PR #121 head or on `8542405`; the check is not configured on this branch and is **not a required check**. It is not claimed as passing or failing.

## 4. Hosted CI on `0dd909c`

- 18 pass, 1 skipped (CodeRabbit), **1 fail: `browser (webkit shard 4)`**, run `51512757551`,
  job `159197856485`. Annotation: apt lock, 9m0s. That is a root cause for the job, not a fix:
  the workflow has no retry that would cover it at the current head.
- Static checks on `0dd909c` fail because of the same webkit job.
- Previous head `a787c25`, run `51386265623`, failed on webkit shard 2 (job `158768943859`, no annotations).
  So WebKit has failed on two consecutive heads on different shards.
- **Firefox shard 4 (DEF-04)**: run `47028583473`, job `143987549496`. Unestablished (§5).

Required before merge: a green run on the pushed head, with the result recorded only after it runs.

## 5. Matrix and roadmap: internal contradictions to resolve

| # | Where | Conflict | Resolution |
|---|---|---|---|
| 1 | Matrix §3 vs §5 | B2 "11 of 11 prototyped and integrated" (§3) vs "integrated 4/11" (§5) | Measure the integrated count from code and write one number |
| 2 | Roadmap A4 text vs build output | `main.js` 1,149 (roadmap) vs 1,241 (matrix); module count 64 (roadmap) vs 70 (build) | Re-measure from the built artifact; use one value |
| 3 | Matrix A3 vs roadmap A3 | Matrix "PARTIAL"; roadmap A3 says "exit" | Align to the measured state |
| 4 | Matrix B5 vs §4 / memory | Architecture cold median B: 1108 ms (B5) vs 1080 ms (§4, memory) | Recompute from the committed JSON; cite the file |
| 5 | Roadmap A8 | Referenced in the phase table, **NOT DEFINED** | Owner decision (§7, D-A8) |
| 6 | Roadmap §15.13 and perf section | Dated 2026-12-22 (after today) | Correct dates (§1) |
| 7 | Matrix §7 | Release readiness v1.1.0 **NOT RECORDED** | Record "not ready" with the blocking list, or state the owner's exemption |
| 8 | `DESIGN_LOG.md` / `CHANGELOG.md` / checklist | Generated files must come from `readiness_counts.py --write` and `evidence_manifest.py --write` | Regenerate after the final evidence run; never hand-edit |

## 6. PERF-01 and the startup trace (checked against the current tree)

**Update 2026-12-18:** the trace was re-measured in hosted CI on the current build (`3ce07412…`), so the stale-build
finding below is resolved. The new run is a runner, not the sandbox, and the earlier numbers are not comparable. See
the PERF-01 row of the matrix. The remaining gap is the low-end Android run (DP-04).

The startup trace (`docs/perf/PERF_TRACE_STARTUP_PHASE_A.json`) was recorded against
`index.html` **14,147,059 bytes, sha256 `4ab224e0…`**. Current `index.html` is **14,198,898 bytes,
`3bee0c4f…`**. The committed baseline (`PERF_BASELINE_PHASE_A.json`) and the interaction-latency
file point at **14,108,914 bytes, `5227363e…`**. So three builds are in play.

Consequences:

- The trace numbers (window median 842.9 ms, `ParseHTML` 184.5 ms, busy 791.9 ms) describe
  build `4ab224e0`, **not the current build**. They may not be cited as current.
- Hypothesis 1 (parse cost) is measured on that old build and on one desktop host only. The
  low-end Android claim is unverified (DP-04; PERF-02).
- Hypotheses 2, 3, 5 and 6 remain **unverified** (`PERFORMANCE_AUDIT.md` §2). Hypothesis 4 is
  partly visible (script evaluation about 8 %).
- No performance improvement is claimed anywhere. The "about 18 % on `ParseHTML`, 5.6 % on the
  ready window" in the roadmap is a comparison across builds and must be re-measured on the
  same build pair before it is stated again.

**PERF-01 stays PARTIAL.** Exit needs: one re-run of the trace on the final build, same
environment, n ≥ 10, plus the owner-approved low-end Android run.

## 7. Phase status (from the matrix, with blockers)

| Phase | Status | Blocker / next step |
|---|---|---|
| A1 | PARTIAL | Firefox and WebKit run in hosted CI only; WebKit red on `0dd909c` |
| A2 | PARTIAL | Automated layer only; screen-reader and touch-target layers not run; no accessibility conformance claim |
| A3 | PARTIAL | Startup decomposed; exam per-turn latency and 30-min memory not measured on the final build |
| A4 | PARTIAL | Code DONE; `main.js` count mismatch (§5) |
| A5 | — | Covered by existing suites; not re-audited end to end |
| A8 | **RETIRED** | Owner decision: id retired, not reused (matrix row updated) |
| A11 / SEC-01 | PARTIAL | 41-site register, enforced; adversarial bypasses open (§3); exception count must stay ≤ 45 (baseline 44) |
| B2 | DONE (count disputed) | §5 row 1 |
| B3 | DONE | — |
| B4 / B5 | PARTIAL | Measurement numbers to reconcile (§5 row 4) |
| B6 | DONE | — |
| C1, C4, C5, C6 | DONE | — |
| C2 | PARTIAL | `usageNote` 0 / 8,928; definition 2,461 / 8,928 |
| C3 | BLOCKED | No `usageNote`, `data/audio/` empty, audio/transcript/explanation 0 |
| C7 / C8 | BLOCKED | Hosts and rights |
| D1 | DONE (substantially) | Rights hold now covers root and preview (§3) |
| D2 | BLOCKED | DP-40 |
| D3 / D5 / D6 | BLOCKED | Toolchains or owner waivers |
| D4 | web DONE; packaged BLOCKED | Packaging toolchain |
| E0 | DONE | Simulation |
| E1 / E2 | PARTIAL | E2 XP: volume rules removed; per-correct-answer term (10 XP per first-pass correct) remains a volume-linked reward (§8) |
| E3 | DONE | — |
| E4 | NOT STARTED | Post-release (DP-24) |
| F0 | DONE | — |
| F1–F5 | BLOCKED | DP-05 hosts |
| GM-01 | PARTIAL | — |
| GM-02 | **PARTIAL — reopened 2026-12-24** (recall-only XP; the award was lost on the no-history path, C-1 / T-05; earlier CI `51540503186` did not cover it) | §11; PR121_COMPLETION_PLAN §0 C-1 |
| GM-03 | NOT STARTED | Owner answer "defer" → DP-24 post-release; E0 simulation mandatory |
| GM-04 | DONE | One motion per event; two recorded exceptions |
| PERF-01 | PARTIAL | §6 |
| DEF-04 | PARTIAL | WebKit root-caused (apt lock); Firefox shard 4 unexplained |

## 8. Judgment calls to confirm with the owner

- **GM-02 residual.** The session bonus (`completedSession`) now needs a correct answer
  (`calculateXp`, `timer-and-progress.js`). The per-correct first-pass term (10 XP) still rewards
  answer volume in a limited way. The matrix says the volume rules are "gone, not relabelled"; that
  is accurate for the two removed rules, but the remaining term is a judgment that needs the owner's
  explicit confirmation.
- **Test expectations changed in the XP fix (`ee10362`, `f3eb0dc`).** Superseded by the recall-only rewrite in `1a785d4`. Tests were changed to match
  the zero-reward rule. That is consistent with the rule, but the change must be recorded as a
  deliberate behaviour change, not a test adjustment.

## 9. Master completion plan (ordered; nothing starts until the owner approves)

**W0 — Owner decisions (blocking).** See §10.

**W1 — Make #121's CI green and its review contracts real.**
1. Fix the WebKit apt-lock flake at its cause (e.g. pinned mirror or retry around apt install),
   without weakening any test. Never "fix" `could not capture a failure screenshot`
   (`tests/browser-exams.cjs:47`); a vacuous assertion must never ship.
2. Add adversarial regression tests for each open SEC-01 and exam-archive finding (§3). Each
   finding must be re-verified at the current head before its thread is treated as closed.
3. Re-read the Kilo check on the live PR; record its real state.
4. Keep `EXCEPTIONS.size <= 45`. Never add or freeze SEC-01 exceptions to land a phase.

**W2 — Consistency pass on the matrix and roadmap.** Resolve every row in §5 from measured values.
Fix dates. Define or drop A8. Record release readiness v1.1.0 as the measured answer.

**W3 — Measurement on the final build.** Re-run the startup trace, the interaction latency, and the
memory soak against one build hash. Record the hash in every JSON and every citing line. No
improvement claims without a same-build baseline. Low-end Android run only if DP-04 supplies a device.

**W4 — Regenerate and verify.** Run `readiness_counts.py --write`, `evidence_manifest.py --write`,
`build_app.py`, then the validation commands in `AGENT.md`. Only generated outputs are regenerated.

**W5 — Hosted CI on the pushed head.** Push fast-forward only (no force-push, no rebase). If a push
is rejected, `git merge --no-commit --no-ff <sha>`, commit, fast-forward push. Record the run ID and
result in `DESIGN_LOG.md` only after the run completes.

**W6 — Close out the PR set (owner approves each step).** Merge #121 only with the owner's explicit
approval (never merge, tag or release without it). Then close #120 as superseded. Decide #104 and
#90 by owner choice. No merge, tag or release is part of this plan's automatic steps.

**Exit criteria for merge-readiness:** all gates green on the pushed head; matrix and roadmap state
exactly what is done, partial and blocked; no accessibility conformance, device acceptance, rights
clearance or benchmark improvement claimed unless measured; hosted CI result recorded after it runs.

## 10. Owner decisions needed

2. **DP-05** — Supabase hosts (blocks F1–F5). Connected apps for this session are Supabase and Vercel;
   do not use them until this decision is made.
3. **DP-07 / DP-08** — redistribution rights and editorial capacity (blocks C7/C8, rights clearance).
4. **Toolchains or waivers** for Android, Windows, macOS, Linux (blocks D3/D5/D6).
5. **C7 / C8** — hosts and rights.
6. **DEF-04** — authorise a Firefox shard-4 log fetch from the hosted run `47028583473`.
7. **DP-39** — keyboard, assistive-technology and device access for the manual two-layer verification.
8. **GM-02 residual** — answered and implemented 2026-12-18 (recall-only; §11). **Reopened 2026-12-24:** the XP award was dropped on the no-history path (PR #121 thread `scheduler.js:42`, P2). Fixed in `scheduler.js` with Node and browser evidence; closed only when hosted CI passes on the final head.
9. **PR set** — #104 keep or close; #90 keep or close; confirm #120 is closed after #121 merges.
10. **Dates** — confirm the 2026-12-22 entries are mistakes and should be corrected (§1).

Already answered and recorded: GM-03 "defer" → DP-24 (post-release).

## 11. Decisions recorded (2026-12-18)

- **A8:** retired; not reused. Matrix row updated.
- **PR set:** keep #120, #104, #90 open for now (no close action taken).
- **WebKit flake:** owner approved a fix at the cause. Investigation result: the install log artifact
  could not be downloaded (Azure blob EOF), and playwright's CDN is not reachable from the sandbox,
  so the cause is not reproduced. Re-running only the failed job (`51512757551`, no code change)
  passed `browser (webkit shard 4)`, and all five webkit shards passed on that run. This is one pass:
  it supports a transient failure but does not prove the root cause. No CI install logic was changed.
- **GM-02 residual:** owner chose "remove", and the replacement model was answered via ask_user: recall-only
  lifetime one-time XP per word, on its first correct, unassisted, first-pass recall of a due review. Per-answer and
  session terms are removed; award markers persist across reload and import; XP survives mastery loss. **Implemented**
  (`1a785d4`); CI green on `4ee49a6` (`51540503186`, 17/17 jobs). GM-02 was recorded DONE here. **That status is withdrawn (2026-12-24, PR121_COMPLETION_PLAN §0 C-1):** the award defect was reproduced after the claim was made. GM-02 is PARTIAL until the T-05 evidence passes on the final head. The §8 judgment call (recall-only) itself is unchanged.
