# B2 exam-execution prototype decision (DP-17, flow 3 of 11)

**Status:** direction selected from measurement; production unchanged by this record.
**Date:** 2026-12-21 (UTC).
**Measurement file:** `docs/v1.1.0/evidence/benchmarks/results/exam_exec_tasks.json`.
**Harness:** `docs/v1.1.0/evidence/benchmarks/exam_exec_tasks.mjs`.
**Prototypes:** `proto-g-exam-inline.html`, `proto-h-exam-rail.html`, `proto-i-exam-focus.html`.

---

## 1. The flow, and what varies

Exam setup (flow 1) and the study session (flow 2) are decided elsewhere. This is the screen a
learner actually sits in for forty minutes: an attempt already started, question on screen,
timer running.

Three layouts of the same attempt with the same controls, ids and copy:

| Id | Layout | What it changes |
|---|---|---|
| G | `proto-g-exam-inline` | Timer and section in the header; question, options, then the 25-question navigator inline, then Previous / Next |
| H | `proto-h-exam-rail` | Question and options on the left; a right rail carries the timer, answered count, section and the navigator; the rail stacks under the question below 800 px |
| I | `proto-i-exam-focus` | One 760 px column, timer and a *Navigator* disclosure in the bar; the 25 numbers live inside a drawer that is closed by default |

## 2. Tasks (identical for every prototype)

| Id | Task | Goal |
|---|---|---|
| X1 | Start the mock and answer question 1 correctly | `body.dataset.answered === 'correct'` |
| X2 | Start the mock, then jump to question 5 from the navigator | `body.dataset.navigated === '5'` |

Two viewports: `mobile-390x844`, `desktop-1280x800`.

## 3. Accessibility benchmark (axe-core 4.14, `wcag2a` `wcag2aa` `wcag22aa`), setup and attempt

| Prototype | Setup | Attempt |
|---|---|---|
| G inline | 0 | **0** |
| H rail | 0 | **1 — `definition-list`, serious** |
| I focus | 0 | **0** |

**The rail prototype has a real, reportable defect.** Its timer is `<dd role="timer">` inside a
`<dl>`; overriding the role of a `dd` means the list no longer contains definition groups, and
axe's `definition-list` rule fails it (node: `<dl><dt>Time left</dt><dd id="timer" role="timer"
…>`). The fix would be to move the timer out of the list. This is in a planning prototype, not
in the shipped app — production puts the session timer in a `<span class="timer-chip"
role="timer">` (`learn-view.js`) and its dashboard metrics in `<div class="metric-card">`, so
the defect has **not** shipped. It is recorded because it is exactly what the benchmark exists
to catch: a layout that looked fine and failed the automated layer the moment it was measured.

## 4. Task benchmark (n = 1 per prototype/viewport/task)

| Prototype | Viewport | X1 inter. | X1 keys | X2 inter. | X2 keys | scroll for X2 |
|---|---|---|---|---|---|---|
| G inline | mobile | 2 | 3 | 2 | **11** | **0 px** |
| G inline | desktop | 2 | 3 | 2 | 11 | 0 px |
| H rail | mobile | 2 | 3 | 2 | 13 | **95 px** |
| H rail | desktop | 2 | 3 | 2 | 13 | 0 px |
| I focus | mobile | 2 | 3 | **3** | **22** | 0 px |
| I focus | desktop | 2 | 3 | 3 | 22 | 0 px |

Layout measurements with the attempt open, before any answer:

| Prototype | Viewport | page height | first answer's top |
|---|---|---|---|
| G inline | mobile | 882 | 237 |
| H rail | mobile | **1180** | 237 |
| I focus | mobile | 844 | **345** |
| (all three) | desktop | 800 | 153 (G, H) / 221 (I) |

Unlike the study-session benchmark, **these metrics do separate the layouts**:

* **H** needs the navigator to be scrolled **95 px** into view on a 390 px screen because the
  rail stacks under the question, and it is 298 px (34 %) taller than G on the way.
* **I** hides the navigator behind a disclosure, so X2 costs an extra pointer interaction and
  **22 key presses against G's 11** — more than double — and it pushes the first answer down to
  345 px, 108 px lower than G and H.
* **G** needs no scroll at either viewport, reaches the navigator in 11 key presses, and puts
  the answers at 237 px.

## 5. Selection: **G — inline navigator**

Chosen on the numbers above: zero axe violations in both states, no scrolling at either
viewport for either task, the fewest key presses to reach the navigator (11 vs 13 vs 22), and
the answers as high as any layout that is not the failing one. H is disqualified on an
accessibility failure as well as on scroll; I trades a permanent, always-available control for
a disclosure that doubles the keyboard cost of the most common navigation action in an exam.

**Where the shipped screen already sits.** `src/app/exam/exam-view.js` renders
`exam-question-nav` — a row of numbered buttons with `aria-current="step"` on the current
question and an `is-answered` class — inline in the attempt, with the timer in the setup/attempt
header. That is direction **G**. The benchmark therefore *confirms* the shape that ships rather
than asking for a rewrite, exactly as flow 2 confirmed direction D. What the comparison still
buys is the negative half: it says the rail and drawer alternatives were measured and lost, on
scroll and on key presses, so "keep the inline navigator" is a decision with numbers behind it
rather than the absence of one.

**What this does not mean.** It does not authorise entering B2 for any other screen: exam
*review*, navigation, dashboard, vocabulary and phrase learning, listening, statistics,
progress and settings still have no prototypes and no benchmarks, and DP-17 forbids entering
B2 for them until they do. It also does not change `src/app/exam/exam-view.js` — this record
selects a direction, the implementation is separate work with its own gates.

## 6. Limits, recorded

Structural measurements, n = 1, not a user study and not a timing benchmark. Desktop headless
Chromium 133 only; no low-end device (DP-04 API level and RAM still owner input needed). Manual
keyboard verification and screen-reader verification are **not** covered and stay unperformed
(DP-39, DP-24). The prototypes carry no timer logic, no scoring and no stored state, so they
say nothing about those behaviours.
