# B2 study-session prototype decision (DP-17, flow 2 of 9)

**Status:** direction selected from measurement; production unchanged by this record.
**Date:** 2026-12-21 (UTC).
**Measurement file:** `docs/v1.1.0/evidence/benchmarks/results/learn_tasks.json`
(`generatedAt` inside it; the harness rewrites it on every run).
**Harness:** `docs/v1.1.0/evidence/benchmarks/learn_tasks.mjs`.
**Prototypes:** `docs/v1.1.0/evidence/prototypes/proto-d-learn-single.html`,
`proto-e-learn-split.html`, `proto-f-learn-dock.html`.

---

## 1. What DP-17 requires, and what this record is

DP-17 (owner, reconfirmed 2026-12-20): *exam setup is built as prototype A; every **other**
major flow must first get 2–3 prototypes plus comparative task and accessibility benchmarks;
only once those benchmarks exist does the agent select a direction autonomously on that
evidence. No other screen may enter B2 on a single unbenchmarked prototype.*

This is the second flow. Exam setup (flow 1) was decided under DP-17 and measured in
`results/prototype_tasks.json`. The study session is the flow the learner spends almost all
of their time in, so it goes next.

Three layouts of the **same** flow, with the **same** controls, the same ids and the same
copy, so that layout is the only variable:

| Id | Layout | What it changes |
|---|---|---|
| D | `proto-d-learn-single.html` | One column: session card, then the word's evidence as a card beneath it |
| E | `proto-e-learn-split.html` | Card + right rail carrying session counters and the word's evidence; the rail stacks under the card below 800 px |
| F | `proto-f-learn-dock.html` | Question in a stage at the top, answer choices in a sticky dock at the bottom |

## 2. Tasks (identical for every prototype)

| Id | Task | Goal read from the page |
|---|---|---|
| S1 | Start the priority session and answer the first question correctly | `body.dataset.answered === 'correct'` |
| S2 | Start the priority session, answer correctly, then continue to the next card | `body.dataset.continued === 'true'` |

Two viewports: `mobile-390x844` and `desktop-1280x800`.

## 3. Accessibility benchmark (axe-core 4.14, tags `wcag2a`, `wcag2aa`, `wcag22aa`)

Scanned **twice per prototype** — the session picker and the session itself, because the
interesting screen is the one with a question in it.

| Prototype | Picker violations | Session violations |
|---|---|---|
| D single column | **0** | **0** |
| E card + rail | **0** | **0** |
| F answer dock | **0** | **0** |

Six scans, zero violations. This is an automated result on static markup only; it is not a
WCAG conformance claim, and it says nothing about screen readers (B4, unperformed — DP-24)
or about the manual keyboard layer (DP-39).

## 4. Task benchmark (n = 1 per prototype/viewport/task; structural, not a user study)

| Prototype | Viewport | S1 inter. | S1 keys | S2 inter. | S2 keys | scroll for the task | keyboard completes |
|---|---|---|---|---|---|---|---|
| D | mobile | 2 | 4 | 3 | 5 | 0 px | yes / yes |
| D | desktop | 2 | 4 | 3 | 5 | 0 px | yes / yes |
| E | mobile | 2 | 4 | 3 | 5 | 0 px | yes / yes |
| E | desktop | 2 | 4 | 3 | 5 | 0 px | yes / yes |
| F | mobile | 2 | 4 | 3 | 5 | 0 px | yes / yes |
| F | desktop | 2 | 4 | 3 | 5 | 0 px | yes / yes |

**The task metrics do not separate the three layouts.** Every prototype completes both tasks
with the same number of pointer interactions, the same number of key presses, no scrolling
inside the task, and a keyboard-only pass that reaches every control. Recording that plainly
matters more than the selection it precedes: a benchmark that happened to differ would have
been the easier result to write up.

## 5. What did separate them

Measured with the session open, before any answer, at the top of the page:

| Prototype | Viewport | page height | first answer's top (px) | evidence needs scrolling |
|---|---|---|---|---|
| D single column | mobile | **844** | **270** | no (0 px) |
| D single column | desktop | 800 | 211 | no (0 px) |
| E card + rail | mobile | **1126** | 270 | no (0 px) |
| E card + rail | desktop | 800 | 211 | no (0 px) |
| F answer dock | mobile | 913 | **367** | no (0 px) |
| F answer dock | desktop | 800 | **338** | no (0 px) |

Two dimensions differ, and only on the narrow viewport does either matter:

* **Page height on mobile.** E is 1126 px against D's 844 px — 282 px (33 %) taller, because
  the rail's counters and evidence stack underneath the question instead of beside it. On a
  390 × 844 screen that is a third of a viewport of content the learner did not ask for while
  answering.
* **Where the answers start.** F puts the first choice 367 px down on mobile (338 on desktop)
  against 270 / 211 for D and E, because the stage above the dock reserves room for the
  question. The choices are still on screen — `scrollNeededPx` is 0 — but the eye and the
  thumb travel 97 px further for the most frequent action in the app.

`evidenceScrollPx` came back **0 for all six runs**: the word's evidence is reachable without
scrolling in every layout, so this metric did not discriminate either. It is kept in the
harness because a layout that *had* pushed the evidence below the fold would have failed it,
and answer 73 requires evidence to be readable.

## 6. Selection: **D — single column**

Chosen on the evidence above, and on nothing else:

1. It is the shortest page on the narrow viewport (844 px, exactly one screen) where the
   other two need 913 and 1126 px.
2. It and E place the answers highest (270 px); F costs an extra 97 px of travel for the
   action performed most often.
3. It ties on every task and accessibility metric — nothing in the benchmark argues against it.
4. The rail in E carries information that is not needed *while answering* (lifetime counters,
   session totals). Nothing is lost by not having it mid-question: the same figures are on the
   dashboard, and answer 73 asks for evidence to be shown, not for it to be permanently on
   screen.
5. The dock in F solves a problem the measurements do not show: no task needed scrolling
   without it.

**What this selection does not mean.** It does not mean the shipped learn view is replaced
 wholesale — the shipped screen already sits close to D, so the B2 work for this flow is
 refining D against what ships (evidence placement, the session rail's removal or demotion,
 the answer offset) rather than a greenfield rewrite. It does not authorise entering B2 on
 any *other* screen: navigation, dashboard, exam execution, exam review, vocabulary, phrase,
 listening, statistics, progress and settings still have no prototypes and no benchmarks, and
 DP-17 forbids entering B2 for them until they do.

## 7. Limits, recorded

* n = 1 per prototype/viewport/task. Structural measurements, not a user study and not a
  timing benchmark — the same caveat `prototype_tasks.mjs` carries.
* Desktop headless Chromium only (Chromium 133, `@sparticuz/chromium`), because that is what
  runs in this sandbox. No low-end device (DP-04: Redmi 13C named, API level and RAM still
  owner input needed).
* Manual keyboard verification and screen-reader verification are **not** covered; both stay
  unperformed (DP-39, DP-24) and nothing here changes that.
* The prototypes are static HTML with no scheduler, no timer and no stored data, so they say
  nothing about those behaviours.
