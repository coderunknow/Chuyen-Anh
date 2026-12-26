# Changelog

- **PR #121 was revalidated end to end; the five deferred performance threads got fresh, paired numbers — and the benchmark itself survived further review rounds.** The stacked child PR (into the #121 branch, not `main`) re-fetched live state — 74 threads, 5 unresolved, exactly the P3 rows — and re-ran everything on the exact trees that contain the tests: Node 1,648 declared with 0 failures on the final remediation tree (1,647 on `4ec489d`, 1,645 on `9ff9ac1`, 1,637 on the `0410140` base before the harness suite existed; the generated `audit/v100/FINAL_READINESS_CHECKLIST.md` is the authoritative count source), Python 591 OK by `unittest discover`, readiness counts and the evidence manifest passing in the CI-parity environment. T-01–T-08 and SEC-01 are verified on this head, not inherited on trust. The benchmark harness (`scripts/perf_p3_ab.mjs`, artifact `docs/perf/P3_AB_2026-12-26.json` schema v3, covered by `tests/perf-p3-ab.test.mjs` and registered in `docs/evidence/MANIFEST.json` bound to its generator, full imported-input closure and shipped build) now forces and records its timezone, checks parity on every pair, summarizes paired deltas instead of independent medians, retains raw samples for independent recalculation by the committed `scripts/recalc_p3_ab.py` (229 checks, 0 mismatches), fails with a usage error when `--out` has no value, measures each claimed run in a **fresh child process** (pid recorded per run; cross-run repeatability max 1.26 ms, paired-median spreads ≤1.18 ms; a one-run report states repeatability is unavailable instead of claiming a record), publishes phase timings as descriptive-only summaries with explicit boundaries, and publishes no heap figure (an uncontrolled heapUsed delta is not a bound on retained data). Findings by row: signals cache — fresh walk ≈2.4–3.6 ms paired median vs ≈0 ms hit (31/31 pairs), with generation/expiry/dismissal invalidation verified through the shipped cache — kept; dashboard day index — 3.27 ms saved per read-pair, index build 2.07 ms median, and end-to-end scenarios that charge the build to its generation are faster from one read per generation (break-even 1) — kept; XP aggregation — the 0.78 ms median walk at 3,485 records is the upper bound of any saving, which does not justify cache/invalidation complexity (browser/device benefit remains unverified; no device evidence exists under DP-04) — caching rejected; mock pools on the real 106-paper archive — payload load ≈0.27 s, question/key parsing ≈1.64 s (combined ≈1.90 s), pool build ≈0.8 ms, retained compose vs rebuild-per-composition paired penalty +1.02 ms (run 1), full reparse lifecycle ≈2.17 s — retention stands as an accepted limit, and reducing first-entry cost remains an owner design decision. Row 25's browser timings are downgraded to historical/manual evidence (the harness was not committed); its keep rests on the reproduced focus-loss fix. No product code changed (feature freeze). Parent merge-readiness still waits on the owner resolving the five P3 threads on #121; v1.1.0 release-readiness remains NOT READY. Details: `REVIEW_FINDINGS_LEDGER.md` §8/§9/§10/§11.
- **The motion budget exists, and the build is checked against it.** GM-04 asks for the budget
  to be recorded per screen and for a reduced-motion test; answer 71's rule was "attractive
  animation, not a page full of it", and until now nothing counted. `docs/v1.1.0/evidence/
  motion-budget.json` records the full inventory of the built page's stylesheet: **9 `@keyframes`
  and 17 animated rules**, each with the selector and the surface it belongs to — the flashcard,
  the answer feedback, the reveal, the handoff strip, the low session timer, a wrong match tile,
  the session summary's mark and badge, the toast, the view-entry transition, the navigation
  indicator, and the Modern interface's four overrides of those. `tests/motion-budget.test.mjs`
  re-derives that inventory from `index.html` and requires an exact match, so a new `@keyframes` or
  a new `animation:` line cannot ship without the record changing in the same commit — a budget
  nobody has to add to in public is a comment. It also pins the reduced-motion side: the global
  `* { animation-duration: 0s !important }` neutralisation, and the Modern interface's stronger
  `animation: none !important` (a zero-duration animation with `both` fill still applies its final
  frame; `none` does not). Four controls feed deliberately broken CSS through the same function —
  an unknown keyframe, an extra use of a known one, the neutralisation removed, and a budget entry
  the build lacks — and each must be reported, so the check cannot pass because it is inert. 8
  tests. **Both double-motion pairs are now resolved, not recorded as exceptions.** Two events
  used to carry two motions each, which is against "one purposeful motion per event": a wrong
  answer shook the option *and* slid the explanation panel in, and the session summary popped its
  mark *and* any newly earned badge. On 2026-12-23 the **second** motion was removed from each
  pair — the panel lost its entrance animation (base rule and the Modern interface's override of
  it) so the wrong option's shake is the grading event's only motion, and the summary mark lost
  its pop so a newly earned badge keeps the celebration. The budget's `exceptions` array is now
  empty and carries a `resolutions` record instead, and `tests/motion-budget.test.mjs` gained a
  case that fails if either element animates again.

- **Paying a learner for mashing keys is no longer possible.** FR-6.5 and GM-02 ask for rewards
  that follow genuine recall rather than answer volume, and the shipped rule did the opposite in
  two of its four numbers: a **wrong** answer earned `wrongFirstPass` XP, and finishing a session
  earned `completedSession` XP *whatever the session contained* — so a session answered entirely
  incorrectly was profitable twice over, which is precisely the "spam input produces no reward"
  the finding demands. Both volume components are gone from `XP_RULES` in
  `src/app/domain/timer-and-progress.js`. What remains is a correct **first-pass** retrieval,
  which is a recall event rather than a count of presses — `updateProgress()` is only ever called
  from first-pass turns (`session-flow.js` gates it on `!practice && !consolidation`), so a
  practice retry and a consolidation turn still cannot earn anything — plus a session bonus that
  now requires the session to have contained at least one correct retrieval. XP stays fully
  **derived** from the records that already exist, so nothing is stored, nothing can be awarded
  twice by a re-render or a restored backup, and no migration is involved; the dashboard's XP
  figure simply recomputes. The dashboard hint that advertised `+2 XP mỗi câu sai lần đầu` is
  rewritten with it, and its English pattern in `english-ui.js` with it. Tests:
  `tests/static-app.test.js` gains the GM-02 pair — forty records graded incorrect produce **0**
  XP, and a session whose `correct` is 0 earns **no** session bonus — with a positive control so
  the rule cannot be satisfied by paying out nothing at all; `tests/dashboard-view.test.mjs` now
  pins 170 (17 × 10, the fixture's twenty wrong answers worth nothing) and 195 with a recalling
  session, and adds the all-wrong session case.

- **Skill and question-type filters exist, and they answer `unknown` instead of guessing.**
  C6 asked for filters over year, location, skill and question type; the first two shipped with
  the exam list, and the last two had nothing to read — the catalogue tier carries no markdown,
  so a filter that parsed would either load the 10.8 MB archive to draw a dropdown or silently
  answer nothing. `deriveExamContentIndex()` in `answer-keys.js` derives a per-paper list from
  the questions the parser already produces, using the same `examMajorSkill` and
  `responseType` decisions the rest of the engine makes, so there is no second opinion about
  what a paper contains; `filterExamArchive()` reads the precomputed lists. The vocabulary is
  pinned to the profile: `EXAM_CONTENT_SKILLS` must equal `chuyen-anh-grade10`'s `sections`
  with the unclassified section renamed to the word a learner reads (`unknown`), and
  `EXAM_RESPONSE_TYPES` must equal its `questionTypes`, so a sixth response type cannot appear
  in the parser without the profile being asked about it. A paper carrying no index answers
  `unknown` on both axes and therefore **does not match** a `listening` or `choice` filter —
  missing metadata shows `unknown`, never a guess — and `unknown` is itself selectable, which
  is how a learner reaches exactly the papers nobody has classified. A filter value outside
  the vocabulary matches nothing. The last test builds the index for the 106 papers actually
  embedded in `index.html` and filters them: every derived value must be in the vocabulary,
  each selection must contain only papers carrying the requested skill or type, every paper
  must be reachable under some skill, and attaching the index must leave the existing year and
  format filters answering identically. 7 tests in `tests/exam-filters.test.mjs`.

- **Levels and the study streak now have switches of their own, so no gamification component
  is hidden behind someone else's.** GM-01 and FR-6.2 require one toggle per component and
  forbid a global-only switch; XP and badges already had one, but the level figure inside the
  XP panel and the study-streak metric in the metric grid did not — turning XP off took the
  level with it, and the streak had no switch at all. `panelLevels` and `panelStreaks` join
  `COMPONENT_PREF_KEYS`, `DEFAULT_PREFS`, `PREF_TYPES`, the import validator's boolean list
  and `COMPONENT_SWITCH_ROWS`, so the write action, the Settings rows, the defaults and the
  whitelist cannot drift into four different lists of keys (the wiring test asserts all four).
  The dashboard gates them independently: with XP off the panel re-titles itself "Cấp độ"
  and renders only the level and its progress bar, so hiding the XP *number* no longer hides
  the level, and the level's accessible name goes with it. Both default to `true` — they
  gate components that already ship visible, and the rule written next to `DEFAULT_PREFS`
  is "defaults off for anything new, unchanged for anything already shipped"; turning them
  off by default would hide numbers learners can already see, which is exactly the
  evidence-free behaviour change that rule refuses. Like every other component switch they
  only hide: the level and the streak keep being computed, and neither is a reward for
  volume — the streak carries no daily pressure and the XP help still says points are earned
  on first passes only. **Leagues are not built**, and are recorded as such: they need other
  learners to compare against, and v1.1.0 is offline-first with optional accounts (DP-29),
  so a league here could only be invented data. GM-01 stays PARTIAL with that named.

- **The three mock-exam modes now exist as a composition engine, not as a promise.**
  `src/app/exam/mock-composition.js` implements owner answer 60's three modes — random across
  papers, by skill and difficulty, and authentic structure and ratios — as a pure function over
  the archive that already ships. A mock is a *selection*, never a paper: every item records the
  `sourceQuestionId` and `sourceRecordId` it was cut from, the record's own `source`, `quality`
  and `answers` are copied through untouched, and the object states `assembledPracticeMaterial:
  true` / `officialPaper: false` in its first fields. Duplicate prevention is global — one
  question id can enter a mock at most times across every pool, and how many repeats were
  dropped is recorded rather than silently deduplicated. The scoring denominator is the
  profile's own (`scorable-items`), counted with the same rule `exam-view.js` uses, so a mock
  cannot publish a denominator the grading engine will not reproduce; a profile declaring any
  other denominator is refused rather than reinterpreted. The archive records no difficulty, so
  `mockDifficultyOf` publishes a *derived* band over features the transcript does record —
  response type and option set — returns `unknown` for every item carrying an ungradable flag,
  and travels with `publishedByExamAuthority: false`, the shape DP-37 already uses for the
  derived exam duration. `authentic-structure` takes its section order and ratios from a named
  template paper, fills each section only from items carrying that same section label, refuses
  rather than repeat one, records every section it had to drop when scaled, and rejects a
  template section the profile does not declare. The engine is deterministic: the same seed and
  the same recorded parameters replay the same mock, which is the only way a composition can be
  audited after the fact. 19 tests in `tests/mock-composition.test.mjs`, of which the last
  composes all three modes from the 106 papers actually embedded in `index.html`.

- **The SEC-01 classifier now resolves a binding by where the reference sits, not by what the
  file happens to declare.** `buildContext()` handed `classify()` a module-global map of every
  declaration in the file and `audit()` cached one context per file, so a `const xp` inside
  `function a` proved `${xp}` inside a sibling `function b` where `xp` is not in scope and the
  reference throws. `scripts/sec01_invariants.mjs` now builds a scope tree (functions, methods,
  arrows, blocks, and the code inside template `${…}` holes), records every declaration with the
  byte range where it is visible, and answers at the offset of the `${…}` that carries the
  expression — an inner scope shadows an outer one, a read before the declaration is in the
  temporal dead zone, a reassigned `let`/`var` never proves from its initialiser, and a name that
  is both a literal and a parameter where they overlap fails closed. A reference nothing
  encloses returns no binding at all, so it falls through to the call-site proof and then to
  `unproven`. **339 roots (36 number / 50 trusted / 143 literal / 36 escaped / 2 fixed = 267
  proved, 72 unproven), `EXCEPTIONS` unchanged at 42 of the 45 cap, 0 unproven without a written
  reason.** Thirteen slots that used to be approved from a same-named declaration in a different
  scope — nine `L(…)` calls that are actually the parameter of `examTimerSetupMarkup(L,
  itemCount)`, `state.label` where `state` is `updateClockDom`'s parameter, `s.percentage` and
  `s.scale10` where `s` is `attempt.summary`, and `rows` — now fail closed with a written reason
  naming the declaration that displaced them; one slot gained a proof (`label`, whose innermost
  declaration is a plain string). No row was lost and none was gained. `sec01-invariants` grows
  22 → 30 with controls for sibling, nested, shadowing, parameter, closure, declaration-order,
  temporal-dead-zone, reassignment, loop/catch and ambiguous cases, each with a positive control
  proving the gate did not simply close.

- **The SEC-01 classifier now proves what a method call actually returns, not just what it
  received.** Five holes closed in `scripts/sec01_invariants.mjs`: (1) string methods returned
  `literal` from a proved receiver while never looking at their arguments, so
  `'<div>'.concat(userInput)` and `'<div>'.replace('x', userInput)` were approved as text;
  (2) `join` ignored its separator, so `['safe'].join(userInput)` came back as a literal;
  (3) `reduce` proved only the callback and ignored the initial value, so
  `[].reduce(() => 1, userInput)` returned `userInput` under a numeric verdict; (4)
  `translateUiText`/`String`/`Number`/`parseInt` were matched on their final name only, so a
  local binding with that name resolved to the global — the `Math`/`Object` branches already
  rejected exactly this; (5) the object-literal loop proved every value and never the key, so
  `{ [payload.name]: 'safe' }` was reported as "every value is a proved scalar". Each fix fails
  closed and keeps its positive control. **Shipped source was already clean: the invariant counts
  are unchanged at 339 roots (155 literal / 59 unproven / 0 unexplained), so these are guards
  against the next expression, not a re-scoring of this one.**

- **The preview smoke wait now fingerprints all four runtime assets, not just the HTML.** The
  fallback that treats a newer Pages deployment as "the same application" compared `index.html`'s
  object ID alone — weaker than `app_release_gate.py::stable_tag_matches_deployment`, which
  refuses to let an identical HTML authorise a different worker, manifest or icon. A deployment
  could keep the released HTML and version while shipping different runtime bytes, pass the wait,
  and be probed as if it were the release. The wait now builds one fingerprint from
  `index.html`, `service-worker.js`, `manifest.webmanifest` and `assets/pwa-icon.svg`, and an
  asset it cannot read yields an empty fingerprint that never equals a complete one. Two negative
  controls run the workflow's own function under a mocked `gh`: one swaps only the service worker
  and requires the fallback to break, the other drops an asset and requires no partial match.

- **The provenance validator trusts the audit, not the record, and survives a bad block.**
  `check_cross_field_rules` read `sourceReliability` back out of the registry, so a hand-edited
  record could agree with itself: every paper in this audit is a republisher copy, yet a record
  could downgrade one to `unknown` and the cross-field rules would happily enforce that value.
  The field is now re-derived with `derive_reliability()` — the same function that generated it —
  and a claim the audit does not support is itself an error. The existing R1–R3 rules still test
  what the record claims, so a bad claim keeps its own specific message; the check is additive,
  not a replacement. Separately, a `verification` that is a list instead of an object reached
  `.get()` after `check_schema_shape` had already reported it, so one malformed record aborted
  every later check. It is now reported once by the shape check and skipped by the rules that
  follow, letting the validator keep listing what else is wrong. Two negative controls.

- **A failed release lookup no longer reads as "no such release".** `release_is_published()` collapsed
  `gh api`'s exit code to a boolean, so a 5xx, a DNS failure, a timeout and a missing `gh` all looked
  exactly like a confirmed 404 — and a confirmed 404 is the one state the untagged `/preview/` path is
  allowed to publish from. A transient lookup failure could therefore stage a checkout whose bytes
  differed from the published tag while the URL still claimed that tag. `release_lookup()` now returns
  `published` / `absent` / `lookup-error`, distinguishes 404 by `gh`'s own `HTTP 404` message, and a
  `lookup-error` holds **both** channels before any other branch — including `FORCE_DEPLOY`, which
  chooses which build goes out, it does not answer the question. Seven tests in `ReleaseLookupTests`
  cover 404 vs 5xx vs timeout vs unparseable body, plus the control that the legitimate
  unpublished-prerelease preview path still opens.

- **C1 rights gate is now executable.** `scripts/app_release_gate.py` gained
  `distribution_rights_cleared()`, applied after every branch that would open a channel: a registry
  holding any record whose `copyright.copyrightStatus` is not `cleared` writes `deploy=false`,
  `preview=false` and clears `stable_tag`. `FORCE_DEPLOY` and `STABLE_DEPLOY_AUTHORIZED` choose which
  build goes out; they do not override this. **This repository ships 106 of 106 papers as `unknown`,
  so both channels are held until rights evidence exists** — the behaviour C1's row has always
  described. Five tests in `DistributionRightsTests` cover it, including a negative control on the
  shipped registry and a positive control that proves the gate opens on evidence rather than being
  welded shut. A record that is not an object is treated as untrustworthy evidence, not as a crash.

- **D0 / DP-40 round 1: the local toolchain installs inside its bound, and the build it
  cannot do is now the runner's job.** Bound fixed before starting (180 s, 300 MB per
  install): `pwabuilder` 1,043 packages in 23 s / 294 MB, `@bubblewrap/cli` 303 packages
  in 14 s / 291 MB — both within it, so nothing was extended. The attempt then stops on
  two measured facts rather than a guess: `bubblewrap init` is interactive and asks for a
  JDK while `java javac adb zipalign apksigner` are all absent with `ANDROID_HOME` unset;
  and **PWABuilder refuses the shipped manifest** — *"The start URL … need to be a full
  valid URL"* — because `start_url`/`scope` are `./`, which is deliberate: DP-36 serves
  stable at the root and beta under `/preview/`, and only relative URLs work on both. With
  an absolute URL forced as a probe it generated android/mac/web/cordova/ios scaffolds
  (29 MB) and then failed with `Invalid or unexpected token: Error generating platform` —
  scaffolds, not a package. It also **exited 0 while reporting the manifest invalid and
  writing nothing**, so exit status alone must never be how this is scripted. Nothing was
  added to the repository from `/tmp`, no spend, no signing credentials, no package — so
  there is no build success to report and, per D2's rule, none that could have been device
  or install acceptance. The fallback DP-40 names — **native GitHub Actions runners** for
  rustup, apt, Windows and real package builds — is now the path.
- **C4: the Exam Engine now runs under an explicit profile, and the profile cannot reach
  the grader.** Per answer 59 / DP-16 — one engine, a separate profile per exam system —
  `src/app/exam/profiles.js` declares profiles as frozen data with a fail-closed lookup:
  an unknown id returns `null` rather than silently becoming the Chuyên Anh system's
  timing and scoring rules, and only an expressed absence earns the default.
  `validateExamProfile` refuses a profile that would weaken a guarantee (an app score
  without its provisional label, a denominator that is not the scorable count, `reposted`
  read as permission). One profile ships, `chuyen-anh-grade10`, described from the code
  that already runs rather than proposed: `tests/exam-profiles.test.mjs` (11 tests) checks
  its timer constants against `exam-clock.js`, its sections against `examMajorSkill`, its
  exemption categories against what `answer-keys.js` and `rubric-grading.js` emit, and its
  provenance block against the C1 schema on disk. The module imports nothing and
  `rubric-grading.js` does not import it — asserted both ways — so `gradeExamQuestion` is
  untouched and a profile cannot change an answer's grade. No screen reads a profile yet
  (Track 3: C4's screens wait for B2), no second profile is written for an unverified exam
  system, and prototype A's profile/mode controls stay sequenced after C4 and C5 rather
  than being stubbed. Graph 64 → 65 modules, 698 names, 0 cycles; `index.html`
  14,920,409 → 14,926,337 bytes. C4 is **PARTIAL**.
- **C2 / answer 65: 8,572 senses now carry a definition that can say where it came
  from, and the half that cannot is still reported blocked.** Per the owner's 2026-12-20
  decision (`def_source → wordnet`, `usage_note → defs_now_notes_blocked`),
  `scripts/author_wordnet_definitions.py` writes `definition`, `definitionSource` and
  `definitionLocator` onto existing senses from the WordNet database —
  **2,461 of 8,928 senses (27.6%)**, additive-only (8,852 records, headwords unchanged,
  0 pre-existing values altered). **Only where sense identity is provable**: exactly one
  sense, one WordNet file, one synset. An earlier pass that chose by frequency order had
  glossed `bank` as sloping land, `charge` as an impetuous rush and `sanction` as formal
  approval for *biện pháp trừng phạt* — 6,111 such definitions were **removed**, and the
  6,467 senses without one stay undefined rather than guessed, as does `usageNote`
  (the payload holds no material to derive one from). The licence notice
  WordNet's licence requires ships in `docs/v1.1.0/WORDNET_NOTICE.md`. The audit's `D1`
  check splits into provenance (**PASS**, fail-verified: a definition without a source is
  a failure), coverage (**BLOCKED**, 356, prerequisite named) and usage note
  (**BLOCKED**, 0, prerequisite named) — **8 pass, 0 fail, 3 review, 2 blocked**.
  `entrySenses()` restores the three fields so the shipped document carries nothing the
  runtime would drop; no view renders them yet (C3). Rebuilt `index.html`
  13,748,808 → 14,920,409 bytes. C2 remains PARTIAL.
- **DEF-04 / A1.4: the log arrived, and the line that looked like a crash was the proof there
  wasn't one.** The owner supplied the assertion run `47028583473` had been missing since
  2026-12-09: `[data-session="priority"]` never became visible within 30 s, at
  `part4.cjs:628:57` inside `withFreshWorldScenario` — the RT-04 *match* scenario, confirmed by
  regenerating the shard at `d564141` so its banner matches the log line for line. The log's two
  screenshot lines are **one failure, two capture attempts**: the fresh-world catch photographs
  the page before its `finally` closes that scenario's browser, `main()`'s catch then retries
  against the closed page, and only afterwards is the timeout printed. The first line therefore
  proves the page was alive and photographable for the whole wait, which **excludes a browser
  crash** as the cause — the very ambiguity `docs/phase-a/RT04_ROOT_CAUSE.md` §1 recorded as
  "inseparable from a crash". What stays unknown is the trigger: `renderLearn` emits the button
  unconditionally, so its absence means boot never reached render, and *why* that one fresh
  Firefox tab failed is unrecoverable now that the 96,683 B screenshot has expired
  (`artifacts` returns `total_count: 0`). **A1.4 is PARTIAL, not DONE**, and the §6 owner action
  is withdrawn because no action restores an expired blob. The fix targets the hazard the log
  exposed: `captureFailureScreenshot` moved into `tests/helpers/failure_capture.cjs` so the tests
  exercise the shipped hook rather than a copy of it, and a closed target — however Playwright
  words it, whether or not `page.isClosed()` agrees — is now a **named skip** instead of a
  crash-shaped `could not capture …`, a repeat capture reports the screenshot it already has, and
  a genuine failure still surfaces so the skip cannot hide one. `fresh-world-failure` goes 4 →
  **12 tests, 12 pass, 0 fail**, with the two tests pinning that line failing when the
  closed-target branch is disabled; `shard_browser_suite.mjs --check` stays OK after moving every
  `LAYOUT` anchor by the same −20 lines (`scenario lines across shards: 3253` unchanged);
  `static-app` 158/158; `shard-browser-suite` + `boot-recovery` 25 tests, 0 fail.
  `tests/browser-exams.cjs` was inspected and left alone — a single capture site before
  `finally`, so the hazard does not apply. Phase A exit stays unclaimed.

- **C2 gloss and phrase audit: the Vietnamese survives the audit, and the half
  that needs an author is reported blocked rather than filled in.** `scripts/audit_gloss_phrase.py`
  reads the shipped vocabulary payload and writes
  `docs/v1.1.0/evidence/c2-gloss-phrase-audit.json`; `tests/test_gloss_phrase_audit.py`
  (22) guards it. **7 checks pass, 0 fail, 3 for human review, 1 blocked.** Every one
  of the 8,852 headwords has a non-empty gloss; **0 of them carry invented phonetic
  notation**, so DP-32's deletion rule has nothing left to remove; all 8,928 senses
  carry a valid CEFR level and one of the four evidence kinds; and all 1,846
  `editorial_estimate` senses are flagged for independent validation, so no estimate is
  shown as settled. The phrase bank — idioms and phrasal verbs first — is inventoried
  and complete: 53 entries (24 idioms, 13 phrasal verbs, 9 collocations, 3 phrases, 2
  prep phrases, 2 grammar), none missing a gloss, a sense, a CEFR level or an evidence
  kind. Listed for a human and never rewritten: 6 loanword glosses that repeat the
  headword, 115 glosses written without diacritics (unmarked Vietnamese is not an error
  and DP-32 forbids replacing it by invention), and 99 senses flagged for validation
  that are *not* editorial estimates — 64 `source_supported` and 35 `disputed` — which
  are reported rather than cleared, because wanting a second opinion is not exclusive
  to estimates. **The detector is the part that could have caused damage.** The first
  draft used the Latin Extended range, which contains `ơ`, `ư` and `đ`, and would have
  flagged **6,854 valid Vietnamese glosses** as phonetic notation and authorised
  deleting them; the negative control now feeds that exact corpus back through the
  detector on every run, and a positive control requires it to still catch real IPA —
  which is how `θ`, `ð`, `ŋ` and `æ` were found sitting outside the IPA Extensions
  block. Widening the set to include them leaves the corpus result at 0, so the finding
  does not depend on a narrow range. **Not delivered:** answer 65 / DP-08 asks for a
  simple definition and an advanced usage note on every sense, and **0 of 8,928 carry
  either**. Authoring them from nothing would be fabrication and §11 rule 6 forbids
  invented glosses, so the check reports `BLOCKED` with its prerequisite named — a
  source-backed or explicitly editorial pass — instead of being quietly completed. No
  gloss was rewritten, no headword added, and the payload count is pinned at 8,852.

- **E0 evidence protocol: the scheduler comparison harness is trustworthy, and it
  says so by refusing to claim more.** DP-24 and GM-03 both say a scheduler
  replacement cannot be shown offline, because the repository holds no real
  learner-usage data. What DP-24 *does* allow is a harness that compares
  schedulers offline and reports the result as simulation, plus a study design
  fixed in advance. `docs/v1.1.0/E0_EVIDENCE_PROTOCOL.md` fixes the question, the
  primary metric (review cost at equal mastery — every secondary metric can be
  bought with something else: retention with more reviews, success rate by
  reviewing sooner than necessary), the design, H1-H3, the sample rule and the
  stopping rules, and lists the five conditions E4 would need. It also says
  plainly that no review logs exist here and inventing them would be fabricating
  evidence. `scripts/evidence_protocol_sim.mjs` drives the **shipped** scheduler —
  `updateProgress`, `isDue` and `deriveStudiedState` imported from
  `src/app/domain/scheduler.js`, not copied — over seeded synthetic histories under
  three forgetting models, writing
  `docs/v1.1.0/evidence/e0-scheduler-simulation.json`, and is guarded by
  `tests/e0-evidence-protocol.test.mjs` (18): **4/4 controls pass, verdict
  `SIMULATION_ONLY`, `canLicenseReplacement: false`.** The controls are the
  argument: a replay of the shipped policy reproduces itself exactly, so the
  harness reports no difference where there is none; the shipped scheduler
  strictly dominates a policy that never graduates under every model; a probe
  carrying a fixed stated advantage is registered as an advantage under every
  model; and the daily review cap does not bind, so the run measures the
  scheduler and not the cap. Every one of those four caught a real defect while
  the harness was being written — the first run reported zero reviews because
  `isDue` excludes `new` cards by design, a later run let each policy inherit the
  previous one's mutable card state, a draft ranked policies on projected
  retention that a policy can simply buy with more reviews, and one control
  expected the oracle to review at higher recall when reviewing *earlier* is all
  that number means. The oracle that reads the model's answer key is reported as
  an observation rather than a control: it strictly beats the shipped scheduler
  under steep forgetting, while under baseline and flat the shipped scheduler
  already masters the entire deck and an upper bound has nowhere to go. **Not
  established:** that any policy is better for learners. The histories are
  synthetic, the forgetting model is an assumption rather than an observation,
  and the shipped scheduler is unchanged; E4 stays post-release.

- **F0 conflict prototype: the per-data-class sync rules survive the two-device
  scenarios they were written for, and last-write-wins does not.** SY-01 asked for
  evidence before `ARCHITECTURE_PROPOSAL_V1.1.0.md` §7's rule table could stop being a
  proposal. `scripts/sync_conflict_prototype.mjs` is a test harness only — a test
  asserts that nothing under `src/` and not `index.html` mentions it — and
  `tests/sync-conflict-prototype.test.mjs` (14) drives six offline histories through
  `scripts/sync_conflict_prototype.mjs`, verdict written to
  `docs/v1.1.0/evidence/f0-conflict-prototype.json`: **0 losses under the DP-23 rules,
  6 losses under universal last-write-wins**, 0 convergence-property failures. The
  control is the point: a scenario the rejected strategy also survives would be
  reported as `inconclusive`, never counted as a pass. What each class proved — review
  events recorded offline on both devices are unioned by client ID and a re-upload
  collapses; a differing payload for a submitted exam attempt is *reported* while the
  submitted record survives, and a correction lands as a new record referencing the
  original; a concurrent favourite add survives while a remove that saw the add still
  removes; scheduler state converges only when derived by replaying the event union;
  a theme chosen on one device and a language chosen on the other both survive
  per-field, where whole-object LWW silently reverts one; unclassified keys are withheld
  from the projection. DP-23 left one question open and F0 answers it: **concurrent add
  and remove resolve to add-wins.** The harness also corrected itself — the per-field
  merge originally reported winners as `local`/`remote`, so its own result flipped with
  argument order; it now records the winning device, which is the only form two devices
  could compare. **Established:** the rules. **Not established:** anything about real
  sync — it is a simulation on synthetic histories (DP-24: no real learner-usage data in
  the repository), no server is contacted, and F2 still owes the engine.

- **C1 lands: every exam paper now records where it came from, whether its key is
  trustworthy, and whether it may be redistributed — as three separate facts.**
  `docs/v1.1.0/exam-provenance.schema.json` (JSON Schema draft 2020-12) and
  `scripts/validate_exam_provenance.py` (stdlib-only, `--write` / `--check`) generate and
  gate `docs/v1.1.0/exam-provenance-registry.json`: 106 records, one per audited paper,
  carrying `provenance`, `verification` and `copyright` in three distinct blocks so none
  can be implied by another (`CONTENT_QUALITY_PLAN.md` §3). What the data actually says,
  recorded rather than smoothed: **reliability official 0 / repost 106 / unknown 0** —
  `scripts/audit_exam_provenance.py` has never marked a `verified-primary` source, so
  nothing is called official; **verification curated_verified 69 /
  source_transcription_unverified 31 / incomplete_stimulus 6**, every value re-derived
  from `data/exam-curated-keys.json` rather than typed, with `curated_verified` accepted
  only while that file still holds a well-formed `promptSha256` and `optionsSha256` for
  each scorable question; **copyright unknown 106, clearable 0** — redistribution status
  is now recorded for every paper and not one is assumed cleared, which is what §10
  asked for. `school` stays absent (DP-26 is a proposal, and there is no metadata behind
  it), `modifications` is `unknown` rather than a filler `none`, and `reposted` never
  reads as permission: `cleared` or `not-cleared` requires recorded `evidence`, `unknown`
  may not carry any, and a reliability claim requires a source. The registry is pinned to
  its inputs by SHA-256, so a change to the provenance audit or the curated keys without
  a rebuild fails the gate instead of passing quietly. `tests/test_exam_provenance.py`
  runs the committed gate, pins the validator's enums to the schema file, and mutates a
  known-good registry 20 times — fabricated paper, dropped paper, tampered region, forged
  year, non-ISO date, unknown field, duplicate id, typed-in summary count, stale input
  hash, curated claim with no keys behind it — requiring each to produce a named failure.
  The schema is also validated by a real draft 2020-12 implementation (declared in
  `tests/requirements.txt` so CI runs it too); that check found two genuine defects while
  the schema was being written. No workflow change: the gate runs from the ordinary
  Python suite. **C1 does not make any paper distributable** — `clearableForRedistribution`
  is 0 and stays 0 until rights evidence exists.

- **Documented Phase A state re-measured against the tree, and the prose corrected to match it.** Every
  evidence cell in `docs/phase-a/PHASE_A_TASK_REGISTER.md` and every status statement in
  `docs/phase-a/PHASE_A_REPORT.md` and `docs/v1.1.0/ROADMAP_V1.1.0.md` was re-read against a live
  measurement on head `451b561` rather than against itself. Four things had drifted while the PR #121
  threads were being answered: the register's A11.3 cell claimed **16** static-reasoned sites where
  `sec01-innerhtml-register.json` `verificationSummary` and `tests/sec01-html-escaping.test.js` (15)
  both say **18**; the A11.4 cell claimed only **6** invariant tests and a Node list of
  1235/1230/5/0 where `tests/sec01-invariants.test.mjs` now holds **13** (19 across the pair with
  `tests/sec01-static-interpolations.test.mjs` (6)) and the Node list is **1255/1250/5/0**; the A5 cell quoted 23 and 24 tests for the fault-matrix and learner-stores suites
  where `grep -c "^test("` gives **22** and **25**; and the report and
  roadmap still described `createApp` as a 2,941-line closure with A4 not started, 7 allowlisted import
  cycles, 32 sinks and 16 static-reasoned sites, where `src/app/app/main.js` is **1,149 lines** with
  `createApp` at line 34, `src/app/modules.json` orders **64** modules, `KNOWN_CYCLES` is empty
  (**0 reviewed import cycles**), and the register carries **33** `innerHTML` sites plus 1 `otherSink`.
  Corrections are append-dated — §34 appended to the report, a 2026-12-19 Phase A status block added to
  the roadmap after the 2026-12-05 one, a new entry in the register's append-only log — so the earlier
  records still say what was true at head `1ce61f8`. **A11.4 is unchanged as shipped**: 339 slots,
  280/339 proved (36 number / 155 literal / 36 escaped / 51 trusted / 2 fixed), 41 written `EXCEPTIONS`,
  the scanner fix, the original six invariant tests and both negative controls. Nothing here changes a
  status: Phase A stays **PARTIAL**, its exit stays **unclaimed**, and A1.4/DEF-04, A2.3 and A2.4 stay
  BLOCKED on owner-side log, assistive-technology and device access — no device, screen-reader or
  manual-layer result is claimed, simulated or emulated anywhere in the corrected text.

- **Every PR #121 review thread is answered with evidence, and the answers are checked.** Five
  threads were open on #121 and all five were real. (1) `voiceIsOnDevice()` read an *absent*
  `localService` as "on-device", which let the app assert a locality it had no evidence for; it now
  requires the literal `true`, so a voice that cannot attest that it stays on the device is not
  offered at all — `tests/pronunciation.test.mjs` (16) pins `true` / `false` / missing / a non-boolean
  and the `pickVoice` refusal that follows, and the readiness counts no longer claim an unattested
  voice as on-device. (2) `mode: 'off'` hid the exam clock's readout *and* the only pause control, on
  a clock that still expires and still auto-submits; the pause/resume button is now part of the bar
  in every mode, and `tests/exam-clock.test.mjs` (22) starts a hidden one-minute attempt, pauses it
  past the deadline and asserts that nothing expires, then resumes and asserts that the paper does
  submit. (3) `importFile()` cleared the active session and swapped every in-memory store *before*
  `commitLearnerImport()`, so a quota refusal or a cross-tab conflict destroyed the session the
  learner was in the middle of for an import that never happened; the values are now computed into
  locals, committed, and only then applied — `tests/file-actions.test.mjs` (32) covers a refused
  write and a conflict raised from inside the confirmation dialog, and the pre-existing success case
  still clears the session exactly once. (4) the search highlighter built its RegExp from the raw
  query and ran it over the raw row while the filter matched on `normalize()`d text, so a query typed
  without diacritics ranked a row and marked nothing; both sides now share one normalisation (NFD,
  combining marks dropped, `đ` → `d`, lowercased) and the match is mapped back onto the original
  string through a per-character offset table, so the learner still reads exactly what is stored —
  `tests/search-view.test.mjs` (22), including the negative control that a query the filter rejects
  marks nothing. (5) `readiness_counts.py` counted the Python skips inside `unit['pass']` while
  `count_cell` subtracted them a second time, so `unmeasured` went negative and the row would have
  gone red the first time anything skipped; the pass count now excludes skips, a green run needs
  `pass + skipped` to reach the declaration, the numerator is the measured pass count rather than the
  declaration, and `tests/test_readiness_counts_generation.py` (16) asserts the
  `pass + skipped + fail + unmeasured = declared` identity on a row that skips, with the old
  skip-inclusive numerator fed back in as a negative control. Each of the four code fixes was mutated
  back out and its own suite went red.

- **Every PR #120 review thread is answered with evidence, and the answers are checked.**
  The 76 threads on #120 are resolved one at a time, each after its own verification: the fix is
  present in the tree, a named regression suite passes, and the fix mutated back out makes that
  suite fail. Fifty of the findings got a new or strengthened case in this pass — eleven had a code
  change with nothing that would fail without it (`T11`, `T16`, `T22`, `T24`, `T26`, `T33`, `T34`,
  `T37`, `T41`, `T42`, `T68`) — and two tests were found to be unable to fail and were fixed rather
  than counted: the English `#accent-help` assertion read `help.textContent`, which is always `""`
  in the settings fixture, and the `T23` privacy claim had no assertion at all. The ledger gains the
  `T6`/`T70` row it was missing for the PRIVACY two-key split.

- **The four owner decisions are recorded where the plans read them.** DP-17 (prototype A approved
  for exam setup; other flows need 2–3 prototypes plus comparative task and accessibility benchmarks
  before an autonomous evidence-based choice), DP-19 (A–D release-blocking, E release-optional but
  fully implemented, F mandatory-gated), DP-29 (one product across Web/Android/Windows,
  offline-first, optional accounts, opt-in sync) and DP-04 (Redmi 13C target; API level and RAM are
  unknown and are requested rather than assumed) now appear in `DECISIONS_PENDING.md` as decisions,
  in `ROADMAP_V1.1.0.md` §7 as the owner's split rather than a recommendation, and in
  `RISK_REGISTER.md` as the outstanding input instead of a pending choice.

- **A setting is only set when the store has it.** `learnerStores.persist()` returns false for an unavailable
  store, a quota refusal, or a cross-tab conflict; `setSpeechAccent()`, `setPreference()`,
  `setVersionChannel()` and `setKeyboardShortcuts()` mutated `prefs`, called it, and returned `true` anyway — so
  the Settings handler took its success path and redrew a value that existed only in memory, and after a reload
  the switch was back where it started. They now route through `applyPreference({ prefs, key, value, persist,
  readStored })`, which returns the real result and, on failure, adopts **what the store holds** rather than
  restoring the value this call replaced: on a conflict `persist()` has already reloaded the other tab's newer
  data, and putting this tab's rejected choice back on top of it would overwrite that tab's accepted state on
  screen. `tests/core-invariants.test.js` (15) pins the four shapes — accepted, refused, conflict-adopts-the-
  newer-value, unreadable store keeps the previous value — plus the deliberate rule that a `persist()` which
  reports nothing (`undefined`) counts as success, because reading that as a failure would turn every ordinary
  save into an error toast. `tests/static-app.test.js` (158) pins the wiring, and `readStored` was reviewed into
  the `createApp` declaration ratchet with its reason rather than the ratchet being loosened.

- **The privacy document stopped describing two keys with one schema.** PRIVACY.md said both
  `chuyen-anh.prefs.v1` and `chuyen-anh.signals.v1` "only hold word ids and counters". They do not: the
  preferences key holds settings — component switches, session size, release channel, accent, the *Hear the word*
  opt-in — and contains no word id at all, while the signals key holds dismissal keys, the evidence fingerprint a
  dismissal is bound to, and timestamps. Both summaries (Vietnamese and English) now state each payload
  separately, including which one travels in the backup and which does not, and a case in
  `tests/static-app.test.js` (158) refuses the merged claim in either language.

- **One interval per live exam, not one per screen.** `startClockTicker()` kept a single `setInterval` and a
  single "currently ticking session" variable, so opening a second paper cancelled the first paper's deadline:
  the ticker advanced only the session it remembered, the first countdown froze, and the learner saw a stale
  clock on a paper that was still due. `src/app/exam/exam-clock.js` now exports `createClockRegistry()` — one
  interval per session, `sync()` rebinds a live session's closure without stacking a second timer, `stop()` is
  inert for an unknown session, `stopAll()` releases every handle — and `src/app/exam/exam-view.js` feeds it the
  injected `timers`, so the registry is testable without a browser. `tests/exam-clock.test.mjs` (22) gained the
  registry unit test and a view test that starts paper A at one minute, opens and starts paper B at forty
  seconds, ticks both past A's deadline, and asserts exactly one expiry toast with B's readout still counting.
  Injecting the old `stopAll()` back into `startClockTicker` turns that test red, which is how the fix was
  shown to be load-bearing rather than decorative.

- **An import prompt has to name everything the import replaces.** `describeLocalProgress()` documented that
  it counted "every store the import replaces" and counted five of nine: the commit also writes preferences,
  the streak, the study configuration and earned badges. A learner whose only local state was a configured
  session size or a seven-day streak got **no prompt**, and the sentence that did appear promised "nothing will
  be lost" seconds before those values were overwritten. It now counts `settings`, `streak`, `badges` and
  `studyConfig` — and counts them only for the blocks the payload actually carries, because an older backup
  without a `study` block genuinely does not overwrite study settings, and prompting for it would teach learners
  to click through the warning that matters. Both confirmation sentences name the parts. Pinned by
  `tests/backup-preview.test.mjs` (14): defaults are not customisation, one changed preference is, a lone
  streak is, and a file without optional blocks threatens nothing.

- **The write baseline has to be taken before the dialog, not after it.** `commitLearnerImport()` built its own
  staging, so the "what was there before I overwrote it?" snapshot happened *after* `confirm()` returned.
  `confirm()` blocks one tab and nothing else: a second tab keeps studying while the dialog is open, its
  just-written value became the baseline, the conflict check compared the import against the data it was about
  to replace, found no conflict, and committed the stale snapshot over newer work. The `conflict` result existed
  in the code and was unreachable in practice. `createWriteStaging()` now exposes `preload(keys)`,
  `importFile()` preloads every key the commit touches before showing the dialog, and
  `commitLearnerImport(realStorage, state, prebuiltStaging)` accepts that staging.
  `tests/learner-import.test.mjs` (7) asserts the race is reported as `committed: 'conflict'` with the other
  tab's newer value still in storage, and that without the pre-dialog baseline the same race commits
  successfully; neutering `preload` turns the suite red.

- **A gate that cannot read GitHub must say so instead of reporting a missing release.**
  `app_release_gate.py` took the repository name from `GITHUB_REPOSITORY` alone, which exists only on a runner:
  in a plain shell every lookup ran against an empty name and the gate declared `v1.0.0` — a published release —
  "not declared uniquely, or not a published release", then refused the `/preview/` staging that DP-36 exists to
  allow. `resolve_repo()` now falls back to the `origin` remote and the gate prints its reach before deciding
  (`release state read from coderunknow/Chuyen-Anh (git remote origin; gh api)`). Two mutants were killed
  (ignore the runner env, resolve nothing). The gate command in the readiness checklist moved 127 → **136 OK**
  with those cases, and the hand-ticked row was raised to match: while it still said 127,
  `tests/test_readiness_hand_ticked_rows.py` failed inside `--write`'s own measurement, so the generated blocks
  recorded `unittest **FAILED**` — and the two changelog consistency tests refuse a FAILED clause, so no amount
  of re-measuring could converge. The stale hand-ticked row had to be fixed by hand first.

- **One assertion was measuring bundle order, not code.** `tests/static-app.test.js` found the session timer by
  slicing the built script between `function startTimer(` and `function tick(`. Adding an import to
  `exam-view.js` changed the bundle's topological order, `function tick(` moved ahead of `function startTimer(`,
  the slice became an empty string, and the test reported zero `setInterval` calls in an intact timer. It
  extracts the body by counting braces now and asserts the property it means.

- **The Firefox touch-target red was a coin flip, and the harness that reported it printed a number that
  contradicted itself.** `browser (firefox shard 5)` failed on `#exam-timer-minutes keeps a 44px touch target
  (got 44)` — the assertion compared the raw bounding box and the message rounded it, so the annotation read
  as a value satisfying the bar it had just missed (the raw height was somewhere in [43.5, 44): a range, not a
  measurement, and the only channel this repository has for hosted failures). The same line, the same suite and
  the **same `index.html`** had passed on the previous head, which makes this a bar with no margin rather than a
  Firefox bug: `min-height: 44px` was already declared and the engine's intrinsic sizing for a single-line
  `input[type=number]` under-rendered it. Fixed by giving the height somewhere to land — `padding: 0.8rem
  0.6rem` puts the box near 46 px from its own content — while the bar stays 44; verified by the hosted matrix
  on all three engines (`browser (firefox/webkit/chromium shard 5): success`, 16 of 17 jobs green). Two
  copies of the same habit were found in the WCAG gate while hunting it, and both were worse: the rounding was
  in the *compared* value, so `Math.round(box.width)` feeding `target.width >= 24` lets a 23.6 px target pass
  WCAG 2.5.8, and `Math.round(ratio * 100) / 100` feeding `row.ratio >= 4.5` lets a true 4.495:1 pass WCAG 1.4.3
  in a file that had already been rewritten once over a 4.46:1 highlight. Both compare raw now, and the reflow
  artifact records how much margin the pass had (`rawMinHeight: 34`, `marginAboveBar: 10`) because a target
  sitting exactly on a bar is a future red on a machine nobody has run on yet. `tests/harness-report-fidelity.test.mjs`
  (6) scans this repository's own harnesses for a measurement that is both rounded and compared, with the two
  historical shapes kept as fixtures so the scanner cannot silently stop matching; `SuiteRunCoverageTests` in
  `tests/test_ci_workflow_integrity.py` closes the adjacent gap that a suite file no workflow names is coverage
  that does not exist (83 suites today).

- **Three rounds cannot estimate a spread, so `distinguishableFromNoise` was a coin flip wearing a verdict.**
  Four artifacts of `scripts/perf_ab_render_latency.mjs`, all comparing the same two builds (`c26f1711fb9a…` →
  `8454b1a524d4…`), disagree with each other: the search-keystroke series read **+3.0% against a 2.5% spread and
  was reported as separated from noise** at `e7f4088`, **+2.7% against 8.2%** (not separated) in this round's
  first run, **nothing separated at all** in the hosted re-measure on `fe3f05a`, and **−6.7% against 17.4%**
  in the run that followed. Across the 40 recorded series before this change the three-round `noisePct` had
  median **5.95**, p75 **13.0**, max **26.8**, while `|medianShiftPct|` had median **2.4** — five series were
  called distinguishable and one of those five rested on a 3.0% shift against a 2.5% estimate. So `verdict()`
  now compares against `max(spreadBefore, spreadAfter, --noise-floor)` with the floor defaulting to **6** (the
  recorded median, not a picked number), the artifact keeps `measuredNoisePct` beside `noisePct` so the floor is
  auditable, and `--noise-floor 0` recovers the old semantics. Eleven cases in
  `tests/perf-ab-render-latency.test.mjs` cover both directions: the historical flip must now read *not
  measurable*, and a genuine 12% shift must still read measurable — a floor that swallowed everything would be
  a green light, not a conservative gate. **Consequence for this branch's own claims:** the +3.0% search
  keystroke cost quoted in the recall round is retracted as unmeasurable on this instrument; what remains is
  the isolated Node benchmark (exact headwords 1.117x, reordered 1.245x against a 1.30x ceiling), which is a
  direct measurement of the matcher rather than an end-to-end browser A/B.


- **The offline switch probe asked about a key no worker ever writes, and the test could not tell.** The
  channel switch's refusal is decided from CacheStorage, and the view first asked about `plan.href` — a
  directory (`preview/`, `../`), which is right for a link and wrong for a cache: `service-worker.js` stores
  the document under `new URL('index.html', scopeUrl)`, so a learner who had opened the other build and then
  lost the network was told it had never been downloaded. `planChannelSwitch` now carries `cacheKeys`
  (document form first, then directory, deduplicated, all relative) from a pure `cacheKeysFor`, the view
  probes every key, and the unit test fakes the lookup the way the worker writes it — response only for
  `…/preview/index.html` — with a mutation control that fails (`not ok 48`) if the single-key probe comes
  back. The lesson recorded in `AGENTS_LOG.md` item 21: a stub that ignores its argument proves only that
  something was called.

- **A measurement generator that exits 0 on a run that did not happen, found by being interrupted.**
  `scripts/perf_exam_soak.mjs` records `soakError` in its artifact but set a non-zero exit code only for
  page errors, so the soak interrupted during this round's evidence pass wrote
  `docs/perf/PERF_EXAM_SOAK_PHASE_A.json` with no soak block, still naming `soakMinutes: 30`, and exited 0
  — which the re-measure job's `record()` wrapper would have accepted and bound to a new build. It now
  refuses a soak with zero cycles, a soak shorter than its requested window, or any failed soak action, and
  the exit code covers `soakError`; the artifact is still written, because the numbers are the diagnosis.
  `tests/soak-window-guard.test.mjs` (7) pins it with negative controls, including the vacuous-guard case
  (rename the assignment, leave the exit check reading a field nothing sets) that a first version of the
  test missed. Related: `scripts/.final-evidence-pass.sh` measured against a baseline build kept outside the
  repository root, which no fresh sandbox has — `dde95a9` is outside this shallow clone and the `v1.0.0`
  release asset sits on a host the sandbox cannot reach — so it now takes the baseline from the environment
  and refuses with the recipe instead of comparing against nothing. **This round's A/B artifacts therefore use
  `HEAD^1` as the baseline, the same default the hosted re-measure job uses, and answer "did this change
  regress anything"; they are not comparable with the December series measured against `dde95a9`, and no
  number is quoted across that boundary.** Against the build immediately before it, page boot
  184.49 → 183.62 ms, exam open 60.81 → 60.25 ms, node parse 46.72 → 47.35 ms, redraw path
  15.23 → 14.73 ms: none distinguishable from noise, so this round makes no performance claim.

- **One rule of this codebase was broken by the work, recorded here rather than quietly repaired, and
  then closed honestly.** Three feature rounds in a row changed `index.html` (pronunciation, the exam
  clock, archive interning) without re-measuring the artifacts bound to it, so
  `scripts/evidence_manifest.py --check` reached **22 findings across 12 artifacts** and the hosted
  `checks` job failed at that step. Every generator was re-run against the current build — including the
  30-minute exam soak — and only then was `docs/evidence/MANIFEST.json` re-bound: it now reports
  **0 failures, 0 unbound**. Re-recording a binding for an artifact that was not re-measured is exactly
  what the gate exists to catch, so it was not done; the round that hid it is this one's history, not its
  method. `checks` is green at `5c04681`; the browser matrix was not, because `browser (firefox shard 5)`
  failed `tests/browser-exam-clock.cjs`'s axe phase (`color-contrast (4)` on three timed-view selectors)
  while chromium and webkit passed the same suite on the same ref — recorded in `AGENTS_LOG.md` item 17 as
  an open question with candidate causes, and **closed in item 18 as a harness bug rather than a colour
  one**: the phase audited the view while `.content > *` was still animating `opacity: 0 → 1`, and pausing
  those animations at half duration reproduces the identical four nodes and ratios (3.89 / 3.91 / 3.89 /
  3.89) in chromium. The audit now waits for the fade to settle and asserts that it did; no axe rule was
  demoted, no selector excluded, and `src/styles` was not touched, because the palette was never the
  problem.

### Tests quoted below

`scripts/readiness_counts.py` regenerates this block and the figures in
`audit/v100/FINAL_READINESS_CHECKLIST.md` from a live run, so they cannot drift.

### What was NOT tested, and why it is not a blocker

- The signal panel was never rendered in a browser with its switch turned **on**: the
  default is off, and every functional browser scenario runs at defaults. The panel's HTML is
  covered by `tests/dashboard-view.test.mjs` (a DOM shim); axe sees it only in the states the
  gate constructs.
- Turning the heatmap, the XP/badge panels or the spotlight off in Settings is tested at the
  module level only. **Pronunciation is the exception**: `tests/browser-speech.cjs` turns it on
  and off through the real Settings page in a real browser, and the WCAG gate now boots every
  audited state with it on (32 states, including Settings with the accent picker visible, the same
  page with it gone, and a Tra cứu result list at 320 px — the state that found a shipped
  favourite-toggle defect, below).
- `tests/a11y-wcag22-gate.cjs` and `tests/browser-learning.cjs` both pass on the shipped build of
  this branch: 32 audited states, 156 non-text contrast measurements and 649 axe-undecidable text
  runs measured from painted pixels (0 failing), plus 6 + 46 style-derived search-highlight
  measurements (Latin and Vietnamese queries), and 35 learning phases in 368.1 s on Chromium 133. Firefox and WebKit are genuinely unavailable in this sandbox, so the three-engine matrix
  runs hosted only — the local numbers above are Chromium-only evidence, not a substitute.
- No screen reader was used (DP-24): the visually-hidden activity table and the signal
  rows have no AT output recorded.
- No real device run: Safari, iOS and Android WebView are untested, so the offline
  behaviour of the new `chuyen-anh.signals.v1` store on those engines is unverified.
- No soak or memory observation on the new panel; the dismiss-store write is per tap and
  was not measured.
- Legacy payloads were constructed, not captured: there is no dump of a real
  `v1.0.0` `chuyen-anh.prefs.v1` block, only the shape the old `sanitizePrefs` produced.
- **The prose guard grew to re-measure suite sizes, and its first catch was its own changelog.**
  `tests/evidence-prose-consistency.test.mjs` (10) gained `quotedSuiteSizes`, `declaredSuiteSizes` and
  `sizeDisagreements`: the changelog cites `` `tests/x.test.mjs` (N) `` by hand, while the checklist's Node row is
  regenerated from real runs, so a prose number that has stopped matching the row is a sentence about a suite that
  is no longer that size. Against this tree it flagged **`release-channels.test.mjs`: prose says 10, the generated
  row declares 11** — the file had grown and nothing noticed. The scan is scoped to the section under review on
  purpose: an older entry recorded a suite's size *as added*, and rewriting those would turn a changelog into a
  mirror. It also failed loudly while being written, because a guard scoped to a `## [Unreleased]` heading matched
  nothing in a file whose headings read `## Unreleased (v1.1.0-beta1) — …`; the vacuity assertion
  `expected the current section to cite suite sizes, found 0` is what said the brand-new guard was inert.
  It is the same rule this PR has been applying to gates all week, pointed at the checker: **a check that
  inspects nothing must fail rather than pass**, which is why every consistency test here carries a floor
  assertion on how much it found.

- **Release staging could not have worked, and no test could see it because nothing ran it.** CodeRabbit's
  re-review of `scripts/stage_pages_site.py` produced three findings, all three confirmed at the command line.
  (1) `fetch_stable_file()` called `gh api repos/…/contents/{path} -f ref={tag}`; gh switches any request with
  added parameters to **POST**, which for that path is the create-a-file endpoint — `gh api --help` says so, and
  live the call returned `{"message": "Not Found"}` for a file that exists. (2) `fetch_tree_ids()` asked for
  `git/trees/{tag}` without `recursive=1`, so `assets/pwa-icon.svg` was never in the map the fetched bytes are
  verified against; measured on `v1.0.0`: 35 entries, **zero** paths containing a slash. (3) The one that made
  the other two academic: `write_stable()` required the *current build's* four-file set from the *published
  stable* tag, and `v1.0.0`, tagged 2026-11-30, publishes only `index.html` of the four
  (`git/trees/v1.0.0?recursive=1`: 712 entries, exactly one of them). So every preview staging attempt was
  doomed before it started, and `deploy.yml` asserted `expected=8` on top of it. Fixing those exposed a fourth
  bug none of them had reached: the raw **contents** transport is not byte-exact. For the tagged `index.html`
  (blob `8e0b2a97…`, 28,279,108 bytes) it returned **28,279,060** bytes hashing to `e2ede012…` — 48 CR bytes
  normalised away — while the JSON path returned nothing at all, because `.content` is null above GitHub's
  inline size limit. Reads now go to `git/blobs/{sha}` with `Accept: application/vnd.github.raw`, which returned
  28,279,108 bytes hashing to exactly the id the tagged tree named. `write_stable` now derives the root's file
  set from the tag (`index.html` mandatory; manifest, worker and icon all-or-nothing, because a half-installed
  PWA at the site root is worse than a refused staging), returns it, and `main()` sizes its artifact count from
  what it got. Verification also happens **before any write**: the old loop wrote each file as it checked, so a
  late failure left a partial root on disk. The `deploy.yml`/`pages-smoke.yml` steps that reach GitHub now map
  `GH_TOKEN` (measured: with the token, `GITHUB_TOKEN` and the gh config removed, `gh api user` refuses), the
  staging tripwire asserts this build's four files under `/preview/` instead of a total copied from the wrong
  side of the stable/build distinction, and `newest_published_stable()` parses **every** page of
  `gh api --paginate` output — a multi-page release list used to raise "Extra data", return None, and hold the
  whole preview publish. `tests/test_stage_pages_site.py` (22) now drives the real `gh`-invoking functions
  through a recorded-argv shim instead of only an injected map, and `tests/test_deploy_gate.py` gained the
  general rule behind the single-step check that had left two unauthenticated steps unnoticed. Verified live:
  preview staging against the real `v1.0.0` exits 0 with `index.html` declaring `v1.0.0` at the root and this
  build's four files under `preview/`; app mode stages exactly four; `v1.0.0-rc11` and an unknown tag are refused
  in complete sentences.

- **A phrase-only device was told "nothing will be lost" seconds before its phrase practice was deleted.**
  The backup-import gate asked only about `state.progress`: `localTouched` walked the flashcard rows, and
  `importNeedsConfirmation` prompts when `localTouched > 0`. But the commit below that gate writes progress,
  prefs, favourites, history, streak, study settings, flags, badges **and phrase progress** — its own comment
  said so, in the same function, three lines above the counter that ignored it. A learner whose only work was
  phrase practice got no prompt, and the fallback sentence read "This device has no studied words yet, so
  nothing will be lost." `describeLocalProgress(state)` now counts every store the commit replaces
  (`touched`, `phrases`, `favorites`, `flagged`, `history` → `affected`), the gate keys on `affected`, and the
  confirmation names what will actually go: `Máy này đang có 1 cụm từ sẽ bị thay thế` / a listed English
  sentence. The file side already reported `phrases`; the message never showed it, so both halves of that
  comparison were missing. The empty-device rule is unchanged — no prompt when nothing exists, because prompting
  on nothing is what trains learners to click through the warning that matters — and the legacy `localTouched`
  shorthand still prompts on its own, so no caller can regress by passing the old shape. Controls: reverting
  the call site to the single-store check makes the new `tests/file-actions.test.mjs` (32) case fail;
  `tests/backup-preview.test.mjs` (14) pins the phrase-only, mixed-store, empty-device and Set/array/object
  shape cases. **Hosted CI then caught what this sandbox cannot run**: `browser (chromium shard 3)` failed on
  `tests/browser-learning.cjs`, which asserted the old sentence verbatim
  (`Máy này đang có N từ đã học sẽ bị thay thế`) and met the new one
  (`… 1 từ đã học và 2 từ yêu thích sẽ bị thay thế`). The scenario is precisely the case the fix targets — a
  device holding studied words *and* starred favourites — so its assertion now derives both counts from
  `localStorage` rather than hard-coding a phrase, and requires the sentence to stay a question. Editing that
  suite shifts `scripts/shard_browser_suite.mjs`'s `LAYOUT` anchors by nine lines, which its own
  `--check` reports; both were updated and the shards regenerated.

- **Leaving an exam paper used to cancel its deadline; a count-up attempt could not be started at all; and
  the countdown warnings could be skipped entirely.** Four findings from the re-review of
  `src/app/exam/exam-view.js`, all confirmed in the code. (1) The ticker's detach guard
  (`region.isConnected === false`) stopped the *whole* interval, so a learner who went back to the archive
  mid-paper never had the attempt submitted at `00:00` — no result was saved unless they reopened the paper
  and a fresh tick ran; it also froze the visible clock while the attempt stayed resumable, which is free
  thinking time rather than a deadline. Painting is now gated on visibility while the deadline stays live, so
  expiry off-screen saves the attempt without touching a detached node, and the interval releases itself once
  the attempt is over. (2) Expiry was only ever checked by a tick: an answer recorded in the interval before
  the next tick was applied and graded as though it arrived on time, and **Pause** on an expired clock froze
  it and cancelled the very tick that would have submitted the paper. One `deadlinePassed()` check now runs
  before a choice, a typed answer, or a pause changes session state, and it submits instead of applying — a
  click made *before* the deadline still counts. (3) The two-minute and thirty-second warnings compared
  `state.remaining === 120` / `=== 30`: on a one-second tick, elapsed 179 gives 121 and elapsed 181 gives
  119, so the exact value is walked past and neither warning was announced; on a throttled background tab a
  jump from 130 to 20 crossed both lines and announced neither. They are threshold crossings now, checked in
  urgency order, with the once-only flags preserved. (4) Count-up mode validated a field it had itself
  disabled: type `900` in countdown, switch to elapsed — which greys the duration out — and Start refused
  with "Duration must be a whole number of minutes from 1 to 360", pointing at an input that cannot be
  corrected without switching modes back. Count-up has no deadline, so it now takes the same derived default
  the setup screen advertises, while countdown and hidden-clock keep the full range check (asserted, so the
  relaxation cannot leak into the modes that honour a deadline). `tests/exam-clock.test.mjs` (22) drives all
  four through the injected clock, and five single-line mutations of the fixes — equality thresholds,
  validating the disabled field, no pause guard, the old detach guard, no answer guard — each fail the suite.
  The review's fifth finding, `tests/browser-exam-clock.cjs` leaving its fixture server listening when the
  browser never launched, was also real: `serve()` binds before `launchSelectedBrowser()`, and a launch
  rejection skipped the cleanup entirely, so the process stayed alive on an open listener. Controlled here by
  running the suite against a stub `playwright-core` whose launch rejects: before the change the run never
  ended (25 s until killed, which is a CI shard sitting until its job timeout with no diagnosis), after it the
  process exits `1` in about 0.1 s printing `stage=start: fake: no chromium in this sandbox`, with no
  listener left. The browser teardown is now independent of the server close, and a failing `browser.close()`
  can no longer strand the port.

- **A pronunciation button was a network round trip, while the settings screen promised it was not.** The
  English interface says *"the app never downloads audio — it uses the voices already on your device"*, and
  `pickVoice` selected whatever the engine listed first for the accent. Chromium lists its **Google** voices
  first and marks them `localService: false`: they synthesise on a server, so pressing the speaker sent the
  headword and the example sentence off the device. `voiceIsOnDevice()` is now a first-class rule (an absent
  flag counts as on-device — Safari and Firefox do not implement it, and treating unknown as remote would
  silence pronunciation), `pickVoice` prefers an exact-match local voice over an exact-match remote one and
  does the same for the language fallback, and `speechReadiness()` reports `onDevice` and `remote` separately
  so the settings panel can say what the device actually offers. The remote voice is still *reachable* as a
  fallback, deliberately: a Chrome install with no local English voice would otherwise stop speaking, and
  leaving `utterance.voice` unset does not protect anything either — the engine resolves `lang` itself and
  can land on the same remote voice. What changed is that the app no longer *chooses* it, and the learner is
  told when choosing is impossible: a device whose only matching voice is network-backed now reads *"The only
  voice that matches this accent is a browser network voice: reading aloud sends the text to that service."*
  `tests/pronunciation.test.mjs` (16) pins the preference, the fallback, the absent-flag control and the
  counts, plus the two refusals that arrive after the click: an engine that rejects the request once
  `speak()` has already returned true (the `error` event on the utterance itself), and a scope bound twice
  by one click — two handlers, two cancel-and-speak sequences, the second cutting the first off mid-word.
  `tests/settings-view.test.mjs` (55) covers the disclosure and asserts a mixed list still gets the
  count sentence, so the warning cannot fire where it would be wrong.

- **The interned-archive audit could not see a paper that was replaced by a duplicate of its neighbour.**
  `verifyInternedRoundTrip` walked the shipped records and compared each against
  `data/exam-answer-keys.json`. Overwrite `2022/binh-phuoc/so` with a copy of `2022/an-giang/so` and the block
  still holds 106 records, both copies of an-giang match their source on every field, and binh-phuoc is never
  asked about — `ok` stays true and `papers` stays 106. The same blind spot hid a dropped paper, because the
  count was reported without anything to compare it to. The comparison is now bidirectional: duplicate ids
  are rejected on either side, every source id absent from the block is named, and the result carries
  `sourcePapers` next to `papers` so a gap is arithmetic rather than prose. `tests/exam-archive-interning.test.mjs`
  (15) adds both cases with the counts asserted at the values the damage cannot change, and the shipped page
  passes unchanged — the block and the source do agree today; the audit simply could not have proved it.

- **The a11y gate's background probe ignored the surface it was measuring, and both the review finding and my
  first correction of it were wrong about what that cost.** `opaqueBehind()` composited translucent layers
  onto an accumulator initialised to **white** and then called `over(acc, ancestor)` on reaching the first
  opaque ancestor; an opaque first operand absorbs the second, so the ancestor it had just found was
  discarded. The defect is structural. The arithmetic in the finding was not: it cited
  `src/styles/app.css:5` (`--surface: #fffefa`) and expected [219.48, 208.16, 247.6], while the beta5 design
  system re-declares the palette at line 676 with `--surface: #ffffff` and `--text: #0f1b33`, and the ink in
  the committed evidence is [15, 27, 51] — that second block. My follow-up then claimed the fix changed no
  number because the surface really is white. The re-measured artifact (2564085) settles it: of 52 highlight
  rows, **31 sit on `#ffffff`** (normal rows, where the corrected answer and the white-composited answer are
  the same [219, 209, 251]) and **21 sit on `#f5f7fb`** (archived rows, which take the page background rather
  than a surface), and for all 21 the corrected background is [212, 203, 248] — different on every channel.
  Contrast is 11.17:1 there against 11.87:1, so nothing crossed the AA bar either way; this is measurement
  integrity, not a pass/fail flip, and it is exactly why the probe has to be right before a theme makes it
  matter. What shipped: the walk moved to `tests/helpers/css-color.cjs` as `backgroundStack`/`compositeStack`
  (resolve the base first, then paint onto it), the gate runs every row's own `stackRaw` back through the
  helper in Node so the page-side and Node-side answers cannot drift, `report.overlayControl` records
  `{rows, whiteBases}` so the vacuous half of the page is visible in the artifact instead of silently
  skipped, and `tests/css-color-parser.test.mjs` (13) pins both surfaces arithmetically — which is the only
  reason the #fffefa pairing was worth testing at all. **The rewrite then failed hosted CI twice on wiring
  rather than arithmetic** (`ReferenceError: stackSrc is not defined` — the probe destructures its injected
  sources and two names were missing; `TypeError: (layers || []).reduceRight is not a function` — the helper
  returns `{layers, base}` and the probe passed the object where the list belonged). Both are now impossible
  here: the probe arrow is sliced out of the gate and executed against a fake style system, and a static
  guard requires every `*Src` identifier it references to appear in its destructured parameters *and* in
  `overlayArgs`.

- **`readiness_counts.py --check` could report a stale document when the real difference was its own
  environment.** Two of the suites in the measured set skip honestly when an optional dependency is missing —
  the `yaml` package resolved through `NODE_PATH`, and `tests/requirements.txt` for the telemetry gate — so a
  run in a plain shell measures `1300 pass / 7 skipped` where the committed block records CI's
  `1302 pass / 5 skipped`. The failure said "run --write", and following it would have overwritten correct
  totals with degraded ones; it happened twice in one session before the cause was obvious. The gate now
  prints what it could reach (`measure-env: node=v22.22.3, yaml=no(NODE_PATH=unset), PyYAML=no,
  playwright=no`) and, on any failure, a note saying a mismatch may be the environment rather than the
  document and to re-check in the CI-parity environment before writing. `measure_env()` treats a missing
  interpreter as an answer rather than an exception — the first version raised `FileNotFoundError` on the
  failure path of a diagnostic, which is how a reportable mismatch becomes a traceback.
  `tests/test_readiness_counts_generation.py` (14) pins both halves.

- **`checks` was failing on evidence freshness and nothing was scheduled to fix it.** The blocking
  `Check evidence manifest freshness` step hashes each artifact's *generator and declared inputs*, and
  `remeasure-evidence.yml` is the only job that re-measures them — but its `on.push.paths` listed
  `index.html` plus four script paths, so a commit that edited `tests/a11y-wcag22-gate.cjs` (which the
  manifest stores as that artifact's generator) turned the branch red with no job that could ever clear it,
  and the `::error::Pages staging refused` annotations made the healthy negative controls look like the
  cause. The filter now covers `src/**`, `api/**`, `tests/**`, `data/vocabulary.json` and `scripts/**`, and
  deliberately not `docs/phase-a/evidence/**` because that is what the job commits; the existing `needed`
  short-circuit keeps the wider filter cheap, since a push that leaves the manifest bound runs one check and
  mutates nothing. `tests/test_ci_workflow_integrity.py` (56) gains
  `test_the_push_trigger_watches_every_bound_input`, which reads the bound-input list out of
  `evidence_manifest.py`, globs it against the filter parsed from the YAML, and names every gap — verified by
  restoring the old list, which fails it. Re-running the mutation generator against the current tree produced
  byte-identical evidence (34 mutants, 34 killed, 0 survived), so the remaining staleness was the accessibility artifact,
  which needs the hosted browser.

- **`readiness_counts.py --write` reported a failure that was its own ordering.** The suites include
  `tests/evidence-prose-consistency.test.mjs`, which compares the changelog's hand-written suite sizes with
  the checklist row this script generates — so the run that *produces* the new row measures the guard against
  the old one, and any change in a suite's size landed in the documents as
  `[ ] FAIL (…, 1 fail of … declared)` describing suites that pass. It happened twice in one session. `--write`
  now renders, writes, and **re-measures until the two generated blocks stop changing** (bounded at three
  passes, and it fails loudly rather than silently if they never settle), so a committed row is always the
  result of a run taken with the rows it states already in place. The block's own header claimed "the same run
  that writes the readiness checklist's rows"; that sentence now describes the iteration, because the claim
  had to stay true.

## Unreleased (v1.1.0-beta1) — the app can say the word out loud, Settings stops throwing focus away, and the preview channel is reachable

### Added

- **The exam practice paper now runs a real clock (answer 61, closing DEF-02).** Until this change the
  shipped practice screen was the untimed one. Its own summary line read
  `Không bấm giờ · Điểm ứng dụng tạm tính…` ('Untimed · Provisional app score…'), and
  `createExamAttempt` / `examClockState` had no production call site at all — the only thing that ever
  ran them was `tests/static-app.test.js`. A new module, `src/app/exam/exam-clock.js`, is
  now the single owner of that arithmetic, and the practice view is wired to it: three modes
  (**countdown**, **count-up**, **hidden**), an adjustable duration, **pause and resume**, the remaining
  time of the **current section**, one-shot **two-minute and thirty-second** notices, and
  **automatic submission at the deadline**. Four things were decided deliberately, and **DP-37**
  records them:
  * the default duration is **derived** (60 seconds × the scorable items of that paper), because the
    offline archive stores no verified official per-section duration — and the setup screen says so in
    those words rather than presenting the number as authentic;
  * the section budgets are labelled *derived pacing*, never official timing;
  * the ticking readout is `role="timer"` with **`aria-live="off"`**, while the events (paused,
    resumed, two minutes, thirty seconds, submitted) are announced once through a polite status region:
    a live region that ticks every second would itself violate WCAG 4.1.3, and a screen-reader learner
    taking an exam under a clock must not be read 60 numbers a minute;
  * **hidden still means expired** — `mode: 'off'` hides the number but keeps the deadline, because
    answer 61 requires automatic submission to work with the timer off.
  Out-of-range durations are **refused with a reason** rather than silently clamped, and the whole
  feature is deterministic in tests because `createExamController` now takes an injected `clock` and
  `timers` (the pattern `createSessionController` already used). Two things the code does not claim:
  the clock is not a proctoring mechanism, and a stored attempt from before this change carries no
  clock, so history entries stay exactly what they were. `tests/exam-clock.test.mjs` (22) covers the
  model and the view, and a new real-browser suite `tests/browser-exam-clock.cjs` (24 checks, registered
  in `tests/run-browser-suites.sh`) proves it on the shipped page in Chromium, Firefox and WebKit: the
  page schedules its own `setInterval` (a one-minute exam really moves from `01:00` to `00:59` on wall
  time), keeps ≥44 px targets — a claim this line made on chromium evidence alone until the hosted
  matrix turned the field red on Firefox for a height the harness's own rounding had hidden (it printed
  `got 44` for a value in [43.5, 44) — below the bar, invisible in the report); the
  height now derives from padding as well as `min-height`, because Firefox under-rendered a
  single-line `input[type=number]` that already asked for 44 px — holds focus across a tick, freezes while paused even as four minutes of
  page-time pass, resumes the same clock, **submits itself at the deadline**, tells the learner it did
  so, and leaves axe WCAG 2.1 AA clean on the timed view. The deadline is reached by offsetting the
  page's own `Date.now` from inside the page rather than by emulating clocks — see **DP-37**.

- **A learner can now see and choose the release channel.** `APP_VERSION` is `v1.1.0-beta1`, and
  `src/app/core/constants.js` declares the channel versions the Settings screen names:
  `LATEST_STABLE_VERSION = 'v1.0.0'` (the site root) and `LATEST_PREVIEW_VERSION = 'v1.1.0-beta1'`
  (this build). The version-channel select used to store a word and show nothing; it now lists a
  version per channel, marks which build is actually running, and links to the other one with a
  **relative** path — `preview/` from the root, `../` from the preview directory. No hostname is
  assumed and no request is made, so the same file is correct on the project page, a custom domain, a
  local `_site`, and from `file://`. Both builds share one origin, so saved progress carries over with
  no migration (`tests/release-channels.test.mjs` 8 tests, `tests/settings-view.test.mjs` +2).

- **The evidence manifest and the workflow that refreshes it are now checked against each other.** A bound
  artifact is a promise that its numbers describe the shipped build, and nothing kept that promise: an artifact
  could be declared in `scripts/evidence_manifest.py`'s `ARTIFACTS`, pass `--check` locally against a
  hand-generated file, and appear in **no** workflow step — so the first `src/` change left it permanently
  stale and every `checks` run red until someone found the missing generator. That is what happened to this
  round's `docs/perf/SEARCH_RECALL_AB_2026-12-16.json`. The existing guard only compared *written → committed*
  inside the workflow, which cannot see an artifact the workflow never mentions. New rule
  `test_every_manifest_artifact_is_regenerated_by_the_workflow`: every declared artifact must be regenerated
  by a measure step **and** staged by the commit step. It caught a second, older instance the moment it ran —
  `a11y-wcag22-chromium.json`, written by the gate into `$A11Y_REPORT_DIR` with a name built from a template,
  appears literally nowhere. Rather than exempt it (an exemption is where the next real gap would hide), the
  guard expands the job-level `env` from the workflow text and accepts a templated output only when the
  directory matches *and* the invoked script's own source can produce that name. Negative control verified:
  deleting the recall generator line fails the test naming that artifact.

- **Shard wiring injection no longer duplicates what the prologue already installs.** `browser-learning`
  shard 2 went red on chromium, firefox **and** webkit with `dialog.accept: Cannot accept dialog which is
  already handled` — three engines agreeing is a harness fault, not flakiness. `buildPrelude` re-establishes
  fixture wiring a shard lost to the split, and it looked only at the shard body for an existing
  `page.on('dialog', …)`; once that handler moved into the prologue (which every shard carries) the prelude
  saw none and added a second listener, so both fired `accept()` and the second threw. The prelude now
  considers the prologue. It also matches **code, not comments**: an explanatory comment in the suite quotes
  `page.on('dialog', …)`, and a raw string test read that prose as a registration — the same failure mode as
  trusting `if (window.caches)` because a docblock mentions it. Both directions are asserted in
  `tests/shard-browser-suite.test.mjs` (15): the real source injects nothing into any shard, and a fixture
  with the prologue registration blanked makes shards 2 and 3 inject it again.

- **Lookup finds the entry when the words arrive in the other order, and a typo is answered as a guess.**
  `searchVocabulary` required the whole query to appear in an entry's searchable text as **one contiguous
  substring**. That text is a concatenation — headword, meaning, notes, tags, examples — so it contains the
  words in exactly one order, which made `menial work` find `Menial task` and `work menial` find nothing. The
  rule is now "every term must occur somewhere in the same entry, in any order", which cannot lose a hit (a
  contiguous phrase is the special case where the terms happen to be adjacent) and gains the reordered ones.
  Measured on the shipped deck rather than asserted: `scripts/bench_search_recall.mjs` builds its query set
  from the data itself (non-adjacent term pairs, one-typo headwords, exact headwords as a control), runs both
  matchers over one shared index with alternating repetitions, and fails the run if the old rule ever loses a
  hit or the carry-over query shapes slow beyond 1.30x. `docs/perf/SEARCH_RECALL_AB_2026-12-16.json`:
  **recall 0.1114 → 0.9972** over 359 generated queries, scored against the whole embedded payload (8,852
  entries): **318 queries gained, 0 hits lost** against the old rule. Latency is timed in one Node process
  over the 913-entry `data/vocabulary.json` deck — the population the harness can hold next to a browser — so
  the two halves of this sentence are measured over different scopes, and the artifact says so in its own
  `limits`. Median per query 0.958 → 1.070 ms on exact headwords (**1.117x**) and 1.010 → 1.257 ms on
  reordered ones (**1.245x**), both inside the 1.30x ceiling that the two carry-over shapes are gated by. The
  mixed overall ratio is 1.342x: above 1.30x and deliberately *ungated*, because it is dominated by the typo
  fallback (2.944 ms, 3.013x, against a 6 ms allowance) which only runs when the exact pass found nothing.
  The fallback pass costs ~2.9 ms per
  query, which is why it is a fallback and not a second scorer: a typo is only considered when the exact pass
  found **nothing**, it only compares against headword tokens (the concatenated blob holds whole sentences,
  where one edit from a common English word is coincidence), it needs 5+ characters to guess at, it is capped
  at two edits with a bounded Levenshtein that returns `max + 1` instead of the real distance, and it
  re-applies the state/part-of-speech/favourite filters. Tolerant rows score below every exact score, so a
  near-miss can never push a real answer down. The ranking ladder is exported as `matchScore` so the ordering
  is testable rather than inferred from result order. Two things this cost that were worth knowing: a
  `terms.every(closure)` filter allocated one closure per row per keystroke over the whole deck (~25% of the
  added time — the shipped loop is closure-free), and the memoised `normalize` cache made the *old* side of
  the A/B faster on the second pass, so timings are bucketed by query kind instead of averaged (averaging a
  lookup that returns nothing against a full-deck scan is a number about nothing). Settings' lookup page now
  also says when it is guessing — `Không có kết quả chính xác — đây là những từ gần giống.` — as its own
  element rather than a suffix on the count paragraph, because that paragraph is an `aria-live` region and
  appending to it would re-announce the total on every keystroke.
  `tests/search-recall.test.mjs` (8) pins the superset property, the ladder, both bounds of the fallback, the
  filters surviving it, and a negative control proving the fixture really is a case the old rule could not
  answer.

- **Restoring a backup now says what is in it and asks before it overwrites anything.** The import path was
  destructive and blind: `importFile` parsed the file, validated it field by field, and committed progress,
  prefs, favourites, history, streak, study settings, flags, badges and phrase progress in one all-or-nothing
  step, with no summary and no confirmation. That leaves a way to lose months of work without doing anything
  wrong — a learner keeps backups from two devices and opens the older one. `src/app/storage/backup-preview.js`
  answers the question the commit never asked: *this file holds N studied words, M mastered, K favourites, and
  it was exported X days ago; this device holds P studied words that will be replaced.* Every number is read
  from the shape `validateImportPayload` already returned, not from the raw file, so the summary cannot promise
  counts the commit fails to deliver, and the module is split (`summarizeValidatedImport`) so the import path
  describes the payload it already parsed instead of parsing 4 MiB twice. Ids the deck does not know are
  reported — the validator's own `skippedUnknownIds` (DEF-01) plus the favourites the filter dropped silently —
  because a backup taken against another deck version is exactly the case worth warning about. **The prompt is
  asked about loss, not about file size**: a device with no studied words is not interrupted (nothing can be
  lost, and prompting there trains people to click through the prompt that matters), while studied local work,
  a deck mismatch, a file 7+ days old, or a *missing* export date each do prompt. Declining is a true no-op:
  the gate sits before `clearActiveSession()` and before the first assignment to `state`, so the running queue
  survives, nothing is written, and the only output is an `import-declined` telemetry row and a toast that says
  so. The one field the preview trusts that the validator does not check is `exportedAt` — it is written by the
  exporter and never validated — which is safe only because it can never *suppress* a prompt: an unparseable
  date reads as "not stale", and the loss prompt comes from a value measured on the device.
  `tests/backup-preview.test.mjs` (8) covers the counts, unknown-id reporting, every rejection reason, a future
  clock, the loss-not-size rule across four device states, and both message languages with a hole check;
  `tests/file-actions.test.mjs` (28, +4) proves against the real storage layer that declining changes no stored
  byte, clears the file input, leaves the session alone, and that an accepted import still runs the path it ran
  before the gate existed.

- **The channel row can now convert between the two builds, not just name them.** The row above was
  informational by its own admission: the select stored a word, the link was prose, and the toast said
  "version channel switched" for a control that switches nothing. `src/app/core/release-channels.js` gained
  `planChannelSwitch` — the single place allowed to decide whether a switch may happen — and
  `otherChannelId`. The rule: the move is always a **relative navigation** to the other channel's directory;
  it is refused when the target is the build already serving (`already-here`) or not a known channel
  (`unknown-channel`); and offline it is refused **only** when the target was actually looked for and found
  uncached (`offline-uncached`) — an unprobed cache reports `uncertain` rather than being treated as absent,
  because "nobody checked" is not evidence. Settings renders the channel that is not serving as a real
  `<a class="btn" href="preview/">` (or `../`), so the switch works with JavaScript off, keeps
  middle-click and copy-link, and never needs a hostname; the click handler only refuses the case that would
  land on a browser error page, probing `caches.match` for the target document at click time — not at render
  time, because the probe is asynchronous and Settings still has to render where storage is blocked. The
  select keeps its narrower job (recording which channel to follow) and now says so: the toast reads
  `Đã ghi nhớ kênh bạn theo dõi`, and the row states `Bạn đã chọn theo dõi một kênh khác với kênh đang
  chạy` when the followed channel is not the running one. All new copy is bilingual, and no request is
  made from any of it.
  Proven where it can be: `tests/release-channels.test.mjs` (11) covers the decision table including the
  tri-state cache probe, `tests/settings-view.test.mjs` (55) covers the anchor, the online no-intercept
  path, the offline refusal, the offline-but-cached go-ahead and a cache API that throws, and the new
  `tests/browser-channel-switch.cjs` stages both channel documents on one origin and asserts in a real
  browser that the click lands on `/preview/`, that the landed document marks preview as the build running
  on this device and offers `../` back, that the round trip returns to the root, and that no remote host is
  contacted and no page error is raised. It runs in the `accessibility` job on chromium rather than in the
  three-engine matrix, for a measured reason: hosting showed three loads of a 13.7 MB document add
  ~140 s to `browser (firefox shard 5)`, which already spends 417 s of its 540 s budget, and the job was
  cancelled at the timeout. Two existing assertions had to be made specific rather than left broad: a
  `/<a href="([^"]+)">/` match that stopped matching as soon as an anchor carried a second attribute, and a
  flagged-word pill check that scanned the whole page for the first `title="..."` and so latched onto the
  new anchor instead of the pill.
- **Pages can publish a preview without a tag or a release.** `scripts/app_release_gate.py` gained a
  second, strictly narrower decision beside `deploy`: `preview=true` plus `stable_tag`, granted **only**
  for a well-formed prerelease whose own release is unpublished — never under `force_deploy`, never for
  a stable or unclassifiable version. `scripts/stage_pages_site.py` stages two shapes: `app` (four
  files, this build at the root — the behaviour until now) and `preview` (root re-staged **byte for byte
  from the published stable tag**, with each file's git blob id recomputed and compared, and this build
  copied to `preview/`). If no published stable can be identified the preview is refused: the site can
  never be published preview-only and lose its stable root. 12 controls in
  `tests/test_stage_pages_site.py`, including a tampered blob, a root that quietly became the beta, a
  prerelease offered as the stable tag, and a staging directory left over from an earlier attempt.
- **CI verifies the declared versions.** `scripts/validate_release_channels.py --check` (offline:
  declaration counts, channel forms, `LATEST_PREVIEW_VERSION == APP_VERSION`, page and
  `service-worker.js` rebuilt) and `--against-github` (the declared stable must equal the newest
  published stable release, chosen by `published_at` rather than by name). Both run in `checks`, with
  the runtime token exported and **every finding emitted as `::error::`** — the check-run annotations
  are the only remote diagnosis channel here, and a query failure is now reported as a query failure
  rather than as a repository with no stable releases. 20 controls in
  `tests/test_validate_release_channels.py`.
- **The offline cache is now per release channel.** CacheStorage is keyed by origin, not by directory,
  and the worker's activate sweep deletes every `chuyen-anh-offline-*` cache except its own — so with
  two builds on one Pages site, visiting the beta would have destroyed the stable learner's offline
  copy of the app. `service-worker.js` derives a channel segment from its own registration scope
  (`root-` at the site root, `preview-` under `/preview/`) and sweeps only the names it owns; the root
  still retires the pre-DP-36 names so nothing is orphaned. Cost: an installed learner's next stable
  release re-downloads the page once, because the cache name changed (`tests/service-worker.test.cjs`
  7 tests, including that neither channel can delete the other's cache).


The second new feature on this branch, plus the accessibility follow-up that PR #120's own
review opened (DP-33). Two facts worth stating up front: pronunciation is **not** derived from
any supplied owner answer, and it is recorded as unmapped in DP-34 rather than retro-fitted to
an answer; and this work fixed two defects that only a real browser could see, described in the
last bullet.

- **Pronunciation ("hear the word") — the second new feature on this branch, opt-in and off by
  default.** (It is not a roadmap Phase E item; see DP-34.)
  A Speaker button on the study card, in the answer feedback, on every match-board row and on
  each Tra cứu result row reads the English text that is *already visible on screen* — the
  headword, then its example sentence when the entry has one. Two new device preferences,
  `speech` (switch) and `speechAccent` (en-GB / en-US / en-AU), travel inside
  `chuyen-anh.prefs.v1` and therefore inside the progress backup; no new storage key was added.
  Nothing is downloaded: `speechSynthesis` is the only API touched, from exactly one file
  (`src/app/ui/speech.js`), and no audio, no text and no telemetry leaves the device (PRIVACY.md).
  - The decision table lives in `src/app/domain/pronunciation.js` so it can be tested without a
    browser: `ready` / `unknown` / `missing` / `unavailable`. `unknown` exists because Chromium
    returns an empty `getVoices()` on the first call — treating an empty list as "no English
    voice" would have disabled the feature in every real browser on first paint.
  - A button is never drawn for text an English voice would mangle: the Vietnamese gloss that a
    recall or spelling prompt shows gets no control at all, and the request builder refuses it
    again as defence in depth.
  - Tapping twice cancels before speaking; changing card, ending the session or navigating away
    cancels the queue, so speech belongs to the text on screen.
  - Covered by `tests/pronunciation.test.mjs` (14), 8 new scenarios in
    `tests/settings-view.test.mjs`, 3 in `tests/search-view.test.mjs`, 4 in
    `tests/learn-view.test.mjs`, and a new real-browser suite `tests/browser-speech.cjs` that
    records what the engine is handed (the suites stub `speechSynthesis`, because headless
    engines expose no voices — see the file's header for what that does and does not prove).
- **DP-33 closed for Settings: every control now keeps focus across its own redraw.** The
  theme, session-size, release-channel, pronunciation, accent, diagnostics-consent and
  diagnostics-clear controls, and each "Bỏ đánh dấu" button, go through
  `rerenderKeepingFocus` instead of `renderShell`, so a keyboard or screen-reader learner is no
  longer thrown to the top of a long page for changing one dropdown. An unflag returns focus to
  the row that took its place, or to the panel heading (which gained `tabindex="-1"`) when the
  list empties — the same policy as a dismissed learning signal.
  - Two defects were found while implementing this and both are fixed. `rerenderKeepingFocus`
    counted `#content` — its own fallback target — as "the control the learner is using", so any
    redraw begun while the page body held focus ignored the caller's selector entirely; the
    accent picker lost focus exactly this way. And the feedback panel, which is written into an
    already-bound container, never had its Speaker button bound: the control rendered, and
    clicking it did nothing. The first is pinned by a source-level guard in
    `tests/app-composition.test.mjs`, the second by a DOM-shim test in `tests/learn-view.test.mjs`
    and by `tests/browser-speech.cjs`.
  - `tests/a11y-wcag22-gate.cjs` gained a focus-restoration sweep over those nine Settings
    controls, plus axe and rendered-contrast passes for two states that previously no gate
    rendered at all: Settings with pronunciation on (the conditional accent picker) and a study
    card with its Speaker button. The 320 px reflow pass also boots with pronunciation on now and
    covers a fourth view — a Tra cứu list with a speaker button in every row — because that pass had
    been running on stored defaults, i.e. with the feature off, so the only control this release
    places *inside a grid row* was never measured at the narrowest supported width. Each row button
    is asserted to keep a 24x24 target there, which axe cannot evaluate at all.
- **A favourite row toggle that axe could not name** (pre-existing, found only because the new
  reflow state renders search results). `axe` returned `label-content-name-mismatch` — *"unable to
  determine if the visible text is part of the accessible name"* — for every `.fav` button in a Tra
  cứu row: the button's only visible content was a `★` glyph, with the real name locked in an
  `aria-label`. The learn card and the live favourite toggle in `session-flow.js` already avoid
  this, and one of them carries a comment naming the exact rule — the row markup simply never
  followed it. The row button now uses an `aria-hidden` glyph plus a visually-hidden name, which is
  also what a speech-input user needs: "click star" was never going to match
  "Thêm yêu thích: meticulous". The gate treats *undecidable* as failing, which is why this was
  reported instead of waived, and `tests/search-view.test.mjs` pins the structure (18/18).
- **The narrow-width pass stopped measuring the fold, and the focus pass now measures the header.**
  The hosted `accessibility` job failed on the same build that passed locally, and the log said why:
  `target-size … button[data-session="flagged"] … insufficient size because it is partially obscured
  (smallest space is 135.2px by 17.9px)`. That button is 42 px tall — 17.9 px was the strip left
  *visible below the bottom edge of the 320×640 test viewport*. axe scores a target's visible box, so
  the harness was failing the page for the part of the control it had not scrolled to, and whether a
  row straddled that edge depends on font metrics the two runners do not share (hosted Chromium
  140.0.7339.186 against a fallback font, local Chromium 133 with the sandbox's own). The first fix —
  a fixed 320×4000 viewport — **reproduced the same artifact on the next hosted run**, and measuring
  locally said why: at 320 px wide, Settings is 9,688 CSS px tall and Exams 6,434, so a 4000 px
  viewport just moved the fold instead of removing it. The reflow pass now fits the viewport to the
  rendered content before each audit (capped at 12,000 px, and the fit itself is asserted, so a page
  that outgrows the cap fails with its own measurements rather than letting axe blame a control), and
  a guard additionally requires every interactive element to be wholly inside the viewport. The rule
  is about width; the height is now whatever the page needs, on any runner.
- **WCAG 2.2 SC 2.4.11 (Focus Not Obscured) was not measured at all**, and the app had the
  precondition for failing it: the header is `position: sticky`, so when the browser scrolls a
  focused control to the top of the viewport it can land underneath it. `html` gained
  `scroll-padding-top: 88px` / `scroll-padding-bottom: 96px` (taller than the largest header and the
  fixed toast this sheet uses), and the keyboard traversal now hit-tests each focus stop against the
  header's stacking — a control *inside* the header and the skip link, which is painted above it, are
  correctly not obscured — and fails the gate if any focused control is entirely behind it. Partial
  overlaps are recorded in the evidence rather than asserted, because full visibility is 2.4.12 (AAA).
- **The static-checks job was asserting less than it claimed.** Its first step ran 27 commands in one
  `run:` block, and the deliberately-red `evidence_manifest.py --check` sat 22nd of them: GitHub's
  shell aborts the step on the first non-zero command, so every gate written *below* it — including
  `check_app_modules.mjs` and the module-graph negative controls — never executed on the runner once
  the build moved and the manifest went stale. Two runs in a row reported "Check vocabulary sources
  and embedded HTML" as the failure while the actual cause was a line near its end. The manifest check
  is now its own final step, still blocking, and `tests/test_ci_workflow_integrity.py` gained
  `StepMaskingTests` (three cases plus a verified negative control: reverting the isolation fails two
  of them). The parser bug found on the way is worth keeping too — a step written `- run: <command>`
  on one line has no following script lines, and a step extractor that only understands the block form
  reports a real step as empty and passes.
- **Suite failures are now readable from the API, not only from the Actions log.** GitHub serves step
  logs from a blob host that a sandboxed environment may not be able to reach, and a step that only
  exits non-zero produces the single annotation *"Process completed with exit code 1"* — which is all
  the WCAG gate's hosted failure offered. `tests/workflow-annotation.cjs` adds the missing channel:
  each browser suite now prints a `::error::` workflow command with the assertion message, the
  expected/actual values and the state label, escaped for the workflow-command grammar (`%`, CR, LF),
  truncated to 900 characters, and printed **only** under `GITHUB_ACTIONS` so local output stays
  plain. Annotations come back from `check-runs/{id}/annotations`, which is reachable with the same
  token the workflow already has — no new permissions, no log download. `tests/workflow-annotation.test.mjs`
  covers the escaping, the truncation, the environment gate, an `undefined` rejection, and a source
  check that all three suites are still wired (6 tests; node universe 1186 pass / 0 fail).
- **Archived result rows had ink that could not clear 4.5:1 over the app's own search highlight**, and
  only the hosted runner saw it: `4.46:1` for `.vocab-row--archived .vocab-word`, measured against
  `rgb(212,203,248)` — the `mark` whose box overlaps the span. Locally the same build passed, because
  the pixel sampler attributed the *row* background to that text run instead; axe's undecidable
  contrast is settled by sampling painted pixels, and two Chromium versions attributed the overlap
  differently. Two changes came out of it. The archived row's headword and gloss now mix toward the
  body ink (`color-mix(in srgb, var(--muted) 45%, var(--text))` → 7.66:1 over the highlight, 10.96:1
  over the page) rather than sitting four hundredths under the floor, and the gate gained a
  **runner-independent** assertion for the pairing: it computes the ratio from *computed styles* —
  ink composited over the resolved background of its own ancestor chain — for every `mark` in a
  result list, for a Latin query and for a Vietnamese one (the gloss is highlighted by the same rule),
  and refuses to pass vacuously if fewer than three highlights are found.
- **`color-mix()` broke the contrast sampler, and it looked like the app had regressed.** Chromium
  serialises a mixed colour as `color(srgb 0.168235 0.218824 0.316471)`; `a11y-rendered-contrast.cjs`
  only understood `rgb()/rgba()`, so every element painted with a mixed colour came back
  *"unmeasured (text colour is not an sRGB value)"* — and the gate counts unmeasured as failing. The
  parser now accepts the `color(srgb …)` and percentage forms, keeps the alpha handling, and still
  reports `unmeasured` honestly for a colour space it cannot convert (a real gap is better than a
  guessed number). A tool that cannot read a value reports it as missing, which is how a style change
  arrives dressed as an accessibility regression. Teaching it that one format exposed two more bugs in
  the same measurement path, found by the follow-up gate runs: the gate's new style-derived probe split
  `0.42 0.25 0.94 / 0.24` on `\s+|\/` — an alternation that yields **empty tokens around the slash**, so
  `parseFloat('')` was `NaN` and the assertion reported a `NaN:1` contrast ratio — and its compositing
  helper returned three channels, dropping the alpha slot a second pass reads. Colour parsing now lives
  once, in `tests/helpers/css-color.cjs`, is injected into the probe as source (the path the browser
  actually takes) and is covered by `tests/css-color-parser.test.mjs` (6 tests, including that round
  trip). The probe's first version also returned the *opaque* ancestor as the background, so it scored
  the flagged archived pairing at 10.99:1 while the app was still failing it at 4.46:1: a green
  assertion describing the wrong situation. It now layers every translucent ancestor down — and the
  pixel sampler keeps its own parser, which is recorded as **DP-35** rather than left implicit.
- **An intentional red sitting in the middle of a block silenced three checks after it.**
  `tests/evidence_manifest_controls.py` ends with a case asserting the committed evidence manifest
  matches the repository — the same invariant the dedicated blocking freshness step guards, and the
  one that is knowingly red while `DEPLOY_HOLD` waits for the re-measurement job. It was the 23rd of
  25 commands in the "Check vocabulary sources and embedded HTML" step, so `checks` failed there and
  `check_app_modules.mjs` and `module_graph_negative_controls.py` never ran, on every push. The job's
  only annotation was "Process completed with exit code 1"; the cause came from
  `GET /repos/{owner}/{repo}/actions/jobs/{job_id}`, which returns each step's name and conclusion —
  the endpoint that makes Actions diagnosable from this sandbox without the log blob host. The control
  file now runs in its own step, last in the job together with the freshness step, with a `::error::`
  line naming which case is expected to be red. The first attempt placed it *before* the remaining
  steps, which moved the silencing instead of removing it — python unittest, the node suites, DEF-05,
  the mutation matrix and the injection scan were all skipped behind it. An intentional red has to be
  the last thing in its job, after every check whose silence would read as a pass.

- **A bare relative require took down all fifteen hosted browser jobs.** The failure-announcer helper
  was loaded as `require('./workflow-annotation.cjs')`, which resolves against the *file being run* —
  and a generated shard lives in `tests/.shards/`, where that path does not exist. `--check` stayed
  green because the layout check only inspected the `require(path.join(__dirname, '…'))` form it knows
  how to rewrite: exactly the failure mode the file documents for PR #107, reproduced a year later by
  the commit that was meant to make failures diagnosable. The helper moved to `tests/helpers/` and is
  now loaded through `__dirname`; `relativeRequireProblems()` rejects the bare form in the suite, two
  cases were added to `tests/shard-browser-suite.test.mjs` (12/12), and a generated shard's require was
  resolved on disk and loaded in Node to prove the runner's path works.
- **CI's Chromium install no longer depends on `apt` being free.** The `remeasure-evidence` job
  failed on 2026-12-14 with `E: Could not get lock /var/lib/apt/lists/lock … code 100`: the
  runner's own background package update holds that lock while `playwright install --with-deps`
  wants it, and three retries into the same holder all lost. All three install steps
  (`accessibility`, the browser matrix, and `remeasure-evidence`) now wait up to 90 s for the
  lock, and stop asking `apt` for anything if it stays locked — the GitHub ubuntu-24.04 image
  already ships the browser system libraries, so a package manager that will not free itself cannot
  be allowed to block a download that does not need it. `--with-deps` is therefore one *word* of a
  single installer line, not a second command: `tests/def04-install-log.test.mjs` requires exactly
  one installer invocation writing to the log, and its five negative controls mutate that line and
  assert the mutation is caught. Verified by *executing* the generated loop against a stubbed `npx`
  that fails only when `--with-deps` is present and a stubbed `fuser` that reports the lock held:
  the step reaches the no-deps attempt and reports success (`bash -n` clean on all three steps;
  `def04-install-log` 6/6).

### Performance: the archive ships its repeated prose once, and the page loses 1.7 MB

- **Measured before designed.** The audit in `AGENTS_LOG.md` item 13 summed every key of the shipped
  `#exam-data` block: of its 10,849,195 bytes, `answerKey` held 6.671 MB and `markdown` 4.350 MB, and
  inside `answerKey` the *repeated* fields dominated — `sources` 1.362 MB, `limitations` 1.071 MB
  (709 distinct values), `reasoning` 0.623 MB (2,896 distinct), and three status enums writing
  0.46 MB out of 3–7 possible values. The block was not large because it contains a lot of information;
  it was large because it says the same things thousands of times.
- **What changed.** `scripts/exams/embed_archive.py` now interns nine low-entropy fields
  (`verificationStatus`, `sourceStatus`, `confidence`, `normalization`, `exemptionCategory`,
  `stimulusFallback`, `ungradeableReason`, `reasoning`, `limitations`): each value is stored once in a
  string table and referenced by a negative slot (`-1` = table[0], so 0 can never be mistaken for a
  reference). The block becomes `{ schema, strings, records }` and the app expands it at load time in
  `src/app/exam/archive.js` (`expandExamPayload`). Result: `#exam-data`
  **10,849,195 → 9,146,634 bytes (−1,702,561, −15.7 %)** over **3,634** table entries, and
  `index.html` **15,416,621 → 13,716,266 bytes (−11.0 %)**. `#exam-catalogue` is unchanged at 126,553 B —
  the list tier never carried answer keys.
- **What was deliberately *not* interned.** `markdown` (106 unique transcripts) and per-entry `sources`
  (5,721 distinct values) would build a table as large as the text they replaced. Interning is only a
  win where repetition is the cost, and the two fields that hold the actual content are not repetition.
- **Lossless, proven against the build it replaces.** `loadExamArchive` on the old block and on the new
  one were deep-compared: 106 records, 6,708 answer-key entries, every field identical, and the full
  `contentSha256` list unchanged — so `paperKey`, history-store keys and every recorded score stay
  valid across the upgrade. No curated answer was rewritten.
- **The decoder fails closed.** An out-of-range, positive or non-integer reference rejects the whole
  block with `Dữ liệu kho đề không phải JSON hợp lệ.` rather than resolving to a guess, because a
  silently wrong answer key is scored as if it were right and the learner sees a number, not an error.
  A *plain array* is still accepted untouched — that is what a page cached by the service worker before
  interning existed holds, and what the hostile-input browser suites write.
- **Why two decoders exist.** `scripts/exams/exam_block.mjs` is a second implementation for the offline
  auditors (`independent_exam_audit.mjs`, `independent_grading_sweep.mjs`, `classify_anomalies.mjs`,
  `verify_curated_keys.mjs`), which must not import the code they audit. `tests/exam-archive-interning.test.mjs`
  pins the two against each other on the shipped page and on thirteen damaged envelopes.
- **Measured effect, alternating A/B against the build it replaces** (`df49974`, 31 samples per side,
  intervals checked): page boot — extract the three data blocks, parse them, boot the app —
  **184.99 → 167.78 ms median (−9.3 %)**, the two 95 % intervals do not overlap; exam open — parse the
  archive block then run the build's own loader, i.e. the whole cost of the new expansion —
  **59.62 → 59.37 ms (−0.42 %)**, intervals overlap, so the decode step is free at this resolution; node
  module parse **44.44 → 44.44 ms (0 %)**, unchanged, because interning moved data and not code. The
  30-minute exam soak on this build: **2,045 cycles, 0 action failures, 0 page errors, heap slope
  −0.01 MB/min**. All nine `PERF_BASELINE_PHASE_A.json` budgets `within`.
- Evidence: `tests/test_exam_archive_embed.py` (5 tests: round-trip equality against the real payload,
  the byte saving, table coverage, eight refusals) and `tests/exam-archive-interning.test.mjs`
  (9 tests against the shipped page, including the pin that the app decoder, the auditors' decoder and the
  three hostile browser suites all read the block in the shape the build ships). **DP-38** records the
  scope decisions.

### Also in this section: the Phase E1 exit criterion closed

- XP and the badge wall became switchable too (`panelXp`, `panelBadges`), so **every** dashboard
  component the learner can see now has its own switch: roadmap E1's exit criterion — "each
  component has an on/off toggle" — is met, and `COMPONENT_PREF_KEYS` in `core/state-and-storage.js`
  plus `COMPONENT_SWITCH_ROWS` in `app/settings-view.js` are the single pair of authorities a
  binding test keeps in step (adding a key without a row fails the suite, and the dashboard gate
  loop is asserted against the same list).

## Unreleased (v1.1.0-dev1) — you choose which parts of the overview you want, and the app now says *why* it suggests a word

Two Phase E items landed together, and the second one is the reason the first
matters.

- **Each dashboard component is now switched on its own** (roadmap GM-01, GM-04):
  the study-activity heatmap, the weak-word spotlight, the new learning-signal
  panel, and the celebration effects. A switch hides a component; it deletes no
  progress, changes no review schedule and no score. Turning the celebrations off
  also silences confetti for badge unlocks and perfect sessions, and a device that
  already requests reduced motion never ran any in the first place.
- **The switches are stored, not remembered until refresh.** They live in the
  `chuyen-anh.prefs.v1` block, which is part of the progress backup, so a profile
  moved to another device keeps its choices. A preference that this version does not
  know is now dropped at the storage boundary instead of being written back on every
  save — `{ ...DEFAULT_PREFS, ...prefs }` used to let any key a backup named into the
  profile store, where nothing ever read it. A non-boolean is no longer read as "on":
  `keyboardShortcuts: "yes"` used to switch a feature on for a learner who had turned
  it off.
- **A new, opt-in learning-signal panel** (roadmap PERS-01, answer 73): up to five
  rows about words you are already studying — a review date more than three days
  past, a word missed twice that never appeared on the weak list, a word stored as
  *mastered* that is still being missed, a word untouched for a month. Every row
  quotes only counters the app recorded, in the sentence itself, so it can be checked
  against the card. Nothing here estimates a skill level and nothing changes the
  scheduler.
- **Hiding a hint hides that evidence, not the word.** Each row carries a fingerprint
  of the numbers it was built from; if the numbers move, the row comes back by itself.
  That is why there is no "restore hidden hints" button to build, forget, or break.
  Hidden rows are stored per device under `chuyen-anh.signals.v1`, are excluded from
  the progress backup and from cross-tab sync — so no backup schema changed, and no
  migration or rollback procedure was needed.
- **The panel is off by default.** A new personalisation component is default-off
  (DP-18, GM-01); components that already shipped keep their behaviour, because
  switching the heatmap or the celebrations off by default would take something away
  from existing learners with no evidence that anyone wanted it.
- **Two bugs found on the way, both shipped before this branch.** The study-activity
  panel's heading (`Nhiệt độ học tập`) never got an English translation, so the English
  interface printed Vietnamese on the dashboard. And its cells carried `aria-label`
  and `title` inside a `role="img"` grid, which makes every descendant presentational:
  `tests/browser-learning.cjs` reported `aria-prohibited-attr` (serious) on the
  dashboard, because 91 squares were given names assistive technology is told to
  ignore while the data itself had no text alternative. The grid is now decorative and
  the days are a visually-hidden table.
- **Version identity is now derived, not typed** (`v1.1.0-dev1`, the owner's answer to
  DP-30). The literal lives in `src/app/core/constants.js`, the generated
  `index.html`, `service-worker.js` and `PRIVACY.md`; suites read it through
  `tests/helpers/release_version.cjs` or a regex on the declaration, and
  `tests/static-app.test.js` fails if a version literal reappears on a version-check
  line. `DEPLOY_HOLD` stays `v1.0.0`: a hold naming an unreleased dev build could
  never be satisfied, so Pages would stay held until someone edited the marker.
- **The evidence workflow was rewritten, not re-bound.** `remeasure-evidence.yml` now
  runs every recorded generator under `set -e`, measures the A/B baseline on the
  previous commit's own tree, and writes then re-checks the manifest; it is part of
  the shared CI path filter. The hosted run of `main` was failing at
  `Run Python unit tests` on the stale version literal this removes.
- **The review round on PR #120 found two real defects in the new panel, and both were
  invisible to the 32 tests it already had.** A dismissal was fingerprinted on the headline
  number only, so a row that read "missed 2 of 20 first-pass turns" stayed hidden when the
  learner answered correctly and it became 2/21 — a claim nobody had ever seen; each rule
  now fingerprints every value its own sentence prints. And the five-row limit was applied
  while ranking, before dismissed rows were removed, so dismissing the top row of a longer
  list left four rows on screen and a fifth candidate permanently unreachable; the limit is
  now applied to the visible list. `tests/study-signals.test.mjs` gained the cases that
  assert both behaviours.
- **The evidence workflow could not have committed the evidence it measured.** The job
  wrote its `askpass` helper with `printf '#!/bin/sh\n...%s...'`, and the outer `printf`
  parsed its own format string: `%s` with no argument is empty, so the generated helper
  printed a blank password and both push paths were dead. The helper is written with a
  quoted heredoc now, and `tests/test_ci_workflow_integrity.py` *runs* the snippet it
  extracts from the workflow and asserts it echoes the token — a text match on `%s` could
  never have seen this. A dispatched `base_ref: main` also had no local `main` to name, so
  the A/B baseline silently became `HEAD^1`; the step resolves the fetched commit instead.
- **A keyboard learner used to lose their place the moment they used one of the new
  controls** (CodeRabbit, PR #120). Flipping a component switch, or hiding a signal, redraws
  the view — and the redraw puts focus on the top of the page, so the control they had just
  operated vanished from the tab order. There is now one `rerenderKeepingFocus` action: each
  switch names itself, and a dismissal returns focus to the row that took its place, or to the
  panel heading when the list empties. The same defect exists on settings controls that shipped
  before this branch (`#theme-setting`, `#size-setting`, `#channel-setting`, the unflag buttons);
  that sweep is recorded as DP-33 rather than folded into this release.
- **One list of switch keys, not three.** The switchable set existed as a UI list, a
  validation regex in the domain module, and a type table, joined by nothing; there is now
  one list in the storage module that Settings renders and the action layer validates, and
  a test binds every settings row to the key, control and description it claims.

### Tests quoted below

`scripts/readiness_counts.py` regenerates the totals block in this file and the matching
rows in `audit/v100/FINAL_READINESS_CHECKLIST.md` from one live run, so the numbers this
entry relies on cannot be typed stale.

### What was NOT tested, and why it is not a blocker

- The signal panel was never rendered in a browser with its switch turned **on**: it is
  default-off, and every browser scenario runs at defaults. Its markup is covered by
  `tests/dashboard-view.test.mjs` and by the WCAG gate's constructed states; axe never saw
  a real signal row.
- The four new switches were exercised in the browser only at their defaults; turning the
  heatmap or the spotlight off is tested at module level.
- Both browser suites pass on the build this entry ships: `tests/a11y-wcag22-gate.cjs`
  (axe over 27 states, 72 non-text contrast measurements, 488 text runs measured from
  painted pixels, keyboard, 320 px reflow, reduced motion) and the full
  `tests/browser-learning.cjs` (35 phases, 364 s instrumented, chromium). One earlier run
  died on a sandbox resource limit rather than an assertion, which is why the claim below
  was written as a non-claim first.
- Firefox and WebKit were not run locally — those are the hosted matrix only.
- No screen reader was used (DP-24): the visually-hidden activity table and the signal rows
  have no AT output recorded.
- No real device run: Safari, iOS and Android WebView are untested, so the offline behaviour
  of the new `chuyen-anh.signals.v1` store on those engines is unverified.
- No soak or memory observation for the panel; the dismissal store is written per tap and
  that was not measured.
- Legacy payloads were constructed, not captured: there is no dump of a real `v1.0.0`
  `chuyen-anh.prefs.v1` block, only the shape the old `sanitizePrefs` produced.
- `python3 scripts/evidence_manifest.py --check` fails on this branch: 21 findings across 12
  artifacts, all of them measured against an older build. That is the finding the repaired
  `remeasure-evidence.yml` exists to close, and re-binding those bytes by hand would replace
  a visible red gate with a false green one. Re-measuring a *single* artifact locally was
  tried and reverted: the manifest checks two things per artifact (its recorded hash and the
  build it names), so one fresh artifact whose binding is still old turns 19 findings into
  20 and makes the file less trustworthy, not more.


## Unreleased — the words you got wrong are asked again in the exercise you got them wrong in

The re-practice session asked the right words, in the wrong way. A word you
missed in a spelling question was asked again as a multiple-choice question,
because the exercise you failed was never recorded: the generated question
knew what it was, but the recorded turn took the exercise from the queue
item, which a classic session never fills in. So every classic turn was
recorded as "no exercise", the summary could not say what kind of question
you got wrong, and the re-practice session fell back to the classic rotation
for every word.

- **The exercise a word was missed in is now recorded.** The graded turn
  takes the exercise of the question that was actually asked, and only falls
  back to the queue item's own exercise when there is no question — which is
  the matching board, whose four words are recorded per pair.
- **The re-practice session asks each word in that same exercise**, when
  that exercise is still switched on and can still be built for that word.
  A word you missed in a four-option question is asked in a four-option
  question again.
- **When it cannot, the word is still asked, and you are told.** If the
  exercise has been switched off, or the word can no longer be built in it
  (the distractor pool moved, the gloss became the answer, the example
  sentence is gone), the word falls back to the classic rotation rather than
  being dropped — and the count is reported when the session starts and
  again in the summary.
- **The summary names the exercise next to each missed word**, so "you got
  this wrong" is never the end of the sentence.
- **A word missed on a matching board is not a degradation.** A board asks
  four words at once, so one word can never be asked again as a board; it is
  asked in the classic rotation, as before.
- **Nothing new is stored.** The exercise travels with the request in
  memory, exactly like the list of missed words: the progress store, the
  backup format and the telemetry event are unchanged, and the telemetry
  event still reports counters, never words.
- **The missed words are listed in the order they were missed**, including on
  a matching board, where a word missed first could be resolved last.
- **The summary stays when the re-practice request is refused**, so a word
  that left the CEFR filter in another tab can be asked again once the
  filter is restored.
- **A word whose exercise can no longer be used is asked in a different
  exercise**, the way the report says: the re-practice session names the
  alternative instead of leaving it to the rotation, which could ask the
  word in the very exercise it was missed in.
- **Both notices of a re-practice session reach the learner**: the words
  left out of the pool and the words asked in another exercise are reported
  together, because the interface shows one notice at a time.
- **The exercise breakdown counts every word the session asked**, including
  the words that fell back to the rotation.

## Unreleased — the re-practice session says what it could not serve, and it has a name

The summary offers to practise the words you just missed again. That request
names words, and the pool can refuse some of them: a word whose level you
switched off between the session and the button, or one whose stored record
is gone. The session got shorter without saying so — and the session it
started was called "Phiên học", the same name as every other session.

- **The re-practice request now reports what it could not serve.** The count
  is computed by the plan, next to the selection that decides what can be
  asked (`planReviewSession`), and shown twice: as a toast when the session
  starts, and again in the summary, where it outlives the toast. "1 of the
  words you asked to review is no longer in the selected CEFR levels and did
  not enter this session."
- **The session it starts is named.** The re-practice session is "Ôn lại từ
  sai" ("Review missed words") in the live header, in the summary and in the
  dashboard history, instead of the generic "Phiên học".
- **Nothing new is stored.** The count rides the session's own counters, in
  memory, and is cleared with the session — the backup format, the progress
  store and the telemetry event are unchanged, and the telemetry event still
  reports counters, never words.
- **The session is still never filled with words you did not ask for.** A
  re-practice session that can serve one of two words is a one-word session,
  and it says which word it could not serve.

## Unreleased — the session summary names the words you got wrong, and asks exactly those words again

The summary counted misses ("3 wrong") and never said which words. The
dashboard's weakest-words list is a different list: a word missed for the
first time is not on it, and a word that was wrong three months ago may be
irrelevant today. So a learner who missed three words had nothing to act on
at the moment the words were still fresh.

- **The summary names the missed words, with their gloss**, and offers to
  practise them again ("Practise these words again"). The list is derived
  from the session that just ended and derived again when the summary is
  drawn, so **nothing about which words were wrong is stored**: the results
  live in the session's own state and are cleared with it. The session-end
  telemetry event still reports counters, never words.
- **Only first-pass answers are listed.** A practice retry and a
  consolidation turn are extra work on a word the session already asked, so
  counting them would put the same word on the list twice and teach the
  wrong lesson ("you missed it" when the learner got it right on the
  retry). A matching board grades one pair at a time, and each pair is
  recorded on its own.
- **The re-practice session asks exactly those words, in the order they were
  missed.** A word whose CEFR level was switched off between the session and
  the button is dropped, and a word that lost its stored record is dropped,
  because the session needs a schedule to update. The session is **never
  filled with words the learner did not ask for**, so if two of three
  requested words are unavailable, it is a one-word session and the learner
  is told so rather than being given a substitute.
- **Every session type now opens through one helper**, so the XP baseline,
  the reset of the session-scoped state and the first card are defined once
  and cannot drift apart between the classic, sprint, priority and review
  sessions.
- **The English interface no longer leaks Vietnamese** in the places a
  real-browser audit found: the boot-recovery panel and the no-JavaScript
  message (both outside the app root, so outside the shell's translation
  pass), the Search favourite labels, the reset confirmation, and the PWA
  update and offline prompts. The audit is a browser test that drives the
  shipped page in English and reads every visible string.

## Unreleased — the learner is told WHY a word cannot be practised, not just how many

The exercise planner drops a word when no enabled exercise type can be built
for it, and it reported only a count: "3 eligible words have no suitable
exercise type". Every requirement behind that decision was knowable — a cloze
needs an example sentence, a four-choice question needs three distractors, a
typed answer needs a typable headword — and the learner had none of it. Two
surfaces now say it, in the interface language.

- **The priority summary names the missing requirement, grouped**
  (`src/app/domain/availability-report.js`). "3 words need an example
  sentence" is a data problem the learner can see; "3 words have no exercise
  type" is not. The group also names the exercise types the reason applies
  to, so it is clear which switch makes the word usable.
- **The session summary names the words themselves** (a `<details>` list, the
  first eight, with the count of the remainder). A count alone told the
  learner that words visible on screen were missing from the session and
  nothing about which.

The rules live in one place and are the planner's own: `exerciseAvailability`
in `study-plan.js` decides whether a word CAN be asked, and the new module
decides why it CANNOT. The reasons are not derived by re-running that
function with a type disabled — a single boolean cannot say which clause
failed — so they mirror it clause by clause, and
`tests/availability-report.test.mjs` pins that agreement over the real
shipped deck: for all 8,852 rows × 8 exercise types = 70,816 pairs, the
report says "blocked" if and only if the planner does.

`index.html` is 15,487,448 → 15,506,207 bytes (+18,759, including the new
module, its comments and the corrective follow-ups below). The shipped
behaviour is otherwise unchanged.

**The corrective follow-up.** Three defects in the first cut of this feature
were found by review and fixed before it shipped, and they are worth
recording because each one made the diagnostic say something false:

1. A word dropped for a *board* reason — no space on the board, or a
   board pair that was not distinct — was reported as "no usable
   exercise", which is a different and wrong diagnosis. The planner now
   records the reason it dropped a word, and the report shows that
   reason instead of guessing one.
2. The parenthesised exercise label was **translated as a whole**: the
   Vietnamese labels were joined into `(Điền câu)`, and that entire string
   was then offered to the shell's translation pass — which has no entry
   for it — so the English page kept the Vietnamese text. Each label is
   now translated individually, before it is joined and parenthesised.
3. The availability groups listed every exercise type under the reason
   that applied to only some of them. A group now lists only the types
   whose actual failure reason matches the reason being shown.

**A second corrective follow-up**, from a third review round, found three
more statements the diagnostic could make falsely:

4. The planner's board-space fallback blamed **every** leftover word on
   the board. A word the matching board can never use — a blank gloss, or
   a gloss that repeats the headword — was told "no matching-board space
   left", which is false: the board was never its problem. Only a word
   that *could* have been matched is blamed on the board now; the rest
   keep the per-word failure, so the report names the requirement that
   actually failed ("the gloss repeats the word").
5. The note's heading said the words "have no usable exercise", but the
   groups mix two kinds of drop — a word with no usable exercise, and a
   word the board had no room for. For the second kind the exercise type
   *is* usable, so the heading was false. It is neutral now: "these
   eligible words were left out of this session", in both languages.
6. The exercise label was being described in the wrong order in the
   notes above; the parenthesised string was translated **as a whole**,
   which is why `(Điền câu)` survived on an English page.

## Earlier in this branch — the study pool is built once per CEFR selection: −45% rendered interface-switch latency, and the exercise planner and the question generator now share one candidate rule

Repeated work, not payload size, was the render bottleneck. One redraw asked
`createApp` for the CEFR-filtered study view 8–15 times and every ask rebuilt
~6,800 rows plus a fresh sense view per in-scope row. Every cache downstream
keys on object identity — `entrySensesCache` and `senseViewCache` on the row,
`optionKeyCache` on the row, `distractorPoolCache` on the deck array — and each
one hits when handed the same objects again; what broke them was that a rebuild
returned a **new array of new rows**, so all four missed together on every ask.
Memoising the pool is what turned those hits on, which is why the win came from
building once rather than from cheaper key computation. `index.html` is
15,457,662 → 15,465,876 bytes (+8,214, almost entirely comments) and the shipped
behaviour is unchanged.

- **`cefrDeck()` memoised on the selection's membership** (`cefrSelectionSignature`,
  levels in `CEFR_LEVELS` order plus the unclassified flag): an import or reset that
  assigns an equal-but-fresh record no longer rebuilds the pool, while a selection
  mutated in place cannot serve a stale deck. `filterVocabularySensesByCefr`
  normalises the selection and computes the cache key **once per pass** instead of
  once per row (~6,800×); `cefrLevelCounts`/`cefrSenseCounts` are one frozen memo;
  `studyPoolIds()` caches its `Set` on the identity of the memoised array;
  `renderShell` walks the pool once for both the stats and the header deck size; and
  `learn-view.js` consumes the shared accessor instead of rebuilding the set a third
  time. Measured at source level, same bytes and same machine: repeating the
  identical call went 20.63 ms → **2.48 ms**, and the same membership in reversed
  level order went 19.28 ms → **7.03 ms** while reusing the same row objects, which
  is what keeps the downstream per-row caches warm.
- **The distractor-candidate rule is now one function** (`createDistractorRule`),
  consumed by `countDistractorCandidates`, the sampling fast path and the full-scan
  fallback. The two previous spellings had already diverged — the count keyed options
  on `normalize()`, the generator keys them on `optionKeys()` (`normalize()` *and*
  `normalizeTyped()`) — and the shipped bank contains the pair that separates them
  (ids 838 `"bao gồm, gồm có."` and 1505 `"bao gồm, gồm có"`). Availability could
  therefore reach the three-distractor threshold for a word the generator can only
  build two options for, so the planner promised a turn that `generateQuestion`
  returned as `unavailable` and `session-flow.js` dropped **ungraded**. Equivalence
  was proven on real data before the refactor was trusted: pools of 3,020 and 6,841
  rows, **0** changed per-field counts, **0** mismatches against the generator's
  uncapped count, **0** crossings of the availability threshold.
- **`glossEqualsWord` / `glossSegmentEqualsWord` share one per-row memo** — both were
  re-folding the whole gloss and re-splitting it into segments on every exercise
  branch that asks them.
- **The offline cache name is derived, not typed.** `service-worker.js` hardcoded
  `chuyen-anh-offline-v1.1.0-dev1` while `src/app/core/constants.js` declares
  `APP_VERSION = 'v1.0.0'` — that name is the only thing that retires a cached page
  for an installed learner. `CACHE_NAME` is now `${CACHE_PREFIX}${APP_VERSION}`,
  `README.md` states the corresponding bump rule, and the three suites that observe
  it (`tests/service-worker.test.cjs`, `tests/embedded-data.test.cjs`,
  `tests/browser-pwa.cjs`) read the value out of the sources instead of pinning a
  literal that has to be hand-edited every release.
- **A/B method corrected.** The recorded Phase A baseline series was produced by two
  separate `perf_protocol.mjs` invocations, which `scripts/perf_ab_node_parse.mjs`
  itself documents as invalid (11.8% "regression" for a 4,316-byte page). This branch
  therefore claims only interleaved measurements: the three existing A/B harnesses
  re-run at the recorded sample counts (21/31/31) plus a new
  `scripts/perf_ab_render_latency.mjs` that alternates the two builds round by round
  through the real rendered-latency protocol (`perf_interaction_latency.mjs` gained
  `--index`/`--variant`) and refuses to write an artifact when fewer than two
  comparable rounds survive.
- **Measured against the frozen pre-change artifact** (`23e2747`,
  `18884fcd…`, 15,457,662 bytes), 4 alternating rounds × 10 runs per side, medians:
  interface switch → rendered shell **241.30 → 131.90 ms (−45.3%)**, its dispatch
  **192.10 → 82.50 ms (−57.1%)**, learn next-card → rendered prompt **70.55 →
  63.80 ms (−9.6%)**, its dispatch **15.60 → 8.60 ms (−44.9%)** — each beyond the
  worst single-round deviation of either side. Search keystroke (+0.6% rendered),
  learn answer click (+4.3%) and exam search (+1.1%) stayed inside their own noise
  bands and are reported as unchanged; Node parse (−0.38%), page boot (−0.76%) and
  exam open (+1.53%) overlap their 95% intervals, so no claim is made from them.
- **End-to-end on the rebuilt page:** all 13 browser suites pass on Chromium
  133.0.6943.0; the WCAG 2.2 gate reports 27 states / 44 non-text checks / 27 rendered
  contrast states; the 30-minute exam soak ran **1,951 cycles with 0 action failures,
  0 page errors and heap 34.73 → 31.32 MB (slope −0.01 MB/min)**; the mutation matrix
  kills **33/33**.
- **Tests added, and verified to fail on the code they replace:**
  `tests/cefr-deck-memo.test.mjs` (11), `tests/distractor-availability.test.mjs` (8),
  3 version-coupling tests in `tests/service-worker.test.cjs`, and
  `tests/perf-ab-render-latency.test.mjs` (5). Reverting `main.js` to its pre-fix
  shapes turns 3 of the memo suite red; reverting `countDistractorCandidates` to its
  own `normalize()` key set turns 3 of the availability suite red. All new suites are
  registered in `.github/workflows/ci.yml`.


## Unreleased — the v1.1.0 stack line converged onto the Phase A build, and the offline PWA landed on it

The two v1.1.0 implementation lines stopped diverging. The stacked candidate line
(PR #102 head and its merged PRs #108/#109/#111: compact embeds, PWA groundwork,
storage-integrity design) and `main`'s independently implemented Phase A
(51-module `src/` build, owner answers 39–79, WCAG gate, perf protocol, mutation
matrix) are now one line: `main`'s architecture is the base, and the stack line's
surviving unique work — the offline PWA — was re-ported onto it.

- **Convergence merge.** `index.html` is again only ever a build artifact of
  `src/` (`build_app.py --check`); the stack's compact-embed change is superseded
  by the build's `embedded_json` (PERF-01, compact with runtime-read field
  filtering). `docs/v1.1.0/` takes the owner-answered revision 5; the planning
  documents that predate answers 39–79 are gone. Append-only logs keep both
  lines' entries in their original order (main's Phase A block first, then the
  stack's 2026-12-10 block).
- **PWA ported onto the build (Phase B3).** `src/app/app/pwa-updates.js` (52nd
  module) registers `service-worker.js` outside `file://`, offers every newly
  installed worker through an explicit `confirm()` prompt, and never installs an
  update without the user accepting it; declining keeps the worker waiting while
  an old controlled client remains open (it is not persistent consent: if every
  controlled tab is closed, the browser may activate the waiting worker on its
  own, and the next visit is served by it — consent delays activation, it does
  not block it forever). The worker pre-caches the page, manifest and icon,
  repairs partial caches, clones
  responses before any Cache Storage await, and serves a 503 fallback page when
  nothing cached exists. `manifest.webmanifest` follows the shell's
  `theme-color`. Deploy staging publishes exactly four files (page, manifest,
  worker, icon) and fails staging on any extra or missing runtime file.
- **Storage-integrity design verified against the staged-save rework.** The
  inventory drift guard (`tests/storage-inventory.test.cjs`, 4 tests) passes
  unchanged against the built page; §6 of
  `docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md` now documents `main`'s conflict
  baseline (`commitStagedWrites` refusing on a foreign write, baseline advanced
  by every write path) that postdates the document.
- **CodeRabbit review round on the PR (1 Major + 12 Minor — every finding
  verified against the code and fixed).** The Major: Cache Storage's
  name-to-cache map is the source of truth, not a retained handle — a
  concurrently activating older worker can delete the installing worker's cache
  name mid-install, and the spec says writes through the detached handle never
  restore the name, so install now re-opens and refills when the name has
  vanished and activate repairs a missing cache before claiming clients (the
  old cleanup could strand the next offline navigation on the 503 fallback).
  The minors: the navigation `cache.put` failure notice goes to
  `resultingClientId` (a bookmark navigation has an empty `clientId`); the page
  attaches its update observers to the retry registration too (a failed first
  install leaves a distinct replacement registration object) and a confirmed
  `OFFLINE_UPDATE_READY` dismisses the failure notice; both mutation-audit
  entry points map lock conflicts to the exit-2 infrastructure convention
  instead of an uncaught exit 1; the storage runbook now states the probe
  writes only to an unoccupied key (no pre-existing value is restored; a failed
  removal may leave app-owned scratch), that an omitted `study` block preserves
  device values while `"study": null` is rejected, that an absent `prefs` block
  imports `DEFAULT_PREFS` unconditionally, and that `rollback-failed` means
  possibly-partial data to audit (§6), with the inventory wording test updated
  to the same contract; README requires a `CACHE_NAME` bump when a deploy
  changes cached assets without changing the worker; the deploy probe detects
  the manifest link by attributes, not one exact literal. The second review
  round (5 Minors, all verified real): the retry callback's observer attach was
  hoisted to module scope — `observeRegistration` lived inside the guarded
  block, so a retry click would have thrown a `ReferenceError` and left the
  replacement registration unobserved; the runbook now bounds the intact-state
  guarantee to **stored** data (a refused import refreshes memory from storage,
  replacing unsaved in-memory values) and qualifies omitted-block preservation
  with the cross-tab staging race (`commitLearnerImport` stages the study block
  even when the file omits it); the export description distinguishes omission
  from present-but-empty (`flagged: []` clears the device's list; the exporter
  always writes `study` as an object and `flagged`/`seenBadges` as arrays); the
  probe-fallback coverage reference now points at
  `tests/storage-fault-matrix.test.mjs`, where the fault-injected test lives.
  The third round (4 Minors, all verified real): `observeRegistration` became
  idempotent per registration object — with an unchanged worker, retrying
  `register()` resolves with the SAME registration the page already observed,
  so the unguarded re-observe stacked duplicate `updatefound` listeners and a
  declined update could prompt again; the runbook's telemetry sentence now
  admits an import appends its own `import-ok` event when consent is enabled;
  the cross-tab caveat no longer suggests re-import as recovery (an overwrite
  by stale settings is not self-healing — settle other tabs first or restore
  from a post-save backup); and the probe key is documented as shared by every
  staged commit (routine saves included), not only imports. The fourth round
  (2 Minors, both on the round-3 wording): the import telemetry event's
  **storage persistence is best-effort** (the event always lands in the
  in-memory log; `recordTelemetry` ignores a failed write, so the stored log
  may remain unchanged), and the probe-scope sentence was narrowed to **staged**
  saves — imports and routine learner saves through `commitStagedWrites` —
  since settings written directly (the theme toggle's `saveTheme`) never touch
  the probe. Doc-only round: the build is unchanged, so all build-bound
  evidence remains bound on the round-3 build.
- **A/B on the frozen pre-change baseline** (`main` tip `747660ed`, page sha256
  `b3688ed6…`, 15,450,626 bytes → 15,457,662 bytes, +7,036 B = the PWA module,
  notice styles, manifest link and the review-round hardening below): Node
  module parse +0.71%, exam open +1.01%, page boot −1.12% medians in the final
  recorded runs — all with overlapping 95% intervals, so **no boot-speed claim
  is made in either direction**. The deltas are unstable across
  same-environment runs of the same code: boot flipped sign across the series
  (−0.9% / −4.7% / −3.8% / −1.5%, then one run at **+2.26% distinguishable
  slower**, then −0.45% / −0.20% / −0.12% / −1.12% back inside the noise on
  identical or near-identical code — the +2.26% outlier is kept documented as a
  negative signal rather than discarded), and exam open flipped from −1.49% to
  +0.72% to +0.54% to +1.01% with distinguishability never holding. The
  recorded artifacts are the conservative evidence, not a selection of the best
  run. All build-bound artifacts were
  regenerated on the final build, not re-bound:
  `docs/perf/PERF_{AB_NODE_PARSE,AB_EXAM_OPEN,AB_PAGE_BOOT,BASELINE,TRACE_STARTUP,INTERACTION_LATENCY}_PHASE_A.json`.
  The 30-minute exam soak re-run on the final build: **1,773 action cycles, 0
  action failures, 0 page errors, heap 33.39 → 30.94 MB (slope 0 MB/min)**.
  The stack-line parse benchmark re-recorded on the converged page
  (`audit-evidence/v1.1.0/parse-benchmark-converged-a176c3bc.json`, 21 rounds):
  embedded blocks parse in **39.5 ms** combined vs **63.3 ms** for the pretty
  canonical files; the stack-era A/B evidence files are kept as history, tagged
  with their own commit SHAs.
- **Suite wiring.** `mutation-lock.test.mjs` (4), `service-worker.test.cjs` (3),
  `storage-inventory.test.cjs` (4) and `embedded-data.test.cjs` (4) run in both
  `ci.yml` and `deploy.yml`; `browser-pwa.cjs` runs once per engine in browser
  part 5 (offline install, in-session update prompt, offline exam transcript and
  flashcard flows). Readiness block regenerated: Python **382** unit tests +
  **5** archive, Node **883/883** across 49 suites, measured on this build.
- The Pages smoke probe checks the PWA support set only once the live page
  advertises the manifest, so production deployments predating the PWA stay
  green until the support assets actually ship.

## Unreleased — a boot that fails now says so, and the gates that missed it are fixed

- Compact embedded vocabulary/phrase JSON; canonical source files are unchanged. At the frozen A/B baseline (`c8f19fec3ba716415f1eda957eac69666b215e29`, Node v22.22.3, 21 counterbalanced `--expose-gc` rounds), candidate HTML is **15.75% smaller** (28,279,108 → 23,824,313 bytes). Parse-time ranges overlap, so no speed improvement is claimed. Full methodology and per-block results: [`docs/v1.1.0/PERFORMANCE_AUDIT.md`](docs/v1.1.0/PERFORMANCE_AUDIT.md).
- Harden the Pages release gate to verify all four runtime asset hashes; repair partial offline caches; register service-worker cache writes synchronously without delaying navigation; add mutation-audit serialization and browser/smoke regression coverage, including an in-session worker-update prompt regression.
- **Local verification:** Python `unittest` discovers 365 tests: dependency-free run **356 pass, 9 skip** (PyYAML-dependent telemetry workflow gates); with `tests/requirements.txt` installed, **365/365 pass**. Exam archive conversion **5/5**; primary Node command after the additional regression tests **335/335**; telemetry **23/23**; workflow/shard scanner **31/31**; mutation audits **10/10 + 14/14**. The benchmark correction and comparison are documented with two order-reversed 21-round trials; size reduction is measured, no parse-speed gain is claimed.
- **Hosted verification:** implementation/test head `397247771df7764431b3e1ddb0a43ce9d366aff4` passed Static checks, all 15 browser cells (Chromium/Firefox/WebKit, including the deterministic early-message update-prompt regression), and the Pages probe in runs `48512343763` / `48512343795`. The combined local Node suite passed **354/354**, Python passed **365/365** with declared test dependencies, archive conversion passed **5/5**, and the PWA race passed six consecutive local Chromium runs; removing the `updatefound` listener makes that regression fail as expected. All verified CodeRabbit threads are resolved; its current review check is skipped on this stacked PR. PR #108 remains open and draft; do not merge, change the release hold, tag, release, or deploy without authorization.
## Unreleased — a boot that fails now says so, and the gates that missed it are fixed

The page had no failure surface of its own. `createApp` replaces `#app`'s children only after the
vocabulary has loaded, so any error thrown between the first module statement and `renderShell()`
left the learner on `Đang tải kho từ vựng…` for as long as the tab stayed open: empty `#content`,
a spinner, and a `console.error` nobody sees. The shell now carries a recovery panel *outside*
`#app` — so application code cannot hide it — with a classic-script watcher that needs no module
to run. `error`, `unhandledrejection` and a `chuyen-anh:boot-failed` event reveal it; a
`chuyen-anh:boot-ready` event hides it; a 15 s stalled-boot timer catches a boot that neither
finishes nor throws. The panel names the reason and links a reload. It reads no storage and
carries no user data.

Proven end to end rather than asserted: `tests/boot-recovery.test.mjs` injects three real failure
classes and one stalled boot into the shipped page and drives them in a real browser — **0/8 on
the pre-fix build, 8/8 after** at the 8-case revision that measurement used; the file is 10 cases today, 10/10 passing, with no environment variables needed. The fix also disclosed a
real defect while it was being built: a benchmark candidate that emitted `export` into a classic
script threw `SyntaxError: Unexpected token 'export'`, and the panel showed that message instead
of a second silent splash.

Four gate defects that let this class of failure through are fixed with it:

- **A browser scenario had no time bound.** Shard 4 of run `47028583473` ended after 111 s while
  a *passing* shard on the same commit takes 5 m 40 s — an early exit on one wait with no named
  cause. Every fresh-world scenario now races a named `FRESH_WORLD_DEADLINE_MS` (120 s, ≈4× the
  measured cost of the phase) and throws an error that says so. Shard 4 still passes (139.3 s).
- **The readiness generator understated two totals.** It named each Node suite by its pass count
  instead of its declared size, so `workflow-injection-scan.test.mjs` read 20 where it declares
  22 (it skips two parsed-walk cases without PyYAML, which is how CI runs it), and the Python row
  added four tests to its numerator but not to its stated total (368 vs 378 collected).
  `readiness_counts.py --check` was red on `main`; it is green now.
- **A CI-integrity test pinned a string and lost its guard.** It asserted the old wrapper call,
  which is exactly the call that had no deadline. It now asserts the wrapper shape, the bounding
  helper, the `Promise.race` and the named constant, so removing any one fails the gate.
- **A browser suite declared its cases in a loop.** Four real browser cases were invisible to the
  readiness row and total. They are declared one by one now and skip *with a reason*, never
  silently, when no browser is present.

The change costs 8,088 bytes (15,441,355 → 15,449,443) and does not measurably change boot time.
That is measured, not assumed: a **paired boot A/B, 25 samples a side**, fresh browser per sample,
the two builds alternated from a seeded coin, gave a cold median of 1203 → 1206 ms with a paired
95% CI of **−29.8 … +117.6 ms**, and a warm reload of 1158 → 1191 ms with **−22.6 … +90.9 ms**. Both
intervals contain zero, and each side was faster in roughly half the samples (9/25, 10/25).

That run used a corrected generator. The first harness seeded an LCG with `state * 1103515245 +
12345`, whose product exceeds 2^53 for any state above about 8.2 million; JavaScript rounds the low
bits away and the sequence repeats after roughly 15.8k values, which is not a sound basis for a
bootstrap interval (CodeRabbit, PR #107). It is now mulberry32 with `Math.imul`, the run was repeated
on the fixed code, and the table above is that repetition - not the earlier numbers relabelled. The
absolute level moved with the sandbox (1203 ms baseline here vs 1062 ms there, on a rebuilt 2-vCPU
container); only the paired difference is meant to be compared, which is why it is measured in pairs.

The paired harness exists because the single-build protocol cannot answer this: its `warmReady`
moved between −0.9% and +10.3% across four runs of the *same page*. Two clean 10-run protocols are
reported in `PHASE_A_EXIT_2026-12-09.md` with that spread visible rather than a chosen number.
Retained heap is flat (57.5 MB), every budget reports `within`, and the three cold-process A/B
harnesses read `node_parse` +1.36%, `page_boot` +6.25% and `exam_open` +8.34% — all three with
`distinguishableFromNoise: false` (overlapping intervals). Those three are *not* the number to read
for this change: they measure cold parse and cold open in a child process, where a 15.4 MB HTML file
re-read from disk varies by a few percent run to run, and the shift changed direction between the two
runs this branch recorded (−1.41/+1.44/−0.46 then +1.36/+6.25/+8.34) without any change to the code
that path exercises. The paired browser measurement above is the one that answers the boot question.

Every build-bound evidence artifact was re-generated against the new page rather than re-bound
(the manifest's own rule), so the evidence gate is green with fresh measurements: mutation matrix
**33/33 killed**, WCAG gate **27 states, 486 painted-pixel text runs, 0 failing**, and the perf
artifacts above.

The 30-minute exam soak took two attempts and both are on the record. The first **failed** on the
final build with `page.waitForTimeout: Target page, context or browser has been closed`, an empty
soak section and `pageErrors: []`; its cause was never established and it did not reproduce. The
second completed 30 minutes on `b3688ed6…` (15,450,626 B): **1,601 cycles, 0 action failures, 0 page
errors**, post-GC heap 30.53–33.46 MB over 31 samples, fitted slope **0.00 MB/min**, DOM 1,179–3,614,
on a host that reports 2 vCPU / 3940 MB. The artifact bound by the manifest is the second run.

## Unreleased — opening the exam tab no longer parses 10.7 MB to draw a list

The exam tab renders 106 titles with years, provinces, units, quality flags and counts. To do that it
parsed the whole archive: every transcript and every answer key, 10.7 MB of a 10.8 MB block, and 70.9%
of the page. It held 16.1 MB of heap after parsing (measured, forced GC) and spent ~40-58 ms in
`JSON.parse` and ~43 ms validating records the list never reads. A learner on a phone paid that on the
first tap of the exam tab, every session.

The page now ships a second, derived block — the same 106 records without `markdown` or `answerKey` —
and the list parses that. Whole records are parsed only when a paper is opened. Measured on the
shipped page, cold process per sample, builds alternated from a seeded coin, 31 samples a side:

| | before | after | |
|---|---|---|---|
| exam tab open (extract, parse, load) | 139.41 ms | 56.67 ms | **−59.4%**, 95% CIs do not overlap |
| JSON.parse of the archive block | 39.66 ms | 0.33 ms | −99.2% |
| validate + load | 43.41 ms | 2.26 ms | −94.8% |
| retained heap for the parsed archive | 52.7 MB | 37.0 MB | −29.8% |

p95 157.92 → 65.07 ms. Four independent runs: −59.4%, −59.9%, −61.5%, −62.5%; the A/A control on the
same harness shifted −1.6% with overlapping intervals. The list still shows the same 106 papers.

The cost is stated rather than hidden: the page grows 123 KB (15,305,411 → 15,432,424 bytes, +0.8%,
about 21 KB gzipped) to carry the catalogue block. That is a deliberate trade — 21 KB of transfer for
~83 ms of parsing on every exam-tab open — and it is measured, not assumed.

The split is only safe because it is proven. `tests/exam-archive-tiers.test.mjs` (10 cases) checks that
the catalogue is the archive minus exactly those two fields, in the same order, that every field the
list renders is present, that the catalogue block shipped in the page agrees record for record with the
archive block it summarises, that the catalogue loader still rejects bad metadata, and that the full
loader still enforces the transcript and answer-key checks the catalogue skips. One case reads the exam
controller's source and fails if anything before the detail view loads whole records — the regression is
one line, so a test that cannot fail on it is not a test. That guard was verified by reintroducing the
old eager call: it failed, and passes again when reverted.

The accessibility evidence (`docs/phase-a/evidence/a11y-wcag22-chromium.json`) now records which build
its numbers describe instead of implying they describe the current one. It was not re-measured here
because this sandbox cannot download a browser; the CI accessibility job measures the current build on
every push.

### What the browser suite caught that the unit tests did not

The first CI run on this change went red on `browser (firefox shard 5)` and `browser (webkit shard 5)`
(six further browser jobs failed earlier, at *installing* the browser from Playwright's CDN — a network
problem, not this change). A second run, after a first fix, took out `chromium shard 5` too. Both
failures had the same root cause as the change they broke:

* `tests/browser-exam-hostile.cjs` plants a hostile `unitLabel`/`province` in `#exam-data` and asserts
  the text appears on the exam card and in the province select. Both surfaces now render from
  `#exam-catalogue`, so the payload never arrived and the assertion inspected a page where nothing
  hostile had been placed. It failed on the *positive* check ("shown as text"); its inertness check
  would have passed vacuously, which is the worse problem — the suite had stopped testing anything.
* `tests/browser-sec01-exam-error-hostile.cjs` corrupts a record to force the loader's error panel and
  then waits for `.exam-warning[role="alert"]`. Corrupting `#exam-data` alone left the *catalogue*
  valid, so the list loaded fine and the panel never appeared: a 15 s timeout on all three engines.

Every one of the eleven Node tier tests passed while both suites were broken, because they test the
application and the application was correct. The fixtures were built on an assumption the change
invalidated — a test that plants data is only a test if the data lands where the assertion looks.

Both fixtures now mutate the block the view reads (`#exam-catalogue`, and the archive keeps the same
change so the served page stays self-consistent). `tests/exam-archive-tiers.test.mjs` gained a case that
reads each suite's source and fails if either rewrite disappears, or if the five paired field mutations
stop being paired; it was verified to fail against the old fixtures and pass against the new ones.

The reproduction is worth recording because the previous rounds ran the suites only in CI. A browser
*can* be had in a minimal Linux sandbox from npm — `@sparticuz/chromium@133.0.0` ships a Chromium and an
`al2023.tar.br` of the shared libraries it needs (Chromium 133.0.6943.0 launches once that is inflated
and `LD_LIBRARY_PATH` points at it). With `playwright-core@1.55.1` and `axe-core@4.14.0` from the same
registry, all twelve part-5 suites were then run locally against the shipped page and pass, and each
negative control still fails. That is what turned these two guesses into a diagnosis.

`tests/exam-detail-loading.test.mjs` (5 cases) also covers the view side that had no test at all: the
detail view paints a loading placeholder before the records exist, a stale render does not overwrite a
page the learner has navigated away from, and the list never needs `markdown`/`answerKey`. Both of its
guards were verified by mutation — removing the post-`await` view check or the placeholder turns the
corresponding case red.

## Unreleased — the page is 36% smaller and boots 35% faster

The vocabulary block carried, in every sense, a part of speech and gloss that repeated the headword,
a confidence that its evidence already implied, and two provenance fields (`sources`, `rationale`,
3.2 MB and 1.2 MB) that no runtime code has ever read. Those repetitions were 8.5 MB of an 11.4 MB
block.

The build now emits only what differs from the default, and the loader restores the rest. Measured on
the shipped page, same machine, cold process per sample, builds alternated from a seeded coin, 31
samples a side:

| | before | after | |
|---|---|---|---|
| page bytes | 23,894,490 | 15,305,411 | **−8,589,079 (−35.9%)** |
| vocabulary block | 11,398,831 | 2,920,195 | **−8,478,636 (−74.4%)** |
| boot (extract + parse + boot) | 297.87 ms | 191.47 ms | **−35.7%**, 95% CIs do not overlap |
| — extract the data blocks | 36.52 ms | 19.63 ms | −46.2% |
| — JSON.parse all three blocks | 111.77 ms | 64.54 ms | −42.3% |
| — boot over the vocabulary | 148.32 ms | 104.97 ms | −29.2% |

Four independent runs of the total: −34.7%, −34.8%, −35.7%, −35.7%, all with non-overlapping
intervals; the A/A control on the same harness shifted −2.35% with overlapping intervals, so the
effect is roughly fifteen times the noise floor. The deck is identical (6,841 headwords) and every
CEFR count matches the recorded v1.0.0 snapshot exactly.

The trade is only safe because it is proven: `tests/vocabulary_payload.test.mjs` restores the embedded
document through the shipped code and compares all 8,928 senses field for field against
`data/vocabulary.json`, and it checks the field allow-list against the data rather than a memory of
the schema — which is how it caught `needsIndependentValidation` being dropped (True for 64
source-supported and 35 disputed senses, so it is not derivable from the evidence). A second case
caught an empty `tags` list being dropped, and the runtime validator rejected the compacted payload
until it honoured the same "absent means empty" rule the readers already used.

The existing `perf_ab_node_parse.mjs` harness measured this change as neutral (+1%, intervals
overlapping) because it parses only the inline app module and is blind to 94% of the page. That is
now stated in its own output, and `scripts/perf_ab_page_boot.mjs` measures what a learner waits for.

## Unreleased — hosted CI is green on the fixed tree

Run **48217865431** on `4bd2114`: **17/17 jobs success**, the head that fixes the flaky A/A control
(run 48201608732 had failed `checks` on a documentation-only commit for exactly that reason).

Run **48195468673** on `2c85a71`: **17/17 jobs success**, with no cancelled job — the bounded install
holds, and webkit shard 4, which had been killed at 6m13, passed in 5 minutes.

Run **48077307491** on `12e350a`: **17/17 jobs success**, on the head that carries the browser-level
partial-reset case. (The first attempt on that head, run 48074582356, was 15/17: webkit shards 1 and 4
were *cancelled* after ten minutes, not failed, and the immediate re-run was fully green — runner
contention, recorded rather than assumed.)

Run **48059957697** on `4ec8984`: **17/17 jobs success** (`checks`, the accessibility gate, and all
fifteen browser shards across chromium, firefox and webkit). The two preceding heads each failed only
the `checks` job, and in both cases the failing command was `evidence_manifest.py --check`, not the
vocabulary step it sits under: the input digest was hashing gitignored build products, so it could
never match in a clean checkout. See D-06 and D-07 in the Phase A task register.

- **The Playwright install retries.** Run 48094557066 lost five of fifteen browser shards to the install
  step's five-minute bound while the other ten installed in seconds; the tests never ran. Each attempt now
  has its own bound and the step retries twice before failing, so a slow download cannot decide a verdict.
  Still no `continue-on-error` — exhausting the retries fails the step with a message. Two versions of this
  fix were themselves bugs, both caught in CI and both now pinned by tests: a 12-minute step inside the
  9-minute browser job (a slow install became a *cancelled* job, run 48101032113), and `timeout … | tee`,
  which does not bound anything because the `apt-get` from `--with-deps` keeps the pipe open (run
  48107584148). The install writes to a file with no pipe, and six mutants are caught.
- **A flaky perf test, found by CI, fixed at the root.** The A/A control in the A/B harness asserted that
  a file compared with itself never reports a separated interval. That flag is built for a 5% effect and
  is not a test of equality: under CPU contention it separated 1 run in 12, and the flake reddened a CI run
  on a documentation-only commit. Timing thresholds cannot fix it — an identical pair's median shift was
  measured from 0.1% to 445% — so the control now asserts only the deterministic layer (sample counts, each
  median inside its own interval, a 5× sanity band) and never a timing threshold. 0 failures in 40 runs
  under three busy loops on two cores, where the timed versions failed 4–6 in 20.

- **The interface text lookup is memoised.** It runs on every render, so the same labels were re-resolved
  forever. Measured against the pre-change code: a short label is **87% faster**, and a pathological
  40-sentence string with no rendering is no longer slower, because the not-translatable result is cached
  with a sentinel. The cache is a 512-entry LRU: its input can be learner text, so it must not grow with
  the life of the page.
- **The readiness counter regenerates the browser shards before measuring them.** A stale
  `tests/.shards/` (gitignored, generated) was recorded as a Node failure in the checklist three separate
  times in this pass; the gaps were only 1–2 tests, so it read as a real regression rather than as a build
  product. If the layout no longer matches its source, that is now raised instead of measured.

The partial-reset fix is now pinned **end to end in a browser** as well as in unit tests: a page whose
hard-word store refuses writes while the other stores accept them shows the failure toast naming
`danh sách từ khó`, never the success toast, and the surviving value is still in storage when the
assertion runs. Against the pre-fix build the same case times out waiting for that toast, because the
old code showed the success one.

Two benchmark questions were also settled rather than guessed:

- **The `node` series of `perf_protocol.mjs` is a harness artefact.** It imports the app ten times in
  one process, so sample 1 is ~40 ms and samples 2–10 are ~1.7 ms. Comparing two builds with two
  invocations therefore measures machine drift: it reported +11.8% for a build 4,316 bytes larger,
  then 5–10% "improvements" for the same pair in another session. `scripts/perf_ab_node_parse.mjs`
  makes each sample a cold process, alternates the builds and reports a 95% interval; measured
  **+0.96% at 31 samples, intervals overlapping, not distinguishable from noise**, with an A/A
  control at +0.50%. The change is performance-neutral on that path.
- **The memory result is reproduced on the shipping build.** A 30-minute soak of `8ec955d`'s build
  (1,870 cycles, 0 failures, heap 42.53 → 40.00 MB, DOM 2,586 → 1,548 nodes) gives **−22.81 KB /
  −1,478 objects** of JavaScript heap against **+3,357.29 KB / +93,723** native objects from minute 1
  to minute 30: the same direction as the first soak, stronger.

## Unreleased — bug fixes found by self-review, and the tests that now pin them

Three real defects, each with a regression test that fails against the code that shipped before it.

- **A partial reset was reported as a complete one.** `resetProgress` called `saveFlagged`,
  `saveSeenBadges` and `savePhraseProgress` for their side effect and checked only `persist()`, which writes
  five *different* storage keys. A quota refusal scoped to one of the three therefore produced "Đã xóa dữ liệu
  học." (data deleted) while the hard-word list, the badges or the phrase progress were still on the device.
  All four results are now checked together, and the failure message names the stores that survived (further
  translated through a pattern scoped to that one sentence, because "huy hiệu" is also vocabulary ID 5776's
  meaning and a global translation entry would rewrite dataset text — two static-app tests catch that).
  Three new cases in `tests/file-actions.test.mjs`, two new mutation mutants (M34/M35, both killed).
- **`heap_snapshot_diff.mjs` published truncated sums as heap totals.** The JavaScript/native split was
  computed from the top-N display list, so the committed A3.2 figures were wrong (see the entry above). The
  totals are now summed over every aggregated row, with an exhaustiveness assertion that the two halves
  reproduce the overall object delta exactly, and `tests/heap-snapshot-diff.test.mjs` (7 cases) fails
  against the old code.
- **The mutation harness could not see `src/` mutants.** `copyWorkspace()` symlinked `src/` from the
  repository, so a mutant applied only to `src/app/...` never reached the unit tests that import those modules,
  and a bundle-only mutant was invisible to them. `src/` is copied, and a mutant may name a `source:` path so
  the same edit lands on the module and on the bundle; both must contain the anchor exactly once.
- **Two brittle assertions replaced.** A static-app test allowed exactly 120 characters between
  `state.phraseProgress = {}` and its save (a comment inside the reset broke it); it now checks order within
  the reset body. And the CI failure that this batch's predecessor left behind — a stale `inputsSha256` in the
  evidence manifest, so `evidence_manifest.py --check` failed in CI while every other gate passed — is
  regenerated.

## Unreleased — Phase A memory investigation (A3.2) closed

- **The "unexplained memory growth" finding is withdrawn as a defect and replaced by a measured result.**
  Two independent 30-minute soaks on the final build (`cd259fef19f4…`, 23,888,551 B, 60 s samples, 1,743 and
  1,920 cycles, 0 action failures, 0 page errors) keep post-GC heap at 39.21–42.41 MB and *end below where
  they start* (42.31 → 39.82 MB). Global slope +0.0004 / −0.0007 MB/min; after a warm-up cut, +0.0138 to
  +0.0169 MB/min, reported separately and never averaged into a flatness claim. Detached DOM falls 2,586 →
  1,179 nodes and listeners 119 → 102 over the run.
- **`scripts/heap_snapshot_diff.mjs` now separates JavaScript heap from native objects** (`jsHeapGrowth` /
  `nativeGrowth`). This is what settles the question. The split is summed over **every** aggregated row,
  never over the truncated display list:

  | Window | JavaScript heap | Native (Chromium-mediated) |
  | --- | ---: | ---: |
  | minute 1 → 10 | −5.46 KB / −280 objects | +1,462.33 KB / +34,332 objects |
  | minute 10 → 30 | +10.82 KB / −1,801 objects | +611.23 KB / +49,216 objects |
  | **minute 1 → 30** | **+5.36 KB / −2,081 objects** | **+2,073.56 KB / +83,548 objects** |

  A second, independent 30-minute soak on the build that ships this change (`6874ede8…`, 1,870 cycles, 0
  failures, heap 42.53 → 40.00 MB) reproduces it and is stronger in the same direction: JS **−22.81 KB /
  −1,478 objects**, native **+3,357.29 KB / +93,723 objects** over minutes 1 → 30.

  So the JavaScript heap **shrinks in object count** across the whole run and moves by single-digit
  kilobytes either way, while all of the growth is native. Top native growers are all `blink::MediaQuery*`,
  32 B each. (`jsHeapGrowth` + `nativeGrowth` reconciles exactly with the run's total object delta of
  +81,467, which is how the exhaustiveness of both totals is checked.)
- **The earlier "46,366 detached nodes / 205 copies of the search shell" number is retracted.** It was
  sampled without a forced GC before the snapshot, so it counted uncollected garbage. The current path calls
  `HeapProfiler.collectGarbage` first; the same page then never exceeds ~65 detached nodes.
- **`blink::MediaQuery*` is a harness artifact, not app memory.** It stays at 14 in the app across eight
  controlled probes (`documents=1 nodes=2443 listeners=361` identical over 300 view switches), resets to 14
  on reload, and the app creates no `<style>`/`<link>`/`insertRule`. Its mechanism inside Chromium is
  recorded as an open **engine** question and is not claimed.
- **CI failure reporting no longer loses its own cause.** GitHub keeps at most 10 annotations per step; the
  old block emitted the cause plus a 60-line tail as 61 annotations. The cause and tail now go once into the
  job summary, and a dedicated step raises the failure. The screenshot hook now writes a reason file instead
  of exiting silently when no page opened.
- **Shard generation is validated again.** `scripts/shard_browser_suite.mjs`'s hard-coded line anchors into
  `tests/browser-learning.cjs` were re-derived after the screenshot-hook edit; all five shards regenerate,
  pass `node --check`, and shard 5 was executed end to end (`SHARD 5/5 PASS`).

## v1.0.0 stable — PUBLISHED and DEPLOYED (2026-12-01)

`v1.0.0` is released and live. Full evidence: [`audit/v100/stable-rebuild/CUTOVER_EVIDENCE.md`](audit/v100/stable-rebuild/CUTOVER_EVIDENCE.md).
The entry below documents the cutover procedure as it stood before it ran, and
its "not published / not cut over" statements were true when written.

- **Tag** `v1.0.0` — annotated object `ed50574` → commit `d9731a2`, never moved.
  `RELEASE_SHA = d9731a26839bfa5ec19af5e3eda90d885645c172`.
- **Release** `463461055` — stable (`draft=false`, `prerelease=false`), three
  verified assets: HTML `0fc13854…` (28,279,108 B), ZIP `af953ac5…`
  (3,122,575 B), checksums `cd02fc9f…` (177 B). Independently rebuilt from the
  tag and matched byte for byte; GitHub's server digests agree.
- **Pages** — deployment `8185529764`, `success`,
  `https://coderunknow.github.io/Chuyen-Anh/`. It carries `d319062` rather than
  the tag commit because `main` advanced with non-application commits; the
  `index.html` blob is identical on both (`8e0b2a9…`), which is the equivalence
  `app_release_gate.py` already accepted before authorizing the deploy.
- **Live verification** — `pages-smoke.yml` run `46574879335`
  (`release_tag=v1.0.0`) passed on a GitHub runner: `200` HTML,
  `APP_VERSION = v1.0.0`, embedded payload intact, rc5 markers present.
- **Dispatch paths** — PRs #95/#96/#97/#98 added `repository_dispatch`
  triggers for artifact resume, stable-deploy authorization and the smoke
  probe, because this environment has repository-content write but no Actions
  write.
- **Two probe bugs fixed, not worked around** — the PR-time expectation came
  from the stale `DEPLOY_HOLD` marker (now derived from the deployed build), and
  the tagged wait required the exact tag commit (now applies the same
  object-identity rule as the deploy gate, still failing closed).
- `DEPLOY_HOLD` is deliberately unchanged at `v1.0.0-rc11`; see §6 of the
  evidence file.

## v1.0.0 stable candidate — PR #88 MERGED into `main`; stable release NOT published, Pages NOT cut over (2026-11-30)

PR #88 (`build/v100-stable-rebuild`) was merged into `main` as merge commit
`38c167bba7e2e81ca751085759e6c372d988e662`. That commit is the merged
candidate and the integration evidence — it is **not** a release. As of this
entry: no `v1.0.0` tag exists, no stable GitHub release is published, and
production GitHub Pages has **not** been cut over to the stable build
(`DEPLOY_HOLD` remains `v1.0.0-rc11`, the last published prerelease). Nothing in
this document may be read as a completed stable publication or deployment.

`index.html` declares `APP_VERSION = 'v1.0.0'` and both release gates are
closed by default: `scripts/deploy_gate.py` opens because the hold names a
published release, while `scripts/app_release_gate.py` holds Pages until
`v1.0.0` is published in its channel **and** a separate dispatch confirms
`stable_deploy_authorized=true`. A force override alone is never sufficient for
a stable release.

### Stable cutover procedure (in order; each step is verified independently)

1. **Merge the stable candidate** (done: PR #88 → `38c167b`).
2. **Verify CI on `main`** at the merge SHA (green static checks, archive
   validation and the gated deploy run).
3. **Fix `RELEASE_SHA`**: read the full `main` HEAD SHA and create an annotated
   `v1.0.0` tag pointing exactly at it. Do not move or force the tag.
4. **Draft artifacts**: pushing the tag runs `release-artifacts.yml`, which
   creates a draft stable release (`isDraft = true`, `isPrerelease = false`)
   with exactly three assets — `chuyen-anh-v1.0.0.html`,
   `chuyen-anh-v1.0.0.zip`, `chuyen-anh-v1.0.0-checksums.txt`.
5. **Verify the draft independently** — tag SHA, channel, asset names, the HTML
   against `index.html` at `RELEASE_SHA`, the ZIP member bytes, the checksum
   manifest, and a fresh download checked with `sha256sum -c`.
6. **Publish the verified draft** as a stable release.
7. **Authorize Pages separately**: dispatch `release-published-dispatch.yml` on
   `main` with `stable_deploy_authorized=true`. Publishing a release is not,
   by itself, authorization to deploy.
8. **Verify production** — the Pages deployment state, its deployment SHA
   (`= RELEASE_SHA`) and the live `APP_VERSION = 'v1.0.0'` via
   `pages-smoke.yml` with `release_tag=v1.0.0`.

### SHA consistency guard (`StableReleaseShaGuard`)

New in this change; the stable path is fail-closed on commit identity, and the
prerelease path is untouched:

- **Artifacts (`scripts/release_artifacts.py`)**: before any build, draft
  creation or upload, a `v1.0.0` run resolves remote `origin/main` HEAD
  (`git ls-remote`, full SHA only) and requires the tag to identify that
  commit. Because README/docs commits may land on `main` after the tag is cut,
  a diverged tag is accepted **only** when the `index.html` blob is identical
  on both commits — i.e. the deployable application is provably the same. An
  unreachable remote, an abbreviated SHA, an ambiguous ref, or any application
  difference aborts before the first side effect.
- **Pages (`scripts/app_release_gate.py`)**: a stable `APP_VERSION` additionally
  requires the release tag to resolve (`gh api .../commits/<tag>`) to the exact
  commit the job deploys. The deployment commit must agree with `GITHUB_SHA`;
  disagreement, a query error or an abbreviated SHA holds the deploy — and this
  check sits ahead of every override branch, so `force_deploy` and
  `stable_deploy_authorized` cannot bypass it.
- **Workflows**: `release-artifacts.yml` normalises `origin` to the public,
  credential-free URL (a checkout may define a token-bearing one, and `git
  ls-remote` must never send a credential), and `deploy.yml` passes
  `GITHUB_SHA` to the gate so the checkout is cross-checked against the run.
- **Asset recovery (D-CUT-2)**: an already-published stable release that is
  missing assets is repaired in place — the pipeline uploads only what is
  missing to the same release id, never re-creates or re-drafts it, and after
  re-download verification appends a `### Verified assets` digest table to the
  stable release notes (`gh release edit --notes`, idempotent, state untouched).
- **Pages gate (D-CUT-1)**: the stable deploy guard accepts an identical
  `index.html` object when `main` has advanced past the tag with non-application
  commits; the previous exact-commit rule froze Pages forever after any docs or
  workflow commit. Differences and unverifiable lookups still fail closed.
- **Resume without Actions write**: `release-artifacts.yml` and
  `release-published-dispatch.yml` also accept a `repository_dispatch`
  (`release-artifacts-resume`, `stable-deploy-authorized`), which needs only
  repository-content write. It runs the identical job, script and guards on a
  GitHub-hosted runner — the path that can reach the release upload endpoint
  after a tag push can no longer be retriggered.
- **Recovery**: `release-artifacts.yml` gains an off-by-default
  `create_if_missing` dispatch input that packages an **already-pushed** tag
  whose run failed or never started. It requires `tag`, is refused with
  `dry_run`/a push event/another tag, and runs the same stable SHA guard — it
  exists so a failed packaging run never tempts anyone to move or re-create the
  tag.
- **Tests**: `tests/test_release_artifacts.py`, `tests/test_app_release_gate.py`
  and `tests/test_stable_release_path.py` cover the matching SHA, the mismatch,
  the unreachable remote and the no-side-effect-before-failure order; four
  mutation controls (skip the comparison, treat a failed query as a match,
  ignore the gate result, accept an abbreviated SHA) each fail the suite.

## v1.0.0-rc11 — current published prerelease (PR chain #83–#86 integrated, 2026-11-14)

`index.html` declares `APP_VERSION = 'v1.0.0-rc11'` and `DEPLOY_HOLD` names
`v1.0.0-rc11`, the published prerelease. This is the current version. The stable
identity `v1.0.0` is not the current release and is not authorized as stable. The
release path is the prerelease gate: `scripts/deploy_gate.py` is open because the
hold names a published release, and `scripts/app_release_gate.py` confirms that the
exact `APP_VERSION` is published in the prerelease channel.

Integrated into `main` by ordered merge: PR #83 (`a6191f6`), PR #84 (`3adb8be`),
PR #85 (`305678a`), PR #86 (`5cf8625`); PR #82 closed as superseded. The content
of this release is the former Round 8 candidate described below.

**Verification on the PR head (local release gate, all green):** Python
`unittest` **294 OK**; Node **305 pass / 0 fail** (static-app 146 +
exam-scoring 63 + exam-anomalies 7 + rc10-cefr 10 + v100-senses 8 +
telemetry-api 17 + exam-exempt-rubric 7 + core-invariants 11 +
exam-persistence 36); archive conversion **5 OK**; help-side-effect **5/5**;
audit-document counts **5/5**; workflow-integrity **26/26**; shard/lifecycle
**9/9**; artifact checks **21/21**; scoring probe
`nonExemptCoveragePct=100%`; `git diff --check` clean. Exact-head CI results
and the live telemetry recheck are recorded in the stable PR's closeout
comment. Review posture is stated honestly: CodeRabbit reviews are
COMMENTED (never an approval) and no maintainer approval exists on this
repository's PRs.

## Round 8 candidate (2026-11-12), later published as v1.0.0-rc11 — status at the time: PR #85 from `arena/chuyen-anh-r8-ready-review`, baseline `e663295…`, 2026-11-12 — NOT merged, NOT tagged, NOT released, NOT deployed

**Status: open pull request only.** Proposed to `arena/dedd1942-chuyen-anh` (not to `main`) from
`arena/chuyen-anh-r8-ready-review`. `APP_VERSION` and `DEPLOY_HOLD` are both `v1.0.0-rc11`.
No merge, no tag, no release, no Pages deploy: `scripts/deploy_gate.py` holds Pages while
`v1.0.0-rc11` is unpublished, and `scripts/app_release_gate.py` additionally requires the exact
tag to be published in the correct channel. **RC11 is a proposed candidate, not a release.**
`v1.0.0-stable` does not exist and is not claimed anywhere.

> **Superseded:** this candidate merged into `main` via PR #85 (content) and the
> PR chain #83–#86; its surfaces ship as `v1.0.0-rc11` (section above).
> Its later publication as the prerelease `v1.0.0-rc11` is recorded in that section.

### Round 9 — end-to-end audit and GitHub Actions optimization (PR #85)

Round 9 audited the whole application and its delivery infrastructure against
`2f686f7`, with independent probes rather than re-runs of the existing assertions
(`audit-evidence/round9/DEFECTS.md`, `TEST_INTEGRITY.md`, `actions/OPTIMIZATION_REPORT.md`).

- **Six confirmed defects fixed.** `ci.yml` declared the anchor `&ci-paths` and then
  copied its 77 entries by hand under `push:` (drift guaranteed, R9-01); four
  workflow files were covered by no CI trigger at all (R9-02); the browser matrix
  ran both suites sequentially in one job per engine, putting 13 m 16 s on the
  critical path (R9-03); the failure-screenshot artifact globbed `**/*.png` while
  nothing set `BROWSER_SCREENSHOT`, so it could never contain a file (R9-04); the
  readiness checklist and changelog still stated `263` Python tests (R9-07); and
  the `deploy.yml` checkout — the one job holding `pages: write` — left the
  workflow token in `.git/config` (R9-14).
- **CI shape — an optimization that was measured and reverted.** Splitting the
  `browser` job into a `browser × suite` matrix of six parallel jobs was implemented
  and run (`43376379586`): wall-clock **13 m 18 s** against the baseline's 13 m 19 s
  (a 1 s saving) for **+201 runner-seconds** (36 m 06 s → 39 m 27 s), because the exam
  suite costs only 11–61 s while the learning suite costs 387–740 s and is 99 % of
  the critical path. **The split was therefore reverted** to one job per engine
  running both suites, and the measurement is recorded beside the job (pinned by a
  test) so it cannot be re-introduced unmeasured. What was kept: explicit suite
  paths in `run-browser-suites.sh`, a real failure-capture path that writes a
  screenshot and uploads the full log on every outcome, and `fail-fast: false`.
- **New tools.** `scripts/ci_run_summary.py` turns the Actions API into the
  wall-clock / critical-path / runner-seconds numbers the report needs, and
  `tests/test_ci_workflow_integrity.py` (13 tests) pins the workflow properties.
- **Verification at the original Round 9 checkpoint (`b8f2c11`).** These are the
  counts for that snapshot, before the later PR #86 follow-up: Python `276 OK`,
  Node `302` tests with `0` failures, archive `5 OK`, 21/21 validator commands,
  both gates `deploy=false … held`. Eight mutations (M1–M8) each turned a guard
  red before being restored.
- **Not claimed.** The browser suites did not run in the audit sandbox (no browser
  binaries, no CDN egress), so cross-engine results are delegated to CI and are not
  reported as passing here. The optimized wall-clock is `N/A` until a real run of
  the new workflow exists. Screen-reader validation remains outstanding. The
  telemetry endpoint smoke failure is an external/upstream condition: `api/` and
  `supabase/` are unchanged across the green→red boundary and a 503 is not a
  version error.

### PR #86 follow-up — exact-once learning-suite sharding (candidate only)

The earlier `browser × suite` job split remains reverted. This follow-up tackles
its measured bottleneck inside the learning suite: `scripts/shard_browser_suite.mjs`
partitions the original source at five scenario boundaries, with a guard against
missing or overlapping lines. All five shards run on Chromium, Firefox, and WebKit;
part 5 also runs the complete exam and PWA offline-launch suites once per engine. `tests/run-browser-suites.sh`
with `PART` unset still runs the complete unsharded learning suite followed by exams and PWA checks.
This is still PR-only work: no merge, tag, release, or deployment. Cross-engine
measurements are recorded in `audit-evidence/round9/actions/OPTIMIZATION_REPORT.md`.

<!-- readiness-counts:changelog:begin (generated by scripts/readiness_counts.py) -->
- **Current follow-up totals** (measured, not typed by hand: `scripts/readiness_counts.py --write` regenerates this block, and re-measures until the generated rows and the suites agree (one suite reads those rows), so every figure below is from a run taken with the current rows in place; `--check` fails when it is stale; it supersedes the per-line recants below, whose figures were true on their own lines before the two v1.1.0 implementation lines converged).
- Python `unittest` **591 OK** (`discover` collects 591; the telemetry-smoke gate tests skip on a fresh checkout until `tests/requirements.txt` is installed, and CI installs it before discovery). Archive conversion **5/5 pass**.
- Node: every `tests/*.test.js` and `tests/*.test.mjs` suite (112 files) = **1643 pass, 5 skipped, 0 fail** (1648 declared; a case that skips for want of an optional dependency or a browser is still counted as declared, and it runs in CI, which installs both): `app-comment-stripping.test.mjs` (`7`), `app-composition.test.mjs` (`12`), `app-initial-state.test.mjs` (`24`), `audit-scripts.test.mjs` (`27`), `availability-report-ui.test.mjs` (`4`), `availability-report.test.mjs` (`19`), `backup-preview.test.mjs` (`14`), `boot-recovery.test.mjs` (`10`), `c8-link-profiles.test.mjs` (`6`), `cefr-deck-memo.test.mjs` (`11`), `ci-install-retry.test.mjs` (`5`), `composition-root-inputs.test.mjs` (`5`), `confetti.test.mjs` (`4`), `core-invariants.test.js` (`15`), `critical-path-invariants.test.js` (`24`), `css-color-parser.test.mjs` (`13`), `dashboard-view.test.mjs` (`25`), `day-index.test.mjs` (`4`), `def04-install-log.test.mjs` (`7`), `distractor-availability.test.mjs` (`8`), `e0-evidence-protocol.test.mjs` (`18`), `evidence-prose-consistency.test.mjs` (`10`), `exam-anomalies.test.js` (`7`), `exam-archive-interning.test.mjs` (`15`), `exam-archive-tiers.test.mjs` (`11`), `exam-clock.test.mjs` (`22`), `exam-detail-loading.test.mjs` (`5`), `exam-exempt-rubric.test.js` (`7`), `exam-filters.test.mjs` (`10`), `exam-mock-persistence.test.mjs` (`12`), `exam-mock-screen.test.mjs` (`11`), `exam-paper-nav-order.test.mjs` (`6`), `exam-persistence.test.js` (`36`), `exam-profile-consumer.test.mjs` (`5`), `exam-profiles.test.mjs` (`11`), `exam-scored-counts.test.mjs` (`5`), `exam-scoring.test.js` (`63`), `exam-view-controller.test.mjs` (`5`), `exercise-availability-cache.test.mjs` (`6`), `file-actions.test.mjs` (`32`), `harness-report-fidelity.test.mjs` (`6`), `heap-snapshot-diff.test.mjs` (`7`), `i18n-translation-cache.test.mjs` (`6`), `import-export-answer-key-invariants.test.mjs` (`9`), `insights-view.test.mjs` (`9`), `learn-view.test.mjs` (`54`), `learner-data-version.test.mjs` (`1`), `learner-import.test.mjs` (`7`), `learner-stores.test.mjs` (`26`), `listening-view.test.mjs` (`10`), `mock-composition.test.mjs` (`19`), `motion-budget.test.mjs` (`9`), `mutation-harness-controls.test.mjs` (`9`), `mutation-lock.test.mjs` (`4`), `page-data-block.test.mjs` (`8`), `perf-ab-node-parse.test.mjs` (`8`), `perf-ab-page-boot.test.mjs` (`4`), `perf-ab-render-latency.test.mjs` (`11`), `perf-ab-stats.test.mjs` (`9`), `perf-p3-ab.test.mjs` (`11`), `perf-p3-equivalence.test.mjs` (`6`), `phrase-view.test.mjs` (`25`), `plan-equivalence.test.mjs` (`6`), `pool-stats.test.mjs` (`13`), `pr121-status-consistency.test.mjs` (`8`), `prefs-schema.test.mjs` (`6`), `presentation-controller.test.mjs` (`34`), `privacy-retention-wording.test.mjs` (`5`), `pronunciation.test.mjs` (`16`), `pwa-offline-notice.test.mjs` (`4`), `rc10-cefr.test.js` (`10`), `recall-xp.test.mjs` (`14`), `release-channels.test.mjs` (`11`), `search-recall.test.mjs` (`8`), `search-view.test.mjs` (`22`), `sec01-adversarial-sinks.test.mjs` (`8`), `sec01-html-escaping.test.js` (`15`), `sec01-invariants.test.mjs` (`33`), `sec01-static-interpolations.test.mjs` (`6`), `sec01-stem-leakage.test.mjs` (`20`), `session-controller.test.mjs` (`31`), `session-flow-exports.test.mjs` (`3`), `session-results.test.mjs` (`18`), `session-review-exercise.test.mjs` (`33`), `session-review-omission.test.mjs` (`13`), `settings-view.test.mjs` (`55`), `sha256.test.mjs` (`6`), `shard-browser-suite.test.mjs` (`15`), `shell-view.test.mjs` (`18`), `signals-cache.test.mjs` (`3`), `signals-validity.test.mjs` (`3`), `soak-window-guard.test.mjs` (`7`), `static-app.test.js` (`158`), `storage-fault-matrix.test.mjs` (`22`), `storage-multitab-conflict.test.mjs` (`9`), `study-activity.test.mjs` (`14`), `study-config-view.test.mjs` (`35`), `study-goal.test.mjs` (`12`), `study-signals.test.mjs` (`36`), `sync-conflict-prototype.test.mjs` (`14`), `t06-scorable-population.test.mjs` (`2`), `t07-clock-copy.test.mjs` (`4`), `t08-ui-fixes.test.mjs` (`7`), `telemetry-api.test.js` (`20`), `telemetry-entrypoint.test.js` (`3`), `typed-text-cache.test.mjs` (`5`), `v100-senses.test.js` (`8`), `vocabulary_payload.test.mjs` (`7`), `word-detail-view.test.mjs` (`12`), `workflow-annotation.test.mjs` (`7`), `workflow-injection-scan.test.mjs` (`22`), `xp-award-persistence.test.mjs` (`8`).
<!-- readiness-counts:changelog:end -->
- **Browser suites outside the readiness universe.** The four suites the PWA port adds (`mutation-lock.test.mjs`, `service-worker.test.cjs`, `storage-inventory.test.cjs`, `embedded-data.test.cjs`) run in both `ci.yml` and `deploy.yml`; the `.cjs` suites are outside the readiness universe (it counts `*.test.js`/`*.test.mjs` only) and are listed here for visibility.
- **Current follow-up totals** (refreshed on the stable candidate PR head, 2026-11-29). Python `unittest` **378 OK** (9 telemetry-smoke gate tests skip on a fresh checkout until `tests/requirements.txt` is installed; CI installs it). Node `static-app.test.js` (`151`) + `exam-scoring.test.js` (`63`) + `exam-anomalies.test.js` (`7`) + `rc10-cefr.test.js` (`10`) + `v100-senses.test.js` (`8`) + `telemetry-api.test.js` (`20`) + `telemetry-entrypoint.test.js` (`3`) + `exam-exempt-rubric.test.js` (`7`) + `core-invariants.test.js` (`11`) + `exam-persistence.test.js` (`36`) + `audit-scripts.test.mjs` (`26`, the round-11 fail-verified audit-script regression controls incl. the learner key-source model, the mutation-harness CRLF/sweep-invariant baseline pins, the sweep submission-shape fixtures and the repo-rooted-target pin) = **342 pass / 0 fail**. These are the current suite totals; the initial Round 9 checkpoint figures above are retained as historical evidence.
- **Correction (Phase A, 2026-12-07, second pass).** Python `unittest discover` is still
  **378 OK** (Node moved to **786 pass / 0 fail / 0 skipped**, per-suite totals in the generated
  block of `audit/v100/FINAL_READINESS_CHECKLIST.md`). The Node total rose from 782 because
  `tests/learner-stores.test.mjs` gained four cases: a single-store write made directly through the
  same storage (theme, presentation, favourite, history, streak, progress) must not make the next
  staged save report a conflict. Those cases pin a **data-loss regression that the browser sprint
  caught in the A5 work**: the staged commit's baseline was only refreshed by `persist()`, so the
  tab's own direct write looked like another tab's change, the next save was refused and the graded
  answer was dropped. The baseline now lives on the live storage and is advanced by every write path
  (`commitStagedWrites` and `writeJson`), and a genuine foreign write is still refused. Reproduction,
  cause and the second defect found while proving it (phase 2 of the two-tab suite was vacuous) are
  in `docs/phase-a/PHASE_A_REPORT.md` §33.4.
- **Correction (Phase A, 2026-12-07).** The Python total above is read from `python3 scripts/readiness_counts.py --write`, which parses the discovery run, so it moved from `360` to `374` when the module-graph, build-determinism and mutation-harness suites were added (`tests/test_module_graph_is_dag.py` 6 cases, `tests/test_build_determinism.py` 8 cases), and to **378** when cases were added to `tests/test_ci_workflow_integrity.py` pinning that a failing browser shard keeps its cause (see `docs/phase-a/PHASE_A_STOP_AUDITS.md` SA-01 addendum). The Node figure in this paragraph covers the ten suites the paragraph names; it is not the total of every Node suite in the repository. The authoritative per-suite Node totals are the generated block in `audit/v100/FINAL_READINESS_CHECKLIST.md`.
- **Focused closeout checks.** Provenance test **4/4**; audit-document count tests
  **5/5**; workflow-integrity tests **27/27**; exact-once/shard/lifecycle Node tests
  **9/9**; `rc4_vocabulary_audit.py --check` reports **8,852 rows, 0 in general
  review**. CI failure screenshots and upload remain unverified on a failing run;
  green runs skip the screenshot-upload step. The PR #86 body records the exact-head
  Actions and Pages results and the unrun live telemetry smoke.

### Round 8 — asynchronous, cross-tab-safe exam-history persistence (PR #85)

- **Persistence rewritten around three mechanisms** instead of a read-back "repair": bounded
  tombstones for deletes and Clear (deletions are facts, additions are claims); the whole
  read → merge → write → verify inside `navigator.locks` `exclusive` when the platform offers it
  (every result reports the mode it actually obtained); and a hard refusal to write over a store
  the tab cannot read. Without a lock the guarantee is stated honestly as merge + verify +
  bounded repair, not linearizability.
- **Delete and Clear are detectable after a stale overwrite** — both bump the monotonic
  `generation` counter, so a tab that observed the operation reports `lost-clear` instead of
  silently re-adopting deleted records. A claim this operation introduced is reported as
  `tombstoned-claim` rather than dropped, and an attempt the store changed since this tab's
  snapshot is kept as stored (or reported `conflicting-attempt`).
- **Import is an explicit restore**: it takes the lock, refuses an unreadable store, and
  un-tombstones exactly the ids the file carries, so export → Clear → import works again
  (this regression was caught by all three CI browser engines, not by the unit tests).
- **One 1,000-character rule per answer, counted in code points**, enforced at the input
  (a handler that reverts an over-limit edit — deliberately **not** `maxlength`, which counts
  UTF-16 units over the whole field), the parser, a `too-long` validation with the measured
  length, the model and the validator. Pre-limit historical records in `candidates` **and**
  `acceptedAlternatives` are tagged `legacyOverLimit` and preserved, never truncated or dropped.
- **Snapshot selection by `examId` + `questionId` + `baseKeys`**, returning every backing
  snapshot instead of the first exam match; the unseen-attempt `score-mismatch` is fixed
  structurally by validating the union once, with a before/after repro in the evidence.
- **`--help` no longer executes `build_archive.py` or `release_artifacts.py`** (D75);
  `tests/test_script_help.py` proves it with a failing fake `gh` and a tree hash.
- **External review of this PR:** CodeRabbit (16 threads) and Copilot (10 comments) both
  reviewed it; every finding is dispositioned in `audit-evidence/round8/`
  (`CODERABBIT_85_DISPOSITION.md`, `COPILOT_85_DISPOSITION.md`), with the code fixes backed by
  tests that fail when the guard is removed.

### Sense-level CEFR & lexical integrity (Phase II)

- **8,852 vocabulary rows / 8,928 stored senses (`75` multi-sense entries, `UNCLASSIFIED = 0`, `unresolved = 0`):**
  - Sense distribution across all rows: `A1: 942 · A2: 1,160 · B1: 1,930 · B2: 2,230 · C1: 1,478 · C2: 1,188 · UNCLASSIFIED: 0` (active 6,841-word focus deck: `A1: 631 · A2: 809 · B1: 1,299 · B2: 1,768 · C1: 1,253 · C2: 1,100`; default `B2+C1` focus selection: `3,020` headwords / `3,043` senses).
  - Evidence distribution: `source_supported: 3,174 · cross_validated: 1,670 · disputed: 2,238 · editorial_estimate: 1,846 · unresolved: 0`; confidence: `HIGH: 4,844 · MEDIUM: 4,045 · LOW: 39 · VERY_LOW: 0`.
  - **100% source-locator verification (`4,844 / 4,844`):** `scripts/audit_sense_sources.py --check` verifies headword, POS, and CEFR level for every source-backed sense against pinned wordlists (`cefrj-vocabulary-profile-1.5`, `octanove-vocabulary-profile-c1c2-1.0`, `oxford-3000-wordlist`, `oxford-5000-expanded-wordlist`, and newly registered `cambridge-evp` in `audit/v100/refs/cambridge-evp-verified.tsv` with SHA-256 verification in `acquire-references.sh`).
  - **Multi-sense & seed hygiene:** Mapped `72` multi-POS / multi-sense splits with Cambridge EVP sense-level badges + entry `8174` (`March`), corrected `27` cardinal/ordinal numeral rows from `n` to `number` and `24` proper-noun capitalizations in `data/vocab-seed/*.tsv` (leaving `Learned_Vocabulary_List.md` legacy IDs untouched), and added a `WeakMap` `distractorPoolCache` in `index.html` reducing session consolidation/retry DOM transitions to `3 ms` median.
  - All `1,945` editorial estimates and editorial sense-gloss alignments retain `needsIndependentValidation: true` as an explicit provenance disclosure.

  - **Committed review queue kept current (audit finding `BUG-002`, 2026-11-09):**
    `audit/v100/evidence/sense-integrity-review-queue.json` had drifted from the data it describes —
    `8393` (`bloom`) was queued with the gloss `nở hoa` while the shipped row reads `hoa, sự nở hoa` — and no
    gate could notice because the auditor had no `--check` mode and no workflow ran it. The queue was
    regenerated (still `239` flagged of `8,852`; issue counts unchanged), `scripts/sense_integrity_audit.py`
    gained `--check`/`--artifact`, and the check now runs in `ci.yml` and `deploy.yml`, with
    `tests/test_sense_integrity_audit_artifact.py` pinning the artifact against a fresh regeneration.

### Phase III — +1,000 A1/A2 headwords with POS-attested level provenance

- `data/vocab-seed/22-a1a2-stable.tsv`: 1,144 CEFR-J/Oxford-3000 A1/A2 candidates absent
  from the pre-v1.0.0 bank; `expand_vocabulary.py` accepts **1,000 rows** (144 skips, each with a
  recorded reason: inflection 81 · word-family 53 · comparative 6 · spelling variant 4). Bank:
  8,852 rows, 8,112 headwords, 6,841-word focus deck, 1,271 archived (unchanged). Over the 1,000
  accepted rows, `level-source:` is `cefrj-vocabulary-profile-1.5` (892) or
  `oxford-3000-wordlist` (108), all POS-and-level attested and free of editor notes.
- **Corrected level provenance (audit finding `BUG-001`, 2026-11-09):** seven rows claimed an Oxford
  3000 band that Oxford prints for a *different* part of speech of the same headword, because the
  level had been copied from the composite band list of a multi-POS entry (`v. A1, n. A2`) instead of
  the band attached to the row's own POS. Fixed: `neither` adv A2→B1; `ride`, `run`, `stay`, `talk`,
  `welcome` v and `star` n A2→A1. The shipped `senses` already carried the POS-attested band, so only
  the legacy `level:*` tag and its `level-source` label disagreed with the data beside them. The
  accepted distribution is therefore **506 A1 + 493 A2 + 1 B1** (previously stated as 500 + 500); the
  source split is unchanged. `tests/test_seed_level_provenance.py` now resolves every seed row that
  names a reference work through the pinned reference files and fails on any band the work does not
  print for that POS (`5,316` rows checked, `0` unresolved).

### Exams — 100% non-exempt scoring coverage (`missing = 0`) & formal exemptions

- **5,155 / 6,708 questions scorable (`76.85%`, `100%` of non-exempt items) across all 106 papers:**
  - Refined section-header/answer-box filtering and multi-section transcription key alignment in `index.html` (`6,708` genuine questions across `106` papers; `missing = 0`, `inferred_unverified = 0`, `official_verified = 0`).
  - **SHA-256-bound curated domain-verified manifest (`data/exam-curated-keys.json`):** `2,146` audited entries (`1,407` scorable `curated_verified` / `curated_domain_verified` keys + `739` item-level formal exemptions), each cryptographically bound to `promptSha256` and `optionsSha256` and self-graded end-to-end through `gradeExamQuestion` by `scripts/exams/verify_curated_keys.mjs` (enforced fail-closed in `build_answer_keys.mjs`, `ci.yml`, `deploy.yml`, and `release_artifacts.py`).
  - **Formal exemption taxonomy (`1,553` items):** `structural_transcription_defect: 768`, `missing_stimulus: 627`, `open_ended_writing_or_speaking: 158` (`byUngradeableReason`: `ocr-structural-defect: 749`, `stimulus-incomplete: 627`, `essay-open-ended-exempt: 158`, `option-overflow: 12`, `key-not-an-option: 7`). Open-ended writing/speaking prompts are excluded from the objective score denominator while still providing advisory 4-criterion rubric feedback (`advisoryRubricEvaluation`) when answered, and submitted summaries display an explicit `#exam-exemption-breakdown` strip.
  - `officialScore` remains `null`/`false` (`0/106` papers checked against sealed primary official marking sheets).

  - **Advisory rubric reaches every exempt open-ended item (audit finding `BUG-003`, 2026-11-09):**
    `2022/ha-noi/so` Q51 is a 250-word academic essay prompt that the protected parser types as `text`,
    because its wording is not the pattern that parser recognises as an essay. The runtime keyed the
    4-criterion rubric on `responseType === 'essay'`, so that one item returned `ungraded` with **no**
    rubric and a 3-row textarea, while the exemption strip and the readiness documentation both promised
    feedback. Of the `158` `open_ended_writing_or_speaking` exemptions, `157` are typed `essay` and one is
    typed `text`. A single `examIsEssayItem(question, key)` helper now decides essay-format input, the
    rubric hint, the verdict label and the override field from the curated exemption, so the parser stays
    untouched and `tests/exam-exempt-rubric.test.js` proves all `158` items yield advisory feedback.

- **Independent review of the five fixes (2026-11-09):** eight corrections, all verified before applying.
  Three were stale statements the earlier corrections had left behind: `README.md` (two bullets) and the
  `22-a1a2-stable.tsv` header still described Phase III as `500 A1 + 500 A2` when the accepted distribution
  recomputed from `data/vocabulary.json` is `506 A1 + 493 A2 + 1 B1`, and this file still quoted the old
  totals. Four were guards that could pass without proving their claim: the CI-coverage test accepted a
  suite merely *named* in `ci.yml` (now only `node --test` run blocks count, comments stripped) and compared
  the Python total to a regex with a `±5` tolerance (now exactly `discover`'s `countTestCases()`); the seed
  provenance test split multiword Oxford headwords on whitespace, so `according to` (prep, A2) also attested
  a bare `to` (prep, A1) — headwords now split only on `,` and `/`; and the objective-item guard skipped
  keys flagged `scorable: false`, the very flag it exists to police — it now skips only items carrying an
  `exemptionCategory` (all `739` non-scorable keys do). The eighth: `sense_integrity_audit.py` `drift()` now
  names the fields that differ instead of always printing `meaning`. Each tightening was proved with a
  reproduction: a commented-out `node --test` line fails the coverage test, and a single key flipped to
  `scorable: false` without a marker fails the essay-gate guard.

- **Independent review round three (2026-11-09):** five confirmed findings fixed, one declined.
  `sense_integrity_audit.py --check` compared a projection of the evidence, so a rewritten `scope`, an
  unknown field, a duplicated entry or a reordered list all passed — it now compares the complete payload.
  The `text`-typed exempt essay's `0..1` override box stored "0.75" as an answer string and every credit
  graded `incorrect`; `examIsEssayItem()` now decides the override branch, the correction parser and the
  `(Rubric)` label, and an out-of-range credit is `ungraded`. `ci.yml` now runs CI for PRs stacked on
  `arena/**` (previously `main` only, so this stacked PR ran nothing; no deploy gate changed),
  `release_artifacts.py` runs all seven Node suites, and `DEFECTS.md` D6/D25 were restored verbatim with
  the correction kept in D27/D28. Declined: re-adding replacement rows to reach `500 A1 + 500 A2`, which
  the maintainer rejected for `BUG-001`.

### Import-surface hardening (Round 4, 2026-11-09)

- **D37 (P2): an imported history file could render markup.** `paper.metadata.year` reached the history row without
  `escapeHtml`, and `validateExamResultHistory` accepted any `metadata` shape, so an edited export with
  `year: "<img src=x onerror=…>"` imported cleanly and rendered as HTML on the app origin. The row escapes the year now,
  and the validator requires `year` to be an integer in `1900…2200` and the paper text fields (`province`, `unit`,
  `unitLabel`, `source`, `quality`, `answers`, `note`) to be strings of ≤ 500 chars (the real maximum is a 187-char
  source URL). A genuine export still round-trips unchanged.
- **D38 (P3): `correction.candidates` was validated for array-ness only**, so `["0.25", 7]` imported as a correction.
  Each candidate must now be a non-empty string of ≤ 1,000 chars (the real maximum is 115).
- **D39 (P2): a regression test that never ran.** `tests/test_sense_integrity_audit_artifact.py` defined its F2 mutant test
  *after* its own `if __name__ == "__main__": unittest.main()` line, so `unittest` never collected it and the suite was green
  without ever proving the evidence gate rejects a reshaped artifact. The method is a real class method now and passes (all four
  mutants rejected); `tests/test_ci_gate_coverage.py` fails on any definition nested in a `__main__` guard or any `test_*`
  function that is not a `TestCase` method. Python totals `254 → 256`.
- **Regression test:** `tests/exam-scoring.test.js` → "rc10 import hardening"; removing either the escape or the
  validator checks makes it fail. Totals: Python `257 + 5 = 262 OK`, Node **235 / 0 fail**.
### Persistence concurrency, backup truthfulness & accessibility (Round 7, 2026-11-09)

- **D55 (P2, user-reachable): a corrected exam history could not be imported on the device that held the uncorrected copy.**
  `mergeExamResultHistory` compared whole attempt objects, including `summary` and `questionResults`. Those are derived
  from the responses plus the corrections in force, so once one device corrected a key the same attempt scored
  differently on the two devices, the ids collided with different payloads, and the import failed with a raw
  `conflicting-attempt` toast. Reproduced by driving the shipped UI
  (`audit-evidence/round7/scripts/r7-browser-corrected-import.mjs`: pre-fix `FAIL … conflicting-attempt`, post-fix
  `PASS`). Attempt identity is now the learner's own data - paper key, responses, timestamps - and the merged result is
  re-scored from the corrections, so the score still follows the key.
- **D56 (P2): a paper key the importer cannot validate was accepted at creation.** `examPaperKey` joins `examId` and
  `contentSha256` with `@`, while the validator allows no `@` inside the id; an id such as `2026/tool@x/so` therefore
  built a record that could never be saved, and the "download the JSON" advice in the error toast produced a file the app
  itself rejected with `invalid-paper`. `createExamResultRecord` now refuses such a record before anything is reported as
  saved, and the key pattern has one definition shared by writer and validator.
- **D57 (P2): two tabs could overwrite each other's exam attempts.** A tab keeps `examResults` in memory for the whole
  session; the `storage` listener reloads it, but a tab that is *inside an exam* cannot reload without discarding the
  attempt. Writes now merge with what the key really holds, using the caller's history as the base so a deletion or a
  clear is never resurrected. Reachability: the shipped UI's `storage` reload made the naive two-tab repro pass, so this
  is a latent hardening rather than an observed loss.
- **D58 (P3): retention trimmed by array position, not submission time.** An imported attempt with a later `submittedAt`
  (a device whose clock runs ahead) sat first in the array, so `slice(-50)` dropped the *newest* local attempt and kept 49
  older ones. Ordering now happens on submission time in `addExamResult`, `mergeExamResultHistory` and every persist.
- **D59 (P3): the settings copy described a backup that does not exist.** It said the v1 file held only flashcard
  progress, favourites, streak, history and settings - omitting the `phrases` block the exporter has written for
  releases - and said nothing about the CEFR filter, theme and interface language, which really are device-local.
  Corrected in both languages and pinned by a test.
- **D60 (A11Y, P2): the "Chưa phân loại" CEFR chip failed WCAG 2.2 AA contrast at `3.52:1`.** The cause was
  `opacity: .72` on unavailable chips, which multiplies the text colour, so no palette value could pass while the fade
  stayed. The fade is gone (the dashed border and the "0 từ" count already carry the state, and the chips expose
  `aria-disabled`); the axe scan is clean in light and dark themes.
- **D61 (A11Y, P3): two labelled groups had no accessible name, and search favourite buttons were indistinguishable.**
  `aria-label` on a plain `<div>` (`.hero-metrics`, `.pagination`) is ignored by assistive technology; both are now
  `role="group"`. The favourite buttons announced the same name for every row and exposed no state; they now name the
  word and carry `aria-pressed`.
- **D62 (P3): six exam toasts had no English rendering.** In the English interface the most consequential exam flows
  (a refused save, an import confirmation, a missing paper) still spoke Vietnamese. All six now translate, asserted by a
  test over every literal toast string.
- **Verification:** Node `static-app` (`146`) + `exam-scoring` (`60`) + `exam-anomalies` (`7`) + `rc10-cefr` (`10`)
  + `v100-senses` (`8`) + `telemetry-api` (`17`) + `exam-exempt-rubric` (`7`) + `core-invariants` (`11`)
  = **266 pass / 0 fail** on one line; Python `unittest`
  **257 OK**, `test_archive.py` **5 OK**; `18/18` `--check` gates; Chromium E2E `browser-learning.cjs` + `browser-exams.cjs` PASS;
  axe-core 4.14.0 clean over 6 views × light/dark × desktop/375px, `320px` reflow, `200%` text zoom, reduced motion,
  keyboard focus; stateful fuzz `150 × 14 = 2,100` operations and **`29,529`** invariant checks with `0` violations (the
  `11,677` figure quoted for Round 6 was neither operations nor checks; it is superseded by the measured figure).
- **Not changed on purpose:** the v1 backup contract. Phrase progress was already carried; the CEFR filter, theme and
  interface language stay device-local, which is a product decision documented in the report, not a schema change.


### Import union & paper-snapshot integrity (Round 6, 2026-11-09)

- **D48 (P2): a merged history could exceed the 50-attempt window and the import blamed storage.** `mergeExamResultHistory`
  returned the union of two valid histories without applying `EXAM_RESULT_HISTORY_LIMIT`. With 40 local and 20 imported
  attempts the union was 60, `validateExamResultHistory` refused it inside `saveExamResultHistory`, and
  `importExamResultHistory` reported `storage-failed` — an error naming a healthy subsystem. The merge now sorts by
  `submittedAt` (stable), keeps the newest 50 (the order the history screen already assumes), and drops the papers and
  corrections that only the dropped attempts used. Repro `audit-evidence/round6/scripts/r6-merge.mjs` (`storage-failed`,
  `storedAfter: 40` → `ok`, `storedAfter: 50`); regression test fails pre-fix (`31/1`) and passes post-fix (`33/0`).
- **D49 (P3): a second attempt could silently overwrite the shared paper snapshot.** Every attempt of one archive shares
  `paperKey = examId@contentSha256`, so `addExamResult` replaced the stored snapshot when a second attempt carried a
  different question set. The earlier attempt's answers then pointed at questions the paper no longer held: the history
  failed its own validator (`unknown-question-response`) and could neither be saved nor export-restored, with nothing
  reported at the moment of corruption. A conflicting snapshot now throws `Conflicting exam paper snapshot.` and the
  stored history stays valid. Not reachable from today's UI (it always practises the full paper); found by the Round-6
  stateful fuzz (`25` violations pre-fix, `0` post-fix), minimised in `scripts/r6-snapshot.mjs`.
- **Verification:** `9/9` mutants around the two fixes killed (`scripts/r6-mutants.mjs`); fuzz `150` sequences × `14`
  operations = `11,677` invariant checks with `0` violations; backup round trip field-for-field identical; corrections
  re-score stored attempts, survive export/import and are pruned with the attempt. Totals: Node **`238 / 0 fail`**
  (`exam-scoring` `31 → 34`), Python `257 + 5 = 262 OK`, `18/18` `--check` gates exit `0`.
- **Not changed on purpose:** the v1 backup still excludes phrase progress and the CEFR selection (stated in the UI copy;
  a schema change, not a fix), and `paperKey` stays content-unaware (content-addressed keys would change the persisted
  format and the merge/dedupe semantics of every existing history).

### Engine invariants & import coherence (Round 5, 2026-11-09)

- **D40 (P2): the test suites did not detect changes to the engine.** Mutation testing over the shipped learning/grading code
  applied `12` one-token mutations (`11` with observable behaviour) (ease cap, learning interval, penalty, mastered cap, CEFR-unclassified admission, essay
  bands, NFC folding, apostrophe stripping, history limit, import cap, empty-response matching); **all `11` behaviour mutants
  survived every shipped suite** (`0` killed). CI green meant the suites ran, not that the engine was right. New suite `tests/core-invariants.test.js` (`11` tests)
  kills **`11/11`**, including an exact `180`-day mastered cap (the old assertion `≤ 180` also accepted a `120` cap) and a
  punctuation-only key whose response normalises to `''` (the only path that distinguishes the empty-response guard, which is
  otherwise unreachable behind the earlier `answered` check).
- **D41 (P3): the import validator accepted snapshots that cannot be graded coherently.** Duplicate option ids, a selectable
  question with no options, an orphan key, two keys for one question, and non-string `acceptedAlternatives` all imported.
  Each is now rejected; all `106` genuine papers (`6,708` questions/keys, `0` violations of every new rule) still validate,
  and the adversarial probe drops from `8` accepted to `4`, the rest being non-scoring cosmetics.
- **D45 / D46 (review round 2):** `deploy.yml` ran six of eight suites while the checklist claimed both workflows
  named all eight, and the readiness row's per-suite counts were only compared with each other. The gate now checks
  every testing workflow and compares each stated count with the file's `test(` declarations (verified equal to the
  runner's `pass` count for all eight suites).
- **Also probed, no defect:** multi-select is unreachable (`0` of `6,708` questions), wrong options never raise credit
  (`0` monotonicity violations over every option subset), telemetry review clean, persistence adversaries all sanitised.
- **Verification**

- **Validators & `--check` gates:** `expand_vocabulary`, `build_vocabulary`, `build_senses`, `audit_sense_sources`, `validate_vocab`, `embed_vocabulary`, `build_phrases`, `validate_phrases`, `embed_phrases`, `build_answer_keys`, `verify_curated_keys`, `audit_rendering`, `classify_anomalies`, `embed_archive`, `audit_vocabulary_quality`, `vocabulary_cefr_review`, `vocabulary_evidence_review`, `rc4_vocabulary_audit`, `audit_exam_provenance`, `generate_vocab_audit_dev5`, and `sense_integrity_audit` (new `--check` mode, wired into `ci.yml` and `deploy.yml`) all pass cleanly.
- **Automated suites:** Python `unittest` **291 OK** + `scripts/exams/test_archive.py` **5 OK**; Node `static-app.test.js` (`146`) + `exam-scoring.test.js` (`62`) + `exam-anomalies.test.js` (`7`) + `rc10-cefr.test.js` (`10`) + `v100-senses.test.js` (`8`) + `telemetry-api.test.js` (`17`) + `exam-exempt-rubric.test.js` (`7`) + `core-invariants.test.js` (`11`) + `exam-persistence.test.js` (`36`) = **304 pass / 0 fail**; sequential Chromium E2E (`browser-learning.cjs` + `browser-exams.cjs` with `axe-core` WCAG 2.1 AA, `320–1440px` viewports, VI/EN, Classic/Modern, light/dark, `file://` standalone) **PASS**; `speed-benchmark.cjs` **PASS** (`3 ms` median consolidation/retry DOM latency, `0` page errors).
- Current gates, defects, work log, and readiness report: `audit/v100/{GATES,DEFECTS,WORK_LOG,FINAL_READINESS_CHECKLIST,FINAL_READINESS}.md`.
  Separate explicit authorization is required before merge, tag, release or deployment.

## v1.0.0-rc10 — full vocabulary revalidation, 2,000 new headwords, 314 new phrases, and fail-closed exam inference (2026-11-03)

**Status: published prerelease.** Tag `v1.0.0-rc10` points at the merge commit of PR #81 into `main`. `APP_VERSION` and `DEPLOY_HOLD` are both `v1.0.0-rc10`. Release artifacts were built by `.github/workflows/release-artifacts.yml` from the tag; Pages was deployed by `.github/workflows/deploy.yml` after the deploy gate opened.

### What rc10 delivers

- **P2 — CEFR leak fix.** `translateUiText` sent CEFR level badges through the translation pass, so every non-Vietnamese UI rendered the raw level code. Badges now map to their localised label at token level before the translator sees them. `tests/rc10-cefr.test.js` asserts the resolved badge text for all 3,072 configurations.
- **P3 / G1 — every vocabulary row revalidated.** 7,852/7,852 rows carry a final disposition naming the reference consulted: `verified_agree` 576 · `verified_precedence` 1,006 · `verified_corrected` 915 · `verified_below_scope` 1,010 · `pending_ledger` 425 · `no_reference` 1,920 · `verified_new_reference` 2,000. 1,921 corrections written with per-row source. `machine_assessed = 0`.
- **P4 / G2 — every phrase row revalidated.** 1,094/1,094 rows: `no_phrase_reference` 774 · `phrase_listed` 6 · `verified_constituent_bound` 314. No phrase is granted the level of a word inside it.
- **P5 / G3 — exactly 2,000 new headwords.** Bank 5,852 → 7,852 rows. Levels B1 261 · B2 739 · C1 642 · C2 358. Each row names its level source and locator.
- **P6 / G4 — 314 new phrases, 228 distinct phrasal verbs.** Bank 780 → 1,094 rows; phrasal verbs 184 → 412.
- **Exam inference fail-closed.** The rc10 bank expansion would have silently inferred eight new answer keys — one wrong. Inference now reads `scripts/exams/inference-lexicon.json`, a pin of the lexicon that existed when the keys were last reviewed. The builder refuses to run without a valid pin; `tests/test_exam_inference_fail_closed.py` proves all six failure modes exit non-zero and never touch the generated artifacts.
- **Words Only / Words + Phrases scope.** A persisted study scope with visible controls; words-only refuses phrase practice and never deletes or re-levels a phrase row.

### Verification

Python **187 OK** · `static-app.test.js` **144 pass** · `exam-scoring.test.js` + `exam-anomalies.test.js` + `rc10-cefr.test.js` **41 pass** · browser suites green on chromium/firefox/webkit in CI. `build_answer_keys.mjs --check` clean; answer-key artifacts byte-identical to the reviewed pre-rc10 versions (3,011/6,804 scorable, 3,793 missing).

### Stable readiness remains NO-GO

No official exam answer key was obtained. All exam data carries the `archive_transcription_repost` provenance class.

## v1.0.0-rc9 — honest scorable-only exam grading, five root-cause fixes, and a learner-chosen CEFR filter (2026-11-02)

**Status: release candidate.** `APP_VERSION` and `DEPLOY_HOLD` are both `v1.0.0-rc9`; the candidate lives on `arena/afc9efd3-chuyen-anh` (PR #80) until every gate passes. The merge/tag/release/deploy ledger, with the exact SHAs observed, is recorded in `AGENTS_LOG.md`; nothing in this section claims a published release. No vocabulary row, gloss, ID, progress key, backup-schema field or scheduler rule is deleted or rewritten by this candidate, and the priority order `due → weak → learning → new → review → mastered` is untouched.

### Scoring no longer guesses — the honest denominator (`rc9-scorable-only-v1`)

- **The false "100% scored" claim is fixed at the root.** rc8 filled every gap with linguistic inference, so `6,804 / 6,804` looked complete while 2,347 items had no answer the transcription could support. rc9 scores **3,011 / 6,804 (44.25 %)** and reports **3,793 ungradeable** items with a reason each: `no-source-answer` 3,228, `stimulus-incomplete` 488, `multiple-letters-for-single-item` 23, `key-not-an-option` 22, `option-overflow` 21, `letter-with-mismatched-text` 11. No constructed response (word formation, sentence rewrite, open cloze, error correction) is keyed by a generated sentence any more: a machine-written answer is a guess, so the item is left to self-assessment instead of being marked wrong against it.
- **New statuses are first-class:** `invalid_key` (56) and `ambiguous_review` (21) join `incomplete_stimulus` (488); ungradeable records carry `scorable: false`, `ungradeableReason` and an explanation shown in the UI. A `user_confirmed` key remains a learner correction, never `official_verified` (`official_verified = 0`).
- **Denominator change is explicit:** `earnedPoints / scorableDenominator`; completion (`answeredScorable / scorableTotal`), accuracy (`earnedPoints / graded`) and the ungradeable count are reported separately, and every result keeps the non-official disclaimer.

- **Per-paper coverage is real now.** `scoredCount` used to be `answerKeys.length`, so all 106 papers advertised 100% and `docs/exam-scoring-audit.md` printed `55/55` for a paper with 2 scorable items. One shared `isScorableKey()` predicate now feeds both the per-paper count and the archive totals; a test asserts every row matches its own keys and that the rows sum to the archive total (`3,011` today).
- **The UI stopped over-claiming too.** The catalogue warning, the practice intro, the HTML/OCR banner and the result summary no longer say "100%"/"toàn đề": they print `scorable/total` (counted from the records), the coverage percentage, a `Denominator (scorable)` card, a `Not scorable` card, and "graded over the scorable items only". Browser assertions were updated to the new copy.

### The five open issues, fixed where the defect was (#75–#79)

- **#75 — invented replacement keys.** The runtime `examRuntimeFallbackInference` no longer synthesises a candidate answer for choice/text items: with no usable stored key the item is returned as ungraded (`ungraded`, reason `no-source-answer`), never scored against a guess. `extractExamAnswerKeys` records the abstention instead of falling back to option A, and the builder no longer generates keys for constructed responses (`inferSentenceRewrite`, `deriveWordForms`, `inferOpenCloze` and the hardcoded error-correction key were removed). Only a cross-archive exact prompt match reuses another paper's *stored* key verbatim.
- **#76 — global numbering.** Answer alignment is section-aware (`examAlignQuestionEntries` matches within the section the question was parsed into) and a key is only attached when the entry's own numbering and section agree; the stored entry is kept untouched and its `verificationStatus` is never upgraded by the alignment step.
- **#77 — A/B/C/D rebalancing.** The builder only emits a provisional choice key when the evidence has a positive margin; the previous "pick the letter that appears most often" behaviour and its statistical tie-breaking are gone. Only **245** keys are still `inferred_unverified` (`reasoned_inference` 187, `reconstructed` 58) and every one of them is a choice item whose own context gives one option a positive margin; the rc8 audit's `1,384` inferred keys with an `84.3 %` option-A skew came from the statistical fallback, and that fallback is gone — items it used to key are now ungraded, **not** re-lettered. No existing key was changed on statistics alone.
- **#78 — essay scoring.** `scoreExamEssayRubric` keeps score, confidence and `needsReview` separate; off-topic, template-shaped and too-short answers are rejected (`topic_not_verified`), and a correct answer worded differently is not penalised.
- **#79 — images.** `examStimulusState` now returns five explicit states — `image` (the source really carries the figure), `placeholder` (`[Hình ...]` kept where the figure was), `literal-image-text` (the bare word `IMAGE` kept as text), `missing` (the item asks about a figure the source never had) and `broken` (a reference exists but the renderer cannot load it) — plus `none`. Figure-dependent items without a usable stimulus are never scored, the reason (`missing_diagram_or_figure`, `visual_placeholder_only`, `literal_image_text`, `broken_image_reference`) is attached to the key and shown in the session and the result, and a missing image no longer breaks the session. Per-item detection replaces the former paper-level `EXAM_MISSING_FIGURE_PAPERS` guess list. In the current archive **0** papers carry an image reference at all, so **3** papers contribute figure-dependent items that are excluded (`missing_diagram_or_figure`); the one item previously flagged as a bare `IMAGE` was a sentence-transformation task word (`2022/bac-giang/so` item 1), so its stored key is used again and its flag disappeared (see the stimulus-state test). the earlier "26 items mention a picture" figure came from a keyword sweep that also matched words like "paragraph" and figurative uses.
- **Correction recorded:** issue #75 states "15 of 26 papers" carry a guessed or unusable key. The regenerated keys give **565 unusable key records across 56 papers** (`invalid_key` 56, `ambiguous_review` 21, `incomplete_stimulus` 488), with **13** papers holding exactly one. The narrower Task C count (161 keys in 26 papers) only looked at letter-level defects and ignored missing stimulus. The PR carries the recount evidence; the issue text is not silently rewritten.

### Review round: five review findings, reproduced then fixed

- **Incomplete-option flags hit text items.** A word-formation gap transcribed with one stray bullet was rejected as a structural defect and lost its stored key. The flag now applies only to `choice`/`multiple`/`true-false` items; the classifier therefore reports `incomplete_option` **0** and 64 items with real keys are graded again.
- **A bare `IMAGE` token was treated as a missing figure.** The token only counts when it fills a slot (its own line or an option) or the sentence asks about a figure; inside a task sentence it is the word to transform. `examStimulusState` distinguishes `image` / `placeholder` / `literal-image-text` / `missing` / `broken`.
- **The sprint, the distractors and the "due" recommendation used the unfiltered deck.** All three now use `cefrDeck()`, so a level the learner excluded cannot reappear in a queue, in a multiple-choice option set, or behind the start button that opens an empty session.
- **A learner correction could not restore a key.** `examApplyCorrections` now marks a corrected item scorable when the supplied answer validates, unless its stimulus is genuinely missing; the correction stays `user-correction`, never `official_verified`.
- **The efficiency figure and its fraction used different denominators.** `gradedPercentage = earnedPoints / graded` is displayed with the matching `earned/graded` fraction, so answering an unscorable item no longer drags an otherwise correct result towards 0 %.
- **A paper that says it never obtained the answers was labelled as transcribed from a marking guide.** The `/đáp án/` metadata probe was replaced with a real marking-guide test plus an explicit "no answer key" detector.

### CEFR study filter instead of deleting A1/A2/B1 (reversal of the earlier plan)

- **Nothing is deleted for CEFR reasons.** The bank keeps 5,852 rows / 5,112 headwords / 3,841 focus words; A1/A2/B1 stay whatever they are.
- **Real selector, real filtering.** `A1 A2 B1 B2 C1 C2 + Unclassified` multi-select chips (`aria-pressed`, per-level counts, unavailable levels visibly empty), a persisted `chuyen-anh.cefr.v1` (`version: 1`, corrupt storage sanitised to the default, an explicit empty choice preserved), defaults `B2 + C1` for new learners with `C2` optional and `Unclassified` never auto-enabled.
- **Wired through the engine, not just the panel:** the eligible set passes `cefrDeck()` before the priority session, the sprint, the exercise plan, the per-mode availability counts and `selectSession`, so all seven modes (`MC_EN_VI`, `MC_VI_EN`, `FILL_VI`, `FILL_EN`, `CLOZE`, `MATCH`, `FLASHCARD`) honour it; grading still uses the full deck so a hidden word never becomes a distractor.
- **Phrases use their own level**; progress, review dates, priority order and the other filters are untouched, and the empty states explain which of the three empty causes applies without changing the learner's choice.

### Deep-audit fix round — every finding reproduced, fixed at the root and pinned (2026-11-02)

The candidate was then re-audited against the shipped bytes. Nine confirmed findings were reproduced with concrete inputs before being touched; each fix carries a regression test that **fails on the pre-fix bytes and passes after**, proven by running the same test files against a pristine `git archive` of the pre-fix commit.

- **A "choose two" item was graded all-or-nothing (DA-01).** `gradeExamQuestion` compared sorted sets, so finding one of two keyed options scored `0`. Credit is now `|key ∩ response| / |key|` (`0.5` for one of two), the exact set is the only `correct`, and a widened response is capped by the share of it that is right (`3 of 3` selected ⇒ `0.67`, never `1`). `partial` is a first-class result with its own summary counter. The same branch now rejects a `true-false` response that answers both ways (`ungraded`, `invalid-response`) instead of scoring it correct through `.some()`.
- **Never-scorable items were counted as "chưa trả lời" (DA-02).** `unanswered` is now `scorableTotal − answeredScorable`; items the archive cannot score are reported as `unanswerable`. The summary exposes mutually consistent populations (`answeredScorable` / `answeredUngradeable`, `invalidResponses`, `incorrectKeyed` / `incorrectInferred`) that a test now asserts add up.
- **Two percentages with different denominators shared one payload (DA-06).** `answeredPercentage` (earned ÷ every answer) is retired; `completionPercentage` and `gradedPercentage` each own one denominator, and the summary line prints `earned/graded` next to the accuracy figure so the fraction and the percentage can never disagree.
- **A corrupt CEFR record silently emptied the deck (F-01).** `sanitizeCefrSelection` falls back to the default selection when `levels` is not an array, or when a non-empty input yields no usable level. An explicit empty selection is still preserved, so the app never overrides a deliberate choice.
- **The level filter hid words without saying so (F-04).** The CEFR panel's live status line now adds "`N` từ đang bị bộ lọc mức ẩn khỏi phiên học; tiến độ và lịch ôn của chúng không đổi", computed from the same eligible/total populations the session draws from.
- **The "Đến hạn" figure ignored the level filter (historical finding 11).** The study hero and the session suggestion now read the due count of the filtered pool, so a learner cannot be told 900 words are due and then open a session of 12.
- **Phrase practice ignored the CEFR selection (DA-03/DA-04).** `filterPhrasesByCefr` narrows the bank by **each phrase's own level** (`A1`–`C2`, and `UNCLASSIFIED` only when Unclassified is open; never the level of a word inside the phrase). One pool now feeds the list, its counter, the start button and the practice queue; the page prints "`N/780` cụm trong phạm vi · `M` cụm bị bộ lọc mức ẩn" and the empty state names the level filter as the cause without changing it. The existing `#phrase-level` control is untouched and still composes with the CEFR selection.
- **Malformed responses were reported as blank (F-06).** A response of the wrong shape (an array for a single-answer item, a string for a multi-select item) is `invalid-response`, counted in `invalidResponses` and explained in the summary, instead of being counted as "chưa trả lời".
- **Responsive summary grid.** The result grid moved from a fixed 3-up layout to `repeat(auto-fit, minmax(132px, 1fr))`, dropping to 2-up on narrow screens, so the fourteen honest counters stay readable on a phone.

**Contract changes made deliberately, with a semantic test each:** `answeredPercentage` → `completionPercentage` (DA-06: the old figure divided earned points by *every* answer, so a learner who answered only ungradeable items saw `0 %`); multi-select `incorrect` → `partial` for a half-found key (DA-01). Two existing assertions were rewritten to the new contract and both a positive and a negative case were added; no assertion was deleted without a replacement.

### Verification, evidence and limits

- **New evidence artifacts, all `--check`-guarded in CI:** `docs/exam-anomaly-classification.{json,md}` (970 anomalies in 94 papers: `truncated_prompt` 518 in 83 papers, `shared_prompt` 422 in 44, `instruction_only` 215 in 26, `option_overflow` 21 in 18, `incomplete_option` 0; `kept_as_recorded` 518, `needs_review` 431, `handled_in_app` 21) and `docs/vocabulary-cefr-review.{json,md}` (CEFR evidence classes, before/after distribution, quality findings — all reported, none auto-repaired).
- **CEFR labels stay editorial:** 4,939 rows are `level-source:editorial` ⇒ **Inferred**; 913 rows have no level ⇒ **Unknown**; **Verified = 0**, **Source-supported = 0**. No label is promoted and none is inflated for statistics.
- **Tests:** `python -m unittest discover -s tests -p 'test_*.py'` → **168 OK**; `node --test tests/static-app.test.js tests/exam-scoring.test.js tests/exam-anomalies.test.js` → **168 pass / 0 fail**. No existing test was deleted or weakened; the rc9 assertions were added and the archive totals updated to the honest figures.
- **Still BLOCKED:** branch protection could not be read (`403 Resource not accessible by integration`), so the required-review gate is unverified; 0/106 answer keys are checked against an official primary source, so stable `v1.0.0` remains **NO-GO**.

## v1.0.0-rc8 — 100% universal exam scoring with confidence labels, curated loanword glosses, hardened telemetry and multi-engine CI (2026-10-31)

**Status: published prerelease.** Tag `v1.0.0-rc8` (annotated object `1b52e930…`) points at merge commit `df1965c` (PR #73, merged 2026-10-31T15:37:16Z); published 2026-10-31T15:40:43Z (Release `430023753`). Release artifacts run `41215742597` built HTML/ZIP/checksums from that tag (HTML 16,335,505 bytes, SHA-256 `14914ac4…` equal to `git show v1.0.0-rc8:index.html`; ZIP 2,448,473 bytes, SHA-256 `92e66cac…`; checksum manifest 185 bytes, SHA-256 `274be2d8…` reconstructed locally and matching). Merge-time deploy `41215729765` held every publish step while draft; after prerelease publication, dispatcher `41215991789` triggered deploy `41215997247`, deployment `7460689711` succeeded at 2026-10-31T15:43:48Z at `https://coderunknow.github.io/Chuyen-Anh/`, and release Pages probe `41215991762` passed and confirmed the served page declares `v1.0.0-rc8` with all rc8 markers. PR-head CI on `3c04beb` (`41214991820`): `checks` + `browser (chromium)` + `browser (firefox)` + `browser (webkit)` + `validate` + both probes green with `0` Node 20 deprecation warnings; Codex completed with `0` findings (`+1`), while CodeRabbit skipped (`<10 stars`) and Kilo/Qodo/Copilot were credit/trial/quota-blocked (none claimed as a completed review). Full reports live in `docs/RC8_BASELINE_AUDIT.md`, `docs/RC8_AUDIT_REPORT.md`, `docs/RC8_EXAM_AUDIT.md`, `docs/RC8_VOCABULARY_AUDIT.md`, `docs/RC8_TEST_REPORT.md`, `docs/RC8_RELEASE_REPORT.md` and `THIRD_PARTY_NOTICES.md`. Stable `v1.0.0` readiness remains **NO-GO** (`0 / 106` primary official exam answer keys; no independent human PR review or physical screen-reader pass).

### Universal 100% exam archive scoring (`rc8-universal-scoring-v1`)

- **All 106 papers and 100% of extracted questions (`6,804 / 6,804`) now have an explicit provisional scoring path** (`missing = 0`, `official_verified = 0`), reconciled ID-by-ID against `v1.0.0-rc7` (`5,938` retained IDs, `+866` newly extracted across unlocked/fenced/table layouts, `-519` spurious answer-section/noise fragments removed; see `docs/RC8_EXAM_AUDIT.md`).
- **22 HTML/OCR papers unlocked for interactive practice** with a prominent `.exam-ocr-warning` banner and `reconstructed` (`LOW` / `VERY_LOW`) confidence caps instead of returning an empty question list.
- **Separated `sourceStatus` and `confidence` (`HIGH`, `MEDIUM`, `LOW`, `VERY_LOW`)** on every answer key and graded item (`HIGH: 55`, `MEDIUM: 3,119`, `LOW: 3,144`, `VERY_LOW: 486`; `independently_cross_checked: 55`, `single_source_transcription: 3,431`, `reasoned_inference: 1,741`, `reconstructed: 1,070`, `incomplete_stimulus: 486`, `ambiguous_source: 21`), accompanied by per-item reasoning/rubric notes. No inferred or reposted key is ever labelled `official_verified`.
- **Full-paper denominator (`universal-full-denominator-v1`):** `summary.earnedPoints / summary.denominator` includes 100% of paper items (unanswered items score `0`), while keeping `answeredPercentage` separate and preserving `officialScore: null` plus explicit non-official score disclaimers.
- **4-criterion provisional writing rubric (`216` items) & listening transcript fallback (`771` items):** Writing tasks earn fractional credit (`0..1`) across Task Response, Organization & Cohesion, Lexical Variety and Grammatical Range; listening tasks surface collapsible source transcripts where present (`288` items) and enforce `LOW` / `VERY_LOW` confidence caps when audio is absent. Backward-compatible migration preserves `chuyen-anh.exam-results.v1` and anti-tampering validation.

### Vocabulary curation & provenance reconciliation

- **Zero `REVIEW` blockers (`0` in `docs/rc4-vocabulary-audit.json`):** Added distinct Vietnamese glosses for the three remaining loanwords (`4188 proton`, `4492 gluten`, `4494 cholesterol`), raising focus-deck `FILL_EN` coverage to `3,838 / 3,841` (`99.92%`, leaving only 3 multi-word entries) and `MC_EN_VI` / `MC_VI_EN` / `MC4` / `FILL_VI` / `MATCH` / `FLASHCARD` to `3,841 / 3,841` (`100%`), while preserving the runtime `glossEqualsWord` safety guard.
- **Provenance citation preservation:** Fixed `scripts/expand_vocabulary.py` so legacy rows `1–913` retain all cited `exam-corpus` document IDs in `Learned_Vocabulary_List.md` (`claimsMismatched` reduced from `41` to `8`, `mismatchUnexplained: 0`). Scheduler priority (`due → weak → learning → new → review → mastered`), sprint consolidation semantics and the v1 flashcard backup contract remain untouched.

### Telemetry security hardening, accessibility, provenance & CI

- **Fail-closed `TELEMETRY_IP_SALT` & trusted proxy IP extraction (`api/telemetry.js`):** Removed the hardcoded `'chuyen-anh-telemetry'` fallback; missing, short (`< 16` chars) or placeholder salts now fail closed with `503 service-unavailable` before any upstream call. Client IP extraction prioritizes `x-vercel-forwarded-for` → `x-real-ip` → rightmost `x-forwarded-for`.
- **Supabase rate-limit hardening (`supabase/migrations/20261031_telemetry_hardening.sql`):** Enforces `^[0-9a-f]{32}$` on non-null `client_key` and rate-limits `client_key IS NULL` under `'client:missing'` (`5 / 10 min`) while preserving RLS, `security definer` and pinned `search_path`.
- **Accessibility, offline & legal provenance:** Unified `:focus-visible` outline (`var(--primary)`), aligned `<meta name="theme-color">` (`#f5f7fb` light / `#0d1526` dark), verified `2022/hai-phong/so` angle-bracket constituent escaping in live DOM, verified server-free `file://` execution, and added `THIRD_PARTY_NOTICES.md` + bilingual About-panel provenance clarity without deleting any repository files.
- **Node 24 SHA-pinned GitHub Actions & 3-browser matrix:** Pinned all 19 `uses:` steps across all workflows to 40-char Node 24 commit SHAs, enabled `--trace-deprecation`, fixed Python 3.12+ `tarfile.extract(..., filter="data")` compatibility in `scripts/release_artifacts.py`, and expanded CI Playwright coverage to `chromium`, `firefox` and `webkit` across `320 / 375 / 768 / 1024 / 1440 px`.

## v1.0.0-rc7 — the answer no longer appears inside the question (2026-10-31, candidate)

**Status: published prerelease.** Tag `v1.0.0-rc7` (annotated) points at merge commit `77189fc` (PR #71, merged 2026-10-31T09:41:17Z); published 2026-10-31T09:44:48Z. Release artifacts run `41189725390` built HTML/ZIP/checksums from that tag (HTML 14,015,037 bytes, SHA-256 `2567dfbc…` equal to `git show v1.0.0-rc7:index.html`; ZIP `94ab31d7…`; manifest `c62c66bf…` reconstructed locally and matching). Merge-time deploy `41189704632` held every publish step; after publication deploy `41189938999` passed the gate and deployment `7456996191` succeeded at the Pages URL; release Pages probe `41189935591` passed and confirmed the served page declares `v1.0.0-rc7` with the rc7 markers. PR-head CI on `a4a013a`: `checks` + `browser` + both probes green; Codex completed with no findings, CodeRabbit skipped, Kilo/Qodo/Copilot blocked by credits/quota (none claimed as a review). Stable readiness remains **NO-GO**: no official exam answer key was obtained. No vocabulary row, gloss, ID, progress key, scheduling rule or backup-schema field changes in this release; the priority order `due → weak → learning → new → review → mastered` is untouched.

### The reported defect, found and fixed

The owner reported vocabulary items appearing directly in the question. Scanning the real dataset with the shipped generator found the cause: a recorded gloss may quote its own headword in an English usage pattern (`Derive` → “bắt nguồn từ (derive from)”), so every pre-answer surface that printed the gloss — Việt→Anh prompts, spelling prompts, the correct Anh→Việt option, matching tiles, one phrase prompt — printed the answer with it. 55 of 5,852 glosses contain the headword (25 active); with inflections, constituents and stem relatives, 64 glosses (32 active) are affected.

- **Question surfaces are masked token-by-token; stored data is not edited.** `maskAnswerInPrompt` blanks the answer in any regular written form inside prompts, recognition/MC4 option glosses, matching tiles and phrase prompts (“bắt nguồn từ (_____ from)”). It is token-aware: “art” inside “article” and diacritic-bearing Vietnamese tokens are never touched. Grading still uses the recorded gloss, and feedback prints it in full after answering.
- **Degenerate loanword glosses keep only the flashcard path.** `proton`, `gluten`, `cholesterol` record the gloss as the headword itself, so stimulus and answer were the same text in both directions. They are now unavailable to the modes that would print that identity, instead of being re-glossed or deleted.
- **CLOZE only uses sentences that can honestly be blanked.** Blanking recognises inflected forms, tries later recorded examples, and refuses sentences that would leave the answer's stem in view; planner availability and the generator now agree. The dataset still has exactly one usable example, so cloze stays effectively unavailable and off by default — no sentences were invented.
- **The sprint hand-off strip can no longer answer the next card** when the previous word/gloss coincides with the current turn's answer.

### Verification

- Python 157/157; Node static 131/131 (7 new rc7 regressions, shown to fail against the rc6 bytes), exam scoring 11/11, telemetry 16/16; all 14 data/embed `--check` commands clean.
- An exhaustive regression generates every eligible record of the real dataset in every exercise type (>30,000 questions) and asserts no pre-answer surface prints its answer.
- Chromium 133: both browser suites pass sequentially, including a new browser scenario for record 453 (masked prompt before answering, full gloss only in feedback); offline `file://` opening verified with zero network requests.
- Exam audits regenerated unchanged: 106 records, 6,457 extracted questions, 1,769 transcription-unverified, 3,216 missing, 1,472 ambiguous, 0 official, 1,269 provisionally gradable.

### Limits

- 0/106 official primary papers/keys; cloze limited by the single recorded example; three loanword records are flashcard-only until a sourced Vietnamese gloss exists; no Firefox/Safari, screen-reader or physical-device pass. These block stable.

## v1.0.0-rc6 — verified scoring paths, answer provenance, archive rendering and focus repair (2026-10-29, candidate)

**Status: published prerelease.** Tag `v1.0.0-rc6` points at merge commit `6d9f295` (PR #69), published 2026-10-29T15:48:09Z. Release artifacts run `40904757402` built HTML/ZIP/checksums from that tag (HTML 13,999,832 bytes, SHA-256 `5c18c6d54d8d84319def63648e07c1f6923917953cba7587cd0041aaaefff1ee`); deploy run `40905243112` passed the gate and deployment `7417081331` succeeded at the Pages URL. A post-deploy Pages probe (`40905754218`) passed and confirmed the served page declares `v1.0.0-rc6` and the rc6 scoring/history markers. Stable readiness remains **NO-GO**: no official answer key was obtained.

### Exam scoring and provenance

- Practice now grades single choice, multiple choice, true/false and text answers only when a key record exists and the item is eligible. The application score is equal-weight over **graded** items; it is explicitly **not** an official exam score and never invents a 10-point conversion.
- Answer records use seven states: `official_verified`, `independently_cross_checked`, `source_transcription_unverified`, `inferred_unverified`, `user_confirmed`, `missing_answer`, `ambiguous_review`. Every extracted answer in this release remains transcription-unverified; no boolean “verified” shortcut remains.
- Build-time extraction found 6,457 items across 106 records: 1,769 transcription-only keys, 3,216 missing, 1,472 ambiguous, 0 official or independent. After exclusions, 1,269 items are provisionally gradable.
- Listening without embedded audio, unrestricted writing without a rubric, HTML/OCR records and ambiguous/missing keys stay ungraded. Unanswered or invalid responses never inflate the score.
- Submitted review exposes the response, result, key candidate, state, locator and limitations; a learner can correct a key. Corrections are `user_confirmed`, recalculate results and are never presented as official.

### Persistence

- New local `chuyen-anh.exam-results.v1` history is separate from flashcard/phrase progress and the v1 backup. Validate-before-write import rejects malformed or oversized data, recomputes summaries, and refuses conflicting papers/attempts/corrections instead of silently merging.
- Settings can inspect, delete, export and import history. No exam data is sent through telemetry or another network path.

### Archive and Markdown

- All 106 stored transcriptions render without exceptions. Inline escaping now keeps escaped delimiters literal, isolates code spans, decodes entities once, permits only HTTP(S) links and renders images as inert placeholders.
- Tables keep headers, alignment and escaped pipes; ordered lists preserve source numbers; hard breaks and blockquotes retain structure.
- Question parsing reads fenced PDF text, keeps section context and uses content-derived stable IDs. All 106 records now expose at least one extracted item (6,457 total); counts remain extraction, not official coverage.
- `docs/exam-rendering-audit.*` and `docs/exam-scoring-audit.*` are CI-checked evidence artifacts.

### UI and controls

- Fixed “Trọng tâm phiên học”: focus buttons for an off group were truly disabled, so the cursor was truthful but the action was a dead end. They are now operable; selecting one enables the group and set focus, with a visible explanation, saved state and keyboard activation.
- Fixed a Settings history action that silently did nothing before the archive loaded.
- Updated English archive warnings so they describe provisional scoring rather than stale “ungraded” copy.

### Verification

- Python 157/157; Node static/scoring/telemetry 151/151; archive conversion 5/5; all data/embed/provenance checks clean.
- Chromium 133.0.6943.0: both browser suites pass, including deterministic 3/6 provisional scoring, hidden keys before submission, correction recalculation, reload/export/import, malformed import rejection, focus keyboard activation, both languages/skins and 320/375/768/1024/1440 px.
- Browser-learning was made reliable by relaunching Chromium before its final 14 MB page; it had crashed from process exhaustion, not an app exception.

### Limits

- 0/106 official primary papers and 0/106 official answer keys checked; 3,216 missing and 1,472 ambiguous question mappings; listening audio absent; HTML/OCR read-only; no screen-reader or physical-device pass. These block stable.

## v1.0.0-rc5 — meaning preview removed, real telemetry path, interface polish (2026-10-29, candidate)

**Status: published prerelease.** Tag `v1.0.0-rc5` (annotated) points at merge commit `b47d9d1` (PR #66); the GitHub release was
published on 2026-10-29T11:12:13Z as a **prerelease**, the Release artifacts workflow (`40863169016`) built and re-verified the
artifacts from that tag, and GitHub Pages deployed the gated build through run `40863562837` (deployment `7410642916`, published
11:14:58Z at https://coderunknow.github.io/Chuyen-Anh/). `DEPLOY_HOLD` names `v1.0.0-rc5`: the merge-time push was held — the
workflow ran its tests and skipped every publish step — and the deploy ran only after the release was published, which is the
documented order, not a bypass. Base: `77de95e` (the merged rc4 candidate, PR #65). No vocabulary row, stored ID, gloss, family
note, progress key or scheduling rule changes in this release.

### 1. “Only after answering” now removes the preview stage instead of masking it

rc4 kept the first-look stage and printed a fixed five-dot mask with one “show meaning” button per word. That left the stage in
the session as a panel whose only content was hidden, and a learner who chose to hide glosses still had to dismiss it. rc5 deletes
the surface. One predicate — `previewStageVisible(presentation, item)` = the preference **and** the item's own introduction rule —
decides whether the stage exists at all, for single cards, matching boards and the phrase-practice introduction alike. When it is
false the item is marked introduced for this visit and the exercise is built immediately.

Nothing else changes: `meaningConcealed()` still answers the separate question “may a *passive* surface print this gloss?”, and
required stimuli stay visible — the Vietnamese prompt of a recall or spelling card, a cloze's own sentence, the gloss options of a
recognition card, and a Vietnamese definition inside a Vietnamese→English completion. Graded feedback still reveals the answer.

Deleted: `MASKED_MEANING`, `revealedMeanings`, `meaningRevealed()`, `data-reveal-meaning`, `data-reveal-phrase`, the
`.meaning-masked` / `.meaning-dots` / `.meaning-reveal` rules and the `translatorExceptions` carve-out in the English translator.
A hidden gloss is now simply absent, and list layouts drop the column (`vocab-list--no-gloss`, `vocab-row--no-gloss`) instead of
holding an empty one.

### 2. Telemetry that actually arrives — and only when you press send

`index.html` can post the opt-in diagnostics log to the project's own serverless function
(`https://chuyen-anh-telemetry.vercel.app/api/telemetry`), which validates the request and stores it in Supabase Postgres. The
whole chain is in the repository: `api/telemetry.js` (Vercel, no dependencies), `app.js` (entrypoint), `vercel.json`,
`supabase/migrations/20261029_telemetry_ingest.sql` (the schema the project was migrated with) and
`tests/telemetry_endpoint_smoke.py` (live probes, run by `.github/workflows/telemetry-smoke.yml`).

* One `POST` per click, no retry, no background queue, `credentials: 'omit'`, 12 s timeout, at most 50 events (the client cap
  equals the endpoint cap) and only the coarse environment.
* Status codes are contractual: `202` stored, `400` rejected (bad contract, bad version, malformed body), `403` origin not
  allowed, `413` too large / too many events, `415` wrong content type, `429` rate limited with `Retry-After: 600`, `503`
  unconfigured or upstream unreachable. A failure never claims success and never removes the local log.
* The server rebuilds the stored payload from an allowlist; unknown fields, unknown event kinds, badly keyed counters and
  non-token names are dropped, notes are cut at the first quote and e-mail addresses are redacted.
* Database: schema `telemetry`, RLS on with **no policy**, no privilege for `anon`/`authenticated`, one `security definer`
  function executable by `service_role` only, 90-day retention enforced by writes, 10/10 min per client (salted HMAC of the IP,
  the IP itself is never stored) and 120/10 min globally.
* No credential is in the application, the repository or the docs; the endpoint reads `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and
  `TELEMETRY_IP_SALT` from the Vercel environment.
* **The deployed chain was proved, and the proof found a real defect.** `tests/telemetry_endpoint_smoke.py` runs on every pull
  request that touches the endpoint and on pushes to `main`. Its first run in this PR failed: the deployed function answered
  `400 invalid-body` to the application's own request, because `@vercel/node` only pre-parses `req.body` for a function inside
  `api/`, and this project is a plain Node service whose entry is `app.js`. The handler now reads the request stream itself when
  nothing has parsed the body (bounded, and destroyed as soon as the 16 KB cap is passed), and three tests pin the raw-stream,
  over-cap and empty-stream cases. After the fix the probe is green against production — preflight `204` with the published
  origin, a stored report (`202` + row id), `403` for a foreign origin, `400` for a bad contract or version or malformed body,
  `413` at 51 events and 20 KB, `405` for `GET` — and the row it created was read back from Postgres:
  `app_version v1.0.0-rc5`, `event_count 1`, the environment rebuilt server-side, `retention_expires_at` 90 days later.

### 3. Interface polish, both skins

A shared motion vocabulary (`--ease-spring`) with pressed states on buttons, options, switches and session cards; a tighter
chrome (64 px top bar, tighter panels and session cards) and a two-column Settings layout from 900 px, so the same content needs
less scrolling; hover lift suppressed on touch devices; and one `prefers-reduced-motion` block that removes the new transitions
and transforms for both Classic and Modern. No layout is rewritten and no control moves between screens.

### 4. Tests

`tests/telemetry-api.test.js` (16 tests) pins the endpoint contract, including the three raw-stream cases added after the live
probe found the body-parsing defect; `tests/test_telemetry_api.py` (11 tests) pins the migration and the wiring;
`tests/static-app.test.js` gains the rc5 behaviour tests (stage skipping, absence of every mask token, passive surfaces, the send
path with an injected transport, and a check that every static sentence of the privacy panel still translates into English) and
loses the rc4 assertions that pinned the mask. Each new assertion fails on rc4 code: they assert the *absence* of masking and the
*presence* of stage skipping.

Two defects were found by the checks rather than by reading the code, and both are recorded here because they were real:
the density layer added for this release overrode the ≤680 px breakpoints and pushed the study entry below the fold at 375 px
(the browser suite's “main study choice follows compact mobile navigation” assertion), and the privacy panel left two Vietnamese
sentences in the English interface because one paragraph had drifted from its translation pattern. Both are fixed, and the second
is now covered by a cheap static test instead of only by the browser walk.

## v1.0.0-rc4 — presentation and vocabulary-audit candidate (2026-10-29, prerelease)

**Status: published prerelease.** Tag `v1.0.0-rc4` (annotated) points at merge commit `88248ce`; the GitHub release was published
on 2026-10-29T05:50:13Z as a **prerelease**, and GitHub Pages deployed from that same commit (deployment `7405139291`, workflow run
`40825679415`). `DEPLOY_HOLD` still names `v1.0.0-rc4`: the gate held every merge-time push while the release was a draft, and
returned `deploy=true (release v1.0.0-rc4 is published)` only after publication — the documented ordering, not a bypass. Base:
`54ccaa0` (the merged rc3 candidate, PR #63), delivered by PR #64. This release adds no vocabulary row, changes no stored ID, gloss,
family note or progress key, and adds no new storage of learning data: the only new key is a presentation preference, and every
existing key keeps its shape.

### Added: show or hide Vietnamese meanings (Feature A)

- **One persisted preference, `chuyen-anh.presentation.v1`.** `{ meanings: 'show' | 'hide', interface: 'classic' | 'modern' }`,
  sanitised on read (unknown values fall back to `show` / `classic`), stored outside the v1 backup contract, and included in the
  cross-tab `storage` sync list. A damaged record cannot block boot, and a record that had to be repaired is written back at boot
  so the learner's next reload does not re-repair it.
- **The toggle stops being a decoration: it is the preference.** The flashcard header carries a `Nghĩa: hiện` / `Nghĩa: ẩn`
  button (`aria-pressed`, `aria-label`, `title`), and Settings carries the same control as a two-option group. Changing it
  re-renders the current screen without leaving the session: the queue, the current card, the typed spelling answer and the caret
  position survive the redraw.
- **Applied to every pre-answer surface**: the first-look introduction (single card and matching board), search rows, the
  dashboard weak-word list, the Settings flagged-word list and the phrase list. **Never applied** to a question stimulus or its
  options, to graded feedback, to the handoff strip or to the summary — the answer is already on screen there, and masking it would
  only make the correction unreadable.
- **No leakage path.** The mask is a fixed `•••••`, not the gloss length; while masked the row carries no `title`, no tooltip and
  no gloss-bearing `aria-label`, only a per-row “Hiện nghĩa” button whose label names the headword.
- **Explicit per-word reveal.** `revealedMeanings` is a `Set` scoped to the running view. Revealing one row shows that gloss and
  nothing else: the global preference stays `hide`, nothing is written to storage, and no progress, scheduler field, streak, XP,
  session count, accuracy or mastery number is touched. A preference change clears the set, so an old peek never reappears.
- The new Vietnamese strings are in the English dictionary as whole-string entries (`Show Vietnamese meanings`, `Meanings: hidden`,
  `Show meaning`, `Interface style`, …); the regex pattern table gained no substring rule, so no vocabulary or exam text can be
  rewritten by the translator.

### Added: Classic and Modern interface modes (Feature C)

- **A real second design system, not a palette swap.** `document.documentElement.dataset.ui` selects the skin; every selector,
  element, event handler, scheduler path and storage key is shared. Classic remains the existing “Premium Academic” design;
  Modern is **Studio**: warm paper and ink, a dark masthead with a horizontal segmented navigation band instead of the left rail,
  flat bordered panels with hard offset shadows, squared controls, monospaced counters and uppercase mono labels, an editorial
  page header, table-style search rows, a wide worksheet-style flashcard with a left accent spine, and its own type scale,
  spacing scale and breakpoints (940px / 680px / 380px).
- **Two discoverable switches**: a segmented control in the top bar (hidden below 680px, where vertical space is scarce) and a row
  in Settings. Both are real buttons with `aria-pressed`, both persist, and the choice survives reload.
- **Switching cannot lose work.** The switch redraws the shell only. A running session keeps its queue, card, answered state,
  revealed flags and typed answer; a second tab follows through the `storage` event.
- **Motion.** Modern adds a staggered rise-in for content blocks, a pop on feedback, a press-and-release on controls and a
  cross-fade for the interface change, all CSS-only, all short (120–240 ms), none of which moves layout or steals focus. The
  existing `prefers-reduced-motion` block now also disables every Studio animation, and the Classic motion set is unchanged.
  No achievement, XP or completion animation was invented for this release.

### Added: full vocabulary audit (Feature B)

- **`scripts/rc4_vocabulary_audit.py` → `docs/rc4-vocabulary-audit.{json,md}`** (`--check` fails when the report no longer
  matches the data). It classifies all **5.852 rows** exactly once: **5.112 headwords** = **3.841 KEEP** in the focus deck +
  **1.271 EXCLUDE_BASIC** archived + **740 family forms** documented on their headword; **3 REVIEW**; **0 corrected**; **0 added**.
- **The exclusion is replayed, not asserted.** The reviewed curation map is re-run through the shipping engine
  (`scripts/vocabulary_curation.matched_rows`) against the Markdown table: **1.271 decisions = 1.271 stored archived rows**,
  0 missing, 0 extra, 0 category mismatches, 0 engine problems. The audit also re-checks that no archived row can enter the study
  deck, that every family form points at a headword that agrees with it about curation, and that every archived row declares one
  declared category.
- **`docs/curriculum-grades-6-9.json`** records the curriculum words actually read for this audit — 201 words from the Global
  Success grade 8 and grade 9 unit tables plus the grade 6 and grade 7 topic lists — each with its source URL and retrieval date,
  and a stated limitation that grades 6 and 7 publish no per-unit word table in the retrieved documents. Cross-check:
  **82** of those words are in the bank, **14** excluded, **68** still taught, and **0** unexplained retentions — every
  curriculum-level (A1–B1) word still in the deck is a family root, which is the documented exemption.
- **The high-quality inclusion standard is measured instead of claimed.** Word families (**862** retained headwords), editorial
  notes (**294**), word-formation (**79**), academic register (**1.037**), confusable pairs (**34**), linkers (**59**), idioms
  (**24**), phrasal verbs (**13**) and collocations (**9**) are present; `synonyms`, `antonyms`, `collocations` and `examples`
  are empty on all but a handful of rows. The report states that gap as a gap. Filling those fields needs a source per row, so
  nothing was invented to make the numbers look complete.
- **The REVIEW queue is three rows** whose stored Vietnamese gloss repeats the English headword (`proton`, `gluten`,
  `cholesterol`). They stay exactly as they are until an editor supplies a gloss; no row was auto-archived, re-IDed or rewritten.

### Fixed

- **The English localiser skipped text inside a protected element.** The masked gloss is a protected presentation surface, so the
  early return meant its label and reveal button stayed Vietnamese in English mode. `localizeSubtree` now exempts the mask
  descendants (`translatorExceptions`) while still refusing to translate the gloss cell itself, and the gloss is never fed to the
  dictionary at all.
- **A damaged presentation record stayed damaged.** `loadPresentation` already fell back to defaults, but the broken value was
  left in storage; boot now writes the sanitised record back when it differs, so the fallback is not silently re-computed forever.
- **A duplicated `.ui-switch` wrapper in the top bar** (introduced while building this candidate) produced two nested switches;
  the markup now emits one.
- **The phrase-practice introduction ignored "hide meanings".** Found by the release-gate audit, not by CI: the word
  first look conceals the gloss, but the phrase bank's own "Cụm mới · học trước khi kiểm tra" introduction printed it in
  clear text, so a learner who had hidden meanings saw the answer before the phrase was quizzed. It now uses the same
  fixed mask with one per-phrase reveal control (`data-reveal-phrase`), which reveals that phrase for this visit only:
  the preference and the stored phrase progress are untouched, and focus moves to “Bắt đầu kiểm tra”. The pre-answer
  surface test now covers this screen explicitly, and was checked by reverting the guard (test red) and restoring it.
- **The new top-bar switch pushed the document sideways at 768 px.** CI's browser suite caught it
  (`browser-learning.cjs:66`, "the tablet breakpoint does not introduce horizontal overflow", run 40720178176). The compact copy is now
  hidden below 1025 px and Settings keeps the selector, which restores the pre-rc4 top-bar geometry; the phone layout is untouched because
  it never showed the compact copy.
- **Two accessible-name defects in the new controls.** The card toggle carried an `aria-label` that paraphrased its visible text and the
  mask's dots carried their own label, both of which fail axe's `label-content-name-mismatch` rule. The toggle is now named by its own text
  (`Nghĩa: hiện` / `Nghĩa: ẩn` + `aria-pressed`), the dots are `aria-hidden`, and the English reveal labels keep the visible words
  (“Show meaning of …”) so the name still contains the label.

- **The candidate still shipped an rc3 version pin.** CI's second browser run (40720987107) failed the first card assertion because
  `tests/browser-learning.cjs:517` still expected `#app-version` to read `'v1.0.0-rc3'`. A version bump is not done until every literal
  agrees, and the browser suite carries its own; it now expects `'v1.0.0-rc4'` like the other pins. No application code changed.
- **The new Settings rows displaced a keyboard stop.** CI's third browser run (40721747824) failed at `browser-learning.cjs:597`:
  the meanings and interface rows sat between the theme selector and the shortcuts switch, so the fourth Tab stop was
  `setting-meanings-show` instead of `keys-setting`. The two rows now follow the session-size selector, restoring the long-standing
  order (language → theme → shortcuts → session size → meanings → interface). The existing assertion was not relaxed — a tab-order
  test edited to match a new layout stops being a regression test.
- **Two more rc3 version literals sat in the browser suite.** CI's fourth run (40723536730) failed the About-panel assertion
  (`browser-learning.cjs:2833`, expected `/v1\.0\.0-rc3/`) and would have failed the next one
  (`report.appVersion`, line 2894) for the same reason. Both now read `v1.0.0-rc4`. To stop the class of bug rather than the instance,
  `tests/static-app.test.js` gained *every shipped version literal agrees with APP_VERSION*: it reads the version from the module,
  collects the version a pin names in `index.html`, `PRIVACY.md`, both browser suites and the two Python version tests, and fails on any
  value that is not the shipped one (the deploy-gate fixtures that name `dev5`/`rc2` on purpose and the changelog are exempt). It was
  checked by reverting one pin to `rc3`: the test failed, and passed again when the pin was restored.
- **Two phone-width overflow risks removed** (found while hardening, not by CI): a masked gloss inside `.vocab-row` no longer forces
  `grid-column: 3`, so the desktop grid auto-places it while the ≤680px rule keeps its own full-width placement instead of reusing a
  four-column span inside the three-column mobile grid; and `.flashcard-head` / `.flashcard-head-actions` wrap below 680px so the
  card's fourth header control cannot widen a 320–375px card.

### Tests and verification

- The stylesheet parses at **893** rules / **105.653** bytes after the phone-width rules (891 / 105.363 before them).
- `tests/static-app.test.js`: **120** node tests (115 before this candidate). The sync-key pin now expects
  `chuyen-anh.presentation.v1`, the localiser guard asserts the new conditional return, four rc4 tests cover the preference,
  the concealed surfaces, the separation between presentation and scheduling, and the second layout, and a fifth cross-checks
  every shipped version literal against `APP_VERSION`.
- `tests/test_rc4_vocabulary_audit.py`: **11** new Python tests for the reconciled counts, the policy replay, the deck boundary,
  the family-link agreement, the curriculum evidence file, the review queue and report staleness.
- Python suite: **141** tests (130 before this candidate). Static data chain unchanged and green.
- Browser suites (`tests/browser-learning.cjs`, `tests/browser-exams.cjs`) **cannot run in the build sandbox** (Chromium cannot be
  downloaded here: `npx playwright@1.55.1 install chromium` fails with `ECONNRESET`), so they were **run by CI instead**. After four
  failing runs — each one a real defect, listed under *Fixed* — the final run on this head (**40818141160**, commit `26fb144`) reports
  `checks` **pass** and `browser` **pass** (5m28s, both suites sequentially). They are the only visual review either interface received:
  no pixel inspection at 320/768/1280 px was possible locally, and no physical-device check was made.
- The jsdom DOM-level suite (**43/43**), the axe `label-content-name-mismatch` audit and the six-view/two-skin console sweep were run
  locally against the same `index.html`; the sandbox scratch harness that hosted them was lost when the session's `/tmp` was reset, and
  they were last executed on commit `584b5ed`, whose `index.html` is byte-identical to this head (`git diff 584b5ed 26fb144` touches only
  tests and logs).
## v1.0.0-rc3 — quality hardening candidate (2026-10-28, NOT released)

**Status: unreleased candidate.** `APP_VERSION` and `DEPLOY_HOLD` both name `v1.0.0-rc3`; no tag, release, prerelease or deploy
exists for it, and the Pages gate reports `deploy=false (release v1.0.0-rc3 is missing; deployment held)`. Base: `15a4615`
(the published rc2, PR #62). This release adds no headword and changes no stored ID, gloss, family note or progress key.

### Vocabulary: the 923-word review queue, classified instead of deleted

- **`scripts/vocabulary_evidence_review.py`** writes `docs/vocabulary-evidence-review.{json,md}`: all **923** focus headwords without
  an `exam-corpus` source are classified by cause, each with a locator when one exists — **14** whole phrases occur in a
  transcription, **188** have only a regular inflection/derivation in the corpus (`endorsed` for `endorse`), **5** are multi-word
  items whose parts occur in one paper but not together, **5** are word-formation/confusable items the exam tests directly,
  **698** rest on a dictionary locator only, and **13** have no basis found and are named for manual review.
- **No row was removed, archived or rewritten** by this review. The report separates "not in the corpus" from "not needed": the
  corpus covers 106 papers, and the absence of a word there is not evidence against it.
- Surfaced gap, kept visible rather than patched: the builders attach a dictionary locator only to single-word entries, so
  **0 of the 61 multi-word headwords** carry one. Every phrase/idiom row therefore rests on the learner list plus whatever corpus
  evidence it has, and the review records that per row (`dictionaryLocator`). Adding Cambridge slugs for multi-word entries without
  being able to open them would be an unverifiable claim, so it was not done.

### Exam provenance: measured, and two claims corrected

- **`scripts/audit_exam_provenance.py`** writes `docs/exam-provenance-audit.{json,md}` and recomputes every content hash:
  **106/106** transcriptions match the `sha256_noi_dung` in their own front matter, so a hand edit to a transcription now turns a
  test red. The reproduction that found this is `tests/test_evidence_reports.py`.
- **The archive depends on one source.** All 106 papers were captured from `tailieudieuky.com`, a republisher; **0** papers have an
  official Sở/trường source and **0/106** were compared with an official original.
- **Answer claims measured:** 74 papers claim answer content, 66 have an answer section or answer table in the stored body, and
  **8** have neither (named in the report; front-matter labels left untouched because the answers may have been lost during
  extraction). One of the eight was read line by line: `2026-quang-tri-so` carries only a speaking marking guide.
- **Manual cross-checks recorded in `docs/exam-crosschecks.json`:** Hải Phòng 2025 5/5 anchors, Đắk Lắk 2023 6/6 anchors
  (including four answer entries) with one page-count difference, Bình Dương 2025 4/4 anchors. These are independent
  *reproductions*, not originals, and the file says so.

### Added: an opt-in diagnostics log the learner sends themselves

- **Settings → Privacy & diagnostics log.** Off by default; consent is stored with the moment it was given
  (`chuyen-anh.telemetry-consent.v1`), and an `enabled` flag without a recorded decision is not treated as consent.
- **Local only.** The log is at most **200** events in `chuyen-anh.telemetry.v1`. The application contains no `fetch`,
  `XMLHttpRequest` or `sendBeacon` and no endpoint: the learner clicks **Tải nhật ký JSON** and forwards the file to
  [the project's issues](https://github.com/coderunknow/Chuyen-Anh/issues) if they choose to. A test asserts that the app script
  has no transmission path at all.
- **Narrow by construction.** An event is `{at, kind, name, counters, note}`: `kind` from a fixed list, `name` a short token, at most
  **six** finite counters, and a note that is cut at the first quote character and stripped of e-mail addresses and control
  characters — so a `JSON.parse` message cannot carry the snippet the learner typed. Answers, typed text, search queries, words
  studied, backup contents, user agent, device ids, timezone, IP address and the exact viewport are never recorded; the report
  states that list (`notCollected`) and buckets the viewport as mobile/tablet/desktop.
- **Real control.** Withdrawing consent deletes the log immediately (the key is removed, not emptied), and the log can be cleared
  without turning it off. Events are recorded for boot, session end (counters only), opening Tra cứu, backup export/import outcome
  and uncaught errors — never per card.
- `PRIVACY.md` documents the same contract in Vietnamese and English. New test:
  *the diagnostics log is opt-in, local, bounded and free of learner content* (static) plus a browser scenario covering default-off,
  consent, a downloaded report, erasure and the English interface.

### Performance: a card is generated from memoised row keys, not re-keyed per card

- **Measured first.** Building one question walks all 5.852 rows and keys each candidate's text twice (`normalize` for visual
  distinctness, `normalizeTyped` for the typed-answer contract) plus splits its part of speech. On this machine that cost
  **24 ms median / 25,1 ms mean** per card (200 cards, `p90` 30 ms) and **425 s** for the whole deck in three modes — the reason
  the static test suite took ~7,5 minutes.
- **Fixed at the source, semantics untouched.** `index.html` memoises the two option keys per row and field (and the part-of-speech
  split) in `WeakMap`s. Nothing in the application assigns to `word`, `meaning` or `pos`, so the memo cannot go stale. The
  candidate rules — same part of speech first, never the answer's own text, never a peer recorded with the same gloss — are the
  same code, now fed by cached keys.
- **After, same harness:** **3 ms median / 3,3 ms mean** per card (`p90` 4 ms), and **54 s** for the whole deck in three modes
  (425 s → 54 s). The first card of a session still pays the fill (~53 ms before, 54 ms after), so the win is per subsequent card,
  not a faster cold start.
- **Equivalence evidence.** With one seeded `Math.random` replayed for both builds, the old and new implementation returned the
  same option ids, order and correctness flag for **all 17.556** (record, mode) pairs — 0 mismatches. The static test that
  computes the expected same-part-of-speech distractor count independently still passes for every row.
- **Test-side work on the same cost.** The distractor-plausibility test now unions the distinct option texts per part-of-speech
  token (memoised) instead of walking every peer of every row — the same number, proven equal on all 17.556 pairs — and looks
  options up by id index instead of `Array.find`. `node --test tests/static-app.test.js` went from ~7,5 min to **1m54s** for the
  same 114 tests.

### Fixed: the flaky Space-shortcut step in the browser suite (test-only)

`tests/browser-learning.cjs` failed in CI (job `122763067884`, `browser-learning.cjs:761`, "a revealed spelling card cannot be
typed into") while passing locally. A card that owns an input moves focus into it from `setTimeout(…, 0)`; the suite blurred the
page and pressed Space immediately, so when the focus task landed **between** the blur and the keypress, Space was typed into the
input and the document handler never saw it. Reproduced by delaying that task: with the timer landing 2 ms after the blur the old
sequence failed with exactly that signature (`#spelling-input` focused at press time, no `.reveal`, input still enabled), while
the card itself behaved correctly in every other ordering. All five Space-shortcut steps now share `pressSpaceShortcut()`, which
lets the card's focus land, blurs, retries if it lands again, and asserts that the document — not an input — owns the key before
pressing. **Application code is unchanged by this fix**; it removes a race in the test, not a defect in the app.

### Process: browser suites in CI, and a truthful deploy gate

- **Both browser suites now run in CI** as a second job (`browser` in `.github/workflows/ci.yml`), after the static job, through
  `tests/run-browser-suites.sh`, which runs them **sequentially** and stops at the first failure. `playwright-core` is installed
  only in that job; the app remains one HTML file with no runtime dependency. Prior to this, both suites were outside CI.
  The first CI run of the job **failed after 1m14s** against the runner's preinstalled Chrome; the job now installs Playwright
  1.55.1's own Chromium (`--with-deps`) and points `BROWSER_EXECUTABLE` at `chromium.executablePath()`, and both suites pass
  (job 6m45s, alongside a 12m14s `checks` job). Failures are echoed as 40-line annotations because GitHub's job log lives behind a
  blob URL that is not always reachable.
- **`scripts/deploy_gate.py` no longer blames the release for a missing input.** A local run without `--repo`/`GITHUB_REPOSITORY`
  used to print "release v1.0.0-rc2 is missing" while the release was published; it now holds the deploy and names the missing
  repository. Covered by two new tests.
- The three evidence `--check` commands were added to the CI check step and to the deploy workflow, so a stale report blocks a
  deploy instead of shipping next to outdated evidence.
- `APP_VERSION` and `DEPLOY_HOLD` synchronised to `v1.0.0-rc3`; version pins updated in `tests/static-app.test.js`,
  `tests/browser-learning.cjs`, `tests/test_sprint_exam_features.py`, `tests/test_deploy_gate.py`.

### Still not done

No merge, tag, release, deploy or version publication; no new headword; no gloss re-editing; 0/106 papers verified against an
official original; browser timings are not re-claimed (see the rc2 performance section — only the search prewarm was outside the
noise), and the new per-card figure is a Node-side measurement of `generateQuestion` over the shipped deck, not a browser
transition measurement — the visible effect was not re-timed in Chromium.

## v1.0.0-rc2 — release candidate (2026-10-26; published as a prerelease 2026-10-27)

**Status corrected on 2026-10-28.** The text below was written while rc2 was still a candidate; GitHub now shows tag `v1.0.0-rc2` on commit `15a4615`, a published prerelease (2026-10-27T14:06Z) with HTML/ZIP/checksums assets, and a successful Pages deployment of `15a4615` at 14:21Z. The original wording is kept below for history. This section describes the state of the RC2 branch (`arena/526d4d8f-chuyen-anh`) on top of `b72a9c6`, the merged `v1.0.0-rc1` candidate, which was tagged `v1.0.0-rc1` on that merge commit and published as a prerelease on 2026-10-25 (verified on GitHub before this work started; the rc1 section below predates that publication and its "NOT released" status line is corrected by this note). No `v1.0.0-rc2` tag, GitHub Release or prerelease exists, no deployment was performed or dispatched, and Pages is unchanged. `DEPLOY_HOLD` names `v1.0.0-rc2`, which has no published release, so the deploy gate reports `deploy=false (release v1.0.0-rc2 is missing; deployment held)` and the gate is **closed**. The audit report is [`docs/RC2_AUDIT_REPORT.md`](docs/RC2_AUDIT_REPORT.md).

### Added: a selectable four-option multiple-choice exercise

- A new exercise type **Trắc nghiệm 4 phương án / Four-option multiple choice** (`mc4`) appears in the study configuration alongside the existing types and mixes into priority sessions like any of them. It generates through the same recognition path and grader as `MC_EN_VI` — one authoritative implementation — under an explicit contract: exactly four distinct options (same part of speech first), exactly one correct option whose key follows the option through the shuffle, and never a distractor recorded with the same gloss as the answer. If three distinct distractors genuinely do not exist, the question is flagged `unavailable`, counted as dropped and skipped ungraded instead of being shown short. Off by default (the directional multiple-choice types are already on); rc1 study configurations and v1 backups keep their exact meaning.

### Fixed: changing a matching selection could grade a pair the learner never completed

- Matching resolution used to be render-driven: a both-selected state was resolved on a timer after a re-render, so grading was a property of rendered state rather than of the completing click, and a wrong pair marked **both** implicated words as missed. Selection is now one pure transition (`applyMatchSelection`): picking another tile in the same column only moves (or clears) the selection and can never grade, persist or count; an attempt exists only in the transition that fills the empty column, clears both selections with it, and cannot repeat. A wrong pair now misses only the selected word's first pass; the word owning the misused meaning tile keeps its own. The wrong-pair flash marks exactly the two clicked tiles (it previously marked the meaning belonging to the picked word, leaking the pairing) and clears on the next selection.

### Fixed: matching boards and unseen phrases skipped the new-word introduction

- Every match turn forced `firstLook = false`, so never-studied words were graded on a board before their meaning had ever been shown. One predicate (`turnNeedsFirstLook`) now covers single cards and boards: a board with still-new pairs opens on a board introduction (word, part of speech, meaning, recorded metadata and examples) and is only built after it is confirmed; confirming an introduction writes nothing. Unseen phrases get the same introduction stage in the phrase bank (`needsPhraseFirstLook`).

### Fixed: questions could mark an equally correct answer wrong, and boards could be ambiguous

- The data records one gloss for several headwords (150 shared-gloss groups, 319 headwords). Recall questions could offer a same-gloss headword as a wrong option, phrase questions likewise (23 groups, 48 phrases), and a matching board could contain two identical meaning tiles. Distractor construction now excludes same-gloss candidates for gloss-prompted questions, and boards are grouped only from distinct words and distinct meanings (`isUnambiguousMatchGroup`); words that cannot join a board stay in single-card turns. Multiple-choice availability now requires a full three-distractor pool (`countDistractorCandidates`) instead of a single distractor, so a short option set is never presented as available. No vocabulary row was changed: the embedded data blocks are byte-identical to rc1.

### Audited: vocabulary coverage reconciles completely

- 5,852 rows, 5,112 headwords, 740 merged same-root forms, 780 phrases, 106 exam transcriptions — recomputed, with Markdown/JSON/embedded synchronization clean. Every headword is reachable through lookup and a new-word session (all 5,112 exactly once), and per-exercise eligibility is: `mc_en_vi`/`mc_vi_en`/`mc4`/`fill_vi`/`match`/`flashcard` 5,112; `fill_en` 5,109 (three notation entries — IDs 522, 526, 547 — fall back to recall); `cloze` 1 (only ID 448 has a recorded example; none is invented). The priority groups' exclusion of not-yet-due `learning`/`mastered` words is documented product semantics, with classic/sprint/random/favourites as the reaching paths. Encoded as a reconciliation test so drift fails loudly.

### Tests

- Seven new Node regression tests (`rc2: …`) plus the eight-exercise inventory test; all eight **fail on the rc1 tree** and pass here. A new Chromium scenario drives a board of new words (introduction first, storage untouched), left-selection changes (no grade, no error), wrong-pair semantics, and an `mc4`-only session; two browser driver fixtures were aligned with the introduction stages. Final matrix on this tree: Python 104 OK; Node 105 pass / 0 fail; both Chromium suites PASS; all pipeline `--check` commands clean; deploy gate closed.


### Added: a curated focus deck, and an About panel that states what ships

- **Vocabulary curation (priority 1 of this review).** 1.271 of the 5.112 headwords are now reviewed out of the learning deck (`curation:archived` + `curation-category:<id>`), leaving **3.841 focus headwords**. Four categories with a written rationale and evidence — `basic-b1` (516), `everyday-object` (403), `food-drink` (189), `nature-species` (163) — plus 15 hand-checked exceptions that stay in the deck (`ability`, `abroad`, `advice`, `choice`, `interest`, `lose`, `marriage`, `quite`, `lung`, `muscle`, `canvas`, `sole`, …) because each has a measured reason: word-formation or confusable value, a phrase already in the bank, or attested lines in the transcriptions. `artery`, `kidney` and `fuse` were proposed as keepers and then **reversed** — 0/106 transcriptions each — and the reversal is recorded in `docs/vocabulary-curation.json → reviewNotes`. **No row was deleted, no ID changed, no progress touched**: an archived row stays in the table, in `data/vocabulary.json`, in backups and in Search (marked “Lưu trữ”), but it never enters a session, a count or a distractor pool. The 913 legacy rows, every family head and every `word-formation`/`confusable`/`linker` row are exempt by rule.
- **A deterministic quality audit** ([`docs/vocabulary-quality-audit.md`](docs/vocabulary-quality-audit.md), `scripts/audit_vocabulary_quality.py`) that recomputes every count from the repository: provenance claims (5.105/5.112 match, 7 explained by the cited inflected form, 0 unexplained), corpus coverage, **1.489 automatically extracted multiple-choice items** across the 106 transcriptions (1.286 focus headwords appear in at least one item), and a **923-row review queue** of focus headwords with no transcription evidence — flagged for review, never asserted as wrong. `--check` passes, so the artifact provably matches the data.
- **Exam evidence now excludes the archive's own bookkeeping.** `vocab_sources.exam_text()` strips front matter, URLs, the “Nguồn và giới hạn” section and provenance blockquotes before counting; `document` fell from 106 to 4 papers, `file` 106→8, `download` 29→6, `export` 26→2, and `zip` lost its only exam claim. Seven citation rows now quote the surface form the cited line actually shows.
- **About panel** in Settings: real app name and mark, `APP_VERSION`, the MIT licence read from `LICENSE` (a test fails if the embedded copy drifts), and a two-sentence purpose. Per-word Info stays out of this release (v1.1.0 scope).
- **Perceived performance**: the search index is built while the browser is idle after the first screen, so opening Tra cứu no longer pays the index build — median in-page click cost **86 ms → 34 ms** (5 runs per build, same harness; figures recorded in `DESIGN_LOG.md`); `normalize()` takes an ASCII fast path and the search filter reuses precomputed part-of-speech keys; the data fingerprint is computed on first read instead of at boot. Boot (DCL 698 → 688 ms) and typing (~9 ms) are unchanged within noise, and the 10 MB single-file payload remains the dominant boot cost.
- **Fixed: every corpus locator now points at the line it describes.** Filtering the archive's own bookkeeping out of the evidence text moved the line numbers, so all 4.647 vocabulary and 492 phrase locators drifted and cited empty or unrelated lines — the evidence was unreadable even though the counts were right. `vocab_sources.exam_lines()` now returns `(file line, text)` pairs and every consumer (index, multiple-choice items, phrase index) uses it; a sampled check of 477 locators went from 477/477 wrong to 0/477 wrong, and the new `tests/test_evidence_locators.py` walks all 5.139 locators and requires the cited line to show the claimed form.
- **Phrase claims now count papers, not lines.** `build_phrases.py` reported `phrase occurs in N transcribed exam(s)` where N was the number of matching lines, so a phrase seen twice in one paper claimed two papers (67 of 160 sampled rows were overstated). N is now the number of distinct papers, verified for all 492 corpus-backed phrases by the same test file.
- **Multi-word headwords no longer claim the whole phrase.** Their count was always "papers where every word occurs", but the row said "form occurs in N papers" while the locator showed one component; the claim now reads "headword words occur in N transcribed exam(s); the locator shows ‘x’", and the audit parses that wording instead of drifting from it.
- **UI**: archived rows get a dashed edge and a muted “Lưu trữ” pill; a skip-to-content link is the first tab stop (translated in English); screens fade in over 180 ms and every new transition respects `prefers-reduced-motion`.

## v1.0.0-rc1 — release candidate, NOT released (2026-10-25)

**Status: unreleased candidate.** This section describes the state of the RC1 branch. No `v1.0.0-rc1` tag, GitHub Release or prerelease exists, no deployment was performed or dispatched, and Pages is unchanged. `DEPLOY_HOLD` names `v1.0.0-rc1`, which has no published release yet, so the deploy gate reports `deploy=false (release v1.0.0-rc1 is missing; deployment held)` and the gate is **closed**. The published prereleases are still `v1.0.0-dev1`…`dev5` and `v1.0.0-beta1`…`beta8`; `v1.0.0-beta8` remains the newest published build.

### What this candidate is

A full audit build on top of `v1.0.0-beta8` (`38f92a3c2129a08349dc99deac6e675a722c099f`): every claimed number was recomputed from the data, every defect below was reproduced before it was fixed, and each fix carries a regression test. The audit report with the full evidence, test matrix, performance figures and residual risks is [`docs/RC1_AUDIT_REPORT.md`](docs/RC1_AUDIT_REPORT.md).

### Fixed: a modified key pressed a flashcard shortcut (highest-impact defect)

While a session was open, `Ctrl`/`Cmd`/`Alt` combinations reached the flashcard shortcut handler. Reproduced in Chromium at RC1: pressing **Ctrl+F** added the current word to the hard-word list (`chuyen-anh.flagged.v1` went from `[]` to `["2"]`) and called `preventDefault()`, so the browser's Find-in-page never opened; `Ctrl+R` would have queued a practice retry instead of reloading, and `Ctrl+1…4` would have answered a card instead of switching tabs. The handler now ignores any chord (`acceptsShortcutKey`), while single unmodified keys keep working. Covered by *a modified key is never a flashcard shortcut* plus a real-browser reproduction.

### Fixed: the exam audit ledger contradicted itself

`docs/EXAM_AUDIT_LEDGER.md` shipped three unrendered template placeholders (`{len(listen_missing)}`, `{len(no_listen)}`, `{len(speaking_papers)}`) in its listening summary, and its `insufficient-source` definition named the wrong second digital paper: it claimed `2023/binh-thuan/so` carried "18 Private-Use-Area glyph substitutions and incomplete listening material", while the file contains no Private-Use-Area codepoints, the row is `partially-supported`, and the second digital paper that actually carries the tier is `2025/thai-nguyen/so` (partial multiple-choice key). The placeholders are now `56` / `23` / `2` and the definition names `2022/ha-noi/so` and `2025/thai-nguyen/so`. Every figure was derived from the ledger's own per-paper rows, and the 106 rows, the tier distribution (61/21/24), the 11-paper/248-codepoint Private-Use-Area inventory, the 91 graded papers and the 3,472 parsed questions (2,402 multiple-choice + 1,070 short-answer) were independently re-verified against the archive. Covered by three new tests in `tests/test_exam_audit_ledger.py`.

### Fixed: README stated a stale vocabulary size

The opening paragraph claimed **5,205 headwords** and **647 same-root forms** while the data holds **5,112** and **740**, and while the same file stated the correct numbers further down. Corrected, and pinned by `tests/test_readme_counts.py`, which recomputes every stated count from `data/vocabulary.json` and `docs/vocabulary-families.json`.

### Fixed: counted English labels used the plural for a count of one

Seven learner-facing labels always used the plural: `1 turns`, `1 turns left`, `Longest 1 days`, `1 pairs · 1 board`, `1 words · 1 board`, `1 words / session`, `1 results` (and `1 cards` in the session/mode lines). A single `pluralCount(count, singular, plural)` helper now backs every counted pattern. Two strings also stayed Vietnamese in English mode — the `N từ mới` counter in the priority panel and the archive-scope sentence in the exam sidebar ("Nguồn đăng lại; 22 bản HTML/OCR cần soát…") — and are now translated. Covered by *English counted labels use singular and plural forms* and *the exam archive scope panel is localised in English*.

### Fixed: four stale expectations in the optional browser suite (test-only)

`tests/browser-learning.cjs` had not been able to pass since before this branch, and because it is not part of CI nobody saw it fail. Four fixtures had drifted from the code: **card order** (a favourites session starts with the first seeded id `298`, but the app follows vocabulary order, so `2` comes first — D-11); **skip behaviour** (`#skip-card` rotates the skipped card behind the other pending one and adds no turn, it does not leave the same card in front); **introduction order** (a skipped introduction returns later in the same session rather than in a fixed order); and **the search total** (searching `advers` matches one record, because since the beta7 family merge `Adversity` id 1 is a form of `Adverse` id 298 — D-12, three fixtures). The fixtures now resolve the card on screen from its own prompt and derive the expected number of matching headwords from the shipped data; every behavioural assertion is kept, and the application was **not** changed for these findings. `node tests/browser-learning.cjs` now passes in 208 s.

### Fixed in review round 2: a Shift chord still pressed a shortcut, and twenty counted labels stayed plural

CodeRabbit's review of this candidate, plus an independent sweep written to check its claim, found two more real defects; both were reproduced on the reviewed head (`edd2ede`) before being fixed.

- **`Shift` was not treated as a modifier (D-13).** `acceptsShortcutKey` rejected `Ctrl`/`Cmd`/`Alt` but not `Shift`, so with a session open **Shift+F** wrote the current word into `chuyen-anh.flagged.v1` (`[]` → `["298"]`) and **Shift+Space** revealed the answer. Shift+Space scrolls a page up and Shift+letter is how a capital letter is typed, so both chords belong to the learner, not to the card. Fixed in the helper and covered by a new browser scenario that presses ten real chords (`Ctrl+F`, `Ctrl+R`, `Ctrl+1`, `Ctrl+Space`, `Alt+1`, `Shift+F`, `Shift+R`, `Shift+Space`, `Shift+Enter`, `Ctrl+Shift+F`) through the registered `document` handler and asserts that none of them reveals, grades or writes anything. Plain `f` and `Space` still work.
- **"Every counted pattern" was too strong (D-14).** Twenty distinct English labels, coming from 21 pattern entries plus one inline summary line, hard-coded the plural. This entry said **ten** when it was written; review round 3 recomputed the figure from the diff and from the pre-fix build and corrected it here, in the audit report and in the logs. Three labels were reproduced end-to-end in Chromium with ordinary data: `1 / 1 turns` (the header of a one-card session), `Practice retries: … / 1 turns` (one retry), and `You have missed this word 1 times` (the note on the *first* wrong answer). Two are provably latent because `formatNextReview` builds English directly, so a Vietnamese count of one never reaches the table (`in 1 days`, `in 1 hours`). The remaining fifteen — `1 phrases`, `1 phrases.`, `1 phrases · first 1 shown`, `Flashcards · 1 words`, `Flashcards · 1 headwords`, `Search … · 1 words.`, `Search … · 1 headwords.`, `/ 1 turns · 1 left`, `Graded 1 items`, `Match pairs · 1/1 pairs`, `Study sprint · 1 words / session`, `Queues 1 prioritised words`, `The sprint keeps … (1 words per session)`, `Consolidation: … / 1 turns`, `1 eligible words · 1 queued · 1 due · 1 weak` — need a one-item data set or a screen state this audit did not build, and are recorded as latent rather than claimed as reproductions. All now use `pluralCount`, and a new test derives a count-of-one sample from **every** pattern in the shipped table (104 samples from 108 patterns; four are non-counted selectors), so a future pattern that forgets the singular fails instead of reaching a learner.
- **Four inconsistencies in the audit report itself (D-15).** A table row broken by a literal pipe inside a cell, a byte count that was really a character count of an older build, an evidence-tier sentence that double-counted the two digital papers already inside `insufficient-source`, and a listening tally that said 55 where the ledger says 56. All corrected, and each is now derived from the data by a test rather than retyped.

No learner data, vocabulary row, phrase, exam transcription, answer key or ID was changed in this round, and nothing was released.

### Fixed in review round 3 (third CodeRabbit review, `5641732787` on `706c247`)

Five findings, all reproduced before being changed; nothing in the data, the vocabulary, the phrases, the exam transcriptions, the answer keys or the IDs was touched.

- **A counted label chose its noun from a Vietnamese-grouped number (D-17).** The search-count pattern passed the raw capture to `pluralCount`, which decides with `Number(count)`; `Number('1.000')` is the decimal `1`, so one thousand rendered as `Search … · 1.000 word.` — singular *and* still grouped the Vietnamese way inside the English interface (`5.112` kept the wrong separator too). It now normalises with the same `formatCount` helper its `từ gốc` sibling already used. Vietnamese rendering is unchanged.
- **The residual-risk section still quoted the pre-recount listening number (D-16).** §C.3 had been corrected to 56 in round 2 and §G was missed. §G now states 56 of the 83 papers with a listening section have neither audio nor transcript, 4 have a truncated transcript, and 23 papers have no listening section at all.
- **The "ten labels" count in this file and in the audit report was wrong (D-14).** 22 changed translation sites (21 pattern entries plus one inline summary line) rendered 20 distinct English labels, not ten. Corrected here, in `docs/RC1_AUDIT_REPORT.md` and in the logs, with the 3 reproduced labels kept separate from the 2 provably masked ones and the 15 that remain unproven.
- **Two tests could not fail (D-18).** The ledger test read "the first cell containing *listening*" (eight rows mention it in the completeness column) and the report test compared tier numbers by membership, so swapping `61` and `24` still passed. Both now select by header / compare label→count pairs, and both were shown to fail on a mutated ledger and on swapped numbers respectively.
- **Guard hardening.** The count-of-one sweep now splits on full stops as well, so a trailing `1 phrases.` cannot hide; its blind spot for a plural that follows an adjective is documented in the test and covered by an explicit case.
- **A broken code span in the audit report itself (D-19, fixed in review round 4).** The D-18 passage quoted the removed membership assertion inside single backticks while the quoted text contained two more, so it rendered as broken inline code (CodeRabbit, MD038). It is now a fenced `python` block with the explanation outside it.

### Repository review configuration (review round 4)

`.coderabbit.yaml` now configures CodeRabbit for this repository, so reviews no longer depend on account-level defaults: every push to every open pull request is reviewed (`auto_review.enabled` and `auto_incremental_review`), draft pull requests included (`drafts: true`), in any target branch (`base_branches: [".*"]`), with the five-commit auto-pause disabled (`auto_pause_after_reviewed_commits: 0`) and no title, author, label or description exclusions. `abort_on_close` stops a review of a closed or merged PR. `path_filters` excludes exactly two machine-generated audit files (`docs/vocabulary-audit-dev5.json`, `docs/vocabulary-300-counts.json`) that their generators already `--check`; the application, the shipped data, the scripts, tests, workflows, documentation and the exam sources all stay in scope. Configuration only: no dependency, workflow or application change, and excluding files does not reduce the review allowance that reviews themselves consume.

The first review that ran under this file caught a scope claim that was false (D-20): `**/*.tsv` is on CodeRabbit's default ignored list, so the seed tables would not have been reviewed even though nothing here excluded them. The documented override for a default exclusion — the same pattern without the leading `!` — now re-includes them without turning the list into an allowlist.

### Test coverage closed in review round 4 (D-21)

Two browser scenarios covered less than they claimed, and both gaps were in the behaviour this branch changes. `tests/browser-learning.cjs` proved that modified chords cannot grade, reveal or write, but never drove a composing `keydown` through the registered handler — a composing key carries no modifier, so only the handler's own guard can stop it. It now dispatches composing `f` and `Space` and asserts the card, the feedback area and learner storage are untouched. `tests/browser-exams.cjs` asserted the archive count only in Vietnamese (`106 bản chép`), so the English flow would have passed even if the count stayed untranslated; it now waits for `106 transcriptions`. Both assertions were shown to fail when the guarded behaviour was deliberately broken (`isComposing` removed; the pattern reverted to Vietnamese) and pass on the restored tree. Test-only: no application, data or gate change.

### Version

`APP_VERSION` is `v1.0.0-rc1`, `DEPLOY_HOLD` names the same candidate (gate closed until that release exists), and the version pins in `tests/static-app.test.js`, `tests/browser-learning.cjs`, `tests/test_sprint_exam_features.py` and `tests/test_deploy_gate.py` moved with it.

## v1.0.0-beta8 — audit release (2026-10-24)

Release state — whether a `v1.0.0-beta8` tag, prerelease and assets exist, and which build Pages serves — must be verified live on GitHub; this file records contents, not publication status. This build was prepared with the gate **held** (`DEPLOY_HOLD` = `v1.0.0-beta8`). Sequence actually executed: merge commit `fe45a96192339ca26e7e5c94bcdb8033c968280f`, annotated tag `v1.0.0-beta8` on it, assets built from the tag by `Release artifacts` run `40087575768` (HTML `10,376,145 B`, `sha256 d66491e4…b474b74c`, identical to the tag's `index.html`), prerelease published 10:59:46Z, then `Deploy Flashcard` run `40088098400` success and deployment `7297681926` (`success`). The push-triggered run `40087543579` ran every test and skipped the Pages steps while the gate was still closed.

### What this release is

An audit build, not a feature build. The target was fatal and high-risk behaviour, and every claim below is backed by a command or a test that would fail if the defect came back. Three code defects and one data defect were found and fixed; several suspicions were checked and documented as *not* defects, so later reviews do not re-litigate them.

### Data: the root-rule map was incomplete, and one headword was counted twice

- **A real duplicate:** `licence` (ID 5144) and `license` (ID 3026) were both active headwords with the same noun gloss. They are the British and American spellings of one word, so `licence` is now a merged form of `license` (`kind: inflection` in `docs/vocabulary-families.json`).
- **Derivations that were still counted as headwords** were merged after a hand review of every suffix candidate: 83 new families covering 93 forms, for example `actually ← actual`, `weakness ← weak`, `strengthen ← strength`, `harmful`/`harmless ← harm`, `emotional ← emotion`, `invitation ← invite`, `occurrence ← occur`, `uncertainty ← uncertain`, `calculator ← calculate`, `streaming ← stream`, `meeting ← meet`, `dressing ← dress`, `blender ← blend`, `washer ← wash`, `cyclist ← cycle`, `psychologist ← psychology`, `crimes ← crime` (plural) and `obesity ← obese`. Eight heads that already had families (`weak`, `examine`, `indicate`, `install`, `start`, `revolution`, `revere`, `exhaust`) had the new forms appended instead of being declared twice.
- **Look-alikes stayed separate, with a reason on the record.** The same review appended 54 rejections to `reviewed.rejectedMerges`: `author/authority`, `fact/factor`, `improve/improvise`, `media/mediation`, `pass/passive`, `decade/decadence`, `import/importance`, `allergy/allergen`, `custom/customer`, `element/elementary`, `limit/limited`, `concern/concerning`, `belong/belonging`, `teenage/teenager`, `disadvantage/disadvantaged`, `wire/wireless`, `handy/handful`, `fur/furious`, `poll/pollen`, `chick/chicken`, `moth/mother`, `pond/ponder`, `sand/sandal`, `sauce/saucer`, `latte/latter`, `badge/badger`, `gravy/gravity`, `loaf/loafer`, `probe/probation`, `probe/probable`, `discus/discuss`, `grate/grateful`, `relay/relation`, `treaty/treatment`, `inform/informal`, `apart/apartment`, `potent/potential`, `kettle/kettleful`, `bucket/bucketful`, `intern/internal`, `equate/equator`, `escalate/escalator`, `forge/forgive`, `spur/spurious`, `protract/protractor`, `coal/coalition`, `metre/metric`, `blaze/blazer`, `lone/lonely`, `globe/global` (global already heads its own family, so merging would nest families).
- **Counts after the change:** 5,852 rows, **5,112 headwords**, **740 same-root forms**, **581 families**. 5,852 − 740 = 5,112, and the app derives the figure it shows from the data, so the brand bar, session header, lookup header and Settings panel moved together. The ≥5,000 headword target still holds.

### Code: three defects, each with a regression test

- **Search highlighting could split an HTML entity.** The lookup view escaped a row and then ran the highlight regex over the *escaped* string, so a query that matched inside an entity corrupted the visible text: searching `&` rendered `A &amp; B` in a row that read `A & B`, and `amp`, `lt`, `#39` did the same. `highlightMatch(text, query)` now marks the raw text first and escapes each piece afterwards, and the view calls it. Covered by *search highlighting never breaks the text it escapes*.
- **English relative review times were ungrammatical.** `formatNextReview` produced `in 1 hours` and `in 1 day`-scale strings without singular forms. It now returns `in 1 hour` / `in 1 day` and keeps the Vietnamese strings unchanged; the helper is exported and covered by *relative review times are plural-correct in both languages*.
- **Notation headwords were asked as typed exercises.** Three legacy rows are dictionary patterns rather than words (`Lest + S + (should) V-bare`, `Burn one's bridges/boats`, `Rear its (ugly) head`). They were offered as `fill_en` and could be drawn as a spelling card whose hint was `L••••••…`, which no learner can answer. A single predicate, `isTypableHeadword` (letters, spaces, apostrophes, hyphens), now gates `fill_en` availability and makes the generator fall back to recall instead of spelling, so the planner and the generator cannot disagree. Covered by *a headword a learner cannot type is never asked as a typed exercise*.

### Checked and deliberately not changed

- **“73 glosses without Vietnamese diacritics” is not a defect.** A diacritic-only scan flags `nhanh`, `phim`, `tim`, `cao`, `phanh`, `bia`, `tem`, `cua`, `men`, `len`, `vai`, `chai`, `ao`, `cam` and similar words that are correctly written without diacritics in Vietnamese. The scan is recorded as a false positive; no gloss was rewritten to satisfy it.
- **Duplicate glosses are synonyms, not duplicates.** 124 gloss groups (256 rows) share a Vietnamese gloss; inspection shows unrelated words with the same translation (`high`/`tall` → `cao`), which is correct. Only the `licence`/`license` pair was the same headword twice.
- **Exam practice still writes no exam history.** `createExamAttempt`/`updateExamAttempt` exist and are tested, but ungraded transcript practice deliberately does not create an attempt record, so `chuyen-anh.exam-history.v1` stays absent. This matches the browser contract that asserts the key is `null` after a practice submission; the loaders remain for the timed-attempt contract.
- **Malformed-payload fuzzing found no crash.** Every loader (`loadProgress`, `loadPrefs`, `loadFavorites`, `loadHistory`, `loadStreak`, `loadStudyConfig`, `loadFlagged`, `loadTheme`, `loadSeenBadges`, `loadPhraseProgress`, `loadExamHistory`, `loadLanguage`) was fed 15 malformed values (truncated JSON, arrays, scalars, `__proto__` keys, negative counters); none throws, and each returns its documented sanitised default.

### Verification for this build

- Regenerated through the single writer chain: `expand_vocabulary.py` (5,852 rows; 5,112 headwords; 740 merged), `build_vocabulary.py` (5,852 records), `embed_vocabulary.py` (5,852 embedded). `--check` passes for all three, and `vocabulary_families.py` prints `581 families; 740 merged rows; 5112 active headwords` with no problems.
- `node --test tests/static-app.test.js` → **93 pass / 0 fail** (485 s), including the three new regression tests.
- `python3 -m unittest discover -s tests -q` → **91 tests OK**, including the version, hold-marker and count assertions updated for this build.
- `git diff --check` clean; no seed file, no ID and no legacy row was edited other than through the family map.

## Unreleased — one headword per word root (2026-10-24)

> Numbers in this section are the beta7 state (5,205 headwords / 647 forms / 498 families). The beta8 audit above raised the map to 5,112 / 740 / 581; the mechanism described here is unchanged.

The vocabulary stops counting forms. Two rows that share a root are now one vocabulary item: the root is the headword, and every other form is a note on that headword. Nothing is deleted and no ID moves, so existing progress still resolves.

- **Counts.** 5,852 rows stay in `Learned_Vocabulary_List.md` and `data/vocabulary.json`, but **5,205 are headwords** and **647 are same-root forms** grouped into **498 families**. 5,852 − 647 = 5,205. The app, the dashboard, the search screen and the data panel all report the headword count; the data panel also states the 509 family forms explicitly.
- **The vocabulary target is reached: 913 → 5,205 headwords (≥5,000).** Nine new seed files (`data/vocab-seed/12-academic-extension.tsv` … `20-corpus-mid.tsv`) add 3,364 candidates; `expand_vocabulary.py` accepts 2,639 of them (4,939 seed rows total). Two authoring routes are used, both auditable: thematic lists written from the C1–C2 word stock (academic, household/clothing, flora/fauna, cuisine, jobs/money) and a corpus-mining pass over the 106 transcribed exams. The mining pass only proposes *forms*: each accepted word is then given a Vietnamese gloss, part of speech, CEFR level and topic by hand, and its `SOURCES` cell is generated from the repository's own registry — a dictionary locator for every headword, plus an exam locator when the corpus index actually finds the form (3,823 rows), so "the word appears in an exam" is never presented as evidence for a meaning.
- **Derivatives found in the new stock were merged, not counted.** A review pass over the 2,639 accepted rows added **118 hand-checked families** plus `offensive ← offend` (for example `weaken ← weak`, `colourful ← colour`, `admiration ← admire`, `documentation ← document`, `symbolize ← symbol`). The two spelling variants the pass found were removed from the seeds instead of being merged twice (`colorful` → keep `colourful`, `offense` → keep `offence`). Look-alikes that are *not* derivations were kept separate and recorded in `reviewed.rejectedMerges`: `bare/barely`, `form/formal`, `real/realize`, `verb/verbal`, `rot/rotation`, `success/successive`, `complex/complicate`, `content/contentious`, `infer/inferior`, plus a list of suffix accidents (`badger/badge`, `chicken/chick`, `pollen/poll`, `saucer/sauce`, …).
- **Headword labels are localised and interpolation-driven.** `formatCount(value, language)` groups the number for the reader's locale (`5.205` in `vi-VN`, `5,205` in `en-US`) and `countNumber()` normalises a grouped string back to an integer. Every learner-facing count is now `${formatCount(vocabulary.length)}` (brand bar, random-session card, lookup header, Settings → data info) instead of a literal; the English patterns return **headwords** / **same-root forms**, accept both grouped and ungrouped input, and keep the phrase bank's `780 phrases` on its own line so it is never added to the word count.

- **The rule paragraph is translated too.** Settings → *Thông tin dữ liệu* explains the root rule in prose; its bold label (`Quy tắc gốc từ:` → **Root rule:**) and the sentence that same-root forms are notes rather than entries now have English strings, so the English UI does not fall back to Vietnamese for the one paragraph that explains the count. Asserted in `tests/static-app.test.js`.- **Why the version label did not change.** `APP_VERSION` stays `v1.0.0-beta7` and `DEPLOY_HOLD` stays `v1.0.0-beta7`, whose release is already published, so the Pages gate is open for the merge. This change is data plus two display helpers; inventing a `beta8` label without a matching release would make the Settings label claim a release that does not exist. The data version hash shown next to it does change, because `data/vocabulary.json` and the embedded copy were rebuilt.
- **The rule is data, not a heuristic.** `docs/vocabulary-families.json` is the hand-reviewed map (`{head, headId, kind, members:[{id, word, pos, meaning}]}`, `kind` ∈ `derived`/`same root`/`inflection`). `scripts/vocabulary_families.py` applies it inside `scripts/expand_vocabulary.py`, so the table, the JSON and the embedded HTML always agree. Generation heuristics were rejected: suffix stems merged `apparent/appear/apply/appliance/appeal`, union-find over roots produced 339 noisy components, and a 5-letter-prefix scan produced 350 mostly-false groups.
- **What a merged row looks like.** It keeps its ID, word, gloss and tags, gains `family:merged` and `family-head:<id>`, and is hidden from the app. Its headword gains a `WORD_FAMILY` note, appended after any existing prose: `Cùng gốc: abundance (n: sự phong phú)`. Merged rows keep their own historical `WORD_FAMILY` text as an audit record; the dev4/dev5 ledgers compare it with the generated note stripped (`audit_view`), so a bookkeeping change never rewrites a frozen evidence ledger.
- **Four dangling heads were re-pointed rather than left broken:** `produce`, `govern`, `infect` and `substantial` are not headwords in the data, so their families now hang off `government ← governance`, `infection ← infectious`, `substance ← substantial, substantially` and `temperature ← temperate`.
- **False friends were rejected before shipping.** A first pass of the map grouped 22 forms that are separate dictionary entries, or that only look alike: `virtue ← Virtually` (Virtually belongs to *virtual*), `Principle ← principal`, `person ← people`, `quality ← Qualification`, `define ← definitely`, `technology ← technically`, `organise ← organic`, and `prior`, `regular`, `Competent`, `population`, `Variation`, `literal/literary/literature`, `conceive`, `Distinguish`, `expedition`, `attendance/attendant`, `integrity`. They are now headwords again, which is why the map has 380 families / 509 forms rather than 392 / 531; `docs/vocabulary-families.json` records the rejected merges under `reviewed.rejectedMerges`. `note ← notification, notify` was re-headed as `notify ← notification` because `notify` is a row of its own.
- **Search still reaches every form.** `searchText` already indexes `wordFamily`, so searching `adversity` (a merged form) returns the headword `Adverse` with its family note.
- **Progress is preserved by folding, not by dropping.** `familyHeadMap`/`foldFamilyIds`/`foldFamilyProgress` move a stored record from a merged form to its headword: correct/wrong counts add, streak and interval keep the furthest value, `lastReviewed` keeps the most recent date, `nextReview` keeps the earlier date (so merging never delays a review) and `state` is re-derived. Favorites and flags fold the same way, and no stored ID disappears from the dataset, so IDs are never reused.
- **Honest count against the old target.** The ≥3,000 target was met by 3,215 *rows*; after the root rule there were 2,706 headwords. The ≥5,000 target is now met by **5,205 roots** (5,852 rows, 647 merged forms), and `README.md` states both numbers and where they come from. An earlier count of at least 294 new roots — derived forms of existing roots do not count, which is the point of the change.
- **Tooling.** `scripts/vocabulary_families.py` (`apply_families`, `validate`, `--json`), `scripts/expand_vocabulary.py` (`--check` reports `5205 active headwords, 647 merged family forms`), `scripts/build_vocabulary.py` (derives `familyHead` from the `family-head:` tag and drops it otherwise) and `scripts/validate_vocab.py` (new `family`/`family-head` tag namespaces; `familyHead` required on merged rows, forbidden elsewhere, no self-reference, and the headword's note must name the form).
- **Tests.** `node --test tests/static-app.test.js` **90 pass / 0 fail** (88 before) with two new tests — family folding/counts, and the learner-facing count plus its English labels — and a search assertion that a merged form resolves to its headword; `python3 -m unittest discover -s tests -p 'test_*.py'` **91 OK** (83 before) with the new `tests/test_vocabulary_families.py` (8 tests) and family-aware dev4/dev5 parity. `expand_vocabulary.py --check`, `build_vocabulary.py --check`, `embed_vocabulary.py --check` and `generate_vocab_audit_dev5.py --check` all pass without writing.
- **Not claimed.** `tests/browser-learning.cjs` was updated for the new count and to seed headwords (id `1`/`Adversity` is now a form of id `298`/`Adverse`), but it was **not run**: this sandbox has no Playwright/browser. No learner study was performed; the root rule is a data-integrity change, not a learning-outcome claim. `APP_VERSION` stays `v1.0.0-beta7` — this is a data/documentation change, not a release.

- **CI and Pages budget raised after a real timeout.** The first post-merge `main` runs (`Static checks` `40082462137`, `Deploy Flashcard` `40082462164`) were both cancelled at the 5-minute job limit while inside `Run static app logic and single-file tests`, so `Configure Pages`/`Upload Pages artifact`/`Deploy` were skipped and Pages kept the previous build. The suite is slower because it generates questions for every row (5,852 × 6 modes) and now measures `283,986 ms` locally and `5m49s` in CI. `.github/workflows/ci.yml` and `.github/workflows/deploy.yml` now allow **20 minutes**; no test, assertion or gate step was removed or weakened. The follow-up deploy (run `40083253186`) completed all steps and the `github-pages` deployment `7296958172` reports `state: success` for `63c37897b1d9d8575ed0246bd3bdbe60b44758ad`.

## v1.0.0-beta7 — 2026-10-24

Release state — whether a `v1.0.0-beta7` tag, prerelease and assets exist, and which build Pages serves — must be verified live on GitHub; this file records contents, not publication status. This build was prepared with the gate **held** (no tag, no prerelease) and was released afterwards on an explicit maintainer decision: annotated tag `v1.0.0-beta7` on `1181a654d9f2df23a0a55888a4990bc181b4eb81`, then a published prerelease whose HTML asset is byte-identical to that tag's `index.html` (`8,231,070 B`, `sha256 74fc0a8a…d69080`), which opened the deploy gate and published the same file to GitHub Pages.

### The vocabulary grows from 913 to 3,215 headwords, and the phrase bank ships as a second data set

- **Vocabulary: 913 → 3,215 headwords (target ≥3,000).** 2,302 new single-word headwords come from `data/vocab-seed/*.tsv` (11 bands, 2,866 candidates) through `scripts/expand_vocabulary.py`. Every ID from 1 to 913 keeps its word, gloss, tags and progress; new rows continue at 914. Distribution of the new block: B1 400 / B2 671 / C1 905 / C2 326; type academic 719, topic 855, core 360, word-formation 217, linker 103, confusable 48; evidence from the transcribed exam corpus 1,992, dictionary locator only 310.
- **564 candidates were rejected, with the reason recorded** by `expand_vocabulary.py --report`: 311 duplicates, 218 **word-family forms already taught under a legacy headword** (`adaptation` under `Adapt`, `assumption` under `Assume`, …), 34 inflections, 1 spelling variant. The word-family rule is the important one: counting a derived form that the app already teaches under its base word would inflate the total without teaching anything new. The rule is enforced in code, not by hand-editing the table.
- **Structured provenance.** Every row now carries `SOURCES` — a JSON array of `{ref, locator, supports, url}` objects resolved against the new registry [`docs/vocabulary-sources.json`](docs/vocabulary-sources.json). `NOTES` retains its prose citations; the two are separate. `scripts/validate_vocab.py` rejects a row whose source is missing, unknown to the registry, or silent about what it supports, and also rejects two headwords that only differ by hyphen/punctuation folding.
- **Phrase bank: 780 entries with their own `P001…P780` IDs.** Phrasal verbs (184), idioms (133), collocations (192), dependent prepositions (105), linker phrases (90) and exam-structure patterns (76), each with a Vietnamese gloss, a usage note, the grammatical frame, level/topic/skill tags and its own provenance. 492 entries are evidenced by an occurrence in a transcribed exam (`file:Lnnn`), 288 carry a dictionary locator only. The bank is built by `scripts/build_phrases.py` from `data/phrase-seed/*.tsv`, validated independently by `scripts/validate_phrases.py`, and embedded by `scripts/embed_phrases.py`; all four support `--check`. Phrases are **not** counted towards the vocabulary target, and a phrase that duplicates a single-word headword is rejected.
- **The bank is usable in the app.** A new **Cụm từ** screen searches phrase, meaning, usage and pattern text, filters by type and by CEFR level, and shows each entry's state. *Luyện cụm từ* queues ten phrases, never-practised first, then the least accurate, then the stalest, interleaved across types. An unseen phrase is asked as recognition (meaning → choose the phrase); a phrase already answered correctly is asked by typing it, with typographic apostrophes and dash/hyphen variants folded and diacritics never removed. Answers write to `chuyen-anh.phrases.v1` only — `ease`, `interval`, `state`, streak, XP and `chuyen-anh.progress.v1` are untouched (asserted in Node and again in Chromium, where the word store is compared byte for byte).
- **Backup compatibility, non-breaking.** The v1 export gains an optional `phrases` block only when the device actually has phrase progress; `validateImportPayload` accepts files with or without it, rejects a malformed block before writing anything, and an import without the block keeps the device's own phrase progress. Reset clears the phrase store alongside the word stores. The English interface covers the new screens (dictionary entries plus count patterns); phrase text itself stays untranslated because it is data.
- **Reproducibility and tests.** `scripts/expand_vocabulary.py`, `build_vocabulary.py`, `embed_vocabulary.py`, `build_phrases.py`, `embed_phrases.py` and `generate_vocab_audit_dev5.py` all pass `--check` and never rewrite their outputs. The dev4/dev5 audits were scoped to the 913-row legacy block they actually reviewed, and now also assert that no appended row claims a legacy ID.
- `node --test tests/static-app.test.js` **88 pass / 0 fail** (beta6: 81); `python3 -m unittest discover -s tests -p 'test_*.py'` **83 OK** (beta6: 72) including the new `tests/test_learned_phrases.py`; `node tests/browser-learning.cjs` **PASS** with a new phrase scenario (browse, search, type/level filters, ten practice turns, separate store, English interface, reset); `node tests/browser-exams.cjs` **PASS**.
- `APP_VERSION` = `v1.0.0-beta7`, `DEPLOY_HOLD` = `v1.0.0-beta7` (the marker stays: once the named release is published the gate opens for this and every later deploy). While the candidate was being prepared, `python3 scripts/deploy_gate.py --repo coderunknow/Chuyen-Anh` reported `deploy=false (release v1.0.0-beta7 is missing; deployment held)`; after the prerelease was published it reports `deploy=true (release v1.0.0-beta7 is published)`.
- `v1.0.0-beta4` was restored as an annotated tag and a prerelease on `9b9de43e4ee0f035e4a8360352057f06b277d918` (that commit's `APP_VERSION` is `v1.0.0-beta4`), under the closed `v1.0.0-beta7` gate, so publishing it cannot deploy `main`/beta7 to Pages.

### Measured interaction cost (`tests/speed-benchmark.cjs`, `ROUNDS=3`, `outliersDropped: 0`, `pageErrors: []`, Chromium 133.0.6943.0, 600/450 ms)

| flow | beta6 baseline | beta7 candidate | delta (median) | turns |
|---|---|---|---|---|
| `standard` | `15,818 ms` (`16,454 / 14,944 / 15,818`) | `14,432 ms` (`14,808 / 14,169 / 14,432`) | `−1,386 ms` (`−8.8 %`) | `11` |
| `sprint` | `21,668 ms` (`22,934 / 21,559 / 21,668`) | `21,303 ms` (`22,702 / 21,225 / 21,303`) | `−365 ms` (`−1.7 %`) | `21` |

Turn-class medians (sprint): `firstPass` `10 → 16 ms`, `handOff` `10 → 17 ms`, `consolidation` `3 → 2 ms`, `retry` `2 → 2 ms`; `minConsolidationGap` = `3` on both builds. The sprint ranges overlap, so the honest reading is no measurable change; the standard flow's ranges do not overlap in this run, but a single sandbox is not evidence of a general speed-up. File size `5,333,821 B → 8,231,070 B` — the cost of 2,302 more headwords and 780 phrases in the same single file. A fresh cold-start measurement was attempted and did not complete (the measuring browser crashed in this sandbox), so no startup number is claimed here.

## v1.0.0-beta6 — 2026-10-23

Release state — whether a `v1.0.0-beta6` tag, prerelease and assets exist, and which build Pages serves — must be verified live on GitHub; this file records contents, not publication status.

### Fixes: the priority session that started invisibly, and seven defects found auditing around it

- **“Bắt đầu phiên ưu tiên” did nothing when pressed in Settings.** The session was created, its timer started and its queue filled, but the app never left the Settings screen, so the learner saw only the button's press animation. Every session starter now lands on the study view. The same omission existed in the dashboard's “Từ yếu” card.
- **A session reported the whole lifetime XP total as its own gain.** `sessionXpStart` was only captured for priority sessions, so a classic or sprint session measured itself against `0` — measured on the shipped beta5 build, a 10-word session that earned 61 XP displayed **“+10861”** on a 10,800-XP profile. All three starters capture their own baseline; the summary now always equals `total − before`.
- **A new session inherited the previous session's skipped questions.** `skippedIds` and `matchState` are now reset by every starter, so the pending list, the unanswered count and the accuracy figures describe only the session on screen.
- **A start that cannot run was a dead click.** When no word matches the enabled groups the button used to be `disabled`: nothing happened and nothing explained why. It now stays operable, points at the empty-state explanation through `aria-describedby`, is dimmed via `data-blocked="true"`, and answers with the actual reason (“Không có từ nào thuộc nhóm đang bật…” / “No words belong to the enabled groups…”).
- **A sprint ignored the timed-practice toggle.** Sprint sessions now carry the same limit, countdown and expiry path as every other session.
- **Marking a hard word or a favourite discarded a typed answer.** Both toggles re-rendered the whole shell mid-card; they now refresh only their own button (state, `aria-pressed`, translated accessible name) while a card is on screen, and still re-render surrounding lists from other views.
- **“Học tiếp” left the shell stale.** The continue button now re-renders the shell, so the due count, streak and XP reflect the session that just ended.

### Verification

- `node --test tests/static-app.test.js` **81 pass / 0 fail** (beta5: 77). The four new guards fail on the beta5 build (`# pass 77 / # fail 4`) and pass on this one.
- `python3 -m unittest discover -s tests -p 'test_*.py'` **72 OK**; `node tests/browser-learning.cjs` **PASS** (218 s) — including six new interface scenarios: a session started from Settings opens in the study view, a sprint honours its timer, a blocked start explains itself, the reported XP gain equals the session's own gain, a typed answer survives the star/flag toggles, and a new session inherits no pending questions (“Học tiếp” also returns to the picker).
- `node tests/browser-exams.cjs` **PASS** (106 s); `build_vocabulary.py --check`, `embed_vocabulary.py --check`, `exams/embed_archive.py --check` (913 / 913 / 106) and `validate_vocab.py` are current. No vocabulary, exam or ledger content changed.
- Also verified while auditing: a timed session that expires while the learner is on another screen still lands on its results with unanswered questions reported blank.
- `APP_VERSION` = `v1.0.0-beta6`, `DEPLOY_HOLD` = `v1.0.0-beta6`. No learner study was run, and no screen-reader or full WCAG audit was performed.

## v1.0.0-beta5 — 2026-10-23

Release state — whether a `v1.0.0-beta5` tag, prerelease and assets exist, and which build Pages serves — must be verified live on GitHub; this file records contents, not publication status. `v1.0.0-beta5` was merged to `main` as PR #47 (merge commit `5cb35eb2fab04f0a1acd3c636011f25306c7f878`) and `DEPLOY_HOLD` names `v1.0.0-beta5`; the release itself is built from the tag and must be verified on GitHub before any retention or deployment claim is repeated.

### Priority/focus sessions, seven exercise types, timed practice, hard-word list, XP & badges, and the "Premium Academic" interface

- **Priority/focus system (`Phiên ưu tiên`).** Four fixed groups — due, weak, new and review — can each be switched off on the study screen or in Settings. The focus group takes `ceil(size × 0.6)` of the session and the remaining groups are interleaved round-robin, de-duplicated by vocabulary id. Disabled groups are excluded from both the queue **and** the counts shown to the learner (a defect the new tests caught: the panel used to promise words the session would never use), and an empty selection says so instead of silently falling back to another mode. Selection never touches `ease`, `interval`, `lastReviewed`, `nextReview`, mastery or first-pass statistics — asserted in `tests/static-app.test.js`.
- **Seven exercise types, selectable per mode and interleaved (`MC_EN_VI`, `MC_VI_EN`, `FILL_VI`, `FILL_EN`, `CLOZE`, `MATCH`, `FLASHCARD`).** Each renders its own question and grading path, not one shared button set. Single-card types are balanced without consecutive repeats, matching boards are spaced at least one single card apart and limited to at most half of the session's words (`MATCH_PAIRS_PER_BOARD = 4`; the back-to-back-board defect found by the new plan test is fixed). `CLOZE` requires a vetted example sentence (id `448`) and `MATCH` a full board of distinct pairs, so both ship off by default and both report their real availability before a session starts. A mode with no usable data is refused with its counts, never silently swapped.
- **Typed grading with declared aliases only.** NFC + case + whitespace + edge punctuation are normalised; Vietnamese diacritics are never folded (`nghich canh` is wrong for `nghịch cảnh`). The canonical answer is accepted first, then only aliases the dataset declares, then the recorded senses of a multi-sense gloss; `SYNONYMS` and `NOTES` are never used as answers. An answer equal to another entry's gloss is reported as **ambiguous** and routed to self-assessment instead of being marked wrong; a wrong answer shows the correct one plus the existing example.
- **Skip / pending / one grade per turn.** `pending`, `answered`, `skipped` and `flagged` live in one state machine: a skip stays unanswered, never writes progress, and cannot fire twice (double click or key repeat); a session-level `Đã bỏ qua (N)` list reopens skipped questions; every turn can be graded once.
- **Corrective practice queue.** A miss is recorded once, retries are bounded to one practice turn per word, and practice turns never move first-pass accuracy, the streak, mastery, `ease`, `interval` or the review schedule. Results separate first-pass from practice and never announce a retry that was not queued.
- **Hard-word list.** Toggle during a session (flag button, `F` shortcut) and manage in Settings; idempotent, validated against real ids, stored separately in `chuyen-anh.flagged.v1` (the vocabulary JSON is never rewritten), usable as its own session pool, and compatible with v1 backups.
- **Timed practice.** Enabled before the session starts: `Tự động` (20 s per word, 2-minute floor), or 10/15/20/30 minutes (clamped 1–60). One interval drives a real elapsed countdown that shows the remaining time and the answered count; expiry stops the session and moves straight to the results. Unanswered questions are reported blank — no scheduler update, no accuracy change, no XP — and re-rendering a card never creates a second timer or blocks the controls.
- **XP, levels and badges from real events only.** XP is re-derived from graded counts and the session history instead of being incremented by button presses, so retries, consolidations, auto-advance, reloads, double clicks and skips cannot earn it; the 25 XP session bonus is claimable once and only for a session with at least one graded answer (a bug found by the timed-session scenario: an empty timed session used to add XP). Eight deterministic badges are awarded once and never regranted after a restore or reload; the streak keeps its first-pass-only semantics; the dashboard shows the five metrics (due, accuracy, mastery, weak, streak) with the existing statistical definitions.
- **"Premium Academic" redesign, themes and bounded motion.** A design-system layer defines colour, type (display serif + system UI text), spacing, radius, shadow, hit-size, breakpoint and motion tokens for light and dark, and restyles the topbar, navigation, hero, priority panel, chips, cards, options, timer, pending list, matching board, summary, dashboard, settings, search and the exam reader. Themes are `system | light | dark`, default to `prefers-color-scheme`, and a manual choice persists in `chuyen-anh.theme.v1`. Feedback is immediate, progress and card/match/summary transitions animate, and confetti is reserved for real milestones (a new badge, a perfect session of at least five graded words), drawn on one internal canvas with a launch token that cancels stale frames. Nothing blocks input, shifts layout or steals focus; no sound autoplays; `prefers-reduced-motion` disables the animation; no external animation library is loaded. A 320 px English header overflow (caught by `tests/browser-exams.cjs`) is fixed in the narrow breakpoint with an icon-only backup button.
- **Study configuration and v1-compatible backup.** Groups, focus, exercise types, session size and the time limit persist in `chuyen-anh.study.v1`; badges in `chuyen-anh.badges.v1`. A corrupt or impossible configuration is repaired instead of blocking startup, and a beta4 profile without the block adopts its existing `prefs.sessionSize`. The export bundle stays `version: 1` with optional `study`, `flagged` and `achievements.seenBadges` blocks: importing an older file keeps the device's own new blocks and says so, a malformed optional block is rejected before anything is written, and importing or resetting always ends the running session.
- **Localization of every new string.** 554 exact dictionary entries and 92 anchored patterns; new markup keeps one translatable phrase per text node because the localiser translates text nodes and will not guess inside sentences. `tests/browser-learning.cjs` walks the rendered English study home, Settings, dashboard and a live session and fails on any surviving Vietnamese UI text outside the protected content classes.
- **Performance fix.** Opening the priority panel blocked the main thread for ≈3.6 s because availability built and shuffled the full distractor list for every word; the check now short-circuits on the first distinct candidate and indexes part-of-speech tokens once (≈4 ms for the same render).

### Measured interaction throughput and startup (`ROUNDS=3`, Chromium `133.0.6943.0`, 600/450 ms, `outliersDropped: 0`, `pageErrors: []`)

| flow | beta4 baseline | beta5 candidate | delta (median) | turns |
|---|---|---|---|---|
| `standard` | `14,046 ms` (`14,398 / 14,046 / 13,925`) | `14,412 ms` (`15,306 / 14,412 / 14,070`) | `+366 ms` (`+2.6 %`) | `11` |
| `sprint` | `21,275 ms` (`21,395 / 21,275 / 21,107`) | `21,344 ms` (`22,567 / 21,344 / 21,326`) | `+69 ms` (`+0.3 %`) | `21` |

Turn-class medians (sprint): `firstPass` `8 → 9 ms`, `handOff` `8 → 10 ms`, `consolidation` `2 → 3 ms`, `retry` `2 → 3 ms`; `minConsolidationGap` = `3` on both builds. The ranges overlap on both flows, so the honest reading is *no measurable change beyond run-to-run noise* — not a speed-up. Startup (local probe: navigation start → first study view, 5 cold loads × 3 interleaved repetitions): baseline median `218 ms` (`178–325`, n=15) vs candidate `237 ms` (`208–303`, n=15). File size `5,194,482 B → 5,330,154 B` (`+135,672 B`, `+2.6 %`). Synthetic browser timings never prove human learning speed or retention.

### Tests, release gate, and candidate status

- `node --test tests/static-app.test.js` **77 pass / 0 fail** (beta4 baseline: `67`; the `68` quoted in `DESIGN_LOG.md` for beta4 is the same run with `tests/benchmark-contract.cjs` appended).
- `python3 -m unittest discover -s tests -p 'test_*.py'` **72 OK**; `python3 -m unittest discover -s scripts/exams -p 'test_*.py'` **5 OK** once `pymupdf`, `requests`, `beautifulsoup4` and `markdownify` are available (a throwaway venv outside the repository; nothing was added to the repo).
- `node tests/browser-learning.cjs` **PASS** (193 s) and `node tests/browser-exams.cjs` **PASS** (98 s), both in Chromium `133.0.6943.0` with no page errors; the same two suites also **PASS** against the unmodified beta4 tree.
- `build_vocabulary.py --check` (913), `embed_vocabulary.py --check` (913), `exams/embed_archive.py --check` (106), `validate_vocab.py` and `generate_vocab_audit_dev5.py --check` are all current; no vocabulary, exam or ledger file was edited.
- `APP_VERSION` = `v1.0.0-beta5`, `DEPLOY_HOLD` = `v1.0.0-beta5` after the merge of PR #47; `python3 scripts/deploy_gate.py --repo coderunknow/Chuyen-Anh` reports whether the `v1.0.0-beta5` release is published and therefore whether Pages may deploy it. No learner study was run: the 30 %/50 % and ≤5 pp targets remain unverified, and no screen-reader or full WCAG audit was performed.


## v1.0.0-beta4 — 2026-10-22

Release state — whether a `v1.0.0-beta4` tag, prerelease and assets exist, and which build Pages serves — must be verified live on GitHub; this file records contents, not publication status.

### Localization safety, consolidation spacing & streak isolation, benchmark hardening, 106-exam audit ledger, and state normalization

- **English UI & shortcut hint localization without substring corruption (`Scope A`).** Removed the unanchored substring replacement fallback inside `translateUiText()` — which previously mutated **26 / 913** vocabulary meanings (e.g. `Assimilate`: `'tiếp thu'` → `'next thu'`) and **106 / 106** embedded exam transcriptions — replacing it with exact dictionary entries, strictly anchored `^...$` patterns, and exact whole-sentence composition (`lookupSingleUiText`). Translated every leaked shortcut hint and split text node (`'Lượt củng cố · Space lật'`, `'lật'`, `'bắt đầu kiểm tra'`, `'/ N lượt · M còn lại'`, card headers, archive/practice statuses, metadata labels, and protected container `aria-label` attributes in `localizeSubtree()`). Tagging inline `.vocab-word`, `.vocab-meaning`, `.vocab-pos`, and `.vocabulary-metadata dd` protects 100% of vocabulary and exam source content in English mode while keeping Vietnamese UI and keyboard shortcuts (`1–4`, `Space`, `Enter`, `R`) unchanged.
- **Consolidation spacing at queue boundaries, skip safety, and truthful gap copy (`Scope B.1`).** `queueConsolidation()` now counts remaining unseen cards ahead of trailing corrective retries and inserts at `Math.min(gap + 1, nonPracticeEnd)` whenever `unseenRemaining > gap`, switching cleanly to `nonPracticeEnd` at the tail of a session so earlier consolidations act as real spacing for the final unseen cards (`minGap = min(3, N - 1)` for every `N >= 1`; `[3, 3, 3, 3, 3, 3, 5, 5, 3, 3]` for a 10-word sprint instead of dropping to `2` and `1` on words 9–10). Exported `skipSessionCard()` keeps consolidations behind enough non-skipped cards across repeated skips without starving top cards. When a very short session (`N <= 3`) makes a 3-card gap impossible (`0`, `1`, or `2` intervening cards), exported `consolidationTurnNote(actualGap)` and `consolidationResultNote(correct, actualGap)` report the exact realized card gap instead of claiming “after a few cards”.
- **Strict streak & progress isolation (`Scope B.2`).** Moved `updateStreak()` inside `if (firstPass)` alongside `updateProgress()` and `persist()` in `handleAnswer()`. Neither consolidation turns, corrective retries, nor `first-look` introductions can initialize or advance the daily streak or alter `state`, `ease`, `interval`, `lastReviewed`, `nextReview`, or first-pass accuracy.
- **Benchmark hardening & empirical learner-study protocol (`Scope C`).** Updated `tests/speed-benchmark.cjs` and `tests/benchmark-contract.cjs` to stamp per-card transitions in-page via monotonic `data-turn-seq`, report separate `turnTimingsByClass` (`firstPass`, `handOff`, `consolidation`, `retry`), enforce `minConsolidationGap >= 3`, validate `ROUNDS` / `THINK_MS` / `REACTION_MS` strictly (exiting non-zero on invalid settings or incomplete runs), retain all rounds without dropping outliers (`outliersDropped: 0`), and separate software throughput claims from unproven human retention claims via a 5-part empirical learner-study protocol in `DESIGN_LOG.md`.
- **Full 106-exam provenance & transcription audit (`Scope D`).** Added [`docs/EXAM_AUDIT_LEDGER.md`](docs/EXAM_AUDIT_LEDGER.md) auditing every single one of the `106` exam transcriptions in `scripts/exams/selection.json`, `De-chuyen-Anh-vao-10/*.md`, and `#exam-data` across explicit mutually exclusive evidence tiers: `official-verified`: `0`, `non-official-source-compared`: `0`, `partially-supported`: `61`, `structure-metadata-only`: `21`, `insufficient-source`: `24` (`22` `HTML/OCR-cần-soát` + `2022/ha-noi/so` + `2023/binh-thuan/so`). Documents `91` papers with unverified community reference keys (`3,472` extracted questions), `15` reader-only papers, `0` embedded audio files (`22` full transcripts, `4` truncated transcripts, `57` missing transcripts, `23` non-listening papers), `11` PUA glyph papers (`75` codepoints), `5` ligature-artifact papers, `7` missing-chart/figure papers, `2` tutor-gloss papers, and `3` OCR token collisions without fabricating edits.
- **Vocabulary `new`-state normalization across all modes (`Scope E`).** Hardened `sanitizeProgress()` with `deriveStudiedState()` so genuinely unstudied entries (and ungraded `new` entries carrying stale scheduling fields) always normalize cleanly to `new` across `new`, `random`, `favorites`, `sprint`, `mixed`, `due`, and `weak` sessions, trigger `first-look` once per session with zero persistence on view, preserve valid and legacy studied progress without resetting to `new`, and keep `Learned_Vocabulary_List.md` free of personal progress state.

### Measured interaction throughput (`ROUNDS=3`, Chromium `133.0.6943.0`, software throughput only)

| scenario (`thinkMs` / `reactionMs`) | flow | turns | median elapsed (all 3 rounds) | per turn | median class DOM latency (`firstPass` / `handOff` / `consolidation` / `retry`) | consolidation gaps |
|---|---|---|---|---|---|---|
| `600 / 450 ms` | `standard` | `11` (`10 + 1`) | `14,015 ms` (`14,547 / 14,015 / 13,946`) | `1,274 ms` | `4 ms / — / — / 2 ms` | `—` |
| `600 / 450 ms` | `sprint` | `21` (`10 + 10 + 1`) | `20,984 ms` (`21,179 / 20,910 / 20,984`) | `999 ms` | `6 ms / 7 ms / 2 ms / 2 ms` | `[3,3,3,3,3,3,5,5,3,3]` (`min=3`) |
| `1200 / 450 ms` | `standard` | `11` (`10 + 1`) | `21,652 ms` (`21,652 / 21,654 / 21,614`) | `1,968 ms` | `4 ms / — / — / 9 ms` | `—` |
| `1200 / 450 ms` | `sprint` | `21` (`10 + 10 + 1`) | `34,700 ms` (`34,906 / 34,662 / 34,700`) | `1,652 ms` | `7 ms / 8 ms / 2 ms / 2 ms` | `[3,3,3,3,3,3,5,5,3,3]` (`min=3`) |
| `600 / 250 ms` | `standard` | `11` (`10 + 1`) | `11,776 ms` (`12,319 / 11,776 / 11,721`) | `1,071 ms` | `4 ms / — / — / 5 ms` | `—` |
| `600 / 250 ms` | `sprint` | `21` (`10 + 10 + 1`) | `18,466 ms` (`19,762 / 18,466 / 18,452`) | `879 ms` | `7 ms / 7 ms / 2 ms / 2 ms` | `[3,3,3,3,3,3,5,5,3,3]` (`min=3`) |

All 18 runs (`outliersDropped: 0`, `pageErrors: []`) complete all 10 distinct words in identical order with `wrongAt = 3`. Sprint lowers per-turn UI interaction time by **16.1 %–21.5 %** while deliberately taking **49.7 %–60.3 % longer per session** because it adds 10 delayed recall/spelling consolidations. Synthetic browser timings never prove human learning speed or memory retention.

### Tests, release gate, and candidate status

- `node --test tests/static-app.test.js tests/benchmark-contract.cjs` **68 pass / 0 fail**; `.venv/bin/python -m unittest discover -s tests -p 'test_*.py'` **72 OK** (including `tests/test_exam_audit_ledger.py`); `.venv/bin/python -m unittest discover -s scripts/exams -p 'test_*.py'` **5 OK**; `node tests/browser-learning.cjs` **PASS**; `node tests/browser-exams.cjs` **PASS**; `ROUNDS=3 node tests/speed-benchmark.cjs --matrix` **PASS**.
- Follow-up regression scenarios (PR #46, rebased onto this candidate): the rendered English card-footer is asserted on first-pass, hand-off, consolidation and first-look cards (`Space reveal · Enter next` / `Consolidation turn · Space reveal` / `Enter start quiz`), and a shifted-clock scenario proves the daily streak ignores a consolidation that opens a new day and that first-look introductions write nothing. Fail-first verified twice: moving `updateStreak()` out of `if (firstPass)` fails at the midnight consolidation (writes 2 !== 1), and removing the footer dictionary keys fails with the original `Space lật · Enter tiếp` rendering.
- `APP_VERSION` = `v1.0.0-beta4` and `DEPLOY_HOLD` = `v1.0.0-beta4`. At candidate time `python3 scripts/deploy_gate.py --repo coderunknow/Chuyen-Anh` prints `deploy=false (release v1.0.0-beta4 is missing; deployment held)`, keeping GitHub Pages on the previously published release until a maintainer explicitly tags and publishes `v1.0.0-beta4`.

## v1.0.0-beta3 — 2026-10-21

Release state — whether a `v1.0.0-beta3` tag, prerelease and assets exist, and which build Pages serves — must be verified on GitHub; this file records contents, not publication status.

### “Học cấp tốc” — an adaptive retrieval ladder plus one delayed re-retrieval

Beta2 made the sprint faster by removing a wait. Beta3 changes what the sprint *asks*, because removing waiting time is not the same as reducing the time needed to learn a word.

- **Retrieval format now follows the learner's own record, not the attempt count.** `sprintRetrievalDemand(progress)` picks the level from stored state: `mastered` → spelling, `review` → spelling after a 3+ streak, `learning` → recall, anything else (including `weak`, i.e. the last answer was wrong) → recognition. Every other session keeps the old rotation, so their behaviour is unchanged. The ladder is exported as `RETRIEVAL_LADDER = [recognition, recall, spelling]`.
- **One delayed re-retrieval per word.** After a first pass that was missed or only recognised, the word is queued again at least `SPRINT_CONSOLIDATION_GAP = 3` other cards later (`queueConsolidation`), at one level higher after a success and never below recall after a miss (`consolidationDemand`). A correct spelling needs no reminder, so it is not re-queued (`needsConsolidationTurn`). The check is inserted ahead of trailing corrective retries so it is not starved at the end of the queue, and it is bounded to once per word.
- **Consolidations are practice-class, never evidence of first-pass knowledge.** They do not call `updateProgress`, do not change `state`, `streak`, `ease`, `interval`, `lastReviewed` or `nextReview`, and are counted in their own `consolidationCorrect` / `consolidationWrong` / `consolidationTotal` counters. The summary reports them on a separate “Củng cố” line with an explicit “Không tính vào độ chính xác lần đầu hay lịch ôn”, and the session history entry still reports `{total: 10, correct: 9, wrong: 1, accuracy: 90, mode: 'sprint'}` for the same run.
- **Session size and corrective work are untouched.** The sprint still queues the configured 10/20/30/50 distinct words from the whole eligible pool in the same priority order, and a miss still queues exactly one corrective retry in every mode. The new cap is a *ceiling on extra turns*: `sprintTurnBudget(size) = size * 3` (first pass + consolidation + one correction), and the queue model is simulated in tests to prove no path can exceed three turns for one word or the budget for the session.
- **The hand-off gained two guards.** `shouldHandOffImmediately` now also refuses a consolidation or a revealed self-assessment, so a delayed check always keeps its feedback panel and cannot be answered and skipped in one keystroke. `skipCard`, `repeatCurrent`, `queuePractice` and `needsFirstLook` all refuse consolidation turns, and a consolidation is never re-introduced as a new word.
- **The explanation of a turn is interface copy, so it is translated.** The consolidation and retry notes used `.sub-prompt`, which the English localizer deliberately protects because it also carries prompt content, so an English interface showed a Vietnamese sentence. They now render in a `.turn-note` class with identical styling and are translated; the protected prompt content is unchanged. Regression: `tests/browser-learning.cjs` drives a sprint with the English interface and asserts the note is English and outside the protected class.
- **Copy, not just behaviour.** The sprint banner says each word gets a first retrieval plus one delayed re-retrieval that is not counted as first-pass accuracy; the card label shows `Củng cố · …`, the summary and the feedback line explain that the schedule still follows the first answer; Vietnamese copy and its English translations were added together, so no string leaks untranslated.

### What this does *not* do

- No vocabulary row, exam transcription, storage key, backup schema or import/export validation changed; existing `localStorage` data keeps working and no new field is persisted (the level is derived from state that already exists).
- No timer returned, no click was removed, no session size was reduced, no word was silently dropped, and no accuracy, progress or mastery number is computed differently for first-pass turns.
- No learner study was run. The 30 %/50 % active-time target and the ≤ 5 percentage-point delayed-recall safety margin from the design review remain **unverified**; nothing here proves retention.

### Measured interaction throughput (synthetic, not a learning claim)

Method: `node tests/speed-benchmark.cjs` with `ROUNDS=3`, one build (`index.html`), think 600 ms / reaction 450 ms, ten words, `wrongAt` word 3. Every latency is measured inside the page with `performance.now()`; `tests/benchmark-contract.cjs` asserts the workload of each flow and exits non-zero on any deviation (turn counts, word order, consolidation order, hand-off counts, page errors).

| flow | turns | elapsed (median of 3) | per turn | hand-offs | manual continues |
|---|---|---|---|---|---|
| standard | 11 (10 graded + 1 retry) | 13,831 ms (14,163 / 13,831 / 13,809) | 1,257 ms | 0 | 11 |
| sprint | 21 (10 graded + 10 consolidation + 1 retry) | 20,905 ms (21,163 / 20,857 / 20,905) | 995 ms | 9 | 12 |

The matrix run (`--matrix`, one round per scenario, single build) gave standard/sprint 14,316/21,197 ms at 600/450, 21,904/34,859 ms at 1200/450, and 12,211/19,313 ms at 600/250.

Read honestly: the sprint is **20.8 % faster per turn** (the beta2 hand-off still removes a click on nine of its turns) but **51.1 % slower per session**, because it performs ten more graded retrievals for the same ten words. That is the intended trade — more retrieval work per word, not less. A beta2-vs-beta3 cross-version table is no longer meaningful: the workloads differ (11 vs 21 turns), so comparing their elapsed times would be exactly the mistake the design review warned about. Sprint timing is **not** a speed claim, and no result here supports or refutes the 30 %/50 % study-time target.

### Tests

- `tests/static-app.test.js` (62 tests) covers the ladder, the consolidation decision, insertion distance and once-per-word bound, the three-turns-per-word simulation, first-look and persistence isolation, the summary/feedback translations, the benchmark contract (per-flow workloads, consolidation order, hand-off counters, median and page-error rejection) and the absence of the retired dwell timer.
- `tests/test_sprint_exam_features.py` pins `v1.0.0-beta3`, the ladder and consolidation exports, the practice-class grading branch, and the absence of the seven-word cap.
- `tests/browser-learning.cjs` drives the real 21-turn sprint in Chromium 133.0.6943.0 (per-turn mode and word mapping, consolidation distance, immediate hand-off only on correct first passes), plus a sprint in the English interface that asserts a consolidation's explanatory note is translated, then navigation/skip regressions; `tests/browser-exams.cjs` re-runs the exam surface. Both PASS with no page errors.
- `python3 -m unittest discover -s tests -p 'test_*.py'` 70 OK; vocabulary 913 records, 0 duplicates, 106 transcriptions (4,169,772 text bytes).

### Release and deployment state

- `APP_VERSION` is `v1.0.0-beta3` and is shown in Settings → data information.
- `DEPLOY_HOLD` names `v1.0.0-beta3`. The gate is unchanged and fail-closed: it reads the live state of that exact tag, so it stays held for `missing`, `draft` and `not-prerelease` and opens only when `v1.0.0-beta3` is a published prerelease. No workflow was disabled, no trigger was changed and `force_deploy` was not used.
- At candidate time `scripts/deploy_gate.py --repo coderunknow/Chuyen-Anh` printed `deploy=false (release v1.0.0-beta3 is missing; deployment held)`; the same command is the only way to read the gate's current decision, and it prints `deploy=true (release v1.0.0-beta3 is published)` only after that prerelease exists.
- Tag, release assets and the build Pages actually serves must be confirmed on GitHub: this file records contents, not publication or deployment status.

## v1.0.0-beta2 — 2026-10-21

Release state — whether the tag, the prerelease and its three assets are published, and which build Pages serves — must be verified on GitHub; this file records contents, not publication status.

### “Học cấp tốc” — hand-off without the fixed dwell

- Removed the 1.6 s auto-advance timer. `SPRINT_AUTO_ADVANCE_MS`, the pending-timer variable, `scheduleAutoAdvance()`/`cancelAutoAdvance()`, their call sites and the “tự chuyển sau 1,6 giây” hint (plus its translation) are gone, not merely set to zero. A correct first-pass answer in sprint now advances within the same turn.
- The graded answer is carried onto the next card instead of holding the old one still: a `.handoff-strip` live region (`role="status"`, `aria-live="polite"`) shows the word, its meaning and `Đã trả lời đúng` / `Chưa đúng`, and it also appears after the first-look introduction so that path keeps its answer too.
- Skipping a card rotates the queue, which breaks the adjacency the strip describes, so a skip clears it. Previously the strip survived the rotation and labelled an unrelated word with an older verdict.
- Nothing about the learning work was shortened: a wrong answer still never advances and keeps its full correction, the single practice retry still waits for acknowledgement, and first-pass accuracy, scheduling and mastery are computed as before. Self-assessment after a reveal does not hand off.
- The rule is now a pure exported function, `shouldHandOffImmediately({ mode, correct, practice, revealed })`, and `lastAnswer` is cleared on every reset, on a skip, and before any detailed feedback panel so a strip cannot outlive its card. Skip ignores the second click of a double-click.

### Measured against beta1 on identical work

Method: `node tests/speed-benchmark.cjs --matrix` with `APP_BETA1` = `index.html` from `main` at the beta1 commit (`8661916`) and `APP_BETA2` = this tree; three rounds per scenario, median reported. Every latency is measured **inside the page** with `performance.now()` — a capture-phase listener stamps the answer when the app receives it and a `MutationObserver` stamps when the visible card actually changes. The earlier 1,322–1,328 ms figure came from a harness that stamped the answer before Playwright clicked and the card after the click promise resolved, so it under-reported beta1's dwell by roughly the click overhead; the corrected harness reports ~1,611 ms, which agrees with a separate in-page probe (1,622–1,636 ms).

All twelve runs graded ten words plus exactly one corrective retry, in the same order, with no page errors; the harness asserts these conditions and exits non-zero otherwise.

| scenario | beta1 standard | beta1 sprint | beta2 standard | beta2 sprint | sprint vs standard (beta2) | sprint vs beta1 sprint |
|---|---|---|---|---|---|---|
| think 600 ms / react 450 ms | 14,020 ms | 23,910 ms | 13,806 ms | 9,766 ms | −29.3 % | −59.2 % |
| think 1200 ms / react 450 ms | 21,662 ms | 31,920 ms | 21,646 ms | 17,466 ms | −19.3 % | −45.3 % |
| think 600 ms / react 250 ms | 11,780 ms | 23,646 ms | 11,790 ms | 9,486 ms | −19.5 % | −59.9 % |

Mean hand-off latency: 9 × 1,611–1,612 ms in beta1 sprint versus 9 × 9–10 ms in beta2 sprint; the standard flow needs eleven manual continues and no hand-off. These are synthetic-browser timings of one fixed workload — not learner outcomes. No retention, learning-quality or equivalence claim is made.

### Tests

- `tests/static-app.test.js` (54 tests) covers `shouldHandOffImmediately` across every non-sprint mode, wrong answers, practice retries and revealed answers, asserts the retired dwell timer is gone, and exercises `tests/benchmark-contract.cjs` so an invalid benchmark run is rejected.
- `tests/test_sprint_exam_features.py` pins beta2, asserts the retired constant is absent and that no `setTimeout(… advanceCard` survives.
- `tests/browser-learning.cjs` drives the real sprint in Chromium: hand-off under 800 ms, strip content and live-region roles, no strip after a wrong answer, the strip dropped on a skip, and the queue/navigation state machine across another screen.
- `tests/speed-benchmark.cjs` runs one scenario or the full `--matrix`, never clicks on the hand-off path, and fails on any workload invariant breach; `tests/benchmark-contract.cjs` holds those invariants without depending on Playwright.


## v1.0.0-beta1 — 2026-10-20 (release candidate; not published by this change)

### “Học cấp tốc” — semantics corrected

- Removed the fixed seven-word cap (`SPRINT_SIZE = 7` and the sprint-only seven-word selection). On a 30-word eligible pool the sprint used to queue 7 words while a mixed session with the same settings queued 20; it now queues the learner’s configured session size (10/20/30/50) from the whole eligible pool, so choosing “Học cấp tốc” never silently teaches fewer words.
- Sprint keeps deterministic priority: due cards first (weak before learning), then weak-but-not-due, learning, new, review, mastered.
- A wrong answer in sprint now queues exactly one corrective retry. Previously the feedback said a retry had been queued while the sprint path skipped it.
- Throughput now comes from the interaction budget: a correct first-pass answer advances automatically after 1.6 s (Enter advances immediately), while an incorrect answer never auto-advances and keeps the answer, metadata and one bounded correction on screen. Practice turns stay excluded from first-pass accuracy, scheduling and mastery.
- The banner and session header report the true eligible count, queued count and remaining turns; the retired “7 từ · ~5 phút” copy and its stale translations were removed. Settings now state that the session-size target also covers the sprint.

### Tests

- `tests/static-app.test.js` imports the real module and covers sprint volume (30-word pool → 20, explicit 7 → 7, pool smaller than target, zero/empty/unknown ids, mixed-state priority, determinism), verified-only exam grading and the exported exam result JSON (counters, `ungraded`, null accuracy, provenance, ASCII-safe filename, `APP_VERSION`).
- `tests/browser-learning.cjs` drives the real sprint in Chromium: 10 seeded eligible words are all graded in priority order, the third answer is wrong, exactly one spelling correction follows, correct answers auto-advance and a wrong answer does not, first-pass accuracy is 90% with the retry reported separately, and storage survives a reload.
- `tests/test_sprint_exam_features.py` no longer asserts the retired cap or the sprint practice exemption; it now pins the beta1 version constant and the absence of the removed cap.

### Release and deployment tooling

- `APP_VERSION` is `v1.0.0-beta1` and is displayed in Settings → data information.
- `scripts/release_artifacts.py` accepts the requested candidate: pushed tags must match `vMAJOR.MINOR.PATCH-(dev|beta|rc)N`; `v1.0.0-beta1` is supported and final/arbitrary refs are still refused before any release is touched. `release-artifacts.yml` triggers on `v1.0.0-*` instead of `v1.0.0-dev*`.
- `DEPLOY_HOLD` now names `v1.0.0-beta1`. The gate is fail-closed and tag-specific, so it stays closed until that exact prerelease is published even though `v1.0.0-dev5` is already published; no semver-precedence assumption was added.
- Fixed `.github/workflows/exam-validation.yml`, whose `push` trigger named a stale feature branch instead of `main`, so exam-archive validation now runs on main pushes as documented.

### Data scope and limits

- No vocabulary row, exam transcription, audit ledger or historical release record was modified. The dev5 evidence ledger still records 145 dictionary-evidence entries and 768 pending entries; this change makes no new dictionary claim and does not assert full verification.
- Local artifact generation, tag creation, release publication and Pages deployment were not performed from this change; the candidate is prepared and verified locally only.

## v1.0.0-dev5 — 2026-10-20

### Vocabulary and audit

- Corrected 16 evidence-backed source rows, then rebuilt `data/vocabulary.json` and the embedded standalone-app vocabulary payload.
- Read all 913 source rows in ascending ID order before dictionary research. This is source-level coverage, **not** a claim that all 913 entries were dictionary-verified.
- Recorded 145 dictionary-evidence entries: 127 carried forward from the dev4 ledger without revalidation in this pass, plus 18 exact-headword checks directly inspected in this pass. Five legacy excerpts were replaced with exact Cambridge text; ID 448 was changed to pending because its candidate URL did not resolve to a standalone phrase entry.
- Kept 768 entries pending exact-headword dictionary verification: 765 were not targeted for dictionary lookup in this pass; IDs 448, 456, and 579 received only non-exact phrase/component/grammar review.
- Added a versioned JSON Schema and source-led dev5 JSON/Markdown audit. Retired the dev4 generator because it could restore unsupported verification claims; aligned its historical report and tests to 132 verified / 781 pending.

### Release and deployment

- Advanced the app version and sprint-version assertion to `v1.0.0-dev5`.
- Set `DEPLOY_HOLD` to `v1.0.0-dev5`; GitHub Pages is gated until the release-ordering check confirms a published prerelease.
- Route `release.published` through a minimal dispatcher that invokes the gated deploy workflow on `main`, respecting the GitHub Pages environment's main-only branch policy.
- Updated the README checksum example and documented the dev5 evidence limits. Verify GitHub tag, release, and asset state independently; this changelog records contents, not publication status.
