# Chuyên Anh — v1.1.0 Implementation Roadmap

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Branch:** `arena/f399620a-chuyen-anh` (current session branch)
**Baseline commit:** `main` = `origin/main` = `2035df820004fa3532a3c1092c790b99435be903` (`Merge pull request #101 from coderunknow/release/v100-docs-corrections`)
**Current stable release:** `v1.0.0` — tag `ed5057472f0f9a92e087db61617ba5f359f1ca08` → commit `d9731a2`, published as stable GitHub Release #463461055 (2026-11-30), deployed to GitHub Pages (deployment `8185529764`), live at `https://coderunknow.github.io/Chuyen-Anh/`
**Working tree:** clean; no uncommitted changes
**Intended v1.1.0 candidate:** `v1.1.0-dev1`

**Status of this document:** Phase 1 planning only. **No production code, data, tag, release, or deployment is changed by this document.** The documentation PR derived from these files is merge-ready but must remain **unmerged** until the user explicitly approves the roadmap.

---

## 1. Purpose and how to read this package

This package is the Phase 1 (audit + roadmap) deliverable for Chuyên Anh v1.1.0. It is implementation-ready: another engineering team should be able to execute the approved roadmap without re-discovering the product.

The package lives in `docs/v1.1.0/` and cross-links rather than duplicating content:

| Document | Purpose |
|---|---|
| `ROADMAP_V1.1.0.md` (this file) | Overall roadmap, priorities, phases, milestones, dependencies, acceptance criteria, release strategy |
| `PRODUCT_SPEC_V1.1.0.md` | User-facing product specification, audiences, user journeys, functional requirements |
| `ARCHITECTURE_PROPOSAL_V1.1.0.md` | Current vs. recommended architecture, platform strategy, module boundaries, data flow, offline model, cloud-sync, migration |
| `TECHNICAL_DEBT_AUDIT.md` | Prioritized verified technical debt, defects, obsolete code, remediation |
| `PERFORMANCE_AUDIT.md` | Measured baseline, bottlenecks, memory, loading, profiling methodology, targets, regression strategy |
| `UX_ACCESSIBILITY_AUDIT.md` | UX findings, Classic/Studio redesign, responsive behavior, animation principles, WCAG 2.2 AA gap analysis |
| `CONTENT_QUALITY_PLAN.md` | Exam provenance/coverage, assessment reliability, listening, explanations, vocabulary, translation, CEFR, phrase bank, copyright, validation workflow |
| `RISK_REGISTER.md` | Material risks, severity, likelihood, impact, mitigation, owner, rollback/contingency |
| `DECISIONS_PENDING.md` | Decisions requiring user approval, with recommendation, evidence, and decision point |

**Evidence convention:** Every significant claim cites a repository path, commit, test result, GitHub record, or external source with an access date. Unverified findings are explicitly marked `(unverified)`.

---

## 2. Baseline — verified repository state

The following figures were independently re-verified against the actual checkout (not inherited from older summaries):

| Item | Verified value | Source / method |
|---|---|---|
| Branch / HEAD | `arena/f399620a-chuyen-anh` == `main` == `origin/main` = `2035df8` | `git rev-parse`, `git status -sb` (clean) |
| Working tree | clean | `git status` |
| `index.html` | 28,279,108 bytes (~28.3 MB) | `wc -c index.html` |
| `APP_VERSION` | `'v1.0.0'` | `grep` in `index.html` |
| `DEPLOY_HOLD` | `v1.0.0` | `cat DEPLOY_HOLD` |
| Vocabulary entries | 8,852 (8,112 headwords + 740 merged word-family rows) | `python3 -c "json.load(data/vocabulary.json)"` |
| Phrase entries | 1,094 | `data/phrases.json` |
| Exam records | 106 | `data/exam-answer-keys.json` |
| Exam questions | 6,708 total; 5,155 scored; 1,553 exempt | `data/exam-answer-keys.json` aggregation |
| Official answer keys cross-checked | 0 (`official_verified = 0`) | `docs/exam-provenance-audit.md`, `data/exam-curated-keys.json` |
| Python tests | 360 run, OK (9 skipped) | `python -m unittest discover -s tests -p 'test_*.py'` |
| Node static-app tests | 151 run, 151 pass, 0 fail | `node --test tests/static-app.test.js` |
| v1.0.0 tag | `ed505747` → `d9731a2`, annotated | `git rev-parse v1.0.0` (fetched from origin) |
| v1.0.0 GitHub Release | #463461055, stable, published, not draft, not prerelease | `gh release view v1.0.0` |
| v1.0.0 Pages deployment | `8185529764`, success | CHANGELOG.md § "v1.0.0 stable" |
| PR #90 | OPEN, head `b609997` (branch `arena/fc6ec3be-chuyen-anh`), base `main`, `mergeStateStatus: DIRTY` | `gh pr view 90` |

### What is true about v1.0.0 vs. what the older handoff claimed

The `HANDOFF_NEXT_AGENT.md` (prepared 2026-11-08) described `main` at `f12b4bc5` shipping `APP_VERSION = 'v1.0.0-rc10'`. That is **stale**. The current `main` (`2035df8`) already ships `APP_VERSION = 'v1.0.0'`, `DEPLOY_HOLD = v1.0.0`, and `v1.0.0` is published and deployed. The handoff document should be treated as historical context only; this roadmap is grounded in the current checkout.

### PR #90 investigation (Section 12 of the mandate)

PR #90 ("Fail-closed stable release SHA guard") is **open** but **not redundant** and **must not be closed** as superseded:

- Its intent (a fail-closed SHA guard for the stable release path) is already implemented more rigorously by **PR #91** (`d9731a2`, "release: fail-closed SHA guard for the v1.0.0 stable path"), which is merged into the `v1.0.0` line and is an ancestor of current `main`.
- PR #90's specific diff is **weaker** than PR #91: it removes `deployed_commit()`, `deployed_application()`, `release_application_sha()`, and `stable_tag_matches_deployment()` from `scripts/app_release_gate.py`; it hardcodes `version == 'v1.0.0'` instead of the general version regex; it uses a weaker SHA regex (`[0-9a-f]{40,64}`).
- PR #90 also **deletes** files that exist in current `main`: `audit/v100/stable-rebuild/CUTOVER_EVIDENCE.md`, `.../evidence/cutover-2026-11-30/CUTOVER_STATUS.md`, and `tests/test_stable_release_path.py`. Merging PR #90 as-is would regress main's release gate and remove audit evidence.
- Conclusion: PR #90's *intent* is superseded by PR #91, but PR #90's *diff* contains unique changes not present in main, and those changes would be a regression. **Do not close PR #90.** Document the unique remaining changes and recommend the user either close it as abandoned (intent covered by #91) or leave it open. See `RISK_REGISTER.md` and `DECISIONS_PENDING.md`.

---

## 3. Product priorities (reconciled)

The mandate orders engineering priorities:

1. Stability, correctness, and reduction of technical debt (foundational — applies to every workstream).
2. Sensible refactoring and modular architecture.
3. Performance and resource efficiency (memory, avoiding RAM exhaustion).
4. Accessibility and usability.
5. Professional visual and interaction redesign.
6. Meaningful educational features and content improvements.
7. Platform expansion and distribution.

Strategic product priorities: major product improvements first; content expansion/reorganization second; quality/polish third. **Stability and technical correctness are foundational throughout, not postponable.**

The roadmap below honors this: Phase A is stability/tech-debt/performance/a11y foundation; platform expansion (Android, Windows) is a separate phase that builds on the stable web core; content and personalization come later and only after the foundation is green.

**Do not optimize for feature count.** Optimize for demonstrable user value, reliability, and maintainability.

---

## 4. Prioritization framework

Every workstream item is scored against these criteria (user impact, correctness/reliability, security/privacy, learning value, performance benefit, accessibility impact, technical-debt reduction, implementation effort, regression risk, dependencies, ongoing maintenance/infrastructure cost) and placed into one of five buckets:

| Bucket | Meaning | Treatment in v1.1.0 |
|---|---|---|
| Release-critical | Must be true before v1.1.0 can ship | Implemented + tested in Phase A |
| High-priority improvement | High user/learning value, bounded risk | Planned for Phase A/B |
| Valuable but deferrable | Good value; can slip without blocking release | Phase C or post-v1.1.0 |
| Experimental | Unproven benefit or high risk | Prototype only, not in release scope |
| Out of scope | Explicitly excluded (Section 5) | Not planned |

Release-critical acceptance criteria are defined per workstream in Section 7 and aggregated in Section 9.

---

## 5. Scope exclusions (explicit)

Per the mandate, unless a compelling documented dependency arises:

- **Do not add new vocabulary headwords.** (Phrase-bank additions are permitted; headword expansion is not.)
- **Do not introduce new exercise types.** Improve the existing eight types first.
- **Do not prioritize teacher/classroom management** for v1.1.0.
- **Do not force account creation, cloud sync, gamification, or animation.**
- **Do not silently collect learner data.** Telemetry stays opt-in.
- **Do not distribute content without adequate permission.** Exam materials keep provenance; nothing is labeled official without evidence.
- **Do not claim exam authenticity without provenance.**
- **Do not make IELTS Writing a required feature** unless reliable assessment can be justified (feasibility study, may be excluded).
- **Do not add statistics without actionable educational value.**
- **Do not change established scoring/learning behavior without evidence and regression tests.**
- **Do not copy another product's protected design or assets.** (Gamification may draw high-level inspiration from Duolingo without copying protected visual assets or trade dress.)

---

## 6. Recommended architecture & platform strategy (summary)

Full detail in `ARCHITECTURE_PROPOSAL_V1.1.0.md`. Key recommendations:

- **Web (core delivery):** keep the single-file `index.html` on GitHub Pages (zero build, single deployable unit, works offline via `file://` or served). Add a PWA manifest + service worker so it is installable and works offline. This is the shared codebase.
- **Android (priority platform):** PWA → Trusted Web Activity (TWA) APK/AAB via Bubblewrap or PWABuilder; publish to Google Play ($25 one-time developer fee). Reuses the web app; no new UI code. Requires HTTPS (GitHub Pages) and a `/.well-known/assetlinks.json` Digital Asset Links file.
- **Windows:** Tauri v2 wrapper loading the local `index.html`, WebView2 runtime, NSIS/MSI installer; .exe asset in the v1.1.0 release. Avoid Electron (80–150 MB, RAM) because the product's stated priority is memory efficiency on lower-end devices. Alternative: WebView2-native wrapper if Rust toolchain is unacceptable.
- **Language:** stay with vanilla JavaScript for the app (no bundler, single file). Do not add TypeScript/build unless the modular architecture work justifies it.
- **Code signing:** Windows unsigned `.exe` triggers SmartScreen; evaluate Microsoft Trusted Signing (~$10/month, US/Canada), OV (~$200–400/yr), or distribute via Microsoft Store (MSIX, re-signed by Store, free individual registration). Certificates capped at 459 days since 2026-02-27. Unsigned distribution is possible but users see a warning; update policy = notify then install only with explicit permission.
- **Cloud sync:** optional Supabase-backed accounts, opt-in, never mandatory. Existing telemetry stack (Vercel function + Supabase) is the starting point, subject to audit and rollback strategy.

---

## 7. Phase plan and workstreams

### Phase A — Foundation (release-critical): stability, tech debt, performance, a11y, PWA

Goal: harden the existing v1.0.0 web product so v1.1.0 ships on a trustworthy base.

Workstreams:
- **A1. Technical-debt remediation** (`TECHNICAL_DEBT_AUDIT.md`). Fix verified defects with regression tests; no behavior change without evidence.
- **A2. Performance baselining & optimization** (`PERFORMANCE_AUDIT.md`). Measure startup, JSON parse, memory; set budgets; fix the largest measured bottlenecks (e.g. 28.3 MB single-file parse/render, DOM size, repeated computation).
- **A3. Accessibility & UX remediation** (`UX_ACCESSIBILITY_AUDIT.md`). WCAG 2.2 AA gaps (contrast, focus order, keyboard, screen reader, reduced motion, touch targets); fix highest-impact items first.
- **A4. PWA + offline** (manifest, service worker, offline exam/vocab use). Makes the app installable and resilient.
- **A5. Privacy & telemetry audit** (opt-in scope, data minimization, export/delete). No expansion of telemetry without consent.
- **A6. Test & CI hygiene** (fast correctness checks separated from slow browser benchmarks; no flaky tests in the release gate).

Exit criteria for Phase A:
- All Python + Node test suites green; no new flaky tests.
- WCAG 2.2 AA automated + keyboard + screen-reader spot checks pass on core flows (learn, exam, settings).
- Performance budgets met on the reference device (see `PERFORMANCE_AUDIT.md`).
- PWA installs and works offline for flashcard review and exam reading.
- Zero release-critical defects open.

### Phase B — Platform expansion: Android (priority) + Windows

Goal: ship native-installable packages without changing app behavior.

Workstreams:
- **B1. Android TWA package** (Bubblewrap/PWABuilder) → APK + AAB; test on the available Android device (model/version/RAM pending — see `DECISIONS_PENDING.md`).
- **B2. Windows Tauri wrapper** → `.exe` installer + portable option; code-signing decision; SmartScreen communication.
- **B3. Update notifications** (check for update, ask before install; integrity verification; rollback).
- **B4. Release packaging** (`.html`, `.zip`, checksums for web; `.apk`/`.aab` for Android; `.exe`/MSI/portable for Windows) as release assets.

Exit criteria for Phase B:
- Android package installs and runs on the test device; core flows (flashcards, exam reading) work offline.
- Windows `.exe` installs/runs; unsigned SmartScreen behavior documented and disclosed to users.
- Update flow notifies, never silently installs.

### Phase C — Content, listening, and assessment quality

Goal: improve exam reliability and listening without adding headwords.

Workstreams:
- **C1. Exam-content provenance & quality** (`CONTENT_QUALITY_PLAN.md`). Traceable provenance for every item; never label unverified material official; 2020+ priority; curated answer keys.
- **C2. Listening module.** Offline audio only where redistribution is legally permitted; preserve audio provenance/licensing; transcript fallback is not a complete listening experience (documented limitation).
- **C3. Vocabulary quality** (CEFR, definitions, translation audit — no invented Vietnamese glosses; no new headwords).
- **C4. Phrase bank.** Add idioms/phrasal verbs/collocations (permitted); organize by topic/skill/exam relevance; no low-quality filler.
- **C5. Answer explanations** (editorial/source-backed; no unverified AI explanations presented as authoritative).
- **C6. IELTS scope decision** (feasibility study; Writing may be excluded — document exact reasons).

Exit criteria for Phase C:
- Every exam item carries provenance fields; zero items labeled official without evidence.
- Listening module plays available audio; transcript fallback clearly labeled.
- Vocabulary/phrase quality audit report published in-repo.

### Phase D — Personalization, gamification, statistics

Goal: deeper personalization to reduce forgetting; user-controlled gamification.

Workstreams:
- **D1. Spaced repetition / adaptive queue** (extend existing scheduler; user can disable/adjust).
- **D2. Gamification toggles** (XP, levels, badges, streaks — each user-toggleable; no forced mechanics).
- **D3. Actionable statistics** (only metrics that help learners decide/plan).

Exit criteria for Phase D:
- Each gamification component has an individual on/off toggle and defaults off unless evidence supports it.
- Personalization behavior is understandable and disable-able.

---

## 8. Milestones (target-oriented, not date-committed)

| Milestone | Content | Gate |
|---|---|---|
| M1 | Phase A complete; web core hardened; PWA | All tests green; a11y + performance budgets met |
| M2 | Android TWA package + Windows `.exe` built (unsigned, documented) | Installs/runs on test devices; SmartScreen disclosed |
| M3 | Update notification + release packaging | Notify-then-install verified; checksums published |
| M4 | Content/provenance + listening quality | Provenance complete; no false "official" claims |
| M5 | Personalization + gamification toggles | User controls verified; no forced mechanics |
| Release | `v1.1.0-dev1` documentation PR merged (only after user approval) | PR merge-ready; no tag/release/deploy in this phase |

**Note:** v1.1.0 tag, GitHub Release, and deployment are **explicitly out of scope for Phase 1**. The intended future candidate is `v1.1.0-dev1` as a documentation branch/PR only.

---

## 9. Release-critical acceptance criteria (aggregate)

These must all hold before the v1.1.0 documentation PR is considered executable:

1. **No production behavior change** in Phase 1 (docs + isolated research artifacts only).
2. **Python + Node suites green** on `main` baseline and unchanged by docs (360 Python OK/9 skip; 151 Node pass).
3. **Performance budgets** measured and documented (baseline + targets) — see `PERFORMANCE_AUDIT.md`.
4. **WCAG 2.2 AA** automated + keyboard + screen-reader checks on core flows — see `UX_ACCESSIBILITY_AUDIT.md`.
5. **PWA offline** works for flashcard review + exam reading.
6. **Platform packages** build (Android APK/AAB; Windows `.exe`) — unverified until built (mark as such).
7. **Content provenance** complete for all 106 exams / 6,708 questions; zero false "official" claims.
8. **PR #90** disposition documented (not closed unless intent proven redundant — it is not; see Section 2).
9. **All eight planning documents** exist, are consistent, and cross-link without duplicating large content.
10. **PR is merge-ready** but **not merged**; no tag/release/deployment.

---

## 10. Dependencies and critical path

```
Phase A (tech debt/perf/a11y/PWA)  -->  Phase B (Android/Windows packages)
                                            -->  Phase C (content/listening)
                                                       -->  Phase D (personalization/gamification)
```

- Phase B depends on Phase A being green (do not package an unstable app).
- Phase C content work depends on the provenance schema being stable (do not re-schema exam data mid-phase).
- Android TWA depends on a live HTTPS PWA (GitHub Pages) — already satisfied.
- Windows `.exe` depends on the code-signing/update decision (a `DECISIONS_PENDING.md` item).
- The Android test device model/version/RAM is pending user input (see `DECISIONS_PENDING.md`).

---

## 11. PR #90 status and required action

PR #90 is open and is **not** fully superseded by main (its diff contains unique changes: removal of four guard functions, hardened `v1.0.0`-only check, weaker SHA regex, and deletion of `CUTOVER_EVIDENCE.md`, `CUTOVER_STATUS.md`, `tests/test_stable_release_path.py`). Its intent *is* covered by merged PR #91.

**Recommended action:** Do not close PR #90 under the "completely superseded" rule, because unique changes remain. Either (a) leave it open and document that its intent is implemented by #91, or (b) close it as abandoned by the user with a comment explaining #91 covers the intent. The user must decide. Recorded in `DECISIONS_PENDING.md`.

---

## 12. What this phase explicitly does NOT do

- No changes to `index.html`, `data/`, `scripts/`, tests, or workflows.
- No `v1.1.0` tag, no GitHub Release, no Pages deployment.
- No APK/`.exe` published (built only as research artifacts in Phase B, if approved).
- No vocabulary headwords added; no new exercise types; no forced accounts/sync/gamification.

---

## 13. Evidence references

- Repository checkout: `2035df8` (`main`/`origin`/HEAD), clean working tree.
- Counts: `data/vocabulary.json` (8,852 entries; 8,112 heads / 740 merged), `data/phrases.json` (1,094), `data/exam-answer-keys.json` (106 records; 6,708 / 5,155 / 1,553), `data/exam-curated-keys.json` (2,146 entries).
- `index.html` size: 28,279,108 bytes; `APP_VERSION = 'v1.0.0'` at line 547074.
- `DEPLOY_HOLD` = `v1.0.0`.
- Tests: Python 360 OK (9 skipped); Node `static-app.test.js` 151 pass.
- v1.0.0: tag `ed505747` → `d9731a2`; GitHub Release #463461055 stable/published; Pages deployment `8185529764`.
- PR #90: `gh pr view 90` → OPEN, head `b609997`, base `main`, `DIRTY`; compared to `main` via `git fetch origin pull/90/head:pr90-inspect` (24 files, 186 insertions / 1,667 deletions vs main).
- PR #91: `d9731a2` "release: fail-closed SHA guard for the v1.0.0 stable path" (merged, ancestor of main).
- Android/TWA research: Bubblewrap/PWABuilder, Google Play $25 one-time, Android 16 (API 36) target from 2026-08-31, Digital Asset Links — accessed 2026-12-02 (progressivewebapps.com, buildnatively.com).
- Windows/Electron vs Tauri research: installer size 80–150 MB (Electron) vs 3–10 MB (Tauri); WebView2 preinstalled on Windows 11, most Windows 10; NSIS/MSI — accessed 2026-12-02 (licenseseat.com, forasoft.com, newstack.dev).
- Code signing research: Trusted Signing ~$10/mo (US/CA); OV ~$200–400/yr; EV no longer gives instant SmartScreen (since 2024); certs capped at 459 days since 2026-02-27; MSIX Store re-signing, free individual registration — accessed 2026-12-02 (dev.to, sslinsights.com, daqifi/app#342).

---

**End of roadmap.** Next document: `PRODUCT_SPEC_V1.1.0.md`.
