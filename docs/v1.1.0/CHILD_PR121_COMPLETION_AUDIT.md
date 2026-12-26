# Stacked child PR — completion audit for PR #121 (2026-12-26)

Scope: one stacked child PR from the exact live head of PR #121
(`0410140244b327b0262907375b3dec260eaa1a5f`, revalidated with `git ls-remote` and
`gh pr view 121`) toward parent merge-readiness and v1.1.0 release-readiness.
Strict feature freeze held: **the child PR changes no product code.** Its delta is
reproducible P3 benchmark evidence (`scripts/perf_p3_ab.mjs`,
`docs/perf/P3_AB_2026-12-26.json`) and documentation reconciliation. PR #120 was not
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

## W2 — remediation, result

No open P0–P2 defect was found on this head, so no product-code remediation was
required and none was made. SEC-01, injection surfaces and the `sec01-*` suites pass
in the full Node run; workflow permissions were audited (all default
`contents: read`, escalations justified — ledger §7); persistent-data compatibility
is covered by the migration/import suites in the same run.

## W3 — performance A/B, dispositions

Fresh paired A/B (31 pairs/item, alternating order, parity asserted; two runs
agreed within 0.2 ms): see ledger §7 for the table. In short — **KEEP** 24 (signals
cache), 28 (shared day index), 25 (Insights partial redraw, browser evidence of
record); **REJECT** caching 26 (XP walk 0.79 ms median at 3,485 records: the saving
is below browser detection); **ACCEPTED LIMIT/DEFER** 21 (retained mock pools beat
rebuild-per-composition; first-entry cost is parse-dominated and needs an owner
design decision to reduce). Row 25 was not re-measured in Node (DOM-bound); its
2026-12-25 browser harness is still uncommitted, which remains an evidence gap.

## W4 — verification performed on final child head

Performed locally 2026-12-26 (results in ledger §7): Node suite 1,637 tests
(1,630 pass, 7 env-skipped, 0 fail); Python suite 589 tests OK (venv, both
requirements files); `build_app.py --check`; `check_app_modules.mjs` (72 modules);
`validate_module_graph.py`; `evidence_manifest.py --check` (0 failures);
`readiness_counts.py --check` in CI-parity env (pass).

**Not performed here, stated explicitly:** the Playwright browser suites (`.cjs`,
15 shard jobs × 3 engines) — no Chromium/Playwright in this sandbox; they run in
hosted CI on the child head and gate the verdicts below. Full mutation campaign
beyond the harness-control suites included in the Node run. Device measurements
(Redmi 13C), D2 TWA build/install, D3 signing and user-machine install, D4 packaged
update, clearance records — none exist; see release verdict.

## Verdicts (kept separate)

- **Child PR merge-readiness (child → #121 branch): READY, conditional.** Condition:
  hosted CI green on the child head (all required checks) and explicit owner
  approval to merge. The child changes no product code; its risk is confined to the
  new benchmark script and docs.
- **Parent PR #121 merge-readiness (#121 → `main`): NOT READY yet.** Gate 1 of the
  completion plan §7.1 is unmet: 5 threads remain unresolved on GitHub (dispositioned
  in ledger §7, awaiting owner resolution), and `reviewDecision` is empty (no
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
