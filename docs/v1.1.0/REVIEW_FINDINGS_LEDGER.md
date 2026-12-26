# Review findings ledger — successor to PR #120 (v1.1.0-beta1)

**Source:** PR #120 (`coderunknow/Chuyen-Anh#120`), head `72d9dc31fa7a7e1511b5e5b81df57c5402144059`.
**Re-fetched:** 2026-12-18 (all 76 review threads, every inline comment and reply, plus the
issue-comment stream and the five deep-review review bodies).
**Method:** every thread was exported with GraphQL (`reviewThreads` → `isResolved`, `path`,
`line`, `comments`), deduplicated by *defect* rather than by *comment* (the same defect was
raised by Codex, by CodeRabbit and by the deep reviews several times each), then each
deduplicated row was **verified against the working tree at this ledger's HEAD** rather than
against the text of the comment. A comment that says "Fixed in <sha>" is a claim, not a
finding: the claim is checked here and marked `VERIFIED` or `STILL OPEN`.

**Status vocabulary**

| status | meaning |
|---|---|
| `FIXED-VERIFIED` | the fix is present in the current tree and covered by a test that would fail without it |
| `FIXED-CLAIMED` | a reply claims a fix, and the tree agrees, but no test pins the specific regression |
| `OPEN` | the defect is present in the current tree; work required |
| `NOT A DEFECT` | re-read against the code, the behaviour described does not exist |
| `ACCEPTED LIMIT` | genuine, deliberately not changed, with the reason recorded |

---

## 1. Deduplicated ledger

Grouped by subsystem. `IDs` are the thread ids in PR #120 so any row can be traced back.

### 1.1 Pronunciation / speech — closed under DP-34

Owner decision **DP-34** for this branch is *retain pronunciation, **local voices only**,
default off*. That decision converts four previously-debated findings into mandatory work:
the code still falls back to a network-backed voice, so the finding and the owner decision
agree and the code must change.

| ID | Finding | Status |
|---|---|---|
| `4963074125` → `T67`, `T32`, `T43`, `T63` | **Remote voice selected without consent.** `pickVoice()` falls back to any matching voice when no on-device one exists; `speech.js` calls `speak()` with no `voice` assigned when the list is unknown, which lets the engine resolve `lang` to a network voice. Contradicts "nothing leaves the device". | `FIXED-VERIFIED` (DP-34: `pickVoice` returns null without an on-device match, `speechRequests` returns nothing, `ui/speech.js` refuses an unset `voice`, `unknown` waits for `voiceschanged`; `tests/pronunciation.test.mjs`) |
| `T34` | **Asynchronous utterance errors are swallowed.** `speak()` returns `true` on `not-allowed` / `synthesis-failed` because those arrive on the utterance's `error` event, after the `try` block. | `FIXED-VERIFIED` (async utterance errors reported (`ui/speech.js` error handler)) |
| `T25`, `T37`, `T68` | **ASCII-only Vietnamese prompts read as English.** `speaksEnglish()` only rejects diacritics; the shipped entry `divide → chia` is a plain-ASCII Vietnamese meaning, so a recall/spelling prompt of `chia` gets an English-voice button. | `FIXED-VERIFIED` (`promptLang` on both prompt builders; `promptLang` on both prompt builders; `promptLang`; an unknown language refuses instead of guessing) |
| `T27`, `T16` | **Speech is not cancelled at every card transition.** Only four view wrappers cancel; keyboard `Enter`/`Space` call the raw `advanceCard`/`startFirstLookQuiz`, sprint auto-advance calls `advanceCard()` internally, and `returnToSkipped` is unwrapped. | `FIXED-VERIFIED` (cancel at the card-transition boundary in `session-flow.js`; cancel at the card-transition boundary in `session-flow.js`) |
| `T26` | **Match-result speakers are bound twice** (`renderMatchFeedback` binds the panel, then `bindSpeak(container)` binds it again) → one click runs two cancel-and-speak sequences. | `FIXED-VERIFIED` (`bind()` is idempotent per button (WeakSet)) |
| `T22` | **Match feedback speaks an example it does not display.** The row shows word + meaning only, but passes `example`. | `FIXED-VERIFIED` (the match row speaks only what it displays) |
| `T38` | Active match-board tiles carry no speaker; only the post-resolution rows do. | **ACCEPTED LIMIT** — a speaker *inside* a `<button data-match-word>` would be a nested interactive control (invalid HTML, unreachable by keyboard as a separate target). Recorded in §3. |
| `T29` | Settings readiness text is stale until the next redraw once `voiceschanged` fires. | `FIXED-VERIFIED` (`speech.onVoiceListChange` re-renders the accent setting) |
| `T30`, `T44` | **The counted ready-state hint is Vietnamese-only.** `speechHint()` returns five Vietnamese strings and is interpolated without `translateUiText`, so an English Settings page shows Vietnamese. | `FIXED-VERIFIED` (`speechHint()` decision table wrapped in `translateUiText`; `speechHint()` decision table wrapped in `translateUiText`) |
| `T23` | PRIVACY.md claims a selected *voice name* is stored; only the accent is. | `FIXED-VERIFIED` (PRIVACY Vietnamese now says only the accent is stored) |

### 1.2 Learning signals (E3)

| ID | Finding | Status |
|---|---|---|
| `T0` (Codex) | Dismissal fingerprint omitted the turn count. | `FIXED-VERIFIED` (2920b28, `evidenceFingerprint`, asserted in `tests/study-signals.test.mjs`) |
| `T1`, `T7` | Five-row cap applied before dismissal filtering, so a dismissed row did not promote the next candidate. | `FIXED-VERIFIED` (cap lives inside `visibleSignals(signals, dismissals, limit)`) |
| `T9`, `T14`, `T28`, `T69` | Preference setters reported success when `persist()` returned `false`. | `FIXED-VERIFIED` (`applyPreference` in `src/app/core/state-and-storage.js`; `settings-view.js` rolls the control back) |
| `T11` | Copy says a word was *"never listed under weak words"*; `wrongCount` survives a move back to `learning`, so the stored state supports only *"not currently listed"*. | `FIXED-VERIFIED` (copy now says "not currently listed") |
| `T12` | The hostile-root loop in `tests/study-signals.test.mjs` ignores its `progress` variable and evaluates `signals({})` every iteration. | `FIXED-VERIFIED` (the loop passes its own payload; the helper no longer crashes on it) |
| `T41` | A dismissal that fails to persist is still kept in memory and reported as success; it disappears on reload. | `FIXED-VERIFIED` (`dismissSignal` assigns only after `saveSignalDismissals` returns true, with a toast on failure) |
| `T8` | `Hide` re-reads the *current* fingerprint instead of the one the learner saw, so a row can be dismissed on evidence that changed after it was rendered. | `FIXED-VERIFIED` (the row carries `fingerprint` and the click refuses a changed one) |
| `T24` | Dashboard focus fallback after `Hide` computes `Math.min(index, remaining-1)`, which lands one row above the promoted row when a sixth candidate takes the place. | `FIXED-VERIFIED` (focus fallback recomputed from `data.studySignals().length` after the dismissal) |

### 1.3 Settings focus and unflag focus (DP-33)

| ID | Finding | Status |
|---|---|---|
| `T13` | Focus lost after toggling a display option. | `FIXED-VERIFIED` (every Settings control redraws through `rerenderKeepingFocus`) |
| `T31` | Unflag focus target is taken from the pre-removal id list, so with three rows removing row 0 focuses `#unflag-row-1`, which after removal is the row *after* the successor. | `FIXED-VERIFIED` (focus target derived from the post-removal position) |

### 1.4 Storage / import integrity

| ID | Finding | Status |
|---|---|---|
| `T56`, `T66` | Import loss check missed phrase progress, prefs, streak, badges, study config. | `FIXED-VERIFIED` (`describeLocalProgress(state, incoming)` in `backup-preview.js`, four cases in `tests/backup-preview.test.mjs`) |
| `T74` | Import baseline captured *after* `confirm()`, so another tab's write during the dialog was silently overwritten. | `FIXED-VERIFIED` (`createWriteStaging().preload()` before the dialog, race pinned both ways in `tests/learner-import.test.mjs`) |
| `T6`, `T70` | **PRIVACY.md described two storage keys with one payload.** Both summaries said `chuyen-anh.prefs.v1` *and* `chuyen-anh.signals.v1` "only hold word ids and counters", which is true of neither: the preferences key holds component switches, session size, release channel, accent and the *Hear the word* opt-in and contains no word id at all; the signals key holds dismissal keys, the evidence fingerprint a dismissal is bound to, and timestamps. | `FIXED-VERIFIED` (both summaries — Vietnamese and English — now state each payload separately, including which one travels in the backup and which does not, in `PRIVACY.md`; `tests/static-app.test.js` refuses the merged claim in either language, and the claim was re-read against `loadPrefs`/`loadSignalDismissals` at this HEAD) |
| `T33`, `T42` | **`prefs.speechAccent` is not validated on import.** `channel` is checked (`learner-data.js:191`); a present-but-invalid accent is silently coerced to `en-GB` and the restore reports success. | `FIXED-VERIFIED` (`speechAccent` validated on import like `channel`; `speechAccent` validated on import like `channel`) |

### 1.5 Exam clock

| ID | Finding | Status |
|---|---|---|
| `T58` | Answers/pause accepted after the deadline. | `FIXED-VERIFIED` (`deadlinePassed()` gates state changes) |
| `T59` | Leaving the paper cancelled the only submit callback. | `FIXED-VERIFIED` (`visible` gates DOM writes only) |
| `T65` | Opening paper B cancelled paper A's ticker. | `FIXED-VERIFIED` (`createClockRegistry`, two cases in `tests/exam-clock.test.mjs`) |
| `T72` | **Section remaining time subtracts total elapsed from each section's *individual* allocation** instead of measuring against cumulative boundaries; the duration default also counts every parsed question while `examSectionBudgets()` and the total disagree about the scorable population. | `FIXED-VERIFIED` (cumulative section windows + scorable-population split) |

### 1.6 Search

| ID | Finding | Status |
|---|---|---|
| `T73` | Results are found by reordered terms and by fuzzy fallback, but `highlightMatch(text, q)` still marks only the raw contiguous query, so no matched term is highlighted. | `FIXED-VERIFIED` (`highlightMatch` marks each whitespace term, longest-first) |
| `T36` | `tests/search-view.test.mjs` asserts the payload it passed in rather than the decoded `data-speak-text` attribute, so double-escaping would pass. | `FIXED-VERIFIED` (the test decodes the attribute before resolving it) |

### 1.7 Release, staging and deploy (DP-36)

| ID | Finding | Status |
|---|---|---|
| `T71` | A published prerelease was authorised as the whole-site build. | `FIXED-VERIFIED` (`served_versions()` returns `(stable, version)` for a prerelease; `tests/test_app_release_gate.py`) |
| `T75` | Prerelease deployments were not bound to the release tag's bytes. | `FIXED-VERIFIED` (preview branch resolves `preview_root_version()` = declared `LATEST_STABLE_VERSION` **and** a published release) |
| `T64` | Preview staging could perform a stable cutover without `stable_deploy_authorized`. | `FIXED-VERIFIED` (same mechanism) |
| `T45` | `fetch_tree_ids()` did not request `recursive=1`, so nested `assets/pwa-icon.svg` was invisible. | `FIXED-VERIFIED` (`stage_pages_site.py:143`) |
| `T47` | Staging the stable tag's older worker could sweep the preview cache. | `FIXED-VERIFIED` (channel-segmented cache names; `tests/service-worker.test.cjs`) |
| `T55` | `write_stable()` demanded the current build's four-file set from a tag that contains only `index.html`. | `FIXED-VERIFIED` (per-tag file set; `tests/test_stage_pages_site.py`) |
| `T46` | **`validate_release_channels.gh_json()` still calls `json.loads()` on `gh api --paginate` output**, which concatenates one JSON array per page once the release list paginates. `app_release_gate.newest_published_stable()` already has the `raw_decode` loop for exactly this. | `FIXED-VERIFIED` (`json_stream()` `raw_decode` loop beside its caller) |
| `T50` | `pages-smoke.yml` derives the expected root identity from *current* release metadata rather than from what the deployment actually serves. | `FIXED-VERIFIED` (the reported scenario — a newer published stable moving the expectation — no longer exists: `preview_root_version()` reads the declared `LATEST_STABLE_VERSION`, not `newest_published_stable()`. What remained was the declaration being read from the PR's own checkout; the pull-request step now fetches `src/app/core/constants.js` at the deployed SHA, passes it into `served_versions(…, declared=…)`, and fails closed when a prerelease's declared stable is not published. `tests/test_pages_smoke.py`, `tests/test_app_release_gate.py`) |
| `T45b` (`T45` in the 2026-12-14 round) | — (superseded by the recursive-tree fix above) | folded |

### 1.8 CI workflow reliability (A1 / DEF-04)

| ID | Finding | Status |
|---|---|---|
| `T17`, `T19` | **The apt-lock probe runs `fuser` unprivileged**, so a root-held lock reads as free and the wait returns at once — the exact failure the wait exists to prevent. Both helpers, all three workflows. | `FIXED-VERIFIED` (`sudo fuser` in all three helpers, with a test; `sudo fuser` in all three helpers, with a test) |
| `T18`, `T39`, `T40` | **The install budget check ignores the wait time**: `assert_install_fits_inside_the_job` computes `attempts × per_attempt + pauses` and never adds the two `wait_for_apt` windows (up to 90 s each), so a step can exceed its `timeout-minutes` and be killed mid-retry. | `FIXED-VERIFIED` (wait budget declared as env and summed; step bounds raised; wait budget declared as env and summed; step bounds raised; wait budget declared as env and summed; step bounds raised) |
| `T15` | The re-measure job pushes with `github.token`, which does **not** start a push-triggered workflow, so a green rebind never produces a green check on the new head. | `FIXED-VERIFIED` (`workflow_dispatch` on ci.yml, dispatched after the re-measure push) |
| `T35` | `tests/browser-speech.cjs` registers server cleanup only after `page.goto`, so an early failure leaks a listening server. | `FIXED-VERIFIED` (server closer registered before `goto`, pinned by an order test) |

### 1.9 Not defects (re-read against the code)

None of the 59 unresolved threads fell into this class after re-reading; every one is either
still present, already fixed by a different commit than the one the thread names, or listed
as an accepted limit below.

---

## 2. What the audit did **not** find

The following were re-validated as part of this pass and are **green at this HEAD**:

- Python suite: `python3 -m unittest discover -s tests -p 'test_*.py'` → `OK (skipped=9)`, exit 0.
- Node static group (the 78-suite `ci.yml` list): **1216 tests, 1211 pass, 0 fail, 5 skipped.**
- `python3 scripts/evidence_manifest.py --check` and the evidence-manifest negative controls.
- `python3 scripts/validate_release_channels.py --check`.
- PR #120 hosted CI at `72d9dc3`: `validate`, `probe`, `checks`, `accessibility`,
  15/15 browser shards, `remeasure` — all green.

---

## 3. Accepted limits (deliberate, with reasons)

1. **No speaker on an active match-board tile (`T38`).** The tile *is* the button; nesting a
   second button inside it is invalid HTML and would give a keyboard user one target that does
   two unrelated things. The feature claim in the PR description is therefore narrowed to
   *match result rows*, which is where the control exists. Adding a sibling control per tile is
   a redesign of the board and is not part of this release.
2. **`unknown` voice list no longer speaks.** Under DP-34's *local voices only* rule an
   unpopulated list cannot be shown to contain an on-device voice, so speaking anyway would be
   exactly the network fallback the decision removes. The state stays in the decision table as
   `unknown` (the list has not arrived), and the button waits for `voiceschanged`.
3. **E4 stays post-release.** No scheduler change ships: the repository holds no real
   learner-usage data (DP-24), so there is no evidence a replacement is better.

---

## 4. PR #121 review threads (2026-12-18)

**Source:** PR #121 (`coderunknow/Chuyen-Anh#121`), branch `arena/27fc588f-chuyen-anh`.
**Re-fetched:** 2026-12-18 via GraphQL `reviewThreads(first: 50, after: …)` with pagination —
**5 threads, all `isResolved: false`**, plus 4 bot issue comments (Codex limit, Qodo billing,
CodeRabbit auto-summary) and 0 review objects. Bodies saved under `/tmp/audit/pr121_inline.json`,
`/tmp/audit/threads121.json`.
**Method:** same as §1 — each thread was verified against the working tree at this ledger's HEAD
before anything was changed, fixed at the root, given a regression test with a negative control, and
mutated back out to prove the test can fail. **A thread is resolved only after the fix is pushed and
the pushed HEAD's CI is green.**

| thread id | file:line | Finding | Status |
|---|---|---|---|
| `PRRT_kwDOUZBbI87GJ8LE` (comment `4978679502`) | `src/app/domain/pronunciation.js:128` | **An absent `localService` was read as "on-device".** `voiceIsOnDevice()` returned `voice.localService !== false`, so a voice that never attested where synthesis happens was counted as local, offered by `pickVoice()`, and reported `ready` in Settings — a locality claim with no evidence behind it, against DP-34. | `FIXED-VERIFIED` — `voice.localService === true` is the only attestation; `tests/pronunciation.test.mjs` (16) pins `true`/`false`/missing/non-boolean, the `pickVoice` refusal for an unattested voice, and the mixed-list readiness counts. Control C4 (restore `!== false`) turns the suite red. |
| `PRRT_kwDOUZBbI87GJ8LL` (comment `4978679516`) | `src/app/exam/exam-view.js:337` | **`mode: 'off'` removed the only pause control.** The bar hid the readout *and* `#exam-clock-pause`, but a hidden clock still expires and still auto-submits, so the learner had a deadline they could neither see nor stop, and no way to resume a paused one. | `FIXED-VERIFIED` — the button is plain markup in the bar in every mode; `tests/exam-clock.test.mjs` (22) starts a hidden one-minute attempt, pauses past the deadline (no expiry), resumes (expiry submits), and asserts the control is in the markup (the fake container's `querySelector` invents nodes, so a click alone proves nothing). Control C1 (restore the conditional) turns the suite red. |
| `PRRT_kwDOUZBbI87GJ8LS` (comment `4978679522`) | `src/app/app/file-actions.js:158` | **`clearActiveSession()` ran before `commitLearnerImport()`.** A commit that then refused — quota, cross-tab conflict, failed rollback — left the old stores on the device and the learner's active session already destroyed in memory, for an import that never happened. | `FIXED-VERIFIED` — values are computed into locals, committed, and applied to `state` only after `importSucceeded()`; `tests/file-actions.test.mjs` (31) asserts `clearedSessions === 0` and unchanged storage for a refused write and for a conflict raised from inside the confirmation dialog, with the pre-existing success case as the positive control. Control C2 (clear before the commit) turns the suite red. |
| `PRRT_kwDOUZBbI87GJ8LY` (comment `4978679529`) | `src/app/core/state-and-storage.js:126` | **The highlighter and the filter used different text.** `searchVocabulary()` matches `normalize()`d text (NFD, combining marks dropped, `đ` → `d`, lowercased) while `highlightMatch()` compiled the raw query and ran it over the raw row, so a query typed without diacritics ranked a row and marked nothing. | `FIXED-VERIFIED` — one normalisation is shared; a non-ASCII row gets a per-character offset table that maps a match back to a slice of the original, with a character that normalises to nothing folded into the previous character's `end` so no displayed code point is dropped; ASCII rows keep the identity mapping. `tests/search-view.test.mjs` (20) covers `nghich` → `nghịch`, `dang` → `đáng`, combining vs precomposed, a negative control for a query the filter rejects, and byte-for-byte restoration with escaping intact. Control C3 (raw query, raw source) turns the suite red. |
| `PRRT_kwDOUZBbI87GJ8Ld` (comment `4978679542`) | `scripts/readiness_counts.py:315` | **The Python pass count contained the skips.** `unit['pass'] = collected - fail` already includes skipped tests, and `count_cell()` subtracts `skipped` again, so `unmeasured` went negative and a green run with any skip rendered `[ ] FAIL`; `python_status()` also returned `declared` as the numerator on green, which is the same double count. | `FIXED-VERIFIED` — `unit['pass']` excludes skips, a green run requires `passed + skipped >= declared`, and the numerator is the measured pass count. `tests/test_readiness_counts_generation.py` (16) asserts `pass + skipped + fail + unmeasured = declared` on a row that skips and renders `[x] PASS (500 pass, 3 skipped, 0 fail of 503 declared)`, with the old skip-inclusive numerator fed back in as the negative control (`[ ] FAIL`). The shipped checklist now reads `[x] PASS (496 pass, 9 skipped, 0 fail of 505 declared)`. |

**Verification at this ledger's HEAD** (`readiness_counts.py --check` → `ok: readiness counts match
the measured suites`):

- Node readiness universe (81 files, `NODE_PATH` set): **1343 declared, 1338 pass, 5 skipped, 0 fail**.
- Python `unittest discover`: **500 OK (skipped=9)**.
- Mutation matrix `scripts/mutation_critical_paths.mjs`: **41/41 killed** on the current head (34/34 when this section was first measured; M51–M57 added by PR #121 P2-08).
- `evidence_manifest.py --check`: 0 failures, 0 unbound (13 entries); `evidence-prose-consistency` 10/10.
- SEC-01 unchanged: **339 roots, 280 proved, 41 in `EXCEPTIONS`**; only register site 39's list moved
  (232 → 231), re-recorded with `scripts/sec01_interpolations.mjs --write`.
- Negative controls C1–C4 above, each: mutate → named suite red → restore → suite green.

**Not claimed:** no browser suite ran in this session (no local Playwright), so the browser matrix
result still comes from CI. Phase A exit remains unclaimed; this section closes review threads only.


## 5. PR #121 (41 threads, re-fetched 2026-12-22) — HISTORICAL SNAPSHOT, superseded by section 6

`gh api .../pulls/121/comments?per_page=100` returned **41** conversations (§4 above covers PR #120's
5 and is historical). All 41 were read in full; `state: RESOLVED` was **not** treated as evidence and
every thread was re-checked against current source and its regression test.

**Dispositions.** 35 threads were already `FIXED-VERIFIED` from earlier work on this branch (the
PR #120 T1–T4 fixes plus the B2, GM-04, D1, C5, DEF-04 and matrix work); **1 was a false positive**
(T6, below); **4 were substantiated P2 and were not fixed**, and they are the reason this section
exists. Nothing in the 41 was P1.

| # | Site | What was wrong | Disposition |
|---|---|---|---|
| T6 | `scripts/sec01_invariants.mjs` | "Cross-function shadowing proves a raw helper as its own argument" | **NOT A DEFECT.** The helper's formal is a fresh binding in `contextFor()`'s declaration order, so at the call site the argument is classified with the argument's position and is unproven when it should be. Reproduced, then re-run with `at` pointing at the helper's own formal — which no shipped call site does. |
| T7 | `scripts/sec01_invariants.mjs` `proveHelper` | A return that *builds* markup from a raw parameter (`return '<div>' + raw + '</div>'`) was `trusted`; only a bare `return raw` was refused | **FIXED-VERIFIED** — `buildsText()` now gates the return check on a concatenation that actually contains a string literal, so a return is checked only when it is a bare identifier or a literal-bearing concatenation. Arithmetic, table lookups, call results and `||`-default returns are left to their own verdict rather than being refused with a proof the classifier does not have (that over-broad version refused 10 further slots and broke `sec01-invariants`). |
| T8 | same, `escaperIsCanonical` | A wrapper was an "escaper" if its body *mentioned* `escapeHtml(` — `const wrapped = format.escapeHtml(value); return 'pre ' + value;` proved | **FIXED-VERIFIED** — `forwardsEscaped()` requires **every** `return` of the function to *be* the escaped result, and only functions with a `return` qualify. |
| T10 | same, `pushParams` | `const { state, count } = dependencies; render({ count })` gave `render`'s bare `state`/`count` parameters an owned shape | **FIXED-VERIFIED** — an object-destructured dependency now passes a `<param-object>` sentinel: its bindings are unowned, and a bare formal parameter never owns a shape for its fields. `rootOwned` still refuses `<param>`, so `navButton(…, count)` keeps its proof. |
| T18 | `scripts/sec01_interpolations.mjs` | `||=`/`&&=`/`??=` assigning an interpolating call were not sinks | **FIXED-VERIFIED** — `SINK_ASSIGN` matches `=`, `+=`, `-=`, `*=`, `/=`, `%=`, `&&=`, `\|\|=`, `??=`, `**=` and `??` with the call on the right (`==`/`===` are not assignments), and `SINK_LINE` reports those assignments alongside `+=`/`=` writes. The inventory test now pins **nine** forms and asserts `==`/`===` are not sinks. |

**Regression tests added (each with a positive control, each proven by mutation):**

- `sec01-invariants` T7: *"a helper that builds text from raw input is not trusted"* — `${'<div>' + raw + '</div>'}` is `unproven`; `total + sessions * RULE` is still `trusted`.
- `sec01-invariants` T8: *"a wrapper that discards the escaped result is not the escaper"* — the T8 body is `unproven`; a forwarding wrapper is still `trusted`.
- `sec01-invariants` T10: *"a bare parameter owns no shape for its fields"* — `${state.count}` from an object-destructured dependency is `unproven`; the existing nav-button control keeps `trusted`.
- `sec01-static-interpolations`: sink inventory now expects **nine** forms and asserts `==`/`===` are not sinks.

Mutation evidence (fix removed → named suite red → restore → green): T7 `37 pass / 2 fail`,
T8 `38 / 1`, T10 `38 / 1`, T18 `38 / 1`, restored `39 / 0`.

**Frozen slots (44 `EXCEPTIONS` ≤ the `<= 45` bound).** Two, both arrow-callback plain parameters
whose fields must not be typed from a bare parameter's name — the rule T10's finding demanded:
`question.number` and `item.number` in `src/app/exam/exam-view.js` (`questions.map((item, i) => …)`).
No other slot was frozen to land this; a blanket freeze of every view parameter was designed,
measured against the bound, and rejected as unshippable.

**Verification at this HEAD** (2026-12-22):

- Four SEC-01 suites: **74/74** (`invariants` 33, `static-interpolations` 6, `html-escaping` 15,
  `stem-leakage` 20).
- `node scripts/sec01_invariants.mjs`: exit 0, **339 slots, 265 proved (34 number / 143 literal /
  36 escaped / 50 trusted / 2 fixed), 74 unproven, 0 unproven without a written reason**,
  `EXCEPTIONS` 44 / `EXCEPTION_SITES` 59 / `REVIEWED` 22.
- `node scripts/sec01_interpolations.mjs --check`: exit 0, register unchanged (no shipped code moved).
- Full node list: **1452 pass, 5 skipped, 0 fail of 1457 declared**; Python `unittest discover`
  **585 OK**; archive tests **5/5 OK**; mutation **34/34 at the time of this run, 41/41 on the current head**; `shard_browser_suite --check` OK (3253);
  `evidence_manifest --check` 0 failures / 0 unbound; readiness `--check` `ok`.

## 6. PR #121 current review state (fetched 2026-12-24, head `1ee237e`)

Re-fetched with GraphQL, all pages (`reviewThreads`, `hasNextPage` = false): **74 threads, 41 resolved, 33 unresolved**. This section records the disposition of every unresolved thread and the evidence for it. Threads are resolved on GitHub only after the fixes below are pushed and the hosted gates pass.

Disposition key: **Fixed** = code or docs changed in this branch, with a test; **Addressed** = the defect was fixed earlier, the thread text is out of date, and a test pins the fix; **Justified** = not implemented in this change, with the reason stated.

| # | Thread (suffix) | Area | Disposition | Evidence |
|---|---|---|---|---|
| 0 | `I87IhLo5` mock records lack a content hash (P1) | exam mock | Addressed (T-01) | The mock identity is derived from its sources (`mockContentSha256`); `tests/exam-mock-persistence.test.mjs` "T-01 submit -> create result -> export -> validate import succeeds" and "a record without contentSha256 is still refused" |
| 1 | `I87IhLo_` listening transcript dropped in mocks (P1) | exam mock | Addressed (T-02) | `resolveMockItemsFrom` returns a per-question transcript; "T-02 a listening item from a mixed mock keeps its own paper transcript" |
| 2 | `I87IhLpE` corrections use the mock id (P2) | exam mock | Addressed (T-03) | Corrections apply by the item's source paper; "T-03 a correction is matched to the paper the item came from" and "T-03 scoring a mock applies the source correction" |
| 3 | `I87IhLpG` stale "no clock" copy (P3) | exam copy | Fixed (T-07) | Copy already carries DP-37 wording in both languages; `tests/t07-clock-copy.test.mjs` pins it and rejects the stale wording (mutation: 1 failure) |
| 4 | `I87IhXU_` answer phrase before reveal (P1) | listening | Addressed (T-04) | `tests/listening-view*.test.mjs` (10/10 at `1a75e3d`) |
| 5 | `I87Ihnkg` default duration from the corrected set (P2) | exam clock | Fixed (T-06) | The elapsed (count-up) default read `questions.length`; it now reads `scorableIds.size`. `tests/t06-scorable-population.test.mjs` (mutation: 1 failure) |
| 6 | `I87IhtSn` carried XP lost on normalisation (P2) | XP | Addressed (T-05) | Commit `784cfa8`; `tests/recall-xp.test.mjs`, `tests/learner-stores.test.mjs`; browser round trip `tests/browser-t05-xp-roundtrip.cjs` (mutation of the award field and of the marker restore each fail) |
| 7 | `I87Ih4xF` settings search under the sticky topbar (P2) | UI | Addressed (T-08) | Commit `5c64519`; `tests/t08-ui-fixes.test.mjs` |
| 8 | `I87Ih4xK` enabled speaker with pronunciation off (P2) | UI | Addressed (T-08) | Commit `5c64519`; `tests/t08-ui-fixes.test.mjs`; DP-34 KEEP (owner, 2026-12-24) |
| 9 | `I87Ih4xQ` grid child count with the speaker cell (P2) | UI | Addressed (T-08) | Commit `5c64519`; `tests/t08-ui-fixes.test.mjs`, `tests/search-view.test.mjs` |
| 10 | `I87Ih4xW` `aria-controls` target absent (P3) | a11y | Addressed (T-08) | Commit `5c64519`; `tests/listening-view*.test.mjs` |
| 11 | `I87Ih4xa` insights ordinal week labels (P3) | insights | Addressed (T-08) | `weekRangeLabel` date ranges; `tests/insights-view.test.mjs` |
| 12 | `I87IiAv-` `innerHTML` split across lines (P2) | SEC-01 | Fixed | Commit `1af128d`: whole-source matching; `tests/sec01-adversarial-sinks.test.mjs` (bypass 1) |
| 13 | `I87IiAwB` logical-assignment RHS anchor (P2) | SEC-01 | Fixed | Anchored at the operator's own `=`; `tests/sec01-adversarial-sinks.test.mjs` "bypass 2c" uses the thread's exact example |
| 14 | `I87IiC7T` benchmark population hard-coded as 913 (P3) | benchmark | Fixed | `scripts/bench_search_recall.mjs` derives the limit from `index.length`. The artifact is regenerated by `remeasure-evidence.yml` on hosted runners, not locally |
| 15 | `I87IiD5S` template-literal computed names (P2) | SEC-01 | Fixed | Commit `1af128d` (bypass 3) |
| 16 | `I87IiE8Y` child-process heap attributed to the archive (P3) | perf | Fixed (harness) | `scripts/perf_ab_exam_open.mjs` reports `processHeapMb` (total) and an `archiveAttributableMb` estimate with its caveat; the note no longer claims the archive is the whole figure. Artifact regenerated by the hosted workflow |
| 17 | `I87IiFq1` reflective writes to the setter (P2) | SEC-01 | Fixed | Commit `1af128d` (bypass 4): `inventory()` refuses an unclassified reflective write; `tests/sec01-adversarial-sinks.test.mjs` |
| 18 | `I87IiKsh` XP across the shared stable/preview store (P2) | DP-36 | Addressed | XP awards live in their own marker key, which the stable build never writes. `tests/browser-t05-xp-roundtrip.cjs` scenario 3 runs preview -> stable write -> preview. **Limit:** the shipped `v1.0.0` bundle could not be fetched in this sandbox (release-asset host not allowed), so the stable write is reproduced from its documented behaviour (progress store rewritten without `xpAwards`, marker untouched). The real stable bundle is not yet exercised |
| 19 | `I87IiuXB` headword split once per term (P3) | search | Fixed | `matchScore` splits once; `tests/perf-p3-equivalence.test.mjs` |
| 20 | `I87IiuXD` per-draw listeners on results (P3) | search | Fixed | One delegated listener on `#results`; the test fake now models bubbling; `tests/search-view.test.mjs` 22/22 |
| 21 | `I87IiuXH` parsed pools retained on first mock entry (P3) | exam mock | Justified (deferred) | The pools feed the entry render (availability and composition). Building them lazily changes the entry UI and needs its own design and a measured baseline. No correctness defect |
| 22 | `I87IiuXO` trace artifact metadata in the prose (P3) | docs | Fixed | `docs/v1.1.0/PERFORMANCE_AUDIT.md` now states the artifact's own metadata (14,207,976 bytes, `c9fbd1b9…`, 4-vCPU hosted runner, Chromium 140) and says the artifact is stale until re-measured |
| 23 | `I87Ii40H` study signals walk the whole progress map (P3) | study | Fixed | Walks the pool when given; the ranking ends on the id, so output does not depend on walk order; `tests/perf-p3-equivalence.test.mjs` |
| 24 | `I87Ii40K` ranked signals not memoised (P3) | dashboard | Justified (deferred) | A memo needs an invalidation key on progress generation. P3 cost, no correctness defect; to be measured before adding a cache |
| 25 | `I87Ii40N` insights series change redraws the whole panel (P3) | insights | Justified (deferred) | A chart-only update needs a partial DOM update that the view test fake does not model. The full redraw is correct; only redundant work |
| 26 | `I87Ii40S` XP aggregate recomputed (P3) | XP | Justified (deferred) | Needs a progress-generation cache key. P3, not measured; no correctness defect |
| 27 | `I87Ii40Z` linear vocabulary lookup on detail (P3) | word detail | Fixed | `entryById`: one id -> first-entry map per vocabulary array, first match wins; `tests/perf-p3-equivalence.test.mjs` |
| 28 | `I87IjB7P` dashboard aggregates activity twice (P3) | dashboard | Justified (deferred) | Merging the two aggregations changes the dashboard's data flow; P3, to be measured first |
| 29 | `I87IjB7S` backup counters in separate passes (P3) | backup | Fixed | One pass for touched, mastered and due; `tests/perf-p3-equivalence.test.mjs` |
| 30 | `I87IjMRN` this ledger not reconciled (P2) | docs | Fixed | This section; section 5 is marked as the historical snapshot |
| 31 | `I87IjMRb` preference validation repeated (P3) | storage | Fixed | One descriptor per preference drives sanitising and strict import (`src/app/storage/learner-data.js`); `tests/prefs-schema.test.mjs` (mutation of one key: 2 failures) |
| 32 | `I87IjMRh` deploy Node list vs CI (P3) | CI | Fixed | `tests/test_deploy_node_inventory.py`: every suite deploy runs is also run by CI |

Totals for this section: 33 unresolved threads = 28 fixed or addressed with tests (0–17, 18, 19, 20, 22, 23, 27, 29, 30, 31, 32) and 5 justified deferrals (21, 24, 25, 26, 28). The deferrals are P3 performance items with no correctness defect. They stay open until they are implemented or the owner accepts the deferral.

## Browser re-measurement of deferred P3 items (2026-12-25)

Method: headless Chromium (`@sparticuz/chromium` 131, `puppeteer-core` 23), seeded with 3,485 progress records over the real 8,852-word deck, 30 iterations per run, measured before leaving the dashboard. Three alternating on/off runs were taken for the signals panel; the sandbox varies by about 1.3x between runs.

| Item | Measurement | Disposition |
|---|---|---|
| 24 study signals memoisation | Dashboard median, signals on: 28.7, 36.0, 29.6 ms (plus earlier 35.6, 28.0, 27.7, 29.3). Signals off: 34.4, 27.6, 25.6 ms (plus earlier 21.9). Difference about 2 ms, inside run-to-run spread. Node walk estimate 1.9 ms. | Deferred. No demonstrated value above noise. Stays open until owner accepts. |
| 25 Insights partial redraw | Series switch median 1.6–3.1 ms; p95 2.6–18.2 ms. Whole container replaced per change. | Deferred. Total cost is already at noise level; partial redraw would not be measurable. Stays open until owner accepts. |
| 26 XP aggregation | Node: 0.20 / 0.27 ms per call (`docs/perf/P3_AGGREGATES_2026-12-25.json`). | Deferred. Below 0.3 ms; no value demonstrated. |
| 28 dashboard activity and daily goal | Node: activity 3.19 / 3.77 ms; daily-goal walk 2.01 / 2.34 ms. Browser redraw not dominated by these walks. | Deferred. Caching would add invalidation risk without measured gain. |
| 21 mock-pool allocation | Not re-measured in browser this round. Earlier estimate: `poolStats` about 2–3 ms of an 82.5 ms interface-switch dispatch. | Deferred. Not reproduced as a bottleneck. |

Notes: the per-redraw signals walk and `dueForecast` (uncached, one extra progress walk per dashboard render) are not in the Node ledger; their combined cost is within the same noise band. Browser-bound records (startup trace, interaction latency, 30-minute soak, a11y gate) remain unreproduced; release readiness stays NOT READY.

Owner decision (2026-12-25): the five deferrals (21, 24, 25, 26, 28) are accepted; their threads are resolved.

Readiness counter follow-up (2026-12-25): `scripts/readiness_counts.py --check` failed with "generated test counts are stale" only in the default environment. With the archive requirements (`scripts/exams/requirements.txt`, `tests/requirements.txt`) installed in a venv and `NODE_PATH` set to a `yaml` package, `--check` passes ("ok: readiness counts match the measured suites"). No counter defect was found. `pass` is computed as total minus fail minus skipped, so pass ≤ total holds by construction; a regression test would be tautological and was not added. No `--write` was needed.

Hosted verification on `8564400` (2026-12-25): Static checks run `51785819265` success (all 17 browser, accessibility and mutation jobs green, including Firefox shard 4 and WebKit shard 4, which covers the earlier 404 and apt-lock items on this SHA). `remeasure-evidence.yml` run `51785953230` success (F13 does not reproduce on this head; the run pushed no commits). Pages smoke `51785819274` and Validate exam archive `51785819263` success. Still open: the re-measure push `51578117595` on `d09bab7` (not reproduced), and the browser-bound records (startup trace, interaction latency, 30-minute soak), which need a dedicated run.

## P3 implementation: outcomes after the owner chose "implement" (2026-12-25)

Method: a paired A/B in one headless Chromium with two pages (base = `HEAD` build, final = this branch's build), alternating the timed action between the pages so both share machine drift; 30 iterations (dashboard) or 40 (Insights) after 5 warm-up rounds. A null control (base against base) was run each time. Differences are B − A, medians in ms. Fixture: 3,485 progress records over the real deck, signals panel on. Harness and probes are in `/tmp/bt3` (not committed).

| Row | Item | Disposition | Evidence |
|---|---|---|---|
| 24 | Study signals memoisation | Implemented (`createSignalsCache`, `nextSignalChange`) | Walk reuses its result only while progress, generation, pool, deck index, language and dismissals are unchanged and the clock is inside the window the walk reports (the first instant a time rule could change the output). Tests: `tests/signals-validity.test.mjs` (a fresh walk equals the cached one at every sampled instant before the window closes, and the output changes at its end), `tests/signals-cache.test.mjs` (hit/miss per input). Mutants (no window / no generation / no dismissals check): 3 of 3 killed. |
| 28 | Dashboard activity and daily goal | Implemented (shared day index, `buildDayIndex`, `src/app/app/redraw-caches.js`) | One clock-free index of records by local day serves both the heatmap and the goal, rebuilt only when the progress object or its generation changes. Tests: `tests/day-index.test.mjs` (indexed equals walked for four seeds and four windows; the index holds exactly the finite-date records). Mutants: removing the finite-date check is killed; removing the window filter is equivalent (it has no effect on the grid, which reads only its own keys) and is kept for parity. |
| 24 + 28 | Dashboard redraw, combined effect | Kept | Final vs base, signals on: median −3.9, −3.5, −3.0 ms (faster in 24, 22, 22 of 30 pairs). Earlier build of the same change: −3.2, −4.0, −4.6, −3.4 ms. Null control: 0.0 and 0.2 ms. p95 overlaps (no tail claim). The two changes were measured together, not separately. Retained heap on the dashboard: about +0.07 MB (19.72 → 19.80 MB). |
| 25 | Insights partial redraw | Implemented; kept mainly for accessibility | Defect found, reproduced in the browser: changing the series dropped keyboard focus from `#insights-series` to `BODY` on the base build (confirmed by a focus probe). Only the chart body is now rebuilt, so the select keeps focus. Same `stats-open` telemetry event as before. Test: `tests/insights-view.test.mjs`, "the series select keeps its identity on change" (fails on the base source; passes now). Performance: switch median 1.7 / 1.8 ms → 0.3 / 0.3 ms; p95 6.3 / 4.2 → 1.1 / 1.1 ms; faster in 40 of 40 pairs in both runs; null control 0.0 ms. The median gain (about 1.5 ms) is below the 3 ms threshold, so the keep decision rests on the focus fix. |
| 21 | Mock-pool allocation | Not changed (trade-off recorded) | Measured on the real archive, 3 runs: first entry into the mock screen 2.3–2.6 s and 16.55 MB retained heap. `composeMock` builds its candidate list from every question of every pool on each composition (`src/app/exam/mock-composition.js`, `buildCandidates`), so the pools cannot load lazily. Dropping them after use would trade the one-time cost for a re-parse on every composition. Owner decision needed if the first-entry cost is to be reduced by another route. |
| 26 | XP aggregation | Not implemented | Node measurement 0.20 ms median, 0.27 ms p95 per call (`docs/perf/P3_AGGREGATES_2026-12-25.json`). The cost is below the browser's detection limit (the null control spreads ±5 ms per pair), so no A/B could show a gain and the code would add risk for none. Owner may still request it. |

Verification for this change set: Node suite on the tree before the final comment-only edits: 1637 declared, 0 failures in the measured run (readiness `--write` in the CI-parity environment: "1632 pass, 5 skipped, 0 fail of 1637 declared"); Python discover: 594 declared, 0 failures; `build_app.py --check` passes; `check_app_modules.mjs`: 72 modules; `validate_module_graph.py`: ok. `scripts/evidence_manifest.py --check` FAILS on 16 artifacts built against the previous `index.html` (`docs/perf/*`, `docs/phase-a/evidence/a11y-wcag22-chromium.json`, `docs/phase-a/evidence/mutation-critical-paths-after.json`). They are regenerated by `remeasure-evidence.yml` on the branch, not by re-binding them by hand. Hosted `Static checks` runs `--check` and will fail until that workflow commits the regenerated artifacts.

Register changes made for the new sink (documented, not hidden): `docs/phase-a/sec01-innerhtml-register.json` gains site 48 (the Insights series body, runtime-verified by `tests/insights-view.test.mjs`); `tests/sec01-adversarial-sinks.test.mjs` count 41 → 42; `src/app/modules.json` lists `app/redraw-caches.js`; `.github/workflows/ci.yml` runs the three new Node suites.

Remaining risks: the browser probes and A/B harness are not in the repository; the mock-pool first-entry cost is unchanged; XP aggregation is not implemented; the performance-protocol records (startup trace, interaction latency, 30-minute soak) are still unreproduced.

## 7. Stacked-child revalidation (2026-12-26, head `0410140`)

The stacked child PR (this branch → `arena/27fc588f-chuyen-anh`) re-fetched live state and re-ran the suites on the exact #121 head `0410140244b327b0262907375b3dec260eaa1a5f` (`git ls-remote` and `gh pr view 121` agree; PR still OPEN, base `main`, MERGEABLE, no approving review recorded).

**Live thread reconciliation.** GraphQL `reviewThreads`: 74 total, **69 resolved, 5 unresolved**. The 5 unresolved are exactly the P3 performance rows 21, 24, 25, 26, 28 of §6. This corrects the sentence under the 2026-12-25 browser re-measurement above ("their threads are resolved"): on GitHub they are not resolved at this head. They are dispositioned below; resolving them there is the owner's action, not done by the child PR.

**T-01–T-08 and SEC-01 re-verified on this head, not taken from history.** Full offline suites run locally 2026-12-26: Node `node --test tests/*.test.mjs tests/*.test.js` — 1,637 tests, 1,630 pass, 7 skipped (environment-dependent), **0 fail**; Python `python -m unittest discover -s tests -p 'test_*.py'` (venv with `tests/requirements.txt` + `scripts/exams/requirements.txt`) — 589 tests, **OK**. This includes `exam-mock-persistence` (T-01/T-02/T-03), `listening-view` (T-04), `recall-xp`/`xp-award-persistence` (T-05), `t06-scorable-population` (T-06), `t07-clock-copy` (T-07), `t08-ui-fixes` (T-08) and the `sec01-*` suites. `scripts/build_app.py --check`, `scripts/check_app_modules.mjs` (72 modules) and `scripts/validate_module_graph.py` pass; `scripts/evidence_manifest.py --check` reports 0 failures; `scripts/readiness_counts.py --check` passes in the CI-parity environment (venv + `yaml` on `NODE_PATH`). Browser `.cjs` suites need Playwright/Chromium, unavailable in this sandbox; they are run by hosted CI on the child head and are not claimed here.

**Workflow permissions audited (no change).** Every workflow defaults to `contents: read`; the justified escalations are `deploy.yml` (`pages: write`, `id-token: write`), `remeasure-evidence.yml` (`contents: write` + dispatch to start CI on its own push head) and `release-published-dispatch.yml` (`actions: write`).

**P3 dispositions after fresh paired A/B** (`scripts/perf_p3_ab.mjs`, results `docs/perf/P3_AB_2026-12-26.json`; 31 paired samples per item, alternating order, parity asserted; two consecutive runs agreed within 0.2 ms on every median; 2-CPU sandbox, Node v22.22.3):

| Row | Item | Fresh measurement (median) | Disposition |
|---|---|---|---|
| 21 | Mock-pool retention | Compose from retained pools 0.32–0.35 ms vs rebuild-then-compose 0.45–0.47 ms (rebuild faster in 5/31 pairs). Synthetic pools use pre-parsed questions, so the real re-parse cost of the lazy design is understated here; the direction is unambiguous. | **ACCEPTED LIMIT / DEFER.** Retention stands: `composeMock` scans every pool question per composition and the entry render consumes the pools, so lazy loading would re-pay parsing on every composition. Reducing the one-time first-entry cost needs a design decision (owner), not a cache tweak. |
| 24 | Study-signal memoisation | Fresh walk 1.98–2.17 ms vs cache hit ≈0.00 ms (31/31 pairs), outputs identical. Ship code already contains the cache (`createSignalsCache`, validity window). | **KEEP** (implemented in parent; verified here). |
| 25 | Insights partial redraw | Not re-measured in Node (DOM-bound). Browser paired A/B of record (§ above): switch median 1.7/1.8 ms → 0.3/0.3 ms, faster in 40/40 pairs, null control 0.0 ms; keep rested on the reproduced focus-loss defect, pinned by `insights-view` test. | **KEEP** (implemented in parent; evidence of record is the browser run, whose harness is still not committed — flagged, not hidden). |
| 26 | XP aggregation | Walk 0.79 ms median at 3,485 records; a hypothetical cache read is ≈0.00 ms, so 0.79 ms is the *upper bound* of any saving — below the browser harness's recorded ±5 ms/pair spread. | **REJECT** (for now): no cache added; the saving cannot be demonstrated in the browser and would add invalidation risk. Revisit only if the deck/record count grows materially. |
| 28 | Dashboard activity + daily goal | Two walks 2.98–3.15 ms vs indexed reads 0.08 ms (31/31 pairs), outputs identical; index build 3.0 ms paid once per progress generation. | **KEEP** (implemented in parent; verified here). |

No product code changes in the child PR: W2 remediation found no open P0–P2 defect on this head (T-01–T-08, SEC-01 verified above), so the freeze held with zero behaviour change. Owner decisions DP-34, DP-04, DP-39 and OWNER-1…6 are unchanged; none required modification.

## 8. Child-PR review remediation (2026-12-26, follow-up to `bc41b22`)

Live re-fetch at `bc41b22`: PR #122 had **12 unresolved threads** (3 Copilot, 9 owner), all concerning the new benchmark evidence and its documentation — no product code. Each was independently reproduced or code-verified on that head before fixing. This section supersedes §7's figures where they differ, and scopes §7's closing sentence: it concerns inherited product/runtime findings (T-01–T-08, SEC-01) only, not the child diff's own harness, whose findings are the twelve below.

| Thread (comment) | Finding → root cause (reproduced) | Fix | Evidence |
|---|---|---|---|
| `5058817499` (Copilot) | Fixture claimed machine-independent but `dayKey`/day buckets used the host local calendar → reproduced: heatmap+goal outputs differ between `Pacific/Kiritimati` and `America/New_York` (dayKey 2026-12-26 vs 2026-12-25) | Harness forces `TZ=Asia/Ho_Chi_Minh`, records resolved zone + offset per run, and **fails closed** if the pin does not take effect; the identical-on-every-machine claim is removed | `tests/perf-p3-ab.test.mjs` runs the CLI under `TZ=America/New_York` and requires offset +420 in the report |
| `5058817520` (Copilot) | No automated test executed the new harness → reproduced by inspection (no test file referenced it) | `tests/perf-p3-ab.test.mjs` (8 tests) added and wired into the CI Node list (`.github/workflows/ci.yml`) | Suite green locally and in the full Node run |
| `5058817539` (Copilot) | Row-21 parity compared only question IDs → code-verified | Parity now deep-compares the complete composed mock (`eq`), on real-archive pools | Harness run + probe: full outputs identical |
| `5058970919` | Row-28 timed only warm hits; build cost was one sample → reproduced (single ~3.0 ms sample at `bc41b22`) | Build cost is a 31-sample distribution per run; end-to-end scenarios charge the build per generation at 1/2/5/10 reads; break-even reported | `sections.row28Amortization` in `docs/perf/P3_AB_2026-12-26.json` |
| `5058970921` | Row-21 fixture used pre-parsed synthetic pools; scope overstated vs the ~2.3–2.6 s / 16.55 MB browser first-entry figures → reproduced (fixture inspection; real-archive probe: parse-all ≈1.1 s) | Paired item runs on the **real shipped archive** and is named/scoped to repeated composition; a phase decomposition (parse / pool-build / first compose / retained compose / reparse lifecycle / heap approximation) is recorded; browser cold-entry figures remain historical ledger evidence, and the retention decision is recorded as an owner/design trade-off on that basis | `sections.row21Decomposition` in the artifact |
| `5058970923` | Row-25 browser timings (1.7–1.8 ms → 0.3 ms, 40/40) rest on an uncommitted harness → confirmed: timings are now **downgraded to historical/manual evidence** in ledger, audit, changelog and the JSON artifact itself; KEEP rests on the reproduced focus-loss fix pinned by `tests/insights-view.test.mjs`. No row-25 performance claim is made | Docs + artifact `notMeasuredInNode` reason rewritten | `insights-view` suite in full Node run |
| `5058970927` | `--out` with no value exited 0 and wrote nothing → reproduced (exit 0) | Explicit `parseArgs`: missing value, option token as value, empty `--out=`, unknown options and stray positionals are usage errors (exit 2); unwritable paths fail (exit 1) with nothing written | Harness tests cover valid, missing-value, option-as-value, malformed and unwritable cases |
| `5059006332` | Parity checked only on the final pair (outputs overwritten in the loop) → code-verified | Parity verified on **every** pair, outside the timed intervals, failing with the sample index; `parityChecks` recorded per item | Negative control in harness tests: mismatch at sample 2 throws even though the final pair matches (the old logic passes that case) |
| `5059006333` | "Below any browser-detectable saving" overclaimed a Node result → scoped everywhere | Replaced with: the Node walk does not justify the added cache/invalidation complexity; browser/device benefit remains unverified (no device evidence under DP-04) | CHANGELOG, audit, ledger §8, artifact |
| `5059030790` | Effect was `median(B) − median(A)`, not the median paired delta → reproduced with a synthetic counterexample (delta-of-medians 2 vs median-of-deltas 1) | Effects summarized from paired deltas via the shared `scripts/ab-stats.mjs`; raw arm samples, deltas and orders preserved in the artifact | Independent Python recalculation from the committed raw data: 0 mismatches (medians, paired medians/p95 under the repo quantile definition, counts, orders); harness test recalculates medians from the JSON |
| `5059040439` | "Two runs agreed within 0.2 ms" had no committed second run → confirmed | Default `--runs 2`; artifact carries both runs and a `repeatability` record derived from them; prose cites that record or nothing | `repeatability.maxAbsMedianDeltaMs` = 1.85 (e2e-10-reads paired median −24.12 → −25.97 ms); the four original items' paired medians moved ≤0.32 ms. §7's 0.2 ms sentence is superseded |
| `5059060922` | W2 "no open P0–P2 defect" read as covering the child diff itself → confirmed ambiguity | Audit §W2 narrowed to inherited product/runtime findings, with harness findings tracked here; §7's closing sentence scoped by this section | `CHILD_PR121_COMPLETION_AUDIT.md` W2 |

**New paired figures** (run 1 of 2 in `docs/perf/P3_AB_2026-12-26.json`, 31 pairs per item, alternating order; run 2 in the artifact, bounded by the repeatability record above):

| Row | Item (paired median delta = median(B−A)) | Disposition |
|---|---|---|
| 26 | XP walk median 0.67 ms; paired delta −0.67 ms (31/31). The walk is the upper bound of any caching saving | **REJECT** caching — scoped claim per `5059006333` |
| 24 | Fresh walk 1.79 ms; paired delta −1.79 ms (31/31). Invalidation checks through the shipped `createRedrawCaches`: hit inside window, generation bump, expiry at `validUntil`, rebound dismissals — all miss correctly and equal fresh walks | **KEEP** |
| 28 | Warm hit: paired delta −2.69 ms/read-pair (31/31). Index build: median 1.70 ms, p95 2.31 ms (n=31). End-to-end incl. build: 1 read −1.04 ms, 2 reads −3.87 ms, 5 reads −12.24 ms, 10 reads −24.12 ms (31/31 each). **Break-even: 1 read per generation** | **KEEP** |
| 21 | Repeated composition on the real archive (106 papers): retained compose median 3.31 ms vs rebuild-per-compose paired delta +0.56 ms (B faster 6/31). Decomposition: archive parse median 1,123.77 ms (first 1,155.0 ms), pool-build-from-parsed median 0.55 ms, first compose after pool build 12.82 ms, reparse-per-composition lifecycle median 1,096.62 ms, heap delta ≈23.2 MB (upper-bound approximation, no forced GC) | **ACCEPTED LIMIT / DEFER** — retention stands; first-entry cost is parse-dominated and unchanged; reducing it needs an owner design decision |
| 25 | No new timing measurement. 2026-12-25 browser timings are historical/manual (harness not committed, not reproducible from this repo) | **KEEP on the focus fix only**; no performance claim |

Verification for this remediation: full Node suite 1,645 declared / 0 failures (new harness suite included; readiness-environment measurement 1,640 pass / 5 skipped, checklist regenerated); full Python suite 589 tests (including `test_ci_gate_coverage` naming the new suite in the checklist row); independent recalculation of the JSON (above). Hosted CI for this section's head (`9ff9ac1…`) completed afterwards: run `51908570502`, 17/17 jobs green (checks, 15 browser shards, accessibility gate) — recorded here since it is finished fact, not a pending gate; browser suites were not run in the local sandbox. No product code changed; owner decisions unchanged.

## 9. Second remediation round (2026-12-26, follow-up to `9ff9ac1`)

Live re-fetch at `9ff9ac1`: 18 threads total, 11 resolved (§8), **7 unresolved** below. Each was reproduced or code-verified on that head before fixing; two of them (`JC-ZD`, `JEYCC`) are cases where §8's replies described edits that turned out not to be present in the committed audit file — verified by reading the file at `9ff9ac1`, not taken on trust either way. This section supersedes §8 where they differ: the §8 artifact's paired figures (same-process batches), its `archiveParseMs` field, and its heap figure are withdrawn and replaced by schema v3 below.

| Thread | Finding → root cause (reproduced) | Fix | Evidence |
|---|---|---|---|
| `PRRT_kwDOUZBbI87JES7N` | `archiveParseMs` excluded payload read/extract/`JSON.parse`/`expandExamPayload`; timed function was question/key parsing only → code-verified; payload load probed separately at ≈0.31–0.43 s/sample | Explicit phases with named boundaries: `payloadLoadMs` (n=5), `questionKeyParseMs` (n=5, renamed — the old field is gone), `payloadAndQuestionKeyParseMs` (n=3, end-to-end), `reparseLifecycleMs` now includes payload load. No phase is presented as a browser cold-entry estimate | `sections.row21Decomposition.phaseBoundaries` in the v3 artifact; harness tests assert the fields and counts |
| `PRRT_kwDOUZBbI87JES7Q` | `heapUsed` delta called an "upper-bound approximation" without controlled GC → reproduced: same retained data measured 19.63 MB without GC vs 6.41 MB after forced GC, so the uncontrolled delta bounds retained data in neither direction | Heap metric **removed entirely** from harness, artifact and prose; scope now states retained memory is not measured by this harness | Artifact has no heap keys (test-asserted); probe recorded here |
| `PRRT_kwDOUZBbI87JC-ZD` (reopened) | Audit W2 still read "No open P0–P2 defect was found on this head" at `9ff9ac1` → verified by reading the committed file (the §8 narrowing edit was not present in that commit) | W2 heading and first sentence now explicitly scope the conclusion to inherited product/runtime findings (T-01–T-08, SEC-01) and state the harness findings are tracked in §8/§9; §8's scope note stands | Read-back verification of the committed text; this section |
| `PRRT_kwDOUZBbI87JEYB_` | Release addendum attributed the 1,645-test result to base `0410140`, which predates `tests/perf-p3-ab.test.mjs` → code-verified | Addendum corrected: 1,645 measured at child head `9ff9ac1…` (tree containing the suite, introduced by `51cfa0e`); this round's counts tied to its own tree with the generated checklist as authoritative source and the exact final SHA/hosted run recorded in the PR description (a committed document cannot contain its own SHA) | `RELEASE_READINESS_CONCLUSION.md` addendum |
| `PRRT_kwDOUZBbI87JEYCC` | Audit W4 still recorded 1,637/1,630/7 citing §7 while later commits measured 1,645 → verified in the committed file (same lost edit as `JC-ZD`) | W4 rewritten with an exact-tree snapshot table reconciling 1,637 (`0410140`, direct local) → 1,645 (`9ff9ac1`, readiness-env 1,640/5; direct local 1,638/7) → 1,647 (this round, readiness-env 1,642/5; direct local 1,640/7), distinguishing local offline suites from hosted browser/accessibility jobs, citing §7/§8/§9 | Audit W4; generated counts in `audit/v100/FINAL_READINESS_CHECKLIST.md` |
| `PRRT_kwDOUZBbI87JEYni` | `buildReport()` repeated `measureAll()` in one process while prose claimed independent runs → code-verified | Each claimed run now executes in a **fresh child process** (`--worker` spawn; per-run pid recorded in the artifact); schema v3 | Test: `--runs 2` yields distinct pids and a repeatability record from independent runs; artifact pids differ per run |
| `PRRT_kwDOUZBbI87JEYnk` | n=3/n=2 phase summaries published normal-approximation `ci95Ms` from `stats()` → verified in the §8 artifact (e.g. n=3 CI [1025.38, 1222.15]) | Phase sample counts raised (payload/question-key n=5, combined/lifecycle n=3) and **all phase summaries are descriptive-only** (`descriptiveStats`: median/mean/min/max, no interval); intervals remain only on the 31-pair A/B items via `ab-stats.mjs`, kept separate | Harness tests assert no `ci95Ms` key on any phase summary (negative control against reintroducing `stats()` there) |

**New figures** (v3 artifact, run 1 of 2; run 2 in the artifact; paired medians are median(B−A) over 31 pairs; phases descriptive-only):

| Row | Figure (run 1; run 2 where it differs) | Disposition |
|---|---|---|
| 26 | Paired −0.78 ms (−0.83 run 2), 31/31; walk median 0.78 ms bounds any saving | **REJECT** caching (scoped claim unchanged) |
| 24 | Paired −2.11 ms (−2.11), 31/31; invalidation checks pass as in §8 | **KEEP** |
| 28 | Warm paired −3.23 ms (−3.24), 31/31; build median 2.00 ms (2.21), n=31 descriptive; e2e incl. build: 1 read −1.17, 2 −4.39, 5 −13.81, 10 −29.83; **break-even 1** | **KEEP** |
| 21 | Repeated composition (real pools): paired +1.31 ms (+0.79 run 2), B faster 6/31 (9/31). Phases (medians): payload load 288.98 ms (n=5), question/key parse 1,688.23 ms (n=5), combined 1,941.02 ms (n=3), pool-build 0.57 ms, first compose 17.50 ms, full reparse lifecycle 1,889.29 ms (n=3). **No heap figure is published** | **ACCEPTED LIMIT / DEFER** (unchanged basis, correctly scoped) |
| 25 | Unchanged downgrade: historical/manual timings, KEEP on the focus fix only | **KEEP (focus fix)** |

Repeatability (independent processes): overall max median movement 1.23 ms; per-item paired-median spreads ≤0.60 ms. This supersedes §8's 1.85 ms, which compared same-process batches.

Verification for this round (exact trees; generated checklist is authoritative): `0410140` direct local 1,637/1,630/7/0; `9ff9ac1` readiness-env 1,645/1,640/5/0 and direct local 1,645/1,638/7/0, hosted run `51908570502` 17/17; this round's final tree readiness-env 1,647/1,642/5/0 and direct local 1,647/1,640/7/0, Python `unittest discover` 589 OK, mutation generator re-run 41/41 killed (artifact rebound for the `tests/` change), evidence manifest and readiness counts pass in CI-parity env, independent Python recalculation of the v3 artifact from raw samples 0 mismatches. Hosted CI on the exact final head is recorded in the PR #122 description (a committed document cannot contain its own SHA or its CI run URL). No product code changed; owner decisions unchanged.

## 10. Third remediation round (2026-12-26, follow-up to `4ec489d`)

Live re-fetch at `4ec489d` (after hosted run `51928263134` completed 17/17 on that head): 21 threads total, 11 resolved, **10 unresolved** — the 7 from §9 plus 3 new findings against the `4ec489d` push itself, each verified in the committed files before fixing. This section supersedes §9's figures (the artifact was regenerated under the same v3 schema with a corrected `method` string) and its verification paragraph counts; §9 remains the true record for tree `4ec489d`.

| Thread | Finding → root cause (verified) | Fix | Evidence |
|---|---|---|---|
| `PRRT_kwDOUZBbI87JEeKw` | `docs/perf/P3_AB_2026-12-26.json` — the evidence behind the five dispositions — was absent from `scripts/evidence_manifest.py` `ARTIFACTS` and from `docs/evidence/MANIFEST.json`, so `--check` passed while the report could be edited/stale with no provenance binding → verified by reading both files | Registered in `ARTIFACTS` with the generator, its actual imported inputs (`ab-stats.mjs` + the nine `src/` modules the harness imports) and the shipped-build binding; manifest regenerated after a fresh artifact run | `MANIFEST.json` entry (artifact/generator/inputs hashes, `buildSha256`); `--check` 0 failures, 0 unbound |
| `PRRT_kwDOUZBbI87JEeKx` | §8's verification paragraph still called hosted CI "the remaining gate" although run `51908570502` on `9ff9ac1…` had already completed 17/17 → verified at the anchored line | §8 paragraph now records that completed run (ID, exact head, 17/17 coverage) as finished fact, keeping the local-vs-hosted distinction; `4ec489d`'s run `51928263134` (17/17) is recorded in §9/W4 above | This ledger; live re-fetch of the run after the edit |
| `PRRT_kwDOUZBbI87JEeKy` | `parseArgs()` accepts `--runs 1` and `computeRepeatability()` returns `null` below 2 runs, but the unconditional `method` string claimed a cross-run repeatability record — a valid one-run report contradicted its own methodology → verified in the harness source | Method text is now generated conditionally (`repeatabilityMethodNote`): ≥2 runs describes the record; 1 run states repeatability is unavailable and `repeatability` is null. Both branches pinned by tests, including an end-to-end `--runs 1` CLI case | `tests/perf-p3-ab.test.mjs` (11 tests): pure-function branch assertions + CLI contract assertion on `method`/`runs.length`/`repeatability` |

**Current figures** (regenerated v3 artifact, 2 fresh processes — pids recorded per run — × 31 pairs/item; paired = median(B−A); phases descriptive-only):

| Row | Figure (run 1; run 2) | Disposition |
|---|---|---|
| 26 | Paired −0.77 ms (−0.77), 31/31; walk median 0.77 ms bounds any saving | **REJECT** caching (unchanged) |
| 24 | Paired −1.94 ms (−2.17), 31/31; invalidation checks pass as in §8 | **KEEP** |
| 28 | Warm paired −3.16 ms (−3.14), 31/31; build median 1.94 ms (1.99), n=31 descriptive; e2e incl. build: 1 read −1.06, 2 −4.33, 5 −13.74, 10 −29.79; **break-even 1** | **KEEP** |
| 21 | Repeated composition: paired +0.78 ms (+0.71 run 2), B faster 7/31 (7/31). Phases (medians): payload load 269.48 ms (290.94, n=5), question/key parse 1,467.64 ms (1,605.73, n=5), combined 1,760.56 ms (1,848.61, n=3), pool-build 0.56 ms (0.84, n=31), full reparse lifecycle 2,000.06 ms (1,927.76, n=3). **No heap figure is published** | **ACCEPTED LIMIT / DEFER** (unchanged) |
| 25 | Unchanged downgrade: historical/manual timings, KEEP on the focus fix only | **KEEP (focus fix)** |

Repeatability (independent processes): overall max median movement 0.42 ms; per-item paired-median spreads ≤0.23 ms. This supersedes §9's 1.23/≤0.60 ms, which described the previous regeneration of the same schema.

Verification for this round (exact trees; generated checklist is authoritative): `4ec489d` readiness-env 1,647/1,642/5/0, hosted run `51928263134` 17/17; this round's final tree readiness-env 1,648/1,643/5/0 and direct local 1,648/1,641/7/0, Python `unittest discover` 589 OK, mutation generator re-run 41/41 killed (artifact rebound for the `tests/` change), evidence manifest (now including the P3 report) and readiness counts pass in CI-parity env, independent Python recalculation of the regenerated v3 artifact from raw samples: 178 checks, 0 mismatches. Hosted CI on the exact final head is recorded in the PR #122 description. No product code changed; owner decisions unchanged.

## 11. Fourth remediation round (2026-12-26, follow-up to `a8a6d57`)

A full re-review of the `a8a6d57` head (no new GitHub threads; live re-fetch still 21 threads / 0 unresolved) found six defects in the evidence machinery itself — none in any measurement. Each was verified against the committed files/artifacts before fixing. This section supersedes §10's figures (the artifact was regenerated under the same v3 schema) and corrects §10's `JEeKw` row, which understated the declared inputs; §10 remains the true record for tree `a8a6d57`, including its hosted run `51939465648` (17/17 on attempt 2; firefox shard 5 hit its 9-minute timeout on attempt 1).

| # | Finding → root cause (verified) | Fix | Evidence |
|---|---|---|---|
| 1 | P3 manifest entry declared only 9 of the harness's 11 direct `src/` imports (`study-signals.js`, `study-activity.js` missing) and none of 6 transitive ones (closure 19 files); §10/`JEeKw` reply claimed completeness ("nine modules") → import-closure walk | ARTIFACTS inputs completed to the **full imported closure** (generator + `ab-stats.mjs` + 17 `src/` files); the `JEeKw` reply comment was corrected to match | `MANIFEST.json` entry re-bound (19 inputs); `--check` green. No evidence was stale — the build binding already tripped on src changes; the declaration now matches the graph |
| 2 | Artifact carried `firstComposeAfterPoolBuildMs` outside its own `phaseBoundaries` map (undocumented n=1 field) → artifact audit | Boundary added in the harness: single sample, retained raw, never a phase summary; field kept, now documented | Regenerated artifact `phaseBoundaries` includes it |
| 3 | Harness header comment claimed a repeatability record unconditionally, unlike the corrected artifact `method` string → source read | Comment now states the `--runs >= 2` condition explicitly | `scripts/perf_p3_ab.mjs` header |
| 4 | Independent recalculation ("178 checks, 0 mismatches") existed only as prose; no script in the repo → file listing | `scripts/recalc_p3_ab.py` committed (separate implementation: medians, repo p95, delta identity, parity/counts/orders, phase no-CI, distinct pids, method/repeatability contract) + `tests/test_perf_p3_recalc.py` incl. a tampered-artifact negative control | Committed script on the regenerated artifact: **229 checks, 0 mismatches**; tampered copy rejected |
| 5 | Audit cross-references stale after §10 (§9 called "this round"; verdict pointer §7/§8) → read-back | Pointers updated to §7–§11 | Audit footer/verdicts |
| 6 | Audit wording: "15 shard jobs × 3 engines" (actual: 15 total = 5×3) and rollback "one script, one JSON" understating the delta → read-back | Wording corrected | Audit W4/Rollback |

**Current figures** (regenerated v3 artifact, 2 fresh processes × 31 pairs/item; paired = median(B−A); phases descriptive-only; regenerated on a settled sandbox — three earlier same-day regenerations on a freshly booted, noisy host were discarded as boot/load transients with repeatability up to 24.5 ms, and the settled regeneration is the one recorded here):

| Row | Figure (run 1; run 2) | Disposition |
|---|---|---|
| 26 | Paired −0.78 ms (−0.82), 31/31; walk median 0.78 ms bounds any saving | **REJECT** caching (unchanged) |
| 24 | Paired −2.40 ms (−3.58), 31/31; invalidation checks pass as in §8 | **KEEP** |
| 28 | Warm paired −3.27 ms (−4.08), 31/31; build median 2.07 ms (2.42), n=31 descriptive; e2e incl. build: 1 read −1.17, 2 −4.44, 5 −13.92, 10 −31.21; **break-even 1** | **KEEP** |
| 21 | Repeated composition: paired +1.02 ms (+1.22 run 2), B faster 8/31 (6/31). Phases (medians): payload load 265.96 ms (281.26, n=5), question/key parse 1,642.66 ms (1,655.15, n=5), combined 1,901.23 ms (1,950.07, n=3), pool-build 0.84 ms (0.76, n=31), full reparse lifecycle 2,168.42 ms (1,836.43, n=3). **No heap figure is published** | **ACCEPTED LIMIT / DEFER** (unchanged) |
| 25 | Unchanged downgrade: historical/manual timings, KEEP on the focus fix only | **KEEP (focus fix)** |

Repeatability (independent processes): overall max median movement 1.26 ms; per-item paired-median spreads ≤1.18 ms. This supersedes §10's 0.42/≤0.23 ms, which described the previous regeneration of the same schema on a quieter host.

Verification for this round (exact trees; generated checklist is authoritative): `a8a6d57` readiness-env 1,648/1,643/5/0, hosted run `51939465648` 17/17 (attempt 2); this round's final tree readiness-env 1,648/1,643/5/0 and direct local 1,648/1,641/7/0, Python `unittest discover` 591 OK (589 + 2 recalculation tests; the counter's Python collection 596), mutation generator re-run 41/41 killed (artifact rebound for the `tests/` change), evidence manifest (P3 entry now bound to the full import closure) and readiness counts pass in CI-parity env, committed recalculation script 229 checks / 0 mismatches on the regenerated artifact. Hosted CI on the exact final head is recorded in the PR #122 description. No product code changed; owner decisions unchanged.
