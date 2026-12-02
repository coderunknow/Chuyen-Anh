# Chuyên Anh — v1.1.0 Decisions Pending User Approval

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`)
**Branch:** `arena/f399620a-chuyen-anh` (PR #102 open, unmerged)
**Status:** Phase 1 planning only. No production changes in this phase.

Decisions the **user** must make before implementation, each with the agent's recommendation, the supporting evidence, consequences of each option, and the exact point at which the decision must be made. Decisions the agent can make are decided in the planning documents (with rationale) and are **not** listed here.

**Execution constraints (mandate §8):** This is a planning-correction task only. Do not execute user-only decisions such as closing PR #90, paying for services, registering developer accounts, or publishing applications. PR #102 remains open and unmerged; PR #90 is **not closed** by this PR.

Related: `ROADMAP_V1.1.0.md` (phase placement), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (options analysis), `PRODUCT_SPEC_V1.1.0.md` (requirements), `RISK_REGISTER.md` (risk context).

---

## How decisions are handled

- **Agent-decided:** architecture, platform strategy (with recommendation), tech-debt remediation order, performance measurement plan, a11y workstream, content workflow. These are recorded in the planning documents and executed after roadmap approval.
- **User-decided (below):** choices with cost, legal, privacy, or product-strategy implications that the user explicitly delegated or that bind future spending/behavior.
- No decision here is implemented until the user approves it. The documentation PR remains unmerged until then.

---

## DP-01 — PR #90: recommend closing as abandoned (do not close it here)

**Context:** PR #90 ("Fail-closed stable release SHA guard") is OPEN, head `arena/fc6ec3be-chuyen-anh` (`b609997`), base `main`, `mergeStateStatus: DIRTY`. Its **intent** (fail-closed stable-release SHA guard) is already implemented more rigorously by merged PR #91 (`d9731a2`, ancestor of current `main`). PR #90's **diff is not redundant** vs `main`: 24 files, 186 insertions / 1,667 deletions; it removes `deployed_commit()`/`deployed_application()`/`release_application_sha()`/`stable_tag_matches_deployment()` from `scripts/app_release_gate.py`, hardcodes `version == 'v1.0.0'`, uses a weaker SHA regex, and deletes `audit/v100/stable-rebuild/CUTOVER_EVIDENCE.md`, `audit/v100/stable-rebuild/evidence/cutover-2026-11-30/CUTOVER_STATUS.md`, and `tests/test_stable_release_path.py` (all present in `main`). Merging it as-is would regress `main`'s release gate and remove audit evidence.

**Agent recommendation:** **Close PR #90 as abandoned**, documenting that (a) its intent is covered by merged PR #91, and (b) its remaining implementation should not be merged because it would regress `main`. **This planning PR does not close PR #90 itself** — closing is a user action and is outside the scope of this planning PR (mandate §8 forbids it).

**Options:**
1. Close PR #90 as abandoned (recommended). Consequence: open-item cleaned up; comment explains #91 covers the intent; unique changes in #90 are deliberately not taken.
2. Leave PR #90 open. Consequence: PR remains open; intent already in `main` via #91; no production risk as long as it is unmerged.

**Decision point:** Before the documentation PR is merged (this decision affects the roadmap's release-gate narrative but not code).

**Evidence:** `gh pr view 90`; `git diff main pr90-inspect`; PR #91 `d9731a2`.

---

## DP-02 — Windows distribution & signing (consolidated; replaces former DP-02 and DP-06)

**Context:** v1.1.0 must include a Windows `.exe` as a release asset (if Windows distribution is approved). Unsigned `.exe` triggers SmartScreen. Options:

| Option | Cost | SmartScreen | Notes |
|---|---|---|---|
| Microsoft Store MSIX | Free individual registration | None (Store re-signs) | Users install from trusted Store; upload unsigned |
| Azure Artifact Signing | ~$10/month (US/Canada eligibility only) | Builds organically | Cloud signing, no hardware token; country-restricted; verify eligibility |
| OV certificate | ~$200–400/year | Builds organically | Hardware token/cloud HSM complicates CI signing |
| EV certificate | ~$300–600/year | No instant bypass (since 2024) | Not worth the premium solely for SmartScreen |
| Unsigned (internal/testing) | $0 | Warning shown | Must disclose to users; lowest trust |

Certificates are capped at 459 days (renew ≥ every 15 months) since 2026-02-27.

**Agent recommendation:** Do **not** spend money or create signing credentials in Phase 1. Evaluate (a) Microsoft Store MSIX (free, Store re-signs, no SmartScreen) as the lowest-cost path, and (b) Azure Artifact Signing (~$10/mo) only if the user is eligible (US/Canada — verify regional eligibility before relying on it). Ship unsigned `.exe` only with explicit user-facing SmartScreen disclosure if neither is acceptable. Avoid EV (premium no longer buys instant SmartScreen). Keep Tauri as the preferred conditional architecture, subject to an actual Windows prototype and storage-migration verification.

**Consequences:**
- Store/MSIX: lowest cost and best SmartScreen outcome; users must use the Store app.
- Trusted Signing: recurring ~$10/mo, country-restricted, direct `.exe`.
- Unsigned: $0 but user-facing warning; must be disclosed.

**Decision point:** Phase D (Windows packaging), before any `.exe` is built or included as a release asset.

**Evidence:** dev.to/christoskv, sslinsights.com, daqifi/app#342 (accessed 2026-12-02); `RISK_REGISTER.md` R-05.

---

## DP-03 — Windows desktop framework: Tauri v2 conditional approval (SETTLED — conditional engineering recommendation)

**Status:** Settled conditional engineering recommendation (not an unanswered user question). Final platform acceptance requires a working prototype and migration evidence.

**Context:** Windows `.exe` wrapper. Electron bundles Chromium (80–150 MB, 150–400 MB RAM); Tauri uses system WebView2 (3–10 MB, 30–100 MB RAM) but needs a Rust toolchain; WebView2-native is Windows-only and smallest.

**Decision:** **Tauri v2 (WebView2) conditionally approved**, subject to (a) an actual Windows prototype and (b) storage-migration verification (round-trip test web ↔ desktop). Accept the trade-off: Rust build chain + testing on WebView2 (Windows is the only desktop target initially; do not test WKWebView/WebKitGTK). If the Rust toolchain is unacceptable, fall back to WebView2-native.

**Consequences:**
- Tauri: small, low-RAM, auto-update plugin; Rust skill/CI burden.
- Electron: one Chromium target, big ecosystem, but 80–150 MB and high RAM — conflicts with the performance priority.
- WebView2-native: smallest on Windows, but Windows-only and Microsoft owns the runtime.

**Decision point:** Phase D (Windows packaging), before setting up the Windows build pipeline.

**Evidence:** licenseseat.com, forasoft.com, newstack.dev (accessed 2026-12-02); `ARCHITECTURE_PROPOSAL_V1.1.0.md` §3.

---

## DP-04 — Android test device information (pending; blocks only device-specific acceptance)

**Context:** Android is the priority platform. To validate the low-end performance baseline and sign off the Android package, we need the test device's model, Android version, and RAM. These have **not** been supplied and must not be invented.

**Agent recommendation:** None (information required). Request the device model, Android version (API level), and RAM from the user.

**Consequences:** Without this, Android performance budgets and device-specific package acceptance are unverifiable. **This blocks only device-specific Android acceptance**, not unrelated web work (Phase A/B web work can proceed without it).

**Decision point:** Phase A performance baseline (P-1) and Phase D Android packaging — before measuring on-device or signing off the APK/AAB.

**Evidence:** `PERFORMANCE_AUDIT.md` §3 (reference device undefined); `RISK_REGISTER.md` R-14.

---

## DP-05 — Cloud synchronization: deferred beyond v1.1.0

**Context:** Accounts and cloud sync are opt-in by design; core learning works signed out. The user delegated sign-in methods, scope of synced data, and conflict resolution.

**Agent recommendation:** **Defer cloud sync beyond v1.1.0.** It is not an implementation commitment for v1.1.0. If revisited later: sync scope = vocabulary progress, phrase progress, favorites, flags, study config, CEFR selection, theme/language/presentation preferences. Do **not** sync exam content (read-only, embedded) or telemetry (local-only). Conflict resolution = last-write-wins by `updatedAt`, with user-visible choice for divergent progress. Sign-in method: evaluate existing Supabase stack (audit first) — email/password plus optional OAuth providers; no social login mandated.

**Consequences:** Broader scope (e.g. syncing exam results or telemetry) increases privacy risk and infrastructure cost; deferring keeps v1.1.0 focused on the local-first web product.

**Decision point:** A subsequent roadmap (not v1.1.0). No sync code is in scope for Phase 1.

**Evidence:** `ARCHITECTURE_PROPOSAL_V1.1.0.md` §7; `PRIVACY.md`; `RISK_REGISTER.md` R-08.

---

## DP-07 — CEFR default learning levels (SETTLED — agent recommendation, not pending user input)

**Status:** Settled agent recommendation (approved planning decision). The user delegated this to the agent; no fresh user decision is required.

**Context:** Current default is B2 + C1 (specialized-entrance-exam band), C2 optional, "Chưa phân loại" never auto-on.

**Decision:** Retain **B2 + C1 as the default** for new learners (matches the specialized entrance-exam audience), with C2 as an optional one-tap addition and "Chưa phân loại" never auto-enabled. This is already the shipped behavior; document it as the recommended default rather than change it.

**Consequences:** Changing defaults would alter the out-of-the-box deck for all new learners; needs CEFR-quality evidence first (4,844/4,844 source-backed senses verified; 1,846 editorial estimates flagged).

**Decision point:** Phase C (vocabulary quality), before any CEFR default change.

**Evidence:** `data/vocabulary.json`; `docs/vocabulary-cefr-review.md`; README "Bộ lọc CEFR khi học (rc9)".

---

## DP-08 — English-definition style (SETTLED — agent recommendation, not pending user input)

**Status:** Settled agent recommendation (approved planning decision). The user delegated this to the agent; no fresh user decision is required.

**Context:** Current definitions are Vietnamese glosses; English definitions (where present) need a consistent, learner-appropriate style.

**Decision:** Adopt a **learner's-dictionary style**: concise, precise, level-appropriate English definitions that distinguish senses; one consistent style applied to new/edited definitions; legacy definitions audited for consistency **without destroying valid Vietnamese glosses** and without deleting valid headwords over a single defective gloss.

**Consequences:** Style change is editorial (no code); requires editor time; does not affect headword count.

**Decision point:** Phase C (vocabulary quality), before editing definitions at scale.

**Evidence:** `data/vocabulary.json` (meanings/senses); `CONTENT_QUALITY_PLAN.md` §6.2.

---

## DP-09 — External examination systems & IELTS Writing (SETTLED — agent recommendation, not pending user input)

**Status:** Settled agent recommendation (approved planning decision). The user delegated this to the agent; no fresh user decision is required.

**Context:** Investigate IELTS Academic, IELTS General Training, TOEFL, VSTEP. The user explicitly allows IELTS Writing to be excluded if it cannot be implemented reliably.

**Decision:** **Defer IELTS, TOEFL, VSTEP beyond v1.1.0** (feasibility study only, documented for a subsequent roadmap). **Exclude IELTS Writing** unless reliable scoring/feedback can be justified — document exact reasons (assessment validity, scoring reliability, feedback quality, copyright, implementation cost). Never present automated writing scores as authoritative.

**Consequences:** Broader IELTS/TOEFL scope increases content-rights and assessment-quality risk; Writing exclusion is the safe default.

**Decision point:** Phase C (content scope), before adding any IELTS/TOEFL/VSTEP content.

**Evidence:** `CONTENT_QUALITY_PLAN.md` §12; mandate §9 (IELTS Writing).

---

## DP-10 — Mock-exam composition rules (SETTLED — agent recommendation, not pending user input)

**Status:** Settled agent recommendation (approved planning decision). The user delegated this to the agent; no fresh user decision is required.

**Context:** Detailed combination rules needed: source question IDs, duplicate prevention, section composition, timer behavior, scoring denominator, exemption handling, authenticity labeling, provenance display.

**Decision:** Establish precise mock-exam rules before implementation (specified in `CONTENT_QUALITY_PLAN.md` §9): mocks assembled from existing papers (not official); configurable section composition and time; per-section timers; duplicate prevention by question ID; scored as earned/scorable-denominator; exempt items never in the denominator; always labeled "tự tổng hợp / assembled from practice papers — not an official paper"; provenance displayed per source item.

**Consequences:** Rules define assessment fairness; mislabeling a mock as official would break the honesty rule.

**Decision point:** Phase C (mock exams), before the mock-exam feature is built.

**Evidence:** `PRODUCT_SPEC_V1.1.0.md` FR-5; `CONTENT_QUALITY_PLAN.md` §3/§9.

---

## DP-11 — Performance budget values (SETTLED — agent recommendation, not pending user input)

**Status:** Settled agent recommendation (approved planning decision). The user delegated this to the agent; no fresh user decision is required.

**Context:** The user did not specify numeric budgets.

**Decision:** Adopt the measurement-first approach: establish baseline on reference devices (desktop + low-end Android), then set budgets from measured values rather than arbitrary thresholds. The provisional budgets in `PERFORMANCE_AUDIT.md` (§3) are placeholders, not commitments. Do not claim Node RSS proves browser RSS; do not optimize based solely on file size or arbitrary RAM limits.

**Consequences:** Arbitrary budgets risk over/under-engineering; measurement-first is evidence-based but requires device access (DP-04 for Android).

**Decision point:** Phase A, after baseline measurement (P-1).

**Evidence:** `PERFORMANCE_AUDIT.md` §3.

---

## Decision log (status and decision need)

| ID | Decision | Status | Decision needed by (if owner action) | Rationale recorded |
|---|---|---|---|---|
| DP-01 | PR #90 close-as-abandoned recommendation | Owner recommendation only (not closed by this PR) | Before docs PR merge | — |
| DP-02 | Windows distribution & signing route | Pending owner input (spending/credentials) | Phase D, before `.exe` build | — |
| DP-03 | Windows framework (Tauri conditional) | Settled conditional engineering recommendation | Phase D, before Windows pipeline | Prototype + storage-migration verification required |
| DP-04 | Android device model/version/RAM | Pending owner input (info) | Phase A baseline & Phase D Android | — |
| DP-05 | Cloud sync deferred beyond v1.1.0 | Settled; deferred, not pending for this release | Subsequent roadmap | — |
| DP-07 | CEFR default levels | Settled agent recommendation (B2 + C1 default) | Phase C vocabulary | Evidence-based; no fresh user decision |
| DP-08 | English-definition style | Settled agent recommendation (learner's-dictionary style) | Phase C vocabulary | — |
| DP-09 | External exams deferred; IELTS Writing excluded | Settled agent recommendation | Phase C content | Deferred beyond v1.1.0 |
| DP-10 | Mock-exam rules | Settled agent recommendation | Phase C mock exams | — |
| DP-11 | Performance budgets | Settled agent recommendation (measurement-first) | Phase A after baseline | Provisional budgets, not commitments |

---

**End of decisions pending.** Related: `ROADMAP_V1.1.0.md`, `RISK_REGISTER.md`.
