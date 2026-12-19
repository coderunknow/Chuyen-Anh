# E0 — Evidence protocol for any scheduler change

**Status:** protocol is defined and the offline harness runs; the study it specifies
has **not** been run, because the data it requires does not exist in this repository.
**No scheduler change is authorised by anything in this document.**

| | |
|---|---|
| Roadmap | Phase E, track 6, "E0 Evidence protocol"; GM-03 (scheduler replacement needs evidence); PERS-01 (personalisation signals) |
| Blocking decision | **DP-24** — no scheduler replacement in v1.1.0; E4 is post-release unless that evidence exists |
| Harness | `scripts/evidence_protocol_sim.mjs` → `docs/v1.1.0/evidence/e0-scheduler-simulation.json` |
| Guard | `tests/e0-evidence-protocol.test.mjs` — pins the verdict at `SIMULATION_ONLY` and `canLicenseReplacement: false` |
| Applies to | Any proposal to change `src/app/domain/scheduler.js` |

---

## 1. Why a protocol exists before a result

The current scheduler is `src/app/domain/scheduler.js`: an ease-and-interval ladder
(`updateProgress`) with a five-state learner model (`new`, `learning`, `weak`,
`review`, `mastered`) and `isDue` gating the review backlog. It is correct, understood
and load-bearing for learner data. Replacing it would change what every existing
learner sees next.

A protocol written *after* seeing results is not a protocol. This one fixes the
question, the metric, the sample and the analysis before any of them can be chosen to
suit an answer.

## 2. The question, fixed now

> Does a candidate scheduling policy, over weeks of real use, reach an equal or higher
> mastery rate at a lower review cost than the shipped scheduler, without degrading
> projected retention or raising the overdue backlog?

**Not** "does it look better in simulation". Simulation answers a different question —
*does it behave as intended under an assumed model of memory* — and it answers that
question about the model, not about learners.

## 3. Primary and secondary metrics — fixed now

| | Metric | Definition |
|---|---|---|
| **Primary** | Review cost at equal mastery | reviews per card to reach the shipped scheduler's mastery rate, over the study window |
| Secondary 1 | Mastery rate | proportion of studied cards reaching `mastered` by the window's end |
| Secondary 2 | Success rate | correct / graded reviews |
| Secondary 3 | Overdue backlog | card-days past `nextReview` before the card is actually reviewed |
| Secondary 4 | Projected retention | expected recall at the horizon under the stated model |

A candidate must **not** be called better on any single secondary metric. The primary
metric is the only one that can carry a claim, because the secondaries can each be
bought with something else: retention with more reviews, success rate by reviewing
sooner than necessary, mastery by reviewing constantly.

## 4. What the offline harness does and does not establish

`scripts/evidence_protocol_sim.mjs` replays synthetic histories through the **shipped
scheduler imported by path, not copied**, under three forgetting models, with a fixed
seed. Four controls must move or the run is `HARNESS_UNRELIABLE` and nothing from it
may be quoted:

1. a replay of the shipped policy reproduces itself exactly (the harness reports no
   difference where there is none);
2. the shipped scheduler strictly dominates a policy that never graduates, under every
   model;
3. a probe carrying a fixed stated advantage is registered as an advantage, under every
   model;
4. the daily review cap does not bind for the shipped scheduler, so the run is
   measuring the scheduler and not the cap.

**Established:** the harness measures what it claims, on identical workloads, in a way
that is independent of review order and of the calendar.

**Not established, and not establishable here:** that any policy is better *for
learners*. Every history is generated from a forgetting model that the harness itself
chose; the model is an assumption, not an observation. DP-24 states this directly: an
improvement "cannot be shown offline by simulation alone" because the repository holds
no real learner-usage data. The oracle policy reads the model's own answer key and is
reported as an upper bound, never as a candidate.

## 5. The study that would be required — designed now, run later

**Design.** Randomised, within-subject, two-arm crossover: consenting learners are
assigned the candidate policy or the shipped scheduler for a fixed period, then
crossed over after a washout. Within-subject controls for the large between-learner
variance that makes an uncontrolled comparison meaningless.

**Pre-registered hypotheses.**
- *H1 (primary):* review cost at equal mastery is lower under the candidate.
- *H2 (secondary):* mastery rate is non-inferior (margin set before data collection).
- *H3 (secondary):* overdue backlog does not increase.

**Sample and duration.** Fixed before any data is seen: enough consenting learners to
detect the primary metric's effect at the conventional two-sided α = 0.05 with 80%
power, over a window long enough for the interval ladder to reach its upper range
(multiple weeks — the ladder needs `interval >= 21` and `streak >= 3` for `mastered`,
so a window shorter than that cannot show the primary metric at all).

**Analysis.** Report the primary metric with a confidence interval regardless of
outcome. Report every secondary metric regardless of outcome. A result that fails any
of H1–H3 is reported as a failed study, not as a re-tuned hypothesis.

**Stopping rules.** None beyond the fixed window. No peeking, no early stopping on a
favourable trend.

**Data required per review:** timestamp, card identity, graded outcome, response time,
policy arm, and the learner's consent. This is precisely what the repository does not
hold (DP-24) — it ships no review logs, and inventing them would be fabricating
evidence.

## 6. The E4 gate

A scheduler change may be **proposed** only when all of the following hold:

1. the harness's four controls pass on the run being cited;
2. the study in §5 has been run on real review logs under this protocol;
3. H1 is met with a confidence interval, and H2 and H3 are not violated;
4. the result is reported with its window, sample, and any effect that went the other
   way;
5. DP-24 has been superseded by a decision recorded in `DECISIONS_PENDING.md`.

Until all five hold, the shipped scheduler stays. The default answer is "keep the
current scheduler", which is also the answer DP-24 already records.

## 7. What E0 does *not* authorise

- No change to `src/app/domain/scheduler.js`.
- No claim that any policy is better for learners.
- No use of simulation output as evidence for E4.
- No release gating on anything in `docs/v1.1.0/evidence/e0-scheduler-simulation.json`.

E0's exit criterion is that the protocol exists and the harness is trustworthy enough
to be quoted *as a harness*. It is met. The study's exit criterion is §6, and it is not
met.
