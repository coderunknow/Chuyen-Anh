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
| A1.4 | DEF-04 root cause or documented block with owner action | BLOCKED | SA-01 in `docs/phase-a/PHASE_A_STOP_AUDITS.md`. Firefox shard 4 (run 47028583473): the failing assertion cannot be read from the sandbox (blob host blocked); owner must download the log artifact. WebKit shard 3 (run 47049796648): install stall; mitigation in `ci.yml` (cache plus 5-min install bound) verified on current runs (install 25–35 s, all WebKit shards pass); root cause of the stall not proven: PARTIAL within SA-01. |
| A2.1 | Automated WCAG 2.2 AA gate, blocking, 27 states, light/dark, classic/modern, keyboard, reflow, reduced motion, controls | DONE | Hosted run 47834406052 on `8b6c864`: `accessibility (WCAG 2.2 AA gate)` success. Local Chromium 131: 27 states, 484 painted-pixel text runs, 0 failing, min 4.54:1. Automation only: this does NOT claim WCAG conformance (manual S1–S8 and T1–T4 are A2.3/A2.4, BLOCKED). |
| A2.2 | 27 gradient `color-contrast` incompletes resolved with per-element evidence and controls | DONE | Hosted run 47834406052 (accessibility job success) on `8b6c864`. All 27 states decided from painted pixels (worst pixel, alpha blended over a text-hidden screenshot). Minimum 4.54:1 vs 4.5:1. Controls: 7 fixtures including near-transparent `rgba(0,0,0,0.01)`. |
| A2.3 | Manual screen-reader scenarios S1–S8 with named AT, browser, OS, build SHA | BLOCKED | SA-02. No assistive technology or tester in the sandbox. |
| A2.4 | Touch/mobile T1–T4 on real devices | BLOCKED | SA-03. No device in the sandbox. |
| A3.1 | End-to-end interaction latency (rendered update, separate from dispatch), n/median/p95 | NOT STARTED | Existing measurements are dispatch and frame timings only. |
| A3.2 | Long-session memory: reconcile harness retention with `performance.memory` | NOT STARTED | — |
| A3.3 | WebKit cold-cache install | NOT STARTED | Needs WebKit download; the npm route used for Chromium does not cover WebKit. |
| A3.4 | Embedded-data A/B experiment | NOT STARTED | — |
| A3.5 | Perf protocol baseline and startup trace re-measured on the current build | PARTIAL | Re-run 2026-12-07 on the current build (23.87 MB) with Chromium 131 and both artifacts bound. The previous baseline was measured on Chromium 158 and a 28.28 MB build, so the numbers are NOT comparable and are not presented as a change. Budgets within. |
| A4 | `createApp` decomposition, 7 cycles broken, strict validator | PARTIAL | Starting state 861 lines, 39 nested functions, 7 cycles (§28). No extraction in this batch. |
| A5 | Storage: routine saves, import, restore, settings, reset, rollback; atomic mechanism; multi-tab + fault injection | NOT STARTED | §30 covers staged commits only. Check-then-write is not atomic. |
| A11.1 | SEC-01 browser-level stem/option verification (Chromium, Firefox, WebKit where available) | DONE | `tests/browser-sec01-stem-option-hostile.cjs` passes on hosted Chromium, Firefox and WebKit (run 47834406052, 17/17 jobs). Negative control (escapeHtml disabled) fails with "a payload executed" locally on Chromium 131; the CI matrix does not run the control, consistent with the other hostile suites. |
| A11.2 | Bare-letter continuation: corpus-based rule, positive and negative tests | DONE | Corpus scan of all 106 archived papers (6,708 questions) with the shipped parser: 178 standalone letter lines; 3 directly follow an option line and all 3 are option labels; 0 papers have a bare key after the last option. Decision: a bare letter that is option wording is kept; keyed clauses (answer/key/đáp án + letter) are stripped. Tests: `tests/sec01-stem-leakage.test.mjs` "bare-letter decision" (keep `gone b`; strip `gone answer: b`). Node 20/20 in that file. |
| A11.3 | Sink inventory vs `sec01-innerhtml-register.json`; zero unclassified; zero unverified data-derived HTML paths | PARTIAL | Inventory complete: 31 `innerHTML` sites and 1 `outerHTML` site match the register; no other HTML-injecting APIs in `src/app`; exact list/order/classification enforced by `sec01-html-escaping.test.js`. Gap: register site 20 (`src/app/app/phrase-view.js`, phrase search results: phrase, type, meaning, state) is `runtime (query path only)`; no test substitutes a hostile phrase text, so those data fields are not runtime-verified. Site counts (31 sites): 14 runtime, 1 query-path-only runtime, 16 static. Executable next step: add a hostile-phrase-text browser case. |
| G1 | Evidence artifacts bound to correct build or provenance; validator fails on stale/unbound; negative controls | PARTIAL | Manifest: 6 entries, `--check` 0 failures, 0 unbound, controls 9/9. The validator FAILS on a null build binding. Mutation artifact re-run on this tree (29/29) after the test-directory input changed. Remaining: the historical "before" file (owner decision above). |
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
- 2026-12-07 13:4x UTC: DEF-04 investigated from the API (step timelines, annotations, later runs). Logs and artifacts are blob-hosted and not downloadable from the sandbox. STOP AUDIT SA-01 written.
- 2026-12-07 15:xx UTC: owner challenge. Register corrected: A2.1/A2.2 DONE on hosted run 47834406052 (non-standard "DONE (…)" wording removed); A11.3 PARTIAL (phrase site 20 not runtime-verified for phrase text; earlier "16 runtime-verified" count was wrong). STOP AUDITs rewritten to the 11-field format in `PHASE_A_STOP_AUDITS.md`.
- 2026-12-07 14:5x UTC: hosted runs. `6e6cb5c` failed only in `checks` (stale readiness count after the new tests; fixed in `8b6c864`, regenerated with the pinned YAML parser and archive dependencies; Python pin 360 unchanged). `8b6c864`: 17/17 success (run 47834406052).
- 2026-12-07 14:xx UTC: SEC-01 batch. Corpus scan (6,708 questions) and the bare-letter decision (A11.2). New browser suite
  for stem and option text (A11.1), with a negative control. Its first run timed out because the archive validator
  needs 5,000 characters of Markdown, and a prepended block was not parsed as a question. The test now edits the first
  question in place, and the parser was checked directly. Mutation matrix re-run (29/29) because the `tests` input changed.
