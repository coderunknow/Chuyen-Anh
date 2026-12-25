# B2 prototype decisions — flows 5 to 11

Date: 2026-12-18. Branch `arena/27fc588f-chuyen-anh`. Companion to
`LEARN_PROTOTYPE_DECISION.md` (flow 2), `EXAM_EXEC_PROTOTYPE_DECISION.md` (flow 3) and
`REVIEW_PROTOTYPE_DECISION.md` (flow 4), which are unchanged by this record.

## Method

Every flow built three prototypes carrying the same information and the same controls,
then ran the same measurement set twice — once with a mouse, once keyboard-only — at two
viewports:

- `mobile-390x844` and `desktop-1280x800`
- tasks per viewport: mouse interactions, scroll needed before the target is reachable
  (`scrollNeededPx`, measured, never estimated), distance actually scrolled
  (`scrollDistancePx`), key presses in the keyboard pass, whether the keyboard pass
  completed, whether the goal was reached
- axe-core 4.14.0 with `wcag2a`, `wcag2aa`, `wcag22aa`, `resultTypes: violations`, run
  twice per prototype: as loaded, and after the `open` steps
- a layout probe reading from the top of the page: `pageHeightPx`, `contentTopPx`,
  `evidenceScrollPx` (how far below the first screenful the flow's evidence sits)

Runner: `docs/v1.1.0/evidence/benchmarks/flow_tasks.mjs`, driven by one config per flow
(`nav_tasks.mjs`, `dash_tasks.mjs`, `word_tasks.mjs`, `listen_tasks.mjs`,
`stats_tasks.mjs`, `prog_tasks.mjs`, `settings_tasks.mjs`). Raw output for every flow is
in `docs/v1.1.0/evidence/benchmarks/results/*_tasks.json`.

Nothing here was simulated. Every number below came out of a real Chromium session in
this sandbox. Two things are **not** covered and are not claimed:

1. **No screen reader.** `orca`, `speech-dispatcher`, `spd-say`, `espeak`, `espeak-ng`,
   `festival` and `nvda` are all absent, so no assistive-technology run was possible.
   DP-39 is unchanged and still needs the owner.
2. **No audio.** The listening prototypes model the player controls only; no audio file
   is attached to any of them, so nothing here is evidence about playback, audio quality
   or transcript accuracy.

`scrollDistancePx` is `null` in the flow 5 and flow 6 results because those two were
measured before the field existed; both were re-run afterwards and now report `0`. No
number in those two files changed.

---

## Flow 5 — primary navigation (`nav_tasks.json`)

Prototypes `proto-m-nav-tabgrid.html`, `proto-n-nav-drawer.html`, `proto-o-nav-jump.html`.

axe: **0 violations in both states, all three prototypes.**

Mobile (`390x844`), desktop identical in structure:

| | M tab-grid | N drawer | O jump-list |
|---|---|---|---|
| V1 search a word | 1 inter / 6 keys | 2 / 7 | 2 / 7 |
| V2 start the next lesson | 2 / 10 | 2 / 8 | 2 / 8 |
| V3 reach settings | 1 / 3 | 2 / 4 | 2 / 4 |
| `contentTopPx` | 210 | 164 | 164 |
| `evidenceScrollPx` | 0 | 0 | 0 |

**N and O are byte-identical on every measured number.** That is recorded as a
non-discriminating result, not as a tie broken silently: at this content size a drawer and
a jump-list cost exactly the same to operate, and the benchmark cannot separate them.

**Selected: M.** It has the fewest interactions on two of the three tasks (V1, V3), the
fewest key presses on V3 (3 against 4), and its current section is always on screen rather
than behind a press. It costs 46 px more of `contentTopPx` than the other two, which stays
well inside the first screenful. The shipped application already uses a grid nav
(`index.html:167`), so M does not require restructuring what is there.

---

## Flow 6 — dashboard / learning home (`dash_tasks.json`)

Prototypes `proto-p-dash-grid.html`, `proto-q-dash-priority.html`,
`proto-r-dash-table.html`.

axe: **0 violations in both states, all three prototypes.**

| | P grid | Q priority | R table |
|---|---|---|---|
| W1 land | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| W2 start recommended session | 1 / **5 keys** | 1 / **2** | 1 / **2** |
| W3 review yesterday's misses | 1 / 7 | 1 / 7 | 1 / 7 |
| `contentTopPx` / `evidenceScrollPx` | 120 / 0 | 120 / 0 | 120 / 0 |

W1 is identical everywhere (landing state, no cost) and W3 is identical everywhere. Only
W2 separates them. **Q and R are identical on every measured number** — a second
non-discriminating pair.

**Selected: Q.** It ties R and beats P by three key presses on starting the recommended
session; P's `#start` is the fourth tile in tab order, so a keyboard user passes three
other controls to reach it. The tie-break against R is a source observation, stated as
such and **not** as an axe finding: R drives `<tr tabindex="0">` with a hand-rolled
`keydown` handler, while Q uses a native `<button>`.

---

## Flow 7 — vocabulary / word detail (`word_tasks.json`)

Prototypes `proto-s-word-tabs.html`, `proto-t-word-stacked.html`,
`proto-u-word-disclosure.html`. All three carry the same six blocks (meaning,
collocations, examples, word family, synonyms, register) with the same text.

axe: **0 violations in both states, all three prototypes.**

| | S tabs | T stacked | U disclosure |
|---|---|---|---|
| `pageHeightPx` mobile | 844 | **1334** | 1071 |
| `evidenceScrollPx` mobile | **0** | **401** | 138 |
| X4 (last block) scroll needed | 0 | **401** (travelled 490) | 0 |
| X2 / X3 / X4 key presses | 3 / 4 / 7 | **1 / 1 / 1** | 3 / 4 / 7 |
| keyboard-only pass | all complete | all complete | all complete |

**Selected: S.** It is the only layout where the last block sits inside the first
screenful without scrolling — `evidenceScrollPx` 0 against U's 138 and T's 401, with a
page 490 px (58 %) shorter than T's. T is cheapest in key presses (1 against 7) but that
single press buys a 401 px scroll on mobile and 130 px on desktop. Flows 3 and 4 already
treated scroll as the heavier cost, and this selection is consistent with them.

**Two defects were found and fixed while producing this record; both are kept visible
because they would otherwise have shipped as false results.**

1. The first run reported `proto-t keyboardOnlyCompletes:false, keys:150`. The stacked
   layout's blocks were non-focusable `<ul>` elements, so Tab could never reach them and
   the harness counted 150 presses against a guard. That was a **harness** defect, not a
   layout defect: a scroll has no widget to press. The runner gained a `scrollTo` step
   that performs the scroll and counts it as the keyboard user's own scroll command.
2. The second run reported `pageHeightPx: 1302` for T but never set its goals. `#register`
   did not exist when the `IntersectionObserver` was wired, so
   `observe(null)` threw and **aborted the whole loop**, leaving every block past that
   point unobserved. The loop now skips missing nodes, and the record keeps the failure
   because a silent `observe` abort is exactly the kind of defect that turns a real
   measurement into a plausible-looking zero.

---

## Flow 8 — listening (`listen_tasks.json`)

Prototypes `proto-v-listen-inline.html` (transcript always on the page),
`proto-w-listen-toggle.html` (transcript behind a toggle),
`proto-x-listen-panel.html` (transcript in a panel).

axe: **0 violations in both states, all three prototypes.**

| | V inline | W toggle | X panel |
|---|---|---|---|
| `pageHeightPx` mobile | 1054 | 1082 | 1063 |
| `evidenceScrollPx` mobile | **0** | **0** | **130** |
| A1 start playback | 1 / 2 | 1 / 2 | 1 / 2 |
| A2 transcript on screen | **0 / 0** | **1 / 4** | **0 / 0** |
| A3 answer the question | 2 / **5**, needs **13 px** | 2 / 6, needs 0 | 2 / 5, needs 0 |

**Selected: W.** It is the only one of the three with no scroll on any task at either
viewport: V needs 13 px to reach the answer, X puts the transcript 130 px below the fold,
and W needs neither. Its cost is one press and four key presses to reveal the transcript,
which is also the behaviour the flow wants — a transcript shown before listening gives
the answer away. **That second reason is a product judgement, not a measurement**, and is
labelled here so it is not read as one.

The first run of this flow was unfair: V carried a speed control that W and X did not, so
V's and X's key counts were one press lower for a reason unrelated to the comparison. The
speed control was added to W and X and the flow re-measured. The numbers above are the
second run.

---

## Flow 9 — statistics (`stats_tasks.json`)

Prototypes `proto-aa-stats-grid.html` (chart-card grid), `proto-ab-stats-table.html`
(one table), `proto-ac-stats-focus.html` (one chart with a switcher). Same six figures,
same detail control.

axe: **0 violations in both states, all three prototypes.**

| | AA grid | AB table | AC focus |
|---|---|---|---|
| `pageHeightPx` mobile | **906** | 844 | 844 |
| `evidenceScrollPx` | 0 | 0 | 0 |
| S1 land | 0 / 0 | 0 / 0 | 0 / 0 |
| S2 select first-pass accuracy | 1 / 2 | 1 / 2 | 1 / 2 |
| S3 open weekly breakdown | 2 / 9 | 2 / 9 | 2 / 9 |

**Only page height separates AA** (906 px, 62 px taller). **AB and AC are identical on
every measured number** — a third non-discriminating pair, recorded as such.

**Selected: AC.** The tie-break against AB is the same source observation used for flow
6's Q over R, and is again **not** an axe finding: AB drives `<tr tabindex="0">` with a
hand-rolled `keydown` handler, AC uses native `<button>` elements. Both were clean under
axe; the difference is which one is easier to keep correct.

---

## Flow 10 — progress (`prog_tasks.json`)

Prototypes `proto-ad-prog-timeline.html` (chronological timeline),
`proto-ae-prog-grid.html` (six-week calendar grid),
`proto-af-prog-summary.html` (summary cards + day list).

axe: **AD 0, AF 0, AE 1 violation — `color-contrast`, serious, in both states.**

| | AD timeline | AE grid | AF summary |
|---|---|---|---|
| axe | 0 / 0 | **1 / 1** | 0 / 0 |
| `pageHeightPx` / `evidenceScrollPx` | 844 / 0 | 844 / 0 | 844 / 0 |
| P2 open yesterday's entry | 1 / **3 keys** | 1 / **32** | 1 / **3** |
| P3 open next milestone | 1 / **7** | 1 / **44** | 1 / **7** |

**AE is disqualified on accessibility**, exactly as flow 3's proto-H was. The two failing
colour pairs, with axe's own ratios:

- `#ffffff` on `#5f8fd0` — **3.31:1** (level-3 cells), expected 4.5:1
- `#4a5468` on `#a9c4ea` — **4.26:1** (level-2 cells), expected 4.5:1

15 nodes, impact `serious`. Its keyboard cost is also 10× the others: a keyboard user
tabs through 42 cells to reach the second-to-last day (32 presses) and the milestone (44).

**AD and AF are identical on every measured task number** — a fourth non-discriminating
pair. **Selected: AF**, on information carried at the same measured cost: AF surfaces the
three aggregate totals (this week, last week, first-pass accuracy) that a progress screen
exists to answer, and AD carries none of them. That tie-break is about content, not about
any measured metric, and is labelled here accordingly.

Content note, kept in the config file too: AD and AF list the five most recent days in
full while AE shows all six weeks as cells. A timeline carrying all 42 days at that detail
would be far taller than the grid, so the page-height comparison is **conservative in
AD's favour**, not neutral.

---

## Flow 11 — settings (`settings_tasks.json`)

Prototypes `proto-ag-settings-list.html` (one long list),
`proto-ah-settings-sections.html` (grouped sections with an in-page jump nav),
`proto-ai-settings-search.html` (search box over the same fifteen rows).

axe: **0 violations in both states, all three prototypes.**

| | AG list | AH sections | AI search |
|---|---|---|---|
| `pageHeightPx` mobile | 1466 | **1663** | **844** |
| `evidenceScrollPx` mobile | 448 | **719** | **0** |
| T2 switch theme to dark | 1 / **3 keys** | 2 / **5** | 2 / 14 |
| T3 reach privacy and consent | 1 / 19 keys, **448 px** | 2 / **7 keys**, **719 px** | 2 / 17 keys, **0 px** |

**Selected: AI.** It is the only layout where neither retrieval task needs a scroll at
either viewport, and the only one whose page fits the viewport exactly once filtered
(844 px against AG's 1466 and AH's 1663). AG buries privacy 448 px below the fold and AH
719 px — both measured from the top of the page after the same opening steps.

The key-press comparison does **not** favour AI uniformly: typing costs 14 presses on T2
where AG needs 3, and 17 on T3 where AH needs 7. AI's advantage over AG on T3 is only two
presses (17 against 19). The selection therefore rests on the scroll criterion that flows
3, 4 and 7 also used, and this is stated so the reader can disagree with the weighting
without having to re-measure anything.

A harness defect was fixed before this flow's numbers were accepted: `measureLayout` and
the second axe scan only handled `click` and `check` steps, so AI's `type` steps were
silently dropped and AI was first measured in its un-filtered state (page 1502 px,
`evidenceScrollPx` 484). Both open loops now run `type`, and the flow was re-measured. The
numbers above are the second run.

---

## Summary of selections

| Flow | Selected | Decisive measurement | Non-discriminating pairs |
|---|---|---|---|
| 5 navigation | **M** tab-grid | fewest interactions on 2 of 3 tasks; V3 3 keys | N ≡ O |
| 6 dashboard | **Q** priority | W2 2 keys vs P's 5 | Q ≡ R |
| 7 vocabulary | **S** tabs | `evidenceScrollPx` 0 vs 138 / 401 | — |
| 8 listening | **W** toggle | no scroll on any task | — |
| 9 statistics | **AC** focus | 844 px vs AA's 906 | AB ≡ AC |
| 10 progress | **AF** summary | AE fails axe; AD ≡ AF on tasks | AD ≡ AF |
| 11 settings | **AI** search | `evidenceScrollPx` 0 vs 448 / 719 | — |

Four of the seven flows produced at least one pair the benchmark could not separate.
Those pairs were resolved by a stated, separately labelled tie-break — native semantics
(flows 6, 9), information carried (flow 10) — or left as a genuine tie reported as such
(flow 5's N ≡ O). **No non-discriminating pair was resolved by inventing a number.**

Two axe failures were found by this round and both are recorded rather than patched away:
flow 7's earlier keyboard false-positive (harness, fixed) and flow 10's `color-contrast`
on proto-AE (a real prototype defect; AE was discarded, not repaired, because the point
of the round was to choose a direction, not to ship AE).

## Integration status

These seven flows are **prototype-stage**. Only flows 1–4 have shipped anything into
`src/app` (B1 prototype A in `src/app/exam/profiles.js:16`; flow 3's navigator in
`src/app/exam/exam-view.js:467`). Flows 5–11 have not been integrated, so their matrix
rows stay `PROTOTYPE` and no acceptance criterion that requires a shipped screen is
satisfied by this record. Integration is separate work with its own gates.
