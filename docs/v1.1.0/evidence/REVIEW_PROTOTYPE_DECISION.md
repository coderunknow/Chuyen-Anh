# B2 exam-review prototype decision (DP-17, flow 4 of 11)

**Status:** direction selected from measurement; production unchanged by this record.
**Date:** 2026-12-21 (UTC).
**Measurement file:** `docs/v1.1.0/evidence/benchmarks/results/review_tasks.json`.
**Harness:** `docs/v1.1.0/evidence/benchmarks/review_tasks.mjs`.
**Prototypes:** `proto-j-review-list.html`, `proto-k-review-split.html`, `proto-l-review-paged.html`.

---

## 1. The flow, and what varies

The third exam screen. Setup picks the paper (flow 1), the attempt runs it (flow 3), and this is
what the learner reads afterwards: score, verdict per question, and the reference answer with
where it came from. Three layouts of the same review with the same content:

| Id | Layout | What it changes |
|---|---|---|
| J | `proto-j-review-list` | Score summary, then every question as an inline `<details>` row; the explanation opens inside the row, so the page grows as the reader opens rows |
| K | `proto-k-review-split` | Score and a bounded, scrollable list of all questions on the left; the selected question's answer, reference answer and source in a detail pane on the right (stacked below 800 px) |
| L | `proto-l-review-paged` | Score summary, then **one question at a time** with Previous / Next, and a 5-dot verdict strip |

## 2. Tasks (identical for every prototype)

| Id | Task | Goal |
|---|---|---|
| R1 | Open the completed attempt in review | `body.dataset.opened === 'true'` |
| R2 | Reach the explanation for question 3 | `body.dataset.explained === '3'` |
| R3 | Reach the explanation for the **last** question (Q5) | `body.dataset.explained === '5'` |

R3 is R2 five questions later, and it exists for one reason: a per-question cost only shows up
when the index moves. Two viewports: `mobile-390x844`, `desktop-1280x800`.

## 3. Accessibility benchmark (axe-core 4.14, `wcag2a` `wcag2aa` `wcag22aa`), review and detail

| Prototype | Review closed | Review open |
|---|---|---|
| J list | 0 | **0** |
| K split | 0 | **0** |
| L paged | 0 | **0** |

All six scans clean. Unlike flow 3, **no prototype failed axe** — the accessibility layer does
not separate these three, and the decision rests entirely on the task and layout numbers.

## 4. Task benchmark (n = 1 per prototype/viewport/task)

Mobile, 390 × 844:

| Prototype | R1 inter. / keys | R2 inter. / keys / scroll | **R3 inter. / keys / scroll** |
|---|---|---|---|
| J list | 1 / 2 | 2 / 6 / 0 px | 2 / 8 / **39 px** |
| K split | 1 / 2 | 2 / 6 / 0 px | **2** / 8 / **0 px** |
| L paged | 1 / 2 | **3** / 5 / 0 px | **5** / 7 / 0 px |

Desktop, 1280 × 800: identical interaction and key counts, and **0 px scroll for every task on
every prototype** — the desktop viewport hides the differences entirely, which is why the
mobile column is the one that decides this.

Layout with the review open, mobile:

| Prototype | page height | first review content's top | explanation fully on screen? |
|---|---|---|---|
| J list | **925** | 407 | **no — 12 px below the fold** |
| K split | 844 | 352 | yes |
| L paged | 844 | **176** | yes |

## 5. What the numbers say

* **L's cost grows with the question index.** Three interactions to reach Q3, **five** to reach
  Q5. The benchmark stops at Q5, but the mechanism is the layout itself: a paged review charges
  one press per question stepped over, so reaching the last of 25 would cost 24. That
  extrapolation is **structural, not measured** — the prototypes carry five questions — and it
  is flagged as such rather than reported as a result.
* **J needs the reader to scroll to read an explanation.** On a 390 × 844 screen the fifth
  question's explanation sits **39 px below the fold**, and with rows open the page is 925 px
  tall — 81 px taller than the other two — starting the review 55 px lower than K.
* **K is flat.** Two interactions whether the reader wants Q3 or Q5, no scroll at any measured
  point on either viewport, and a page the same height as L's.

## 6. Selection: **K — list with a detail pane**

The only layout with a **constant** interaction count as the index moves and **no** scroll at
any measured point on either viewport, at the cost of starting the review content 176 px lower
than the paged layout — which is still well inside the fold and does not cost the reader a
scroll to act on. J is out on the below-fold explanation and the growing page. L is out on the
per-question price: it is the cheapest way to read question 3 and the most expensive way to
read question 24, and a review screen is mostly used for the questions the learner got wrong,
which are not at the front.

**What this does not mean.** It does not authorise entering B2 for the seven flows that still
have no prototypes and no benchmarks (navigation, dashboard, vocabulary and phrase learning,
listening, statistics, progress, settings), and DP-17 forbids entering B2 for them until they
do. It does not touch `src/app/exam/exam-view.js`.

## 7. Limits, recorded

Structural measurements, n = 1, not a user study and not a timing benchmark. Five questions per
prototype, so the paged layout's per-question cost is measured at Q3 and Q5 and extrapolated
beyond that — the extrapolation is labelled as structural in §5. Desktop headless Chromium 133
only; no low-end device (DP-04); no manual keyboard or screen-reader layer (DP-39, DP-24); the
prototypes carry no scoring, no stored state and no real attempt data, so they say nothing about
grading or about what an explanation should contain.
