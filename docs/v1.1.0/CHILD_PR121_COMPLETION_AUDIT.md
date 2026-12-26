# Stacked child PR — completion audit for PR #121 (2026-12-26)

Scope: one stacked child PR from the exact live head of PR #121
(`0410140244b327b0262907375b3dec260eaa1a5f`, revalidated with `git ls-remote` and
`gh pr view 121`) toward parent merge-readiness and v1.1.0 release-readiness.
Strict feature freeze held: **the child PR changes no product code.** Its delta is
reproducible P3 benchmark evidence (`scripts/perf_p3_ab.mjs` with regression tests
in `tests/perf-p3-ab.test.mjs`, artifact `docs/perf/P3_AB_2026-12-26.json`) and
documentation reconciliation. PR #120 was not
touched; PR #121 stays open and is not merged anywhere by this work; no tag, GitHub
Release, deployment or cloud write was made.

## W1 — inherited audit, result

- Live #121: 74 review threads, 69 resolved, **5 unresolved** — exactly the five P3
  performance threads (ledger rows 21, 24, 25, 26, 28). All T-01–T-08 and SEC-01
  threads are resolved on GitHub and, more importantly, re-verified green on this
  head by the full offline suites (below). The ledger sentence claiming the five
  deferral threads "are resolved" (2026-12-25) is corrected in ledger §7: they are
  dispositioned, not resolved.
- Inherited diff context: PR #121 is 100 commits, 326 files, +85,229/−11,636
  (`gh pr view 121`). The local clone is shallow, so the full `main...HEAD` diff was
  audited through the ledgers/matrix and live thread state rather than a local
  three-dot diff; every status relied on below was re-run, not copied.
- Owner decisions (DP-34 pronunciation opt-in/default-off/local-only, DP-04 Redmi 13C
  4 GB waivers, DP-39 A2.3/A2.4 deferral, OWNER-1…6) were reassessed and are
  **unchanged**. No decision was modified by this PR.

## W2 — remediation, result (scope: inherited product/runtime findings only)

No open P0–P2 **inherited product/runtime** finding was reproduced in T-01–T-08 or
SEC-01, so no product-code remediation was required and none was made. This
conclusion covers the inherited product/runtime code only. The benchmark harness
added by this child PR itself had open P2 findings during review (ledger §8;
follow-up round in §9), tracked there — this paragraph neither covers them nor
declares the child diff free of them. SEC-01, injection surfaces and the `sec01-*` suites pass
in the full Node run; workflow permissions were audited (all default
`contents: read`, escalations justified — ledger §7); persistent-data compatibility
is covered by the migration/import suites in the same run.

## W3 — performance A/B, dispositions

Fresh paired A/B (`scripts/perf_p3_ab.mjs`, artifact
`docs/perf/P3_AB_2026-12-26.json` schema v3: 2 runs × 31 pairs/item, each run in a
**fresh child process** — pids recorded per run in the artifact, so no JIT/heap
state carries between runs — alternating order, parity verified on every pair,
effects from paired deltas with raw samples retained and independently
recalculated — 0 mismatches; the report is registered in
`docs/evidence/MANIFEST.json`, bound to its generator, declared inputs and the
shipped build). Cross-run repeatability is recorded in the artifact
itself: max median movement 0.42 ms across all arms/items; paired-median spreads
≤0.23 ms. (The §8 artifact's 1.85 ms figure came from same-process batches and is
superseded.) Phase timings are descriptive-only (no confidence intervals at small
n), and no heap/retained-memory figure is published by this harness. See ledger
§8/§9/§10 for the thread-by-thread record. In short — **KEEP** 24 (signals cache:
fresh walk paired −1.94 ms (−2.17 run 2) → hit ≈0, 31/31, with
generation/expiry/dismissal invalidation verified through the shipped cache),
28 (shared day index: −3.16 ms per read-pair warm (−3.14 run 2); index-build
median 1.94 ms (1.99 run 2) over 31 samples; end-to-end including the build is
faster from **1 read per generation**, break-even 1);
**REJECT** caching 26 (XP walk 0.77 ms median at 3,485 records is the upper bound
of any saving — this Node measurement does not justify cache/invalidation
complexity, and browser/device benefit remains unverified under DP-04);
**ACCEPTED LIMIT/DEFER** 21 (on the real 106-paper archive, phase boundaries
explicit: payload load ≈0.27 s (0.29 s run 2), question/key parsing ≈1.47 s
(1.61 s), combined ≈1.76 s (1.85 s), pool build ≈0.6 ms, retained compose vs
rebuild-per-composition paired penalty +0.78 ms in run 1 (+0.71 ms run 2; B
faster 7/31 in both runs), full reparse lifecycle ≈2.00 s (1.93 s run 2) —
first-entry cost is parse-dominated, unchanged, and needs an owner
design decision to reduce; no phase here is a browser cold-entry estimate).
Row 25: the 2026-12-25 browser timings are
**downgraded to historical/manual evidence** (harness not committed, not
reproducible from this repository); the KEEP rests on the reproduced focus-loss
fix pinned by `tests/insights-view.test.mjs`, and no row-25 performance claim is
made.

## W4 — verification performed on final child head

Counts below are tied to the exact tree measured; the generated block in
`audit/v100/FINAL_READINESS_CHECKLIST.md` (regenerated by
`scripts/readiness_counts.py --write`) is the single authoritative count source —
prose figures must match it and are never a substitute for it. Local direct runs
(sandbox, optional deps absent) and readiness-environment runs (CI-parity:
venv requirements + `yaml` on `NODE_PATH`) legitimately differ in skip counts;
hosted browser/accessibility results are separate CI jobs and are **not** part of
the offline Node counts.

| Snapshot (exact tree) | Node declared / pass / skipped / fail | Context |
|---|---|---|
| `0410140…` (PR base = #121 head, before child commits; no `perf-p3-ab` suite existed) | 1,637 / 1,630 / 7 / 0 | Direct local run, 2026-12-26 (ledger §7) |
| `9ff9ac1…` (child head after `51cfa0e` added the 8-test harness suite) | Readiness-env 1,645 / 1,640 / 5 / 0; direct local 1,645 / 1,638 / 7 / 0 | Hosted CI run `51908570502` on this SHA: 17/17 jobs (incl. browser shards + accessibility, hosted-only) |
| `4ec489d…` (child head after the second remediation round; 10 harness tests) | Readiness-env 1,647 / 1,642 / 5 / 0; direct local 1,647 / 1,640 / 7 / 0 | Hosted CI run `51928263134` on this SHA: 17/17 jobs (incl. browser shards + accessibility, hosted-only) |
| This round's final tree (11 harness tests; P3 report registered in the evidence manifest) | Readiness-env 1,648 / 1,643 / 5 / 0; direct local 1,648 / 1,641 / 7 / 0 | Python `unittest discover`: 589 tests OK (the readiness counter's Python row collects 594 declared/pass — a different collection, not a discrepancy to reconcile by hand). Hosted CI on the exact final head: run recorded in the PR #122 description |

Also performed on the final tree: `build_app.py --check`;
`check_app_modules.mjs` (72 modules); `validate_module_graph.py`;
`evidence_manifest.py --write` + `--check` (0 failures; mutation artifact rebound
after the `tests/` change — generator re-run locally: 41/41 mutants killed);
`readiness_counts.py --write` + `--check` in CI-parity env (pass); independent
Python recalculation of the benchmark artifact from its raw samples (0 mismatches).

**Not performed locally, stated explicitly:** the Playwright browser suites
(`.cjs`, 15 shard jobs × 3 engines) and the accessibility gate — no
Chromium/Playwright in this sandbox; they run only in hosted CI (green on
`9ff9ac1` in run `51908570502`; final-head run recorded in the PR description)
and gate the verdicts below. Device measurements (Redmi 13C), D2 TWA
build/install, D3 signing and user-machine install, D4 packaged update, clearance
records — none exist; see release verdict. Ledger: §7 (base audit), §8 (first
remediation round), §9 (this round).

## Verdicts (kept separate)

- **Child PR merge-readiness (child → #121 branch): READY, conditional.** Condition:
  hosted CI green on the child head (all required checks) and explicit owner
  approval to merge. The child changes no product code; its risk is confined to the
  new benchmark script and docs.
- **Parent PR #121 merge-readiness (#121 → `main`): NOT READY yet.** Gate 1 of the
  completion plan §7.1 is unmet: 5 threads remain unresolved on GitHub (dispositioned
  in ledger §7/§8, awaiting owner resolution), and `reviewDecision` is empty (no
  approving review). Once the owner resolves those threads with the dispositions
  above and hosted CI is green on the merged head, the parent gate can be re-evaluated.
  This child PR does not merge #121.
- **v1.1.0 release-readiness: NOT READY** (unchanged from
  `RELEASE_READINESS_CONCLUSION.md`). Blockers: device acceptance/perf on the Redmi
  13C waived (DP-04), not passed — no device evidence exists; D2 TWA build not
  produced; D3 unsigned package awaiting owner acceptance (signing DP-02 open); D4
  packaged update path partial; no clearance record for any distributed artifact;
  manual accessibility layers deferred to v1.1.x (must be named in release notes);
  C2/C3 content deferred to v1.1.1. Waivers/deferrals are recorded as such and are
  never converted to PASS here.

## Remaining blockers and owner actions

1. Approve (and, after hosted CI, merge) this child PR into the #121 branch.
2. Resolve the 5 P3 threads on #121 using the ledger §7 dispositions, or request changes.
3. Record an approving review on #121 if the parent is to become merge-ready.
4. Release track (separate decisions): accept/sign the D3 artifact (DP-02), produce
   the D2 build or formally descope it, complete D4, file clearance records, and
   only then authorise any tag/Release/deployment.

## Rollback

Child delta is additive (one script, one JSON evidence file, documentation). Roll
back with `git revert` of the child commits, or close the child PR unmerged — no
product behaviour, stored data or deployed bytes change either way. Parent #121 and
historical records are untouched by the revert path.
