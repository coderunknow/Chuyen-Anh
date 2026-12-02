# Chuyên Anh — v1.1.0 Risk Register

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`)
**Status:** Phase 1 planning only. No production changes in this phase.

Material risks for v1.1.0, with severity, likelihood, impact, mitigation, owner/workstream, and rollback/contingency. Risks are scored qualitatively (High/Medium/Low) and are **not** probability percentages unless measured.

Related: `ROADMAP_V1.1.0.md` (phase placement), `TECHNICAL_DEBT_AUDIT.md` (remediation), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (architecture), `CONTENT_QUALITY_PLAN.md` (content/copyright risks), `DECISIONS_PENDING.md` (open decisions).

---

## Risk register

| ID | Risk | Severity | Likelihood | Impact | Mitigation | Owner / workstream | Rollback / contingency |
|---|---|---|---|---|---|---|---|
| R-01 | **Release gate regression if PR #90 is merged as-is.** PR #90 weakens `scripts/app_release_gate.py` (removes `deployed_commit`/`deployed_application`/`release_application_sha`/`stable_tag_matches_deployment`, hardcodes `v1.0.0`, weaker SHA regex) and deletes audit evidence files present in `main`. | High | Medium (PR is open) | Release could deploy the wrong commit or lose audit evidence. | **Do not merge PR #90.** Its intent is already covered by merged PR #91 (`d9731a2`). Document disposition; close only as abandoned by user decision or leave open. | Release gate (`scripts/app_release_gate.py`, `deploy.yml`) | Revert PR #90 if ever merged; PR #91 gate remains in `main`. |
| R-02 | **RAM exhaustion / poor startup on low-end Android.** Single-file `index.html` is 28.3 MB; all data embedded; parse/memory cost unmeasured on target devices. | High | Medium | App fails to load or is killed on 1–2 GB RAM devices — core product risk (memory is priority #3). | Phase A: measure baseline on reference device; set budgets; service worker + lazy-load data if needed. Keep single-file deployable contract. | Performance (`PERFORMANCE_AUDIT.md`), Android | Revert to previous `index.html` blob (byte-identical redeploy). |
| R-03 | **Unverified content labeled as official.** 0/106 papers cross-checked vs official originals; one repost domain only. Mislabeling misleads students and breaks the "no false official claims" rule. | High | Low (rule is explicit) | Loss of trust; educational harm; provenance contract violated. | Enforce `official_verified = 0` unless primary source obtained; mandatory provenance fields per item; never infer official from repository presence. | Content (`CONTENT_QUALITY_PLAN.md`) | Remove false labels; re-audit provenance. |
| R-04 | **Copyright / redistribution infringement.** Exam papers and audio may lack redistribution rights; distributing without permission is a legal risk. | High | Medium | Takedown, legal exposure, removal of content. | Record `copyrightStatus` per item; treat as not-cleared when in doubt; offline audio only where licensed; pursue official sources. | Content, Legal (user) | Withdraw affected assets; replace with cleared content. |
| R-05 | **SmartScreen on unsigned Windows `.exe`.** Unsigned Windows binaries show "Windows protected your PC", killing user trust; code signing costs money/lead time. | Medium | High (if distributing `.exe` unsigned) | Users abandon install; poor first impression. | Evaluate Microsoft Trusted Signing (~$10/mo, US/CA), OV (~$200–400/yr), or Microsoft Store MSIX (re-signed by Store, free individual registration). Disclose unsigned behavior to users if shipped. | Windows (`ARCHITECTURE_PROPOSAL_V1.1.0.md`) | Distribute via Store or defer `.exe` until signing resolved. |
| R-06 | **Android TWA setup failure.** TWA requires HTTPS (satisfied by GitHub Pages), `/.well-known/assetlinks.json` Digital Asset Links, Play Console account ($25 one-time), domain ownership proof. | Medium | Medium | Android package cannot be published; Android (priority platform) delayed. | Set up assetlinks.json early; use Bubblewrap/PWABuilder; test on the available device (model/version/RAM pending — `DECISIONS_PENDING.md`). | Android | Fall back to PWA-only (web installable) distribution. |
| R-07 | **Tauri Rust toolchain adds maintenance/skill burden.** Recommended Windows wrapper uses Rust + WebView2 (3–10 MB, low RAM — fits performance priority). | Medium | Medium | Build CI complexity; Windows `.exe` delayed or dropped. | Evaluate WebView2-native or Electron fallback if Rust is unacceptable; document fallback. | Windows | Fall back to WebView2-native or Electron (accept size/RAM). |
| R-08 | **Cloud sync scope creep / privacy violation.** Accounts + sync are deferred beyond v1.1.0 (`DECISIONS_PENDING.md` DP-05); expanding telemetry or sync scope silently would breach privacy principles (minors in audience). | Medium | Low | Privacy breach; regulatory exposure (students/minors); loss of trust. | Sync remains deferred for v1.1.0; if revisited later: opt-in only; no real name/DOB; telemetry opt-in; local/sync/diagnostics distinguished; Supabase RLS + security-definer pattern; export/delete; rollback = disable sync, keep local data. | Sync/privacy (`ARCHITECTURE_PROPOSAL_V1.1.0.md`) | Sync not shipped in v1.1.0; revert to localStorage-only. |
| R-09 | **WCAG 2.2 AA not achieved.** No automated a11y release gate; compliance unverified; keyboard/screen-reader gaps possible. | Medium | Medium | Inaccessible core flows; fails stated accessibility target. | Phase A: add axe-core `wcag2aa` CI gate; keyboard + focus + contrast + reduced-motion spot checks; screen-reader pass on core flows. | UX/a11y (`UX_ACCESSIBILITY_AUDIT.md`) | Fix failures before release; defer launch if critical gaps remain. |
| R-10 | **Test-suite ineffectiveness (regression risk).** Historically 11/12 mutants survived all four suites; green CI ≠ correct engine. Weak assertions risk silent regressions in scheduler/scoring. | Medium | Medium | Undetected regressions in scoring/learning behavior — forbidden without evidence. | Extend mutation-killing to remaining suites; exact-value assertions; collectability meta-test (`test_ci_gate_coverage.py`). | Testing (TD-01) | Revert test changes; production untouched. |
| R-11 | **IELTS Writing overreach.** Automated writing scores are not authoritative; making Writing required without validated scoring breaks the "no fake authoritative scores" rule. | Medium | Low | Invalid scores presented as authoritative; educational harm. | Feasibility study first; exclude Writing if reliability cannot be justified; document exact reasons; never present automated writing scores as authoritative. | Content | Exclude IELTS Writing from v1.1.0 scope. |
| R-12 | **Stale documentation / handoff.** `HANDOFF_NEXT_AGENT.md` describes `v1.0.0-rc10` at `f12b4bc5`, but current `main` is `v1.0.0` at `2035df8` (published & deployed). Acting on it yields a wrong baseline. | Low | Medium | Confusion; wasted effort; incorrect release-state assumptions. | Refresh HANDOFF_NEXT_AGENT.md baseline note (preserve history, mark superseded); this roadmap package is the current source of truth. | Docs (TD-04) | Restore previous file from git. |
| R-13 | **Flaky browser tests block release.** Firefox shard 3 previously failed on an unchanged tree (unproven cause, 2026-12-01); timing-sensitive focus races recur. | Low | Medium | CI noise; false blocks; erosion of trust in CI. | No `rerun-failed`, no loosened assertions, no removed tests; investigate on a neutral head; fix harness only if reproduced; keep screenshots/logs as artifacts. | CI | Investigate; do not merge flaky fixes. |
| R-14 | **Android test device unknown.** Model, Android version, and RAM not supplied; cannot validate low-end baseline or sign off the Android package. | Medium | Medium | Android sign-off blocked; performance budget unverified on target. | Record as pending user input (`DECISIONS_PENDING.md`); measure on available device once supplied. | Android/Performance | Defer Android sign-off until device info provided. |
| R-15 | **Single-file contract break.** Adding a build step/bundler/TypeScript would complicate deployment and add a production dependency (forbidden in Phase 1 without justification). | Low | Low | Build maintenance; drift between source and deployed `index.html`. | Do not modularize in v1.1.0 unless measured benefit; any build must re-bundle to one `index.html`; regression tests prove identical behavior. | Architecture | Revert build changes; redeploy previous `index.html`. |

---

## Risk severity/likelihood definitions

- **Severity (High/Medium/Low):** impact on users, compliance, release ability, or trust if the risk materializes.
- **Likelihood (High/Medium/Low):** estimated chance during v1.1.0, based on current state (not a measured probability).
- A risk is "material" if Severity = High or Likelihood = High. Material risks here: R-01, R-02, R-03, R-04, R-05 (conditional on shipping unsigned `.exe`).

---

## Monitoring & review

- Review the register at each phase gate (M1–M5).
- New risks are added with date and owner; closed risks keep their history (append-only convention, like `DESIGN_LOG.md`/`AGENTS_LOG.md`).
- The user is notified of any High-severity risk whose likelihood increases.

---

## Evidence references

- PR #90 vs `main`: `git fetch origin pull/90/head:pr90-inspect` (24 files, 186 insertions / 1,667 deletions); `gh pr view 90` (OPEN, `DIRTY`); PR #91 `d9731a2` merged.
- `index.html` 28,279,108 bytes; Node parse baseline heapUsed 80.1 MB / RSS 127.3 MB (`PERFORMANCE_AUDIT.md`).
- `docs/exam-provenance-audit.md`: 0/106 official cross-checks; one repost domain.
- Code signing: Trusted Signing ~$10/mo (US/CA), OV ~$200–400/yr, EV no instant SmartScreen since 2024, certs capped 459 days since 2026-02-27, Store MSIX re-signing free (accessed 2026-12-02).
- Android TWA: Bubblewrap/PWABuilder, Play $25 one-time, assetlinks.json, Android 16 API 36 from 2026-08-31 (accessed 2026-12-02).
- Tauri vs Electron: 3–10 MB vs 80–150 MB; WebView2 preinstalled Windows 11 / most Windows 10 (accessed 2026-12-02).
- Firefox shard 3 failure: AGENTS_LOG.md 2026-12-01 entry (run `46583868042`).

---

**End of risk register.** Related: `DECISIONS_PENDING.md`, `ROADMAP_V1.1.0.md`.
