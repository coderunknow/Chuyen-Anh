# Phase B engineering progress — 2026-12-09

This note reconciles the Phase B entry point with the checked-out, merged `main` and records what is actually verified. It does not upgrade an unmeasured item to complete.

## Reproducible starting point

- Expected upstream and current starting commit: `51d49eb49fc7227382872abfe8868730f429204e` (verified by `git fetch origin main` and `git rev-parse origin/main` before edits).
- Frozen code baseline: `index.html` from that exact commit; SHA-256 and measured byte size are recorded in `docs/perf/PHASE_B_ARCHITECTURE_BASELINE.json`.
- Latest valid hosted baseline evidence located: GitHub Actions run `48275901597` (Validate exam archive), `48275901572` (Static checks), and `48275901665` (Deploy Flashcard), all on the exact baseline SHA and all success. This is not evidence that every workflow/job passed; it is the newest run set found, not a substitute for a full post-change CI matrix.
- Local source/build integrity before work: `python3 scripts/build_app.py --check` passed; it reported 51 modules, no implicit references/cycles and an exact generated output of 15,441,355 bytes.
- Version is unchanged: `APP_VERSION`/`DEPLOY_HOLD` remain `v1.0.0`.

## B1 — adaptive exam-setup prototype: completed by existing, verifiable artifact

B1/D is represented by three runnable prototypes already present in the merged baseline: `evidence/prototypes/proto-a-stacked.html`, `proto-b-two-column.html`, and `proto-c-wizard.html`; the scenario and measurement harness is `evidence/benchmarks/prototype_tasks.mjs`. The recorded result is `evidence/benchmarks/results/prototype_tasks.json` (generated 2026-12-03, Chromium 158, axe-core 4.14.0). It tests two exam-setup tasks at 390×844 and 1280×800. All three prototypes had zero recorded axe WCAG 2.2 AA violations and keyboard-only task completion. Recorded interaction/key counts distinguish the alternatives (e.g. A: 3 interactions / 7–8 key presses; B: 3 / 10–11; C is recorded in the JSON).

**Limit:** this is structural automation, n=1 per prototype/task/viewport, not a usability study and not manual screen-reader evidence. It is a prototype comparison, not permission to replace the production setup UI. The exam-setup subtask is evidenced; **B1 as a whole remains PARTIAL**. Required prototype/measurement flows still outstanding are dashboard/navigation, vocabulary and phrase learning, exam execution and review, and mobile navigation. Selection/owner approval and real-user claims are not inferred.

## B6 — architecture/performance comparison: evidence and remaining work

Measured on the unmodified baseline artifact (`index.html`) with Node v22.22.3 / Python 3.11.2 in this sandbox:

| Candidate / component | Raw bytes | Interpretation |
|---|---:|---|
| Current standalone HTML artifact | 15,441,355 | One deployable, offline file |
| Modular JS source across 51 modules | 828,716 | Source bytes; imports/exports are present and the production builder concatenates them |
| Built inline app module | 812,666 | Runtime script in the standalone file |
| Stylesheet source | 113,856 | Inlined by the production build |
| Embedded vocabulary | 2,920,195 | First-party payload |
| Embedded phrase data | 617,762 | First-party payload |
| Exam catalogue | 126,553 | Metadata-only list payload |
| Full exam data | 10,849,195 | Transcript/detail payload still embedded in the standalone file |

The existing controlled standalone page A/B is `docs/perf/PERF_AB_PAGE_BOOT_PHASE_A.json`: 31 alternating cold child-process samples per side, with parse and boot separated, baseline from the immediately preceding valid CI commit `11448675881e3574f0ef0c0185e05e0114ecccd0`. The tested change was not an architecture candidate; its page-boot median shifted +1.17%, 95% intervals overlapped, therefore no measurable gain is established. This is preserved as context, not misrepresented as an architecture win.

**Architecture decision is not made.** Raw source bytes cannot establish startup, browser memory, offline behavior or maintenance cost. Three-candidate equivalent-browser-workload A/B (standalone HTML; modular source built back into standalone HTML; modular assets plus PWA cache/update/recovery) was not run here, so B6 remains PARTIAL. The remaining B6 evaluation must also measure data-delivery/lazy-loading alternatives and assess TypeScript on suitable modules (including migration effort and test changes), as required by the roadmap; the three-way packaging comparison alone does not complete B6. Rust/WASM has not been introduced: there is no profiled hot path or controlled net-benefit evidence. Do not implement UI/PWA or select an architecture on this record alone.

## Required external checks and unresolved defect

- **Firefox job 143987549496 (run 47028583473), user-designated RT-04 / blank-main-pane investigation — BLOCKED, unresolved.** Rechecked the job on 2026-12-09 using `gh run view` and `gh run view … --log-failed`; GitHub returns EOF for the log artifact. Metadata verifies failure during `Run browser shard (firefox part 4)`, not an install timeout, but does not include assertion output. The repository contains a priority-session wait at RT-04 and an existing diagnostic helper, but available job metadata does **not** establish that this is the failing assertion or that the pane was blank. No linkage/root cause/fix is claimed. Required next evidence: retrieve original logs/artifact from an accessible GitHub Actions host (or owner-supplied artifact), establish the actual scenario and exact assertion, reproduce on Firefox, fix the production cause, and retain a regression test. A rerun alone is insufficient.
- **NVDA with Chrome and Firefox — BLOCKED.** No real desktop/AT is exposed to this agent; automated accessibility results do not count as NVDA testing. No session, announcement, pass, or defect is invented. Owner/tester must run and record actual NVDA scenarios against a named build hash on both browsers.
- **Android device validation — BLOCKED.** No physical device/ADB is present; no emulation is presented as device evidence.
- The current environment has no installed `node_modules`; browser/manual checks were not represented as locally run.

## Phase gate

Proceeding with independent Phase B documentation/prototype work is valid, but **Phase A engineering exit is not complete** while Firefox RT-04, real NVDA sessions, and device criteria remain unresolved/blocked. Hosted historical successes and the existing B1 automated prototype report do not override those blockers. No production architecture choice or PWA implementation is authorized by these measurements.
