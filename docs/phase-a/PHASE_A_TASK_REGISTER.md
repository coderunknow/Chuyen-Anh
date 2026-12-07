# Phase A task register (PR #103, mandate of 2026-12-07)

Statuses: `DONE` (acceptance criterion directly verified), `PARTIAL` (measurable work done, remaining work named),
`BLOCKED` (an external dependency prevents completion; a STOP AUDIT is required), `NOT STARTED`,
`ACCEPTED-BLOCKED` (only where the original specification explicitly permits it). Nothing is upgraded without new evidence.

Starting reference (re-fetched 2026-12-07 12:41 UTC): PR head `d0cf9e9`, code head `307b3a0`, hosted runs
`47796754627` and `47795611804` (17/17 each). Review threads: 7, all resolved and outdated.

## Owner decisions

- **Telemetry scheduled purge (A5 retention): RESOLVED.** The owner chose to keep the corrected telemetry privacy
  text and not to add a scheduled purge. No `pg_cron`, Vercel Cron or other external scheduler. The retention wording
  describes the real behaviour (purge on the first accepted report in each hour; a manual call also works).
  This is not an open implementation blocker.
- **Historical mutation artifact `mutation-critical-paths-before.json` (16/29): OPEN, owner decision needed.** It is
  not reproducible from any committed tree (see `docs/phase-a/historical/README.md`), so it is outside the manifest.
  Owner: accept it as historical context, or delete it.

## Register

| ID | Requirement (short) | Status | Evidence / remaining work |
|---|---|---|---|
| A1.1 | Mutation matrix curated 29/29, no whole-program claim; inconclusive never counted killed; runner changes trigger CI | PARTIAL | 29/29 on the current tree (`mutation-critical-paths-after.json`, bound). Path filter now covers the runner and the evidence generators (`ci.yml`). Remaining: review each mutant's meaning (not done); one observed attribution difference (M42, see log, 2026-12-07 13:0x) is not yet explained as flake. Inconclusive handling is in code (`runKillers` load-failure rule) and has no dedicated control yet. |
| A1.2 | Readiness counts match suites under hosted CI | PARTIAL | Local `readiness_counts --check` rc 0 under CI conditions. Hosted equality shown only by the `checks` job result on the final head. |
| A1.3 | Local vs hosted parity (Python/Node deps, `CI=true`, `NODE_PATH`, discovery) | PARTIAL | Node CI group run locally under `CI=true` + pinned `yaml`: 711/23 pass. Python deps in this sandbox not reinstalled (venv gone). |
| A1.4 | DEF-04 root cause or documented block with owner action | BLOCKED | See STOP AUDIT, `docs/phase-a/PHASE_A_STOP_AUDITS.md` (to be completed in the next batch). |
| A2.1 | Automated WCAG 2.2 AA gate, blocking, 27 states, light/dark, classic/modern, keyboard, reflow, reduced motion, controls | PARTIAL | Local run on Chromium 131 (CI uses Playwright's bundled Chromium; not the same build): PASS, 27 states, 484 painted-pixel text runs, 0 failing. Artifact `docs/phase-a/evidence/a11y-wcag22-chromium.json` regenerated with per-element rows and browser version. Becomes DONE when the hosted `accessibility` job passes on the final head. |
| A2.2 | 27 gradient `color-contrast` incompletes resolved with per-element evidence and controls | DONE (local; hosted pending as A2.1) | axe reports 27 incomplete `color-contrast` results in total; all 27 states are decided from painted pixels (worst pixel blended with alpha over a screenshot with text hidden). Minimum ratio 4.54:1 vs 4.5:1. Controls: 7 known-good/known-bad fixtures including near-transparent `rgba(0,0,0,0.01)` (review finding; fails as required). |
| A2.3 | Manual screen-reader scenarios S1–S8 with named AT, browser, OS, build SHA | BLOCKED | No assistive technology in the sandbox. STOP AUDIT required. |
| A2.4 | Touch/mobile T1–T4 on real devices | BLOCKED | No device in the sandbox. STOP AUDIT required. |
| A3.1 | End-to-end interaction latency (rendered update, separate from dispatch), n/median/p95 | NOT STARTED | Existing measurements are dispatch and frame timings only. |
| A3.2 | Long-session memory: reconcile harness retention with `performance.memory` | NOT STARTED | — |
| A3.3 | WebKit cold-cache install | NOT STARTED | Needs WebKit download; the npm route used for Chromium does not cover WebKit. |
| A3.4 | Embedded-data A/B experiment | NOT STARTED | — |
| A3.5 | Perf protocol baseline and startup trace re-measured on the current build | PARTIAL | Re-run 2026-12-07 on the current build (23.87 MB) with Chromium 131 and both artifacts bound. The previous baseline was measured on Chromium 158 and a 28.28 MB build, so the numbers are NOT comparable and are not presented as a change. Budgets within. |
| A4 | `createApp` decomposition, 7 cycles broken, strict validator | PARTIAL | Starting state 861 lines, 39 nested functions, 7 cycles (§28). No extraction in this batch. |
| A5 | Storage: routine saves, import, restore, settings, reset, rollback; atomic mechanism; multi-tab + fault injection | NOT STARTED | §30 covers staged commits only. Check-then-write is not atomic. |
| A11.1 | SEC-01 browser-level stem/option verification (Chromium, Firefox, WebKit where available) | NOT STARTED | Chromium 131 available. Existing `tests/browser-sec01-*-hostile.cjs` suites do not cover the answer-key stem path. |
| A11.2 | Bare-letter continuation: corpus-based rule, positive and negative tests | NOT STARTED | — |
| A11.3 | Sink inventory vs `sec01-innerhtml-register.json`; zero unclassified | NOT STARTED | — |
| G1 | Evidence artifacts bound to correct build or provenance; validator fails on stale/unbound; negative controls | PARTIAL | Manifest: 6 entries, `--check` 0 failures, 0 unbound, controls 9/9. Validator now FAILS on a null build binding (was: reported). Remaining: the historical "before" file (owner decision above). |
| G2 | Build pipeline: determinism, stale-output beyond index.html | NOT STARTED | — |
| G3 | Documentation consistency with the tested head | NOT STARTED | Stale claims found in: `scripts/mutation_critical_paths.mjs` header (fixed in this batch), PRIVACY.md (already corrected), report §31.6 table (fixed). |
| R | Review findings (7 threads, 2 review bodies) reconciled with current code | PARTIAL | §log. 6 findings are already fixed in the current code (cited); 1 is fixed by a new control. Fresh independent review of the final diff: NOT DONE. |

## Append-only log

- 2026-12-07 12:41 UTC: register created. Chromium 131 obtained from the npm package `@sparticuz/chromium` (registry allowed),
  extracted to `/tmp/chromium` and `/tmp/al2023/lib`. CI-pinned `playwright-core@1.55.1` and `axe-core@4.14.0` installed
  `--no-save` in `/tmp/work/ci-deps`.
- 2026-12-07: review findings checked against code:
  - `tests/a11y-wcag22-gate.cjs` launch outside cleanup: obsolete. Launch is inside `try`, `server.close()` in `finally`.
  - Translucent contrast accepted: obsolete. The blend uses the text alpha. New control added for `rgba(0,0,0,0.01)`.
  - Navigation resets `data-ui`/`data-theme`: obsolete. The label is re-applied before each audit (7 call sites).
  - Invisible outline or unchanged shadow accepted as focus: obsolete. Zero-alpha outlines are rejected; shadow must change.
  - `scripts/perf_protocol.mjs` settle time excludes quiet period: obsolete. The elapsed time is measured to the check that passes after 50 ms of quiet.
  - `scripts/perf_protocol.mjs` heap budget passes with no samples: obsolete. Unavailable is reported, never `within`.
  - `PRIVACY.md` hourly-bucket wording: obsolete. The text now says the first accepted report in each hour.
- 2026-12-07 13:0x UTC: mutation matrix run on the current tree (29/29). M42 was killed by both named suites in the matrix,
  as in the committed artifact. An earlier run on this date attributed M42 to one suite only. I could not reproduce that
  difference (direct run of the mutated tree, and `--only M42`, both show both killers). Recorded as unexplained.
- 2026-12-07 13:0x UTC: evidence batch. Artifacts re-generated against the current `index.html` (sha `3fe1646f…`):
  a11y gate, perf baseline, perf trace, mutation matrix. Soak was bound earlier and is unchanged. Manifest re-written.
  `ci.yml` path filter extended to the perf and evidence generators. Scanner: `scan_workflow_injection.mjs` with the
  pinned `yaml@2.9.1` gives 0 findings.
