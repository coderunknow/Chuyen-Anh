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

### 1.1 Pronunciation / speech — the largest open cluster

Owner decision **DP-34** for this branch is *retain pronunciation, **local voices only**,
default off*. That decision converts four previously-debated findings into mandatory work:
the code still falls back to a network-backed voice, so the finding and the owner decision
agree and the code must change.

| ID | Finding | Status |
|---|---|---|
| `4963074125` → `T67`, `T32`, `T43`, `T63` | **Remote voice selected without consent.** `pickVoice()` falls back to any matching voice when no on-device one exists; `speech.js` calls `speak()` with no `voice` assigned when the list is unknown, which lets the engine resolve `lang` to a network voice. Contradicts "nothing leaves the device". | **OPEN — now mandatory (DP-34 local voices only)** |
| `T34` | **Asynchronous utterance errors are swallowed.** `speak()` returns `true` on `not-allowed` / `synthesis-failed` because those arrive on the utterance's `error` event, after the `try` block. | **OPEN** |
| `T25`, `T37`, `T68` | **ASCII-only Vietnamese prompts read as English.** `speaksEnglish()` only rejects diacritics; the shipped entry `divide → chia` is a plain-ASCII Vietnamese meaning, so a recall/spelling prompt of `chia` gets an English-voice button. | **OPEN** (one defect, three reporters) |
| `T27`, `T16` | **Speech is not cancelled at every card transition.** Only four view wrappers cancel; keyboard `Enter`/`Space` call the raw `advanceCard`/`startFirstLookQuiz`, sprint auto-advance calls `advanceCard()` internally, and `returnToSkipped` is unwrapped. | **OPEN** (one defect, two reporters) |
| `T26` | **Match-result speakers are bound twice** (`renderMatchFeedback` binds the panel, then `bindSpeak(container)` binds it again) → one click runs two cancel-and-speak sequences. | **OPEN** |
| `T22` | **Match feedback speaks an example it does not display.** The row shows word + meaning only, but passes `example`. | **OPEN** |
| `T38` | Active match-board tiles carry no speaker; only the post-resolution rows do. | **ACCEPTED LIMIT** — a speaker *inside* a `<button data-match-word>` would be a nested interactive control (invalid HTML, unreachable by keyboard as a separate target). Recorded in §3. |
| `T29` | Settings readiness text is stale until the next redraw once `voiceschanged` fires. | **OPEN** |
| `T30`, `T44` | **The counted ready-state hint is Vietnamese-only.** `speechHint()` returns five Vietnamese strings and is interpolated without `translateUiText`, so an English Settings page shows Vietnamese. | **OPEN** (one defect, two reporters) |
| `T23` | PRIVACY.md claims a selected *voice name* is stored; only the accent is. | **OPEN** |

### 1.2 Learning signals (E3)

| ID | Finding | Status |
|---|---|---|
| `T0` (Codex) | Dismissal fingerprint omitted the turn count. | `FIXED-VERIFIED` (2920b28, `evidenceFingerprint`, asserted in `tests/study-signals.test.mjs`) |
| `T1`, `T7` | Five-row cap applied before dismissal filtering, so a dismissed row did not promote the next candidate. | `FIXED-VERIFIED` (cap lives inside `visibleSignals(signals, dismissals, limit)`) |
| `T9`, `T14`, `T28`, `T69` | Preference setters reported success when `persist()` returned `false`. | `FIXED-VERIFIED` (`applyPreference` in `src/app/core/state-and-storage.js`; `settings-view.js` rolls the control back) |
| `T11` | Copy says a word was *"never listed under weak words"*; `wrongCount` survives a move back to `learning`, so the stored state supports only *"not currently listed"*. | **OPEN** |
| `T12` | The hostile-root loop in `tests/study-signals.test.mjs` ignores its `progress` variable and evaluates `signals({})` every iteration. | **OPEN** |
| `T41` | A dismissal that fails to persist is still kept in memory and reported as success; it disappears on reload. | **OPEN** |
| `T8` | `Hide` re-reads the *current* fingerprint instead of the one the learner saw, so a row can be dismissed on evidence that changed after it was rendered. | **OPEN** |
| `T24` | Dashboard focus fallback after `Hide` computes `Math.min(index, remaining-1)`, which lands one row above the promoted row when a sixth candidate takes the place. | **OPEN** |

### 1.3 Settings focus and unflag focus (DP-33)

| ID | Finding | Status |
|---|---|---|
| `T13` | Focus lost after toggling a display option. | `FIXED-VERIFIED` (every Settings control redraws through `rerenderKeepingFocus`) |
| `T31` | Unflag focus target is taken from the pre-removal id list, so with three rows removing row 0 focuses `#unflag-row-1`, which after removal is the row *after* the successor. | **OPEN** |

### 1.4 Storage / import integrity

| ID | Finding | Status |
|---|---|---|
| `T56`, `T66` | Import loss check missed phrase progress, prefs, streak, badges, study config. | `FIXED-VERIFIED` (`describeLocalProgress(state, incoming)` in `backup-preview.js`, four cases in `tests/backup-preview.test.mjs`) |
| `T74` | Import baseline captured *after* `confirm()`, so another tab's write during the dialog was silently overwritten. | `FIXED-VERIFIED` (`createWriteStaging().preload()` before the dialog, race pinned both ways in `tests/learner-import.test.mjs`) |
| `T33`, `T42` | **`prefs.speechAccent` is not validated on import.** `channel` is checked (`learner-data.js:191`); a present-but-invalid accent is silently coerced to `en-GB` and the restore reports success. | **OPEN** (one defect, two reporters) |

### 1.5 Exam clock

| ID | Finding | Status |
|---|---|---|
| `T58` | Answers/pause accepted after the deadline. | `FIXED-VERIFIED` (`deadlinePassed()` gates state changes) |
| `T59` | Leaving the paper cancelled the only submit callback. | `FIXED-VERIFIED` (`visible` gates DOM writes only) |
| `T65` | Opening paper B cancelled paper A's ticker. | `FIXED-VERIFIED` (`createClockRegistry`, two cases in `tests/exam-clock.test.mjs`) |
| `T72` | **Section remaining time subtracts total elapsed from each section's *individual* allocation** instead of measuring against cumulative boundaries; the duration default also counts every parsed question while `examSectionBudgets()` and the total disagree about the scorable population. | **OPEN** |

### 1.6 Search

| ID | Finding | Status |
|---|---|---|
| `T73` | Results are found by reordered terms and by fuzzy fallback, but `highlightMatch(text, q)` still marks only the raw contiguous query, so no matched term is highlighted. | **OPEN** |
| `T36` | `tests/search-view.test.mjs` asserts the payload it passed in rather than the decoded `data-speak-text` attribute, so double-escaping would pass. | **OPEN** |

### 1.7 Release, staging and deploy (DP-36)

| ID | Finding | Status |
|---|---|---|
| `T71` | A published prerelease was authorised as the whole-site build. | `FIXED-VERIFIED` (`served_versions()` returns `(stable, version)` for a prerelease; `tests/test_app_release_gate.py`) |
| `T75` | Prerelease deployments were not bound to the release tag's bytes. | `FIXED-VERIFIED` (preview branch resolves `preview_root_version()` = declared `LATEST_STABLE_VERSION` **and** a published release) |
| `T64` | Preview staging could perform a stable cutover without `stable_deploy_authorized`. | `FIXED-VERIFIED` (same mechanism) |
| `T45` | `fetch_tree_ids()` did not request `recursive=1`, so nested `assets/pwa-icon.svg` was invisible. | `FIXED-VERIFIED` (`stage_pages_site.py:143`) |
| `T47` | Staging the stable tag's older worker could sweep the preview cache. | `FIXED-VERIFIED` (channel-segmented cache names; `tests/service-worker.test.cjs`) |
| `T55` | `write_stable()` demanded the current build's four-file set from a tag that contains only `index.html`. | `FIXED-VERIFIED` (per-tag file set; `tests/test_stage_pages_site.py`) |
| `T46` | **`validate_release_channels.gh_json()` still calls `json.loads()` on `gh api --paginate` output**, which concatenates one JSON array per page once the release list paginates. `app_release_gate.newest_published_stable()` already has the `raw_decode` loop for exactly this. | **OPEN** (latent: only fires past one page of releases) |
| `T50` | `pages-smoke.yml` derives the expected root identity from *current* release metadata rather than from what the deployment actually serves. | **OPEN** |
| `T45b` (`T45` in the 2026-12-14 round) | — (superseded by the recursive-tree fix above) | folded |

### 1.8 CI workflow reliability (A1 / DEF-04)

| ID | Finding | Status |
|---|---|---|
| `T17`, `T19` | **The apt-lock probe runs `fuser` unprivileged**, so a root-held lock reads as free and the wait returns at once — the exact failure the wait exists to prevent. Both helpers, all three workflows. | **OPEN** (one defect, two reporters) |
| `T18`, `T39`, `T40` | **The install budget check ignores the wait time**: `assert_install_fits_inside_the_job` computes `attempts × per_attempt + pauses` and never adds the two `wait_for_apt` windows (up to 90 s each), so a step can exceed its `timeout-minutes` and be killed mid-retry. | **OPEN** (one defect, three reporters) |
| `T15` | The re-measure job pushes with `github.token`, which does **not** start a push-triggered workflow, so a green rebind never produces a green check on the new head. | **OPEN** |
| `T35` | `tests/browser-speech.cjs` registers server cleanup only after `page.goto`, so an early failure leaks a listening server. | **OPEN** |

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
