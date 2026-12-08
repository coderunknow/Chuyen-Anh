# Accessibility verification plan and handoff (A2)

Status of this document: a plan and a recording template. **It records no manual result.** Every manual
session below is OWNER-BLOCKED: no tester or owner is assigned in the repository records, and this
sandbox has no assistive technology and no touch device. Nothing here is a claim that a session happened.

## 1. What is verified automatically (and by what)

| Layer | Tool and file | What it covers | What it cannot cover |
|---|---|---|---|
| Structure, names, roles, ARIA, keyboard reachability | axe-core 4.14.0 via `tests/a11y-wcag22-gate.cjs` (Chromium 158, CI job `accessibility`) | WCAG 2.2 AA rules axe decides; 27 UI states | announcements, reading order by speech, focus behaviour under AT |
| Colour contrast on painted pixels | `tests/a11y-rendered-contrast.cjs` | every `color-contrast` node axe leaves undecidable (gradients, translucency), scored from the worst painted pixel behind each text run | text over images or video (none in the app); hover and focus states not in the 27 |
| Contrast gate self-check | `tests/a11y-rendered-contrast.cjs` six-fixture control | the measurement fails on known-bad fixtures | — |
| Output evidence | `docs/phase-a/evidence/a11y-wcag22-chromium.json` (registered in `docs/evidence/MANIFEST.json` and **bound to the `index.html` sha256 it was measured on**; `scripts/evidence_manifest.py --check` fails if either the build or the gate script changes) | the measured result of the recorded gate run, on that build | whether a *different* build passes; re-run the gate after any `src/` change |

Automated result on record: gate PASS on the Phase A final build (`index.html` sha256
`cd259fef19f4…` (see the manifest for the full value), 27 states, 44 non-text contrast
measurements, 484 axe-undecidable text runs measured from painted pixels, 0 failing, Chromium 158.0.8127.0).
Nine positive controls must fail on known-bad markup before any state is audited, including two added in
this batch: a transparent outline and a decorative-but-unchanged box-shadow are both rejected as focus
indicators, while a shadow that appears only on focus is accepted. These show what the automation checks,
not that the app is accessible to a user of assistive technology.

## 2. Manual layer 1: screen reader (OWNER-BLOCKED)

Who: a tester who uses a screen reader daily. Required setups (record each one used): NVDA with Firefox or
Chromium on Windows; VoiceOver with Safari on macOS or iOS. The sandbox cannot run either.

Test script (run on the live single-file app, offline, after loading `index.html` locally):

| # | Task | Pass condition (observed, not inferred) |
|---|---|---|
| S1 | Navigate the top bar and the main nav by heading and landmark | Each nav item and the current view are announced with a name and state |
| S2 | Start a Learn session with the keyboard only | Session start, each question prompt, and the answer result are announced once |
| S3 | Answer a multiple-choice question and a spelling question | Option names, the feedback role=alert, and the next-question control are reachable and announced |
| S4 | Open the favourite toggle and the flag toggle on a card | State changes (pressed or not) are announced; the name is not "star" alone |
| S5 | Use the search box and read the results | The live result count (role=status) is announced; highlights do not hide the word |
| S6 | Open an exam paper, navigate pages, open a question | Page changes, the paper title, and the current question are announced |
| S7 | Dismiss the timer warning and the end-of-session summary | Focus moves to the summary; the badge names are read |
| S8 | Reduced motion on and off | The confetti layer is not announced and does not trap focus |

Recording template (one block per session):

```
Session ID:            (tester's own identifier)
Date (UTC):
Tester role/affiliation: (as the tester wishes to state it)
Assistive technology:  (name, version)
Browser and OS:        (name, version)
Build:                 index.html SHA-256 = (run: sha256sum index.html) ; bytes = (run: wc -c < index.html)
Tasks S1–S8:           pass / fail / not run, with the observed announcement text for each fail
Defects found:         (link to issue)
```

A session counts only when its block is filled in by the person who ran it, with the build hash taken from
the file that was tested.

## 3. Manual layer 2: touch targets and mobile (OWNER-BLOCKED)

Who: a tester with a phone (iOS and Android) and a device size note. DP-04 (device details) is unknown, so the
device list must be recorded from the tester's real device, not chosen by this plan.

| # | Check | Pass condition |
|---|---|---|
| T1 | Every interactive control on Learn, Search, Exams, Phrases and Settings | Hit area at least 24×24 CSS px (WCAG 2.5.8) and at least 44×44 where the app claims it |
| T2 | Pinch zoom to 200% and reflow at 320 CSS px width | No horizontal scroll for text content; no clipped controls |
| T3 | Orientation change during a session | The session state survives; no control is lost |
| T4 | Android low-end device: boot and first Learn question | Times recorded with the device model; compared with `docs/perf/PERF_01_AB_REPORT.md` only as a reference, not as a pass |

## 4. Exit criteria for A2 (manual part)

A2 is not complete until, for each of S1–S8 and T1–T4, one recorded session block shows **pass** on a
named assistive technology or device, with the build hash of the tested file. A failed task is an open defect,
not a pass. No result is substituted from automation.

## 5. Handoff

- Automated gate: run `tests/a11y-wcag22-gate.cjs` on `BROWSER_EXECUTABLE` or Playwright's Chromium with
  `NODE_PATH` pointing at the harness; the CI job `accessibility` runs it on every push to the PR.
- Contrast gate: `tests/a11y-rendered-contrast.cjs` is loaded by the WCAG gate; do not replace it with a
  full-page capture (that gave false failures at fixed and sticky layers, see `f4eed7f`).
- Known automated gaps: no hover or focus-state contrast; no announcement testing; decision for gradient
  backgrounds is by measurement, not by a gradient-stop evaluator.
- To resume manual work: assign a named tester in the repository's owner records, then run section 2 and
  section 3 and attach the recording blocks to `docs/phase-a/evidence/`.
