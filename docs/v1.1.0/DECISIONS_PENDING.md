# Chuyên Anh — v1.1.0 Decisions Pending User Approval

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`)
**Status:** Phase 1 planning only. No production changes in this phase.

Decisions the **user** must make before implementation, each with the agent's recommendation, the supporting evidence, consequences of each option, and the exact point at which the decision must be made. Decisions the agent can make are decided in the planning documents (with rationale) and are **not** listed here.

Related: `ROADMAP_V1.1.0.md` (phase placement), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (options analysis), `PRODUCT_SPEC_V1.1.0.md` (requirements), `RISK_REGISTER.md` (risk context).

---

## How decisions are handled

- **Agent-decided:** architecture, platform strategy (with recommendation), tech-debt remediation order, performance measurement plan, a11y workstream, content workflow. These are recorded in the planning documents and executed after roadmap approval.
- **User-decided (below):** choices with cost, legal, privacy, or product-strategy implications that the user explicitly delegated or that bind future spending/behavior.
- No decision here is implemented until the user approves it. The documentation PR remains unmerged until then.

---

## DP-01 — PR #90: close or leave open?

**Context:** PR #90 ("Fail-closed stable release SHA guard") is OPEN, head `arena/fc6ec3be-chuyen-anh` (`b609997`), base `main`, `mergeStateStatus: DIRTY`. Its intent (fail-closed stable-release SHA guard) is already implemented more rigorously by merged PR #91 (`d9731a2`, ancestor of current `main`). PR #90's diff vs `main`: 24 files, 186 insertions / 1,667 deletions; it removes four guard functions from `scripts/app_release_gate.py`, hardcodes `version == 'v1.0.0'`, uses a weaker SHA regex, and deletes `audit/v100/stable-rebuild/CUTOVER_EVIDENCE.md`, `.../CUTOVER_STATUS.md`, and `tests/test_stable_release_path.py` (all present in `main`).

**Agent recommendation:** **Do not close PR #90 as "completely superseded"** — its diff contains unique changes not in `main`, and merging it would regress main's release gate and delete audit evidence. Either (a) leave it open with a comment that PR #91 covers the intent, or (b) close it as abandoned by user decision with an explanatory comment.

**Options:**
1. Leave PR #90 open (recommended). Consequence: PR remains open; intent already in `main` via #91; no production risk as long as it is unmerged.
2. Close PR #90 as abandoned. Consequence: open-item cleaned up; comment explains #91 covers the intent; unique changes in #90 are deliberately not taken.

**Decision point:** Before the documentation PR is merged (this decision affects the roadmap's release-gate narrative but not code).

**Evidence:** `gh pr view 90`; `git diff main pr90-inspect`; PR #91 `d9731a2`.

---

## DP-02 — Windows `.exe` distribution: signed, unsigned, or Microsoft Store?

**Context:** v1.1.0 must include a Windows `.exe` as a release asset. Unsigned `.exe` triggers SmartScreen ("Windows protected your PC"). Options:

| Option | Cost | SmartScreen | Notes |
|---|---|---|---|
| Microsoft Store MSIX | Free individual registration | None (Store re-signs) | Users install from trusted Store; upload unsigned |
| Azure Trusted Signing | ~$10/month (US/Canada only) | Builds organically | Cloud signing, no hardware token; country-restricted |
| OV certificate | ~$200–400/year | Builds organically | Hardware token/cloud HSM complicates CI signing |
| EV certificate | ~$300–600/year | No instant bypass (since 2024) | Not worth the premium solely for SmartScreen |
| Unsigned | $0 | Warning shown | Must disclose to users; lowest trust |

Certificates are capped at 459 days (renew ≥ every 15 months) since 2026-02-27.

**Agent recommendation:** Start with **Microsoft Store MSIX** (free, Store re-signs, no SmartScreen) for the broadest low-friction Windows distribution; evaluate Trusted Signing (~$10/mo) if eligible (US/Canada) for direct `.exe` distribution; ship unsigned `.exe` only with explicit user-facing SmartScreen disclosure if neither is acceptable. Avoid EV (premium no longer buys instant SmartScreen).

**Consequences:**
- Store/MSIX: lowest cost and best SmartScreen outcome; users must use the Store app.
- Trusted Signing: recurring ~$10/mo, country-restricted, direct `.exe`.
- Unsigned: $0 but user-facing warning; must be disclosed.

**Decision point:** Phase B (Windows packaging), before any `.exe` is built or included as a release asset.

**Evidence:** dev.to/christoskv, sslinsights.com, daqifi/app#342 (accessed 2026-12-02); `RISK_REGISTER.md` R-05.

---

## DP-03 — Windows desktop framework: Tauri vs Electron vs WebView2-native

**Context:** Windows `.exe` wrapper. Electron bundles Chromium (80–150 MB, 150–400 MB RAM); Tauri uses system WebView2 (3–10 MB, 30–100 MB RAM) but needs a Rust toolchain; WebView2-native is Windows-only and smallest.

**Agent recommendation:** **Tauri v2** (WebView2), because the product's stated priority is memory efficiency on lower-end devices and small install size; WebView2 is preinstalled on Windows 11 and most Windows 10. Accept the trade-off: Rust build chain + testing across WebView2/WKWebView/WebKitGTK (Windows is the only desktop target initially). If the Rust toolchain is unacceptable, fall back to WebView2-native.

**Consequences:**
- Tauri: small, low-RAM, auto-update plugin; Rust skill/CI burden.
- Electron: one Chromium target, big ecosystem, but 80–150 MB and high RAM — conflicts with the performance priority.
- WebView2-native: smallest on Windows, but Windows-only and Microsoft owns the runtime.

**Decision point:** Phase B (Windows packaging), before setting up the Windows build pipeline.

**Evidence:** licenseseat.com, forasoft.com, newstack.dev (accessed 2026-12-02); `ARCHITECTURE_PROPOSAL_V1.1.0.md` §3.

---

## DP-04 — Android test device information

**Context:** Android is the priority platform. To validate the low-end performance baseline and sign off the Android package, we need the test device's model, Android version, and RAM. These have **not** been supplied and must not be invented.

**Agent recommendation:** None (information required). Request the device model, Android version (API level), and RAM from the user.

**Consequences:** Without this, Android performance budgets and package sign-off are unverifiable; Android (R-14) is blocked.

**Decision point:** Phase A performance baseline (P-1) and Phase B Android packaging — before measuring on-device or building the APK/AAB.

**Evidence:** `PERFORMANCE_AUDIT.md` §3 (reference device undefined); `RISK_REGISTER.md` R-14.

---

## DP-05 — Cloud-sync scope and conflict resolution (optional accounts)

**Context:** Accounts and cloud sync are opt-in; core learning works signed out. The user delegated sign-in methods, scope of synced data, and conflict resolution.

**Agent recommendation:** Sync scope = vocabulary progress, phrase progress, favorites, flags, study config, CEFR selection, theme/language/presentation preferences. Do **not** sync exam content (read-only, embedded) or telemetry (local-only). Conflict resolution = last-write-wins by `updatedAt`, with user-visible choice for divergent progress. Sign-in method: evaluate existing Supabase stack (audit first) — email/password plus optional OAuth providers; no social login mandated.

**Consequences:** Broader scope (e.g. syncing exam results or telemetry) increases privacy risk and infrastructure cost; narrower scope is safer and faster.

**Decision point:** Before any sync code is written (Phase A privacy audit is a prerequisite; sync implementation is post-v1.1.0 or Phase D). No sync code is in scope for Phase 1.

**Evidence:** `ARCHITECTURE_PROPOSAL_V1.1.0.md` §7; `PRIVACY.md`; `RISK_REGISTER.md` R-08.

---

## DP-06 — Code-signing spend (Windows)

**Context:** Related to DP-02 but called out separately because it binds recurring cost. If the user wants a directly-distributed signed `.exe` (not Store), a certificate or Trusted Signing subscription is required (~$10/mo or ~$200–600/yr), with 459-day cap.

**Agent recommendation:** Do **not** purchase a certificate in Phase 1. Start with Store MSIX (free) and revisit signing if direct `.exe` distribution is required. If direct distribution is required and the user is in US/Canada, Trusted Signing (~$10/mo) is the lowest-cost path.

**Consequences:** Recurring cost if signing is chosen; $0 if Store/unsigned-with-disclosure.

**Decision point:** Before the v1.1.0 release assets are prepared (release would include `.exe`).

**Evidence:** sslinsights.com, daqifi/app#342 (accessed 2026-12-02); `RISK_REGISTER.md` R-05.

---

## DP-07 — CEFR default learning levels

**Context:** The user delegated the final default-level selection to the agent's evidence-based recommendation. Current default is B2 + C1 (specialized-entrance-exam band), C2 optional, "Chưa phân loại" never auto-on.

**Agent recommendation:** Keep **B2 + C1 as the default** for new learners (matches the specialized entrance-exam audience), with C2 as an optional one-tap addition and "Chưa phân loại" never auto-enabled. This is already the shipped behavior; document it as the recommended default rather than change it.

**Consequences:** Changing defaults would alter the out-of-the-box deck for all new learners; needs CEFR-quality evidence first (4,844/4,844 source-backed senses verified; 1,846 editorial estimates flagged).

**Decision point:** Phase C (vocabulary quality workstream), before any CEFR default change.

**Evidence:** `data/vocabulary.json`; `docs/vocabulary-cefr-review.md`; README "Bộ lọc CEFR khi học (rc9)".

---

## DP-08 — English-definition style

**Context:** The user delegated the definition-style recommendation to the agent. Current definitions are Vietnamese glosses; English definitions (where present) need a consistent, learner-appropriate style.

**Agent recommendation:** Adopt a **learner's-dictionary style**: concise, precise, level-appropriate English definitions that distinguish senses; one consistent style applied to new/edited definitions; legacy definitions audited for consistency without deleting valid headwords over a single defective gloss.

**Consequences:** Style change is editorial (no code); requires editor time; does not affect headword count.

**Decision point:** Phase C (vocabulary quality), before editing definitions at scale.

**Evidence:** `data/vocabulary.json` (meanings/senses); `CONTENT_QUALITY_PLAN.md` §6.2.

---

## DP-09 — IELTS scope (including Writing exclusion)

**Context:** Investigate IELTS Academic, IELTS General Training, TOEFL, VSTEP. The user explicitly allows IELTS Writing to be excluded if it cannot be implemented reliably.

**Agent recommendation:** Scope IELTS to **Reading/Listening only** for v1.1.0 (feasibility study first); **exclude IELTS Writing** unless reliable scoring/feedback can be justified — document exact reasons (assessment validity, scoring reliability, feedback quality, copyright, implementation cost). Never present automated writing scores as authoritative. TOEFL/VSTEP: investigate; likely deferrable (lower audience fit, higher rights risk).

**Consequences:** Broader IELTS/TOEFL scope increases content-rights and assessment-quality risk; Writing exclusion is the safe default.

**Decision point:** Phase C (content scope), before adding any IELTS/TOEFL/VSTEP content.

**Evidence:** `CONTENT_QUALITY_PLAN.md` §11; mandate §9 (IELTS Writing).

---

## DP-10 — Mock-exam composition rules

**Context:** The user delegated detailed combination rules to the agent. Rules needed: section composition, question selection, time allocation, scoring, skill distribution, duplicate prevention, authenticity labeling.

**Agent recommendation:** Mock profiles assembled from existing papers (not official); configurable section composition and time; per-section timers; duplicate prevention by question ID; scored as earned/scorable-denominator; always labeled "tự tổng hợp / assembled from practice papers — not an official paper." Detailed rules to be specified in implementation (not a v1.1.0 release blocker).

**Consequences:** Rules define assessment fairness; mislabeling a mock as official would break the honesty rule.

**Decision point:** Phase C (mock exams), before the mock-exam feature is built.

**Evidence:** `PRODUCT_SPEC_V1.1.0.md` FR-5; `CONTENT_QUALITY_PLAN.md` §3.

---

## DP-11 — Release-critical performance budget values

**Context:** The user did not specify numeric budgets. This document proposes provisional budgets in `PERFORMANCE_AUDIT.md` (§3) that must be validated by measurement.

**Agent recommendation:** Adopt the measurement-first approach: establish baseline on reference devices (desktop + low-end Android), then set budgets from measured values rather than arbitrary thresholds. The provisional budgets are placeholders, not commitments.

**Consequences:** Arbitrary budgets risk over/under-engineering; measurement-first is evidence-based but requires device access (DP-04 for Android).

**Decision point:** Phase A, after baseline measurement (P-1).

**Evidence:** `PERFORMANCE_AUDIT.md` §3.

---

## Decision log (dates to be filled by the user)

| ID | Decision | Decision needed by | User decision | Rationale recorded |
|---|---|---|---|---|
| DP-01 | PR #90 close or leave open | Before docs PR merge | — | — |
| DP-02 | Windows `.exe` signing route | Phase B, before `.exe` build | — | — |
| DP-03 | Windows framework | Phase B, before Windows pipeline | — | — |
| DP-04 | Android device model/version/RAM | Phase A baseline & Phase B Android | — | — |
| DP-05 | Cloud-sync scope/conflict | Before any sync code | — | — |
| DP-06 | Code-signing spend | Before v1.1.0 release assets | — | — |
| DP-07 | CEFR default levels | Phase C vocabulary | — | — |
| DP-08 | English-definition style | Phase C vocabulary | — | — |
| DP-09 | IELTS scope / Writing | Phase C content | — | — |
| DP-10 | Mock-exam rules | Phase C mock exams | — | — |
| DP-11 | Performance budgets | Phase A after baseline | — | — |

---

**End of decisions pending.** Related: `ROADMAP_V1.1.0.md`, `RISK_REGISTER.md`.
