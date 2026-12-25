# Chuyên Anh — v1.1.0 Decisions (revision 2)

**Product:** Chuyên Anh — offline flashcard and grade-10 specialised English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Source:** PR #102 planning package (`arena/f399620a-chuyen-anh`, not modified). Corrections and this revision: PR #103 (`arena/fd7bda2b-chuyen-anh`), `docs/v1.1.0/`. Status: planning only. No production change.

Entry types, each labelled:

- **USER DECISION** — stated by the owner (answer number cited).
- **AGENT DECISION** — delegated to the coding agent (answers 67, 79). Evidence is cited and the gate is named.
- **OWNER INPUT NEEDED** — the owner must decide, and the entry says what it blocks. Only items that block work are owner-input entries. Anything that does not block work has a default that applies if the owner does not answer.
- **RESOLVED BY EVIDENCE** — a former owner question answered by research or measurement.

**Source-coverage note (rev 4):** owner answers 2–38 are not in the supplied record. Answer 80 was supplied as a question with no answer. Nothing is attributed to either. Answers 39–79 are recorded verbatim in `evidence/OWNER_ANSWERS_RECORD.md`. Answers 58, 63, 66 and 70 ARE recorded and mapped in the traceability matrix. The D > C > A selection is recorded without descriptions (DP-27).

---

> **Labels used in this package.** *Owner decided*: the owner answered (see `evidence/OWNER_ANSWERS_RECORD.md`). *Owner requirement*: a recorded owner answer or standing instruction. *Delegated*: the owner asked the agent to research and decide; the result is still a proposal until its evidence is recorded. *Proposal*: an agent recommendation that the owner has not approved; it is not a product commitment. *Unanswered / unresolved*: a question with no answer; nothing is inferred.

## Summary table

| ID | Decision | Type | Status (rev 2) | Blocks | Default if unanswered |
|---|---|---|---|---|---|
| DP-01 | PR #90 | USER | Keep open, as it is | nothing | Remains open and unmodified |
| DP-02 | Windows signing route and spend | OWNER spend | Research done; spend needs approval | Public signed Windows release only | Unsigned internal builds with SmartScreen disclosure; no spend |
| DP-03 | Windows framework (Tauri 2) | AGENT | Conditional on Windows prototype (D0) | Windows pipeline (D3) | Tauri 2; Electron only if WebView2 limits are measured |
| DP-04 | Android device model, OS, RAM | OWNER info | **Target device: Redmi 13C, 4 GB RAM (owner answer, 2026-12-24). Android version / API level are still unknown and must be requested from the owner whenever a gate needs them** | Device-specific acceptance only | Never assume an API level or a RAM figure; acceptance is recorded against the device actually inspected |
| DP-05 | Accounts and opt-in sync in scope | USER scope; AGENT design | In scope; mandatory-gated (DP-19) | F gates | Per-class sync rules (DP-23) |
| DP-05a | Exam-result sync | RESOLVED BY EVIDENCE + AGENT | Resolved (rev 2): see entry | nothing | Scores and history synced under sync opt-in; item answers under a separate toggle, off by default |
| DP-06 | (consolidated into DP-02) | — | — | — | — |
| DP-07 | CEFR default learning levels (answer 67, delegated) | AGENT analysis | Open: B2 + C1 is the shipped baseline, not an approved final decision; recommendation after CQ-01 evidence | C2 default change only | Current shipped default (B2 + C1) |
| DP-08 | Simple definition + advanced usage note | USER (answer 65); OWNER source choice (recorded 2026-12-20) | **In scope, split:** definitions authored from the **WordNet database** (`wordnet-db` 3.1.14, WordNet 3.1 files, WordNet 3.0 licence text) with per-sense provenance, **only where sense identity is provable — 2,461/8,928 = 27.6%**; the usage-note half and the unprovable senses stay **BLOCKED** with their prerequisite named (`defs_now_notes_blocked`) | C2 | Definitions ship from WordNet; usage notes are not written until a source-backed or explicitly editorial pass exists |
| DP-09 | IELTS, TOEFL, VSTEP in scope | USER scope; AGENT feasibility | In scope; gated by C7 | C7/C8 content | Metadata and links only |
| DP-09a | External-exam sources and rights | RESOLVED (research) + OWNER confirmation | Candidate sources recommended; owner confirms only rights they hold | C8 content for a given source | Link-only for every source |
| DP-10 | Mock modes (three) | USER (answer 60) | In scope | C5 | — |
| DP-11 | Performance budgets | AGENT | Measurement-first; provisional | B5 | Provisional budgets, reported not enforced |
| DP-12 | Single file vs modular | AGENT by benchmark | **Resolved by B6 evidence (2026-12-09): see entry.** Single file through v1.1.0; data-delivery options rejected for this release with the condition for revisiting | B6 | Single file |
| DP-13 | JavaScript vs TypeScript | AGENT by evaluation | **Resolved by B6 evidence (2026-12-09): see entry.** JavaScript for v1.1.0; TypeScript not adopted because no benefit was shown on any measured axis against a concrete migration cost | B6 | JavaScript |
| DP-14 | Native packages per platform | AGENT; OWNER spend | Feasibility and non-distributable prototypes allowed now | D5 | Targets recorded as not shipped |
| DP-14a | Apple Developer enrolment | OWNER spend | Research and non-distributable prototypes allowed; enrolment needs approval (rev 2) | D5 macOS/iOS public distribution | No enrolment; macOS/iOS not shipped |
| DP-15 | Auto-update: notify, user installs | USER (answer 44) | Decided | — | — |
| DP-16 | Exam Engine profiles | USER (answer 59); AGENT design | In scope | C4 | — |
| DP-17 | UX prototype direction (answer 69) | USER requirement; OWNER decision (recorded 2026-12-18) | **DECIDED: prototype A approved for exam setup.** Every other major flow needs 2–3 prototypes plus comparative task and accessibility benchmarks first; once the benchmarks exist the agent selects a direction autonomously on that evidence | B1, B2 | Exam setup proceeds on prototype A. No other flow may enter B2 on a single unbenchmarked prototype |
| DP-18 | Gamification and personalisation controls | USER (answers 71–73); AGENT defaults | In scope; defaults off | E1 | Defaults off |
| DP-19 | Release-blocking status of E and F | OWNER decision (recorded 2026-12-18; **amended 2026-12-24**) | **AMENDED 2026-12-24: F moves to a named v1.1.x update (v1.1.0 local-only, sync off); E1/E2 leagues deferred to v1.1.x; C2/C3 deferred to v1.1.1; C7/C8 link-only in v1.1.0; A–D release-blocking** | Release gate; roadmap §7, §10.3 | The 2026-12-18 split is kept below as history. The 2026-12-24 amendment (owner answers OWNER-1, -2, -5, -6, PR121_COMPLETION_PLAN §11) supersedes its F and C-content parts |
| DP-20 | Answers 2–38 (not supplied) and answer 80 (question supplied, no answer) | OWNER | 2–38 unavailable; 80 unanswered; answers 58, 63, 66, 70 are recorded | Rows marked UNAVAILABLE in the traceability matrix | Not inferred |
| DP-27 | Meaning of the D > C > A selection | OWNER clarification | UNRESOLVED; descriptions of A, C, D not supplied | Nothing blocked; priority statement applied as recorded | Engineering priority statement applies; no mapping invented |
| DP-28 | Owner requirement vs agent proposal | AGENT classification; OWNER approval for optional proposals | Classification in PRODUCT_SPEC §9; optional proposals await approval | Proposal-only features | Not built unless approved |
| DP-21 | Stress tests (76); migration precondition (77) | USER (declined) | Decided; rev 2 clarifies gates | — | — |
| DP-22 | Structure (78); agent prototyping (79) | USER | Decided | — | — |
| DP-23 | Sync conflict rules per data class | AGENT (rev 2) | Recommendation; gate F0 prototype | F2 | Per-class rules below |
| DP-24 | Scheduler replacement | AGENT (rev 2) | Post-release unless evidence exists | E4 | No scheduler change |
| DP-25 | Telemetry retention wording | USER instruction | Decided: keep corrected text; no scheduled purge | — | — |
| DP-26 | School field and school filter | AGENT proposal (rev 2) | Proposal only; not a requirement | C1 schema, C6 filter | Optional field; no school filter unless the metadata exists |
| DP-28 | Requirement vs proposal classification | AGENT; OWNER approval for optional items | Classified (see section) | Proposal features | Not built unless approved |
| DP-29 | Desktop and cloud as one product (clarification 2) | OWNER decision (recorded 2026-12-18) | **DECIDED: one product across Web, Android and Windows; offline-first; accounts optional; sync opt-in** | B3, D2, D3, F1, F2 | Offline-first is the baseline: no feature may require an account or a network round-trip to do its job |
| DP-30 | Meaning of v1.1.0-dev1 (clarification 3) | OWNER | ANSWERED | Build identity of the current tree | None; see section |
| DP-31 | Phrase bank vs no-new-headwords (answer 66) | OWNER | CONFIRMED (2026-12-03) within stated limits | CQ-03 | Phrase entries only; no headwords |
| DP-32 | Phonetic-gloss deletion rule (answer 64) | OWNER | CONFIRMED (2026-12-03) within stated limits; option D not applied | CQ-02 | Deletions logged |
| DP-33 | Focus restoration on in-place redraws (PR #120 review) | AGENT | CLOSED for Settings (2026-12-14) | E1 exit quality | Study-config controls remain |
| DP-34 | Pronunciation feature (Speaker button) | OWNER | **DECIDED — KEEP** (owner, 2026-12-24) | v1.1.0 scope | Retained in v1.1.0 as shipped: opt-in, off by default, local-only. Existing agreed scope only; no added scope |
| DP-35 | Pixel sampler parses colours on its own | AGENT | OPEN (recorded 2026-12-14) | A11Y gate fidelity | Kept; documented limitation in the gate |
| DP-36 | Pages serves two channels from one site (stable at root, beta under `/preview/`) | OWNER | ACCEPTED (2026-12-15) | Deploy workflow | Implemented; root keeps retiring pre-DP-36 names |
| DP-37 | What the exam practice clock may and may not claim | AGENT | DECIDED (2026-12-15) | DEF-02, EX-08 | Derived duration, derived section pacing, silent tick, hidden still expires |
| DP-38 | Archive payload interning: what is compressed, and what a damaged block must do | AGENT | DECIDED (2026-12-16) | PERF-01 | Intern nine repeated prose fields; refuse a damaged envelope; accept a plain array |
| DP-39 | Phase A exit scope: A2.3 (manual AT) and A2.4 (touch) | OWNER decision (recorded 2026-12-20) | **DECIDED: accept as deferred to a named v1.1.x update; Phase A engineering exit accepted and Phase B's entry gate opened.** Both rows stay marked **unperformed** | Phase A exit, Phase B entry | Neither is ever simulated or claimed; they are carried as a named deferral, not as a pass |
| DP-40 | Phase D toolchain: how to attempt Bubblewrap/PWABuilder and the native builds | OWNER decision (recorded 2026-12-20) | **DECIDED: bounded isolated local install first (npm for Bubblewrap/PWABuilder, pip where relevant); rustup/apt/Windows fall back to native GitHub Actions runners** | D0, D1, D2, D3 | No spending, no signing credentials; a local attempt that does not stay inside its bound is abandoned rather than extended |

---

## DP-01 — PR #90: keep open (USER DECISION, recorded)

**Status:** Decided. Owner answer, verbatim: "Keep it as it".
**Action:** PR #90 stays OPEN and unmodified. No close, no merge, no branch change from any planning PR.
**Technical context (informational):** PR #90 (head `arena/fc6ec3be-chuyen-anh`, `b609997`) is OPEN, `mergeStateStatus: DIRTY`. Its intent is covered by merged PR #91 (`d9731a2`). Its diff is not redundant with `main`: 24 files, 186 insertions, 1,667 deletions. It removes release-gate functions from `scripts/app_release_gate.py`, hardcodes `version == 'v1.0.0'`, and deletes `audit/v100/stable-rebuild/` evidence. Any future merge needs a separate review (risk R-01).

---

## DP-02 — Windows distribution and code-signing route

**USER INPUT:** answer 40D (agent proposes the executable type after comparison); answer 41 (native packages across platforms where feasible; `.msi` sub-question not explicitly answered; `.msi` evaluated under standing correction F); 42 (agent determines OS compatibility after checking the framework); 43 (research code signing first; costs documented before spending).

**AGENT RESEARCH (rev 2):**
- Build outputs with Tauri 2: NSIS `-setup.exe` (objective; cross-buildable from Linux or macOS). WiX `.msi` is evaluated (PL-06; Windows host only). A portable build is an agent proposal only.
- Minimum OS: Windows 10 (Tauri 2 platform table). WebView2 is preinstalled on Windows 11; older systems install it through the installer (bootstrapper needs internet; an offline installer is much larger). Windows 10 install testing is needed before the floor is claimed.
- Signing options (costs as previously cited; re-verify before purchase): Microsoft Store MSIX (free individual registration; Store re-signs); Azure Artifact Signing (about USD 10/month, eligibility restricted); OV certificate (about USD 200–400/year); EV certificate (about USD 300–600/year; no instant SmartScreen bypass since 2024); unsigned (USD 0; SmartScreen warning, must be disclosed). Certificates are limited to 459 days since 2026-02-27.

**What is allowed now (no owner approval needed):** a Windows prototype, NSIS and portable builds from a local build (prototype only; no release), unsigned internal test builds with SmartScreen disclosure.
**What needs owner approval:** any purchase, any signing credential, any public signed release.

**OWNER INPUT NEEDED (blocks public signed release only):** choose the signing route when the release is near. Default: unsigned release with disclosure, or Store distribution if the owner chooses it.

---

## DP-03 — Windows desktop framework (AGENT DECISION, conditional)

**Decision (provisional):** Tauri 2 with WebView2.
**Gate:** D0 Windows prototype builds and runs the app offline; the D3 install, launch, and uninstall tests pass on a tested Windows version.
**Fallback:** Electron only if a measured WebView2 limitation blocks the app; WebView2-native only if the Rust toolchain is judged unacceptable for CI.
**Risk:** the Rust toolchain adds CI complexity (R-07).

---

## DP-04 — Android test device (target known, API/RAM still OWNER INPUT NEEDED)

**OWNER INPUT (recorded 2026-12-18):** the target device is a **Redmi 13C**.
**Still missing:** the Android version (API level) and the RAM. Neither may be assumed, and both must be requested from the owner as soon as a gate needs them — package minimum SDK, TWA target, and the memory/performance acceptance all read them.
**Blocks:** only device-specific performance baseline and Android package acceptance. Web work, the TWA build, and the desktop work are not blocked.
**Default:** acceptance on the Redmi 13C actually inspected, with the model, API level and RAM recorded in the test report rather than guessed.

**OWNER WAIVER (PR #121 completion, owner answer to the device question):** device acceptance on the Redmi 13C is **waived** for v1.1.0. This covers P2-02 (device performance budgets), P2-06 and P4-02 (Android install and offline test on the device). The waiver is a recorded owner decision, not a measurement: **no device run exists, none is claimed, and the device gap must be named in the release notes** (`docs/v1.1.0/RELEASE_NOTES_V1.1.0_DRAFT.md`). Release readiness stays **NOT READY** (`docs/v1.1.0/RELEASE_READINESS_CONCLUSION.md`). The waiver does not supply the API level or RAM, which stay unknown and must not be assumed.

---

## DP-05 — Accounts and cloud sync: IN v1.1.0 SCOPE (optional, opt-in)

**Status:** In scope. Release class: mandatory-gated (DP-19 owner decision; roadmap §7). Gating is allowed; deferral is not.

**USER DECISIONS:**
- Answer 48: accounts are not mandatory; sign-in exists only for sync.
- Answer 50: reuse the existing Supabase and Vercel infrastructure, after an audit, with a clear rollback.
- Answer 51: sync covers all meaningful user data.
- Answer 53: export all data; delete account and cloud data; sign out of all devices; sync status and history.
- Answer 54 (privacy principles): no real name or date of birth unless needed; no answer content or looked-up words sent without a published purpose and appropriate consent; users can view, export, delete; diagnostics opt-in and default off; strict access control on account data.

**AGENT DECISIONS:**
- Sign-in: methods chosen by agent research (answer 49E; ACC-02). Email, Google and passkey are candidates, not decisions. Validate against the current Supabase Auth documentation before building (`(unverified)`).
- Conflict handling: per data class (DP-23). Last-write-wins is **not** the universal strategy. Corrects the earlier rule that LWW by `updatedAt` was the candidate.
- Local-first: local storage is authoritative when sync is off, paused, or failing.

**Gate:** F0 prototype (data model and two-device tests) before F2 implementation; F5 infrastructure audit before any cloud write path ships.

---

## DP-05a — Exam-result sync (RESOLVED BY EVIDENCE + AGENT, rev 2)

**Question (previous revision):** should exam results and history be synced at all? It was left open.

**Resolution:** answer 51 already covers "all meaningful user data", and exam results and history are meaningful user data. The fundamental question is therefore answered. Answer 54 adds a limit for answer content.

- **Synced under sync opt-in (with category disclosure):** attempt ID, exam profile, date and time, section scores, total score, scoring-policy version, timing used, mode and filters used. These are learning records.
- **Synced only under a separate toggle, off by default:** per-item answers, written responses, and any free text. Answer 54 requires explicit consent for answer content.
- **Never synced:** embedded exam content (read-only), telemetry, real name, date of birth.

**Genuine limitations, documented, not owner questions:**
- Written responses can contain personal information; the separate toggle and deletion path (answer 53) are the mitigation.
- Scores from unofficial or unverified papers must be labelled as application-calculated when synced, so another device cannot mistake them for official results.

**Owner override:** the owner may narrow this at any time; the default above applies until then. It does not block F0 or F2 work.

---

## DP-06 — (consolidated into DP-02)

---

## DP-07 — CEFR default learning levels (answer 67, delegated; OPEN)

**Status:** open. B2 + C1 is the shipped baseline. It is not an owner-approved final decision.
**Evidence (probe `evidence/audit/audit_probe_results.json`):** 8,928 senses; evidence classes source_supported 3,174, disputed 2,238, editorial_estimate 1,846, cross_validated 1,670; 1,945 need independent validation.
**Agent recommendation (pending evidence):** keep the baseline; review the 2,238 disputed and 1,846 editorial senses before any change (TASK CQ-01). A C2 default change requires the same evidence.
**Gate:** Phase C2 before any default change (answer 67).

---

## DP-08 — English definitions: simple definition AND advanced usage note

**USER DECISION (answer 65):** each sense has a simple English definition and an advanced usage note.
**AGENT STYLE:** learner's-dictionary style. The advanced note covers register, collocations, common errors, and exam relevance; sourced or labelled editorial.
**Preserve:** valid Vietnamese glosses are not destroyed. Invented phonetic substitutes are removed or flagged, never replaced by invention (answer 64).
**Gate:** Phase C2, before editing definitions at scale. No new headwords.

---

## DP-09 — IELTS, TOEFL, VSTEP: IN v1.1.0 SCOPE (gated)

**USER DECISIONS:** answer 55 (IELTS Academic and General Training; research TOEFL, VSTEP and similar exams); answer 56 (four IELTS skills; simulation mode; drop Writing if it cannot be done reliably, and state why); answer 57 (for copyrighted material, metadata and source links are acceptable where redistribution is not permitted); answer 59 (a separate profile per exam system).

**AGENT FEASIBILITY (C7):** content availability and redistribution rights, validity, scoring reliability, feedback quality, copyright, cost, maintenance. Sources recommended in DP-09a.
**IELTS Writing (rev 2):** excluded unless reliable scoring or feedback can be justified. Automated writing scores are never presented as authoritative. The C7 report records the exact reason and the alternative (for example, guided self-assessment with model answers from the official samples, labelled as such).
**Gate:** C7 report before any external content is added.

---

## DP-09a — External-exam sources and rights (RESOLVED BY RESEARCH; owner confirms only rights it holds)

**Separation (rev 2):**
- **Approved scope (USER):** IELTS Academic and General Training (four skills, simulation); TOEFL; VSTEP; other exams only when feasible (answers 55–59).
- **Sources and distribution rights (RESEARCH):** the agent researched candidate sources; each is classed by its rights position.

| Exam | Candidate source (research, accessed 2026-12-03) | Official? | Distribution position (agent recommendation) |
|---|---|---|---|
| IELTS | ielts.org "sample test questions": Academic and General Training, all four skills, answer keys, transcripts, Writing samples with examiner comments | Yes (IELTS owners) | Link and metadata only; redistribution terms not verified |
| IELTS | British Council IELTS familiarisation test and IELTS Ready (free account) | Yes | Link only; account terms not reviewed |
| IELTS | Cambridge IELTS sample papers | Yes (publisher) | Link only; copyright held by publisher |
| TOEFL | ETS TOEFL iBT free practice test, practice sets (Reading, Listening, Writing, Speaking), paper-edition test zip | Yes (ETS) | Link only; ETS terms not verified for redistribution |
| VSTEP | University-published sample tests (for example Cần Thơ University, which is local to the user; Hà Nội University of Languages and International Studies; Đồng Tháp University) | Institution-published; not the ministry | Link only until each institution's terms are confirmed |
| VSTEP | Commercial collections (for example a 20-mock-test book) | Publisher-published | Not used: copyright and provenance unclear |

**What the owner confirms (DP-09a, non-blocking):** only where the owner holds a licence or written permission for a specific source. Otherwise every source is link-only. The agent does not seek permission on the owner's behalf and does not spend money to acquire materials.

**Unverified:** IELTS moved to computer delivery in 2026 according to a third-party summary; this was not checked against an official notice and does not change the scope decision.

---

## DP-10 — Mock-exam composition (USER requirement: three modes)

**USER DECISION (answer 60):** three modes, all required: (1) random questions from multiple papers; (2) composition by skill and difficulty; (3) composition preserving the authentic structure and ratios of a real exam.
**AGENT RULES (all three):** source question IDs; no duplicate question within a mock; per-section timing; score as earned over the scorable denominator; exempt items excluded from the denominator; labelled "tự tổng hợp / assembled from practice papers — not an official paper"; provenance per item (`CONTENT_QUALITY_PLAN.md` §9).
**Gate:** Phase C5 before the feature ships.

---

## DP-11 — Performance budgets (AGENT DECISION, measurement-first)

**Status:** Provisional. Budgets in `PERFORMANCE_AUDIT.md` are placeholders, reported, not enforced.
**Evidence added (rev 2):** data payload breakdown and parse cost (`evidence/benchmarks/results/payload_breakdown.json`); cold ready median 832 ms (p95 945; committed baseline, n=10) and 1121.5 ms (p95 1262) in an earlier run; the environments differ.
**Rules:** do not claim Node RSS proves browser memory; do not optimise on file size alone; set budgets from measured desktop and low-end device values.
**Gate:** Phase B5.

---

## DP-12 — Architecture: single file vs modular source (AGENT DECISION by benchmark)

**USER INPUT:** the owner's architecture answer allows multiple modules or files (product table; answer 39 asks the agent to research and propose; answer 47 asks the agent to decide on performance, offline, and deployability grounds).

**EVIDENCE (rev 2):** 97.0% of `index.html` is embedded data (vocabulary 55.7%, exam 38.3%, phrases 2.9%); 2.6% is the application script. Parsing the embedded JSON takes a median of about 51 ms (sum of block medians) in desktop Chromium, against cold ready of about 820–1,120 ms. The remainder is not decomposed yet.

**Consequence:** modularising code does not address the measured payload, and the code-parse cost is small. A structural change needs a measured benefit that is not yet shown.

**Provisional decision:** keep the single file through Phase B. Re-open only with B6 evidence. The B6 benchmark must include data-delivery options (lazy-loaded data, service-worker-cached data chunks), because these address the payload directly. Those options change the offline and single-file contract, so they need the static-app rule update and an explicit justification.

**Gate:** B6, before any production restructuring.

---

## DP-13 — Language: JavaScript or TypeScript (AGENT DECISION by evaluation)

**USER INPUT:** answer 46: TypeScript for suitable modules if the agent shows benefit and migration cost.

**Evidence (rev 2):** no build step exists; the application script is 2.6% of the payload, so type-checking would cover a small part of the bytes but the largest logic surface. TypeScript would need a build step and a runtime-neutral output. No TypeScript benefit has been measured in this revision.

**Provisional decision:** no TypeScript in Phase B. Re-evaluate in B6 if a modular build is adopted. Type checking through JSDoc and `tsc --noEmit` is a lower-cost option to evaluate there.

---

## DP-14 — Native packaging across platforms (AGENT DECISION; OWNER approves spend)

**USER INPUT:** answer 41 (native packages across platforms where feasible); answer 45 (agent chooses the Android product with lowest RAM and highest stability); answer 43 (research cost first).

| Platform | Product | Build host | Notes | Cost or gate |
|---|---|---|---|---|
| Android | TWA APK/AAB (Bubblewrap or PWABuilder), recommended | Any | Reuses the web app; Chrome updates the engine | USD 25 one-time Play fee; eligibility; HTTPS and assetlinks; owner approval to publish |
| Android (alt.) | Tauri 2 Android | Any with SDK and NDK | Native wrapper; heavier | Only if TWA is blocked (D6) |
| Windows | NSIS `.exe` (objective); WiX `.msi` (evaluated); portable (proposal) | `.msi` on Windows; `.exe` cross-buildable | Tauri 2; WebView2 | DP-02 |
| macOS | `.app` / `.dmg` | macOS with Xcode | Notarisation needed outside the App Store | DP-14a |
| Linux | AppImage, `.deb`, `.rpm` | Linux | webkit2gtk-4.1; unsigned by default | No cost |
| iOS | IPA | macOS with Xcode | Developer membership; provisioning; highest maintenance | DP-14a |

**Decision points:** Phase D, per platform, before its pipeline is built.

---

## DP-14a — Apple Developer enrolment (OWNER spend; research allowed now) (rev 2)

**Change from previous revision:** the previous entry blocked all Apple work. Revised.

**Allowed now without approval:** research on requirements; a feasibility write-up; non-distributable prototype builds on a macOS host if one is available; an unsigned local test build.
**Requires owner approval:** enrolling in the Apple Developer Program (listed at USD 99/year; `(unverified)` current terms, re-verify before any spend); notarised or public distribution; iOS provisioning and distribution.
**Blocks:** D5 macOS and iOS public distribution only.
**Default:** no enrolment; macOS and iOS recorded as not shipped with reasons.

---

## DP-15 — Automatic updates: notify, user downloads, install after permission

**USER DECISION (answer 44):** the app notifies; the user downloads; the app may install only after the user grants permission.
**AGENT SPEC:** SHA-256 verification before install; no silent installation; a failed or interrupted update does not leave the app unusable; per-platform rollback path. Web: service-worker lifecycle. Android: website updates need no new package; wrapper updates do. Windows: notify, download, then install on permission.
**Gate:** Phase D4 (release-blocking).

---

## DP-16 — Exam Engine profiles (USER requirement, AGENT design)

**USER DECISION (answer 59):** one Exam Engine serving multiple exam systems; scoring, timer, question types, and grading policy are separate per profile. Examples: Chuyên Anh grade 10 (sections per entrance exam), IELTS Academic (Listening, Reading, Writing, Speaking), IELTS General Training (its own structure), VSTEP and TOEFL (format as verified). Profiles are not one shared scoring system.
**AGENT DESIGN:** declarative profile records (sections, question types, timer policy, scoring policy, exemption rules, provenance requirements). The existing `gradeExamQuestion` stays the protected path for Chuyên Anh; new profiles sit beside it.
**Gate:** Phase C4 (engine core) before a second profile is added (C8).

---

## DP-17 — UX prototypes and redesign direction (AGENT PRODUCES; OWNER CHOOSES)

**USER DECISIONS:** answer 69: the agent proposes 2–3 prototypes to reduce scrolling; answer 68: keep Classic and Studio, redesigned.

**Built and measured (rev 2):** three interactive prototypes of the exam setup screen (`docs/v1.1.0/evidence/prototypes/`): stacked form (A), two-column (B), stepper (C). Identical controls and content; placement of explanatory content is the same (below the controls). Measured with the same two tasks at 390×844 and 1280×800 (`evidence/benchmarks/results/prototype_tasks.json`):

| Prototype | axe WCAG 2.2 AA violations | Interactions per task | Keyboard-only completes | Scroll needed (both viewports) |
|---|---|---|---|---|
| A stacked form | 0 | 3 | yes (7–8 key presses) | 0 px |
| B two-column | 0 | 3 | yes (10–11 key presses) | 0 px |
| C stepper | 0 | 6 | yes (16–17 key presses) | 0 px |

**Interpretation and limits:** these are structural measurements (n = 1 per configuration), not user studies, and not timing benchmarks. Manual keyboard and screen-reader testing is not covered and is still required (B4). Scroll depends on where explanatory content sits. An exploratory run (not saved as a results file) placed the same content above the controls: scroll needed then ranged from 396 to 1,060 px across the three layouts.

**AGENT RECOMMENDATION:** prototype A for exam setup (fewest interactions, equal scroll, lowest keyboard effort). Keep the stepper as an optional mobile flow only if the owner wants guided steps.

**OWNER INPUT NEEDED (blocks B2 for the exam setup screen only):** choose A, B, C, or a combination. Default: prototype A.

---

## DP-18 — Gamification and personalisation controls

**USER DECISIONS:**
- Answer 71: rewards follow genuine recall, not answer volume; animation is purposeful, not decoration.
- Answer 72: no over-gamification. No rewards for spamming practice; no daily-streak pressure; XP not shown as a skill level. Each component has its own toggle.
- Answer 73: personalisation may go deep (forgetting, recurring mistakes, false mastery, scheduler changes), but any change needs evidence that the new scheduler is better, and the learner keeps control.

**AGENT DECISION:** each component is independently toggleable; defaults off unless evidence supports on.
**Limit:** no real learner-usage data exists in the repository (DP-24).
**Gate:** Phase E1 (toggles) and E3 (signals).

---

## DP-19 — AMENDMENT (OWNER, 2026-12-24): scope moved to named v1.1.x updates

The owner answered the PR #121 completion-plan questions on 2026-12-24 (`docs/v1.1.0/PR121_COMPLETION_PLAN.md` §9 and §11). These answers change DP-19 as follows. The 2026-12-18 decision text below is kept unchanged as history.

- **F1–F5 (accounts, sync, account controls, privacy and consent, infrastructure audit): DEFERRED to a named v1.1.x update.** v1.1.0 ships local-only with sync off (OWNER-5b). F0 remains DONE as a simulation only. Nothing in v1.1.0 writes to a cloud service.
- **E1 and E2 leagues (GM-01): DEFERRED to a named v1.1.x update** (OWNER-1a). The other E1 and E2 components stay in v1.1.0 and E1/E2 remain PARTIAL until the owner decides the leagues question.
- **C2 and C3 (usage notes, definitions, explanations, licensed audio, transcripts): DEFERRED to v1.1.1** with the named deliverables and acceptance in plan §11.2 (OWNER-6). Phase C is PARTIAL and is never reported as complete while they are open.
- **C7 and C8 (IELTS, TOEFL, VSTEP): kept in v1.1.0 as metadata and external links only** (OWNER-6). No content is redistributed. The feasibility report is P2-05.
- **Manual accessibility layers (A2.3 manual AT, A2.4 touch, B4 manual): DEFERRED to a named v1.1.x update** with release notes stating they were not performed (OWNER-2b). No WCAG conformance claim is made.
- **Release-blocking set after the amendment:** A, B, C1–C6 (C2 and C3 as deferred above), D1–D4. F is not release-blocking for v1.1.0 (local-only). E is release-optional. D5 is optional and recorded as not shipped (DP-14, DP-14a).

This amendment is recorded so that the matrix, the roadmap (Phases C, E, F, §7 and §10.3) and the release criteria can be checked against it. Until those documents are aligned, the release-readiness gate cannot be evaluated.

## DP-19 — Release-blocking status of Phases E and F (DECIDED BY THE OWNER, 2026-12-18)

**Context:** answers 1 and 73 list personalisation and gamification improvements as goals.

**Owner decision:**
- Release-blocking: **A, B, C, D** (A–D).
- Release-optional but **fully implemented**: **E1–E3** — E may be left out of a release only with owner approval, and is built in full either way.
- Mandatory-gated: **F1–F5** (accounts and sync).
- Post-release: **E4** (scheduler change), per DP-24.

**What the recommendation (below) still records:** the reasoning that produced the split, kept so the decision can be re-read against it.

**Recommendation that the decision adopted (roadmap §7; revised in revision 4):**
- Release-blocking: A, B, C1–C6, D1–D4.
- Mandatory-gated (in scope; deferral not allowed by owner instruction): C7–C8 (IELTS, TOEFL, VSTEP), F1–F5 (accounts and sync).
- Optional (owner may approve shipping v1.1.0 without them): D5, E1–E3.
- Post-release: E4 (scheduler change).

**Conflict found in revision 4:** the rev-2 recommendation placed C7–C8 and F1–F5 in a class that could move to v1.1.x. That contradicts the owner instruction that sync, IELTS, TOEFL and VSTEP are in v1.1.0 scope (gating allowed; deferral not). The recommendation above removes that deferral. The owner still decides whether E1–E3 and D5 are release-blocking.

**Justification:** the core learning product is offline and needs neither accounts nor sync. F carries the highest privacy and infrastructure risk; E4 cannot be justified without learner data (DP-24). Marking every feature as blocking would couple the core release to unproven or infrastructure-dependent work. No feature is removed from scope.

**Decision needed:** confirm or change the split before the release-readiness gate (roadmap §10.3). **Default if unanswered:** the recommended split applies.

---

## DP-20 — Answers not in the supplied record (OWNER INPUT NEEDED; does not block planning)

- **Answers 2–38:** not in the supplied record. Nothing is attributed to them and no value is inferred.
- **Answer 80:** the question was supplied; no answer was given. Nothing is inferred.
- **Answers 58, 63, 66, 70:** RECORDED. They are no longer part of this item.
- **Action:** the owner supplies answers 2–38 and 80 if they exist. Rows marked UNAVAILABLE in the traceability matrix stay so until then.

---

## DP-21 — Items the owner declined or did not approve

- **Answer 76 (extra test scenarios):** the owner declined the listed stress scenarios (RAM full, storage full, network loss mid-sync, two tabs editing, very large backup import, hundreds of questions, many-hour sessions, abrupt close during save). They are not requirements. Narrowly scoped functional tests for each approved feature are still required.
- **Answer 77 (migration as merge precondition):** the owner declined making v1.0.0 data migration a mandatory precondition for merging unrelated work. Rev 2 applies this: no migration gate. What remains required is in roadmap §8.4 (functional correctness on an empty store, export and validated import, a tested migration for each schema change this release makes, no silent deletion, rollback).

---

## DP-22 — Document structure and agent autonomy (USER DECISIONS)

- Answer 78: the nine-document structure is approved. The supporting evidence folder (`docs/v1.1.0/evidence/`) is not a planning document.
- Answer 79: the agent may choose technology and build prototypes and benchmarks, provided production is untouched.

---

## DP-23 — Sync conflict rules per data class (AGENT DECISION, rev 2)

**Replaces:** the previous candidate of last-write-wins by `updatedAt` for the whole sync scope.

| Data class | Rule | Reason |
|---|---|---|
| Review and learning events | Append-only; client-generated event ID; idempotent upload; server deduplicates by ID | Two offline devices can each record real reviews; overwriting one loses history |
| Exam attempts and results | Write-once after submission; immutable attempt ID; a correction is a new record that references the original | Results are historical records; overwriting changes what the learner did |
| Favourites and flags | Set with add and remove tombstones (add-wins for concurrent add and remove, or the rule chosen in F0) | Set semantics; last-write-wins can drop an add made on the other device |
| Scheduler state (per card) | Derived: rebuilt by replaying the review events for that card | Avoids two devices overwriting the same state |
| Preferences and settings | Per-field last-write-wins with a hybrid logical clock | Single-value fields where the last explicit choice is the right answer |
| Anything not classified above | Not synced until classified | Prevents silent overwrite |

**Gate:** F0 two-device tests (offline edits on both devices, then reconnect). Revise the table if the tests show a loss.

**Gate run (2026-12-19): PASSED — table CONFIRMED, no revision.** `tests/sync-conflict-prototype.test.mjs`
(14 tests) over `scripts/sync_conflict_prototype.mjs`, verdict in
`docs/v1.1.0/evidence/f0-conflict-prototype.json`: 6 two-device offline scenarios, **0 losses under these
rules**, **6 losses under universal last-write-wins** (the control, so the scenarios discriminate),
0 convergence-property failures. The one open question this decision left to F0 — favourites: add-wins or
remove-wins on a *concurrent* add and remove — is now answered **add-wins**, tested, with a later removal
that observed the add still removing. Recorded in `ARCHITECTURE_PROPOSAL_V1.1.0.md` §7.3. This confirms the
**rules**; it is not a sync implementation (F2) and establishes no infrastructure.

---

## DP-24 — Scheduler replacement (AGENT DECISION, rev 2)

**Decision:** no scheduler replacement in v1.1.0. E4 is post-release unless its evidence exists.
**Reason:** the repository contains no real learner-usage data; an improvement cannot be shown offline by simulation alone. Answer 73 requires evidence.
**Allowed in v1.1.0:** the personalisation signals in E3, which are explainable and dismissible, and a simulation harness (E0) that compares the schedulers offline and reports the result as simulation.

---

## DP-25 — Telemetry retention (USER instruction)

**Decision:** keep the corrected privacy text; no scheduled purge. Purge happens on accepted reports, at most once an hour, as the code does. A scheduled purge is new infrastructure and is not added without a new owner decision.
**Source:** Phase A (PR #103) and the owner's instruction recorded in the session.

---

## DP-26 — School field and school filter (AGENT PROPOSAL, rev 2)

**Status:** proposal only. No owner answer was found that requires a school field. Earlier revisions listed `school` as a required metadata field and the school filter as an owner requirement; that origin could not be traced and is withdrawn as a requirement.
**Proposal:** an optional `school` field in the C1 schema, filled only where the source states it. The school filter appears only when that metadata exists for at least one paper; otherwise it is not shown. Missing values show `unknown`.
**Gate:** owner confirmation that the field and filter should exist. Until then the field is optional and the filter is not a release requirement.

---

## DP-27 — Meaning of the D > C > A selection (OWNER CLARIFICATION; UNRESOLVED)

- **Recorded:** the owner selected `D > C > A`.
- **Not in the supplied record:** the descriptions of options A, C and D, and the answer to the later clarification about whether this ordered major product reform, content expansion and quality gates.
- **Treatment:** preserved in the ledger. No mapping is applied. The engineering priority statement (stability and correctness; technical-debt reduction; architecture and modularity; performance; UX and accessibility) is applied to every workstream instead.
- **Blocks:** nothing. Do not treat the clarification as approved.

## DP-28 — Owner requirements versus agent proposals (CLASSIFICATION)

Each item is one of: **Owner requirement** (traceable to a recorded answer), **Agent recommendation** (engineering judgement, not an owner requirement), or **Optional proposal** (needs owner approval before build).

| Item | Class | Source |
|---|---|---|
| `school` metadata and school filter | Optional proposal | Not traced to a recorded answer; DP-26 |
| Separate control to disable automatic submission on timer expiry | Optional proposal | Answer 61 requires auto-submit; a separate off switch is not in the record |
| Portable Windows package as an extra format | Agent recommendation (answer 40D) | The owner delegated the executable type to the agent; the portable build is an agent proposal pending comparison |
| Default states of gamification components | Agent recommendation (defaults off) | Answer 72 requires independent toggles; the default is a recommendation |
| "No new exercise types" restriction | UNSOURCED — not adopted | No recorded answer found in the supplied record; not treated as owner-approved |
| Filter combinations (year, location, skill, question type) | Agent recommendation | Not traced to a recorded answer |
| 2020-onward archive coverage | Owner requirement | Answer 58 |

---

## DP-29 — Desktop and cloud as parts of one product (DECIDED BY THE OWNER, 2026-12-18)

- **Question supplied:** must one account share progress across Web, Android and Windows while still working offline?
- **Owner decision:** one product across **Web, Android and Windows**, **offline-first**, accounts **optional**, sync **opt-in**.
- **What follows from it:** offline study is the baseline on every platform, so no feature may require an account or a network round-trip to do its job; accounts exist only to sync, and sync exists only when the learner turns it on. It shapes F1/F2 design and the D-phase packaging order (D2 Android TWA, D3 Windows `.exe`).
- **Blocks:** nothing now that it is decided; F2 must still implement per-class conflict rules (DP-23) rather than universal last-writer-wins.

## DP-30 — Meaning of `v1.1.0-dev1` (ANSWERED BY THE OWNER, 2026-12-14)

- **Question supplied:** `v1.1.0-dev1` as the first candidate version, with no tag, release or deployment.
- **Owner answer, 2026-12-14:** *"Bump version v1.1.0-dev1."*
- **Owner answer, 2026-12-15 (supersedes the dev identity for this release):** *"The version must be exact
  `v1.1.0-beta1` for this PR."* `APP_VERSION`, the service-worker cache name, and `LATEST_PREVIEW_VERSION`
  all moved together (coupled by `tests/release-channels.test.mjs` and `scripts/validate_release_channels.py
  --check`), and no tag or GitHub release was created — the beta reaches learners through the preview path
  recorded in **DP-36**. The instruction was given together with the standing
  rules that still bind this branch (no merge before the goal time, no merge with conflicts or open findings, no
  unauthorized tag/release/production deploy — §2.1 of `HANDOFF_NEXT_AGENT.md`).
- **What that decides, and what it does not.** `v1.1.0-dev1` is the identity of the build in this tree:
  `APP_VERSION` in `src/app/core/constants.js`, the offline cache name in `service-worker.js`, the generated
  `index.html`, and the version line of `PRIVACY.md`. It is a **development** identity, not a release: no tag, no
  GitHub release, no Pages deployment, and no dispatch was created for it. `DEPLOY_HOLD` therefore stays `v1.0.0`,
  the last published stable release — a marker naming an unreleased dev build could never be satisfied, so Pages
  would stay held until someone edited the marker under pressure (`tests/test_deploy_gate.py` now pins that pairing
  instead of a literal version).
- **Release-identity coupling.** The literal now exists in exactly those places. Test suites read it from
  `tests/helpers/release_version.cjs` (Node) or from `src/app/core/constants.js` (Python), and
  `tests/static-app.test.js` fails if a version literal reappears on a version-check line, so the next bump cannot
  be half-applied.
- **Blocks:** nothing.

## DP-31 — Phrase bank expansion versus the no-new-headwords rule (CONFIRMED BY OWNER, 2026-12-03)

- **Owner confirmation, within these limits:** phrase entries may be added; vocabulary headwords may not be added; idioms and phrasal verbs take priority.
- **Owner answer basis:** answer 66A and the standing no-new-headwords rule.
- **Blocks:** nothing. CQ-03 implements this confirmed scope.

## DP-32 — Phonetic-style glosses and option D (CONFIRMED BY OWNER, 2026-12-03)

- **Owner confirmation, within these limits:**
  1. Keep Vietnamese terms that are natural and real.
  2. Delete a phonetic gloss or an invented gloss when no natural Vietnamese term corresponds to it.
  3. Do not apply the question's option D (keep standardised terms and add explanations) unless the owner selects it. It was not selected.
- **Owner answer basis:** answer 64 (the owner's own deletion rule).
- **Implementation:** CQ-02 logs every deletion with its source and can revert it. No deletion is made without the log.
- **Blocks:** nothing beyond CQ-02 execution.

## DP-33 — Focus restoration on in-place redraws (CLOSED for Settings, raised by review of PR #120, 2026-12-14)

- **Finding.** `renderView()` ends by focusing `#content`, which is correct when the learner
  changes view and wrong when they only flip a control: the element they were holding is
  replaced and focus jumps to the top of the page. CodeRabbit reported it for the four
  component switches and the signal dismiss button (`index.html` sites); both are new in this
  branch and both are fixed.
- **What is fixed here.** One action, `rerenderKeepingFocus(selector)` in `src/app/app/main.js`:
  capture the focused control by id, redraw, restore that control; if it is gone (a dismissed
  row) restore the caller's fallback, else `#content`. The switches name themselves; a dismissal
  names the row that promoted into its position, or `#signals-heading` (which gained
  `tabindex="-1"`) when the list empties. Two tests in `tests/study-signals.test.mjs` and one in
  `tests/settings-view.test.mjs` pin the choice of focus target; the focus *mechanics* are
  exercised only by the hosted browser matrix, since the Node suites use DOM shims.
- **What is NOT changed, and why it is a decision.** The same defect exists on the controls that
  shipped before this branch: `#theme-setting`, `#size-setting`, `#channel-setting`, `#keys-setting`,
  the unflag buttons and the study-config controls each call `actions.renderShell()` and lose
  focus. The language control already restores focus (`settings-view.js:136`), which shows the
  pattern was intended to be general. Converting the rest is a mechanical, low-risk sweep, but it
  touches interaction paths this PR has no tests for, and PR #120 is already large. **Owner
  choice: (A) accept a follow-up PR that migrates every in-place settings control to
  `rerenderKeepingFocus` and adds a keyboard scenario for each to `browser-learning.cjs`; or
  (B) leave them and record the accessibility defect.** Recommendation: A, before v1.1.0-beta1,
  because a keyboard learner currently loses their place in Settings on every change.
- **Resolution (2026-12-14, same branch): option A was taken, and it paid for itself.**
  `#theme-setting`, `#size-setting`, `#channel-setting`, `#speech-setting`, `#accent-setting`,
  `#telemetry-setting`, `#telemetry-clear` and the per-row unflag buttons now go through
  `rerenderKeepingFocus` instead of `renderShell`; the flagged panel heading gained
  `id="flagged-title" tabindex="-1"` so an emptied list has a landing point. Tests in
  `tests/settings-view.test.mjs` pin the target of each redraw. The gate now measures the real
  thing: `tests/a11y-wcag22-gate.cjs` carries a nine-control focus-restoration sweep on a live
  page, because a DOM shim can only observe which selector a view asked for, never where focus
  landed. Two defects the sweep exposed are fixed here rather than deferred:
  `rerenderKeepingFocus` counted `#content` — its own fallback target — as captured focus, so a
  redraw that began while the page body held focus silently discarded the caller's selector (the
  accent picker lost focus exactly this way); and the answer-feedback panel, written into an
  already-bound container, never bound its new Speaker button at all — it rendered a control that
  did nothing.
- **Still open, deliberately:** the study-config controls bind through `actions.bindStudyConfig`
  in the composition root rather than in `settings-view.js`, so their redraw policy is a separate
  change; and `#language-setting` restores focus by hand (it predates the shared action) instead
  of through it. Neither is a known defect — the gate's sweep covers both and passes.
- **Blocks:** nothing in this PR. The "E1 is complete" claim in the roadmap no longer depends on
  this item for the Settings page.

---

## DP-34 — Pronunciation ("hear the word"): DECIDED — KEEP (owner, 2026-12-24)

- **Source.** Explicit owner answer recorded in the PR #121 session on 2026-12-24, after this entry was opened 2026-12-14 with no answer.
- **Decision.** Keep the pronunciation feature, including the Speaker button, in v1.1.0. Preserve its existing scope; this decision does not authorise more.
- **Note.** An earlier draft marked this DECIDED without an owner answer; that was reverted until the owner answered.

(Original entry follows, unchanged.)

- **What was built.** An opt-in Speaker button that reads the English text already on screen —
  the headword, then its example sentence — with an accent choice (en-GB, en-US, en-AU). Off by
  default; nothing is downloaded and nothing leaves the device; the two preferences live inside
  `chuyen-anh.prefs.v1` and travel in the progress backup.
- **Why it needs a decision.** `OWNER_ANSWERS_RECORD.md` supplies answers 1 and 39–80; none of
  them asks for audio, and no requirement in `ROADMAP_V1.1.0.md` §15 names pronunciation. The
  standing owner mandate on this branch (audit, harden, and add at least two independently
  valuable features) is what authorised it, and a mandate is not an answer: the feature is
  therefore recorded as unmapped rather than retro-fitted to answer 1.
- **Why it was chosen anyway.** It is the highest-value language-learning gap the audit found that
  needs no new vocabulary data (the release is under a no-new-headwords rule, DP-31), no network
  dependency, and no scheduler evidence (DP-33/E4). It is behind a default-off switch, so
  withdrawing it costs one preference key.
- **Owner choice: (A) keep it in v1.1.0 as an unmapped feature; (B) keep it but move it to a
  v1.2.0 line so v1.1.0 stays strictly answer-mapped; or (C) remove it.** Recommendation: A,
  because the acceptance evidence already runs in CI on this branch.
- **Blocks:** nothing in this PR. It blocks the claim "every v1.1.0 feature traces to an owner
  answer" — that claim is not made in this revision.

---

---

## Decision log (summary)

| ID | Type | Status | Decision needed by | Notes |
|---|---|---|---|---|
| DP-01 | USER | Keep open | — | No action by planning PRs |
| DP-02 | USER + AGENT; OWNER spend | Research done | Before a public signed release | No spend without approval |
| DP-03 | AGENT, conditional | Provisional | D0 prototype | |
| DP-04 | OWNER info | Target Redmi 13C; API level and RAM unknown — request when a gate needs them | D2 device acceptance | |
| DP-05 | USER scope; AGENT design | In scope | F0 and F2 gates | |
| DP-05a | Resolved | Resolved (rev 2) | — | Override possible |
| DP-07 | AGENT | Settled | C2 | |
| DP-08 | USER + AGENT | In scope | C2 | |
| DP-09 | USER scope; AGENT | In scope, gated | C7 | |
| DP-09a | Research + OWNER confirmation | Candidates recommended | C8, per source | Link-only default |
| DP-10 | USER | In scope | C5 | |
| DP-11 | AGENT | Provisional | B5 | |
| DP-12 | AGENT by benchmark | **Resolved (2026-12-09): single file, B6 evidence** | B6 | `evidence/ARCHITECTURE_DECISION.md` |
| DP-13 | AGENT by evaluation | **Resolved (2026-12-09): JavaScript, B6 evidence** | B6 | `evidence/ARCHITECTURE_DECISION.md` |
| DP-14 | AGENT; OWNER spend | Feasibility allowed | D5 | |
| DP-14a | OWNER spend | Research allowed; enrolment needs approval | D5 macOS/iOS | Rev 2 |
| DP-15 | USER | Decided | D4 | |
| DP-16 | USER + AGENT | In scope | C4 | |
| DP-17 | USER + OWNER choice | **Decided 2026-12-18:** prototype A approved for exam setup; every other flow needs 2–3 prototypes plus comparative task/accessibility benchmarks, then autonomous evidence-based selection | B1, B2 | Exam setup ships prototype A |
| DP-18 | USER + AGENT | In scope; defaults off | E1 | |
| DP-19 | OWNER | **Decided 2026-12-18:** A–D release-blocking; E release-optional but fully implemented; F mandatory-gated | Release-readiness gate | Owner split, not a recommendation |
| DP-20 | OWNER | Not in source | Traceability rows | |
| DP-21 | USER | Decided | — | Rev 2 clarifies |
| DP-22 | USER | Decided | — | |
| DP-23 | AGENT | Recommendation | F0 | Replaces universal LWW |
| DP-24 | AGENT | Post-release | E4 | |
| DP-25 | USER | Decided | — | Telemetry text |
| DP-26 | AGENT proposal | Proposal only | C1, C6 | School field optional |


### DP-35 — the pixel sampler still parses colours on its own (OPEN, AGENT, 2026-12-14)

`tests/helpers/css-color.cjs` is the single colour parser for the gate's style-derived contrast probe
and is unit-tested. `tests/a11y-rendered-contrast.cjs` keeps its own equivalent parser, written inline
because its body is serialised into `page.evaluate`. It is correct for the notations the app emits
today — it is the code that caught the original 4.46:1 failure — but two definitions of "what is a
colour" is how this incident took three gate runs to diagnose. **Option A:** migrate the sampler (it
already receives `parseColorSrc` in its evaluate argument) and delete the inline copy, then confirm the
measured run counts are unchanged with one full gate run. **Option B:** leave it. **Recommendation:** A,
in the first commit after v1.1.0 ships, and certainly before any theme adds a colour space outside
`srgb` — that is the change that would make the two disagree. Revisit: a new colour notation in the
sheet, or a second caller of the sampler.


### DP-36 — Pages serves two channels from one site: stable at the root, beta under /preview/ (ACCEPTED, owner, 2026-12-15)

- **Asked by:** the owner, when asked what should happen at merge time for `v1.1.0-beta1`: *"Deploy
  v1.1.0-beta1 as a preview on GitHub Pages without creating a git tag or GitHub release yet, while
  keeping the ability to switch between the preview build and v1.0.0 on Pages."*
- **Decision.** One Pages site, two builds: the site **root** serves the newest published stable
  (`v1.0.0`, staged byte-for-byte from that tag and blob-verified), and **`/preview/`** serves the
  prerelease being deployed. Switching happens in Settings → Kênh phiên bản, which names a version per
  channel and links to the other build by relative path. No tag and no GitHub release is created for
  `v1.1.0-beta1` by this decision.
- **Why this shape.** GitHub Pages gives a repository one site, so "keep the ability to switch" can
  only mean two paths in one artifact. Serving the root from the tag rather than rebuilding it is what
  makes the stable side trustworthy: `index.html` is generated from `src/`, so the branch cannot
  reproduce the released bytes, and an approximate root would mean existing learners — whose installed
  service worker has scope `/` — silently receiving the beta. Relative links (not hostnames) keep the
  same file correct on a project page, a custom domain, a local `_site`, and `file://`.
- **What it costs, stated plainly.**
  - The **stable root predates this feature**, so the switch is one-directional: preview → stable is a
    link in Settings; stable → preview is a URL in these docs and the release notes. It resolves itself
    at the next stable release, which will carry the row.
  - **CacheStorage is keyed by origin, not by directory**, so two builds on one site would have
    shared one offline cache namespace: the service worker's activate sweep deleted every
    `chuyen-anh-offline-*` cache except its own, which meant opening the beta link destroyed a
    stable learner's offline copy of the page (and the next stable deploy would have destroyed the
    preview's). `service-worker.js` now derives a channel segment from its own registration scope
    (`root-` at the site root, `preview-` under `/preview/`) and each worker sweeps only what it
    owns; the root also keeps retiring the pre-DP-36 names, so no 15 MB cache is orphaned.
    `scripts/validate_release_channels.py` fails the build if the worker stops naming the preview
    directory, because a silent drift there re-opens exactly this hazard, and
    `tests/service-worker.test.cjs` asserts neither channel can delete the other's cache.
    The one direction this cannot fix is the **already published `v1.0.0` worker**, which predates
    the segment: if it activates while a preview exists it can still delete the preview's cache.
    That costs a re-download and self-heals on the next preview deploy; it cannot reach the stable
    cache, which was the dangerous direction.
  - Both builds share one origin, so they share the progress store. The preview build writes keys the
    stable build has never seen; `src/app/storage/learner-data.js` treats an absent key as normal
    (v1.1.0-dev1 note at line ~179), and the storage-inventory suite covers reading a newer payload,
    but a learner who moves to the beta and back is relying on that tolerance, which is **not** verified
    by a real round-trip in a browser.
  - The deploy site is now 8 files instead of 4, and the root's bytes depend on a GitHub API query. The
    script fails closed when that query fails, and `tests/test_stage_pages_site.py` pins it.
- **Rejected options.** Publishing the beta over the root (destroys the stable site for returning
  users); a second Pages environment (not available for project pages); fetching the release list at
  runtime (breaks the app's offline, no-network invariant).
- **Revisit when** `v1.1.0` is released as stable: the root then serves it, `/preview/` should stop
  being published or be repointed at the next prerelease, and `LATEST_STABLE_VERSION` must be bumped in
  the same commit (CI's `--against-github` step fails if it is not).

### DP-37 — What the exam practice clock may and may not claim (AGENT, decided 2026-12-15)

- **Raised by:** closing **DEF-02** / **EX-08** (owner answer 61: *"…và có thể chỉnh"* — timer
  authentic by default, custom duration, timer off, pause/resume, auto-submit, per-section remaining
  time). The model existed (`exam/attempts.js`) with no call site; wiring it forced four questions the
  owner's answer does not settle, and a feature that shows a learner a **deadline** cannot leave those
  questions implicit.
- **Decisions, and the reason each was taken this way.**
  1. **The default duration is derived, and says so.** `examAuthenticMinutes(items)` = 60 s per scorable
     item of that paper, clamped to the 1–360 minute range `createExamAttempt` already enforced. The
     archive stores no verified official duration for any of the 106 papers, so a field named
     "authentic" can only mean "derived from this paper's own length"; presenting a derived number as an
     official one would be a false claim about the source data. The setup hint states the derivation and
     the words *KHÔNG phải thời lượng thi chính thức*.
  2. **Section budgets are derived pacing, not official section timing.**
     `examSectionBudgets` splits the chosen duration proportionally across the sections present in the
     paper (remainder to the largest section, so the parts always sum to exactly the whole) and the bar
     labels it *Mức thời gian phần · Section pacing*. Answer 61 asked for remaining time per section; it
     did not authorise inventing official section lengths.
  3. **The ticking readout is silent; the events are spoken.** `#exam-clock` is `role="timer"` with
     `aria-live="off"`; `#exam-clock-status` (`role="status"`, polite) carries one announcement per
     event: paused, resumed, two minutes, thirty seconds, auto-submitted. WCAG 4.1.3 requires status
     messages, and a once-per-second live region is not a status message — it is a screen reader reading
     numbers continuously over the question the learner is trying to read. This is the same trade DP-33
     settled for in-place redraws: keep the visual state, announce only what changed meaning.
  4. **Hidden still means expired.** `mode: 'off'` hides the number but keeps the deadline and the
     auto-submit, because answer 61 explicitly requires auto-submit to work *with the timer off*.
     Pausing, by contrast, does stop the deadline — pausing is a deliberate act by the learner, while
     hiding the clock is a preference about seeing the number.
- **How the deadline is tested, and why not with an emulated clock.** `tests/browser-exam-clock.cjs`
  reaches the deadline by offsetting the page's own `Date.now` from inside the page and letting the
  browser's real `setInterval` fire, not by `playwright`'s `clock.install()`. Installed after navigation
  it did not adopt already-scheduled timers consistently — green on webkit, red on chromium and firefox —
  and a suite whose verdict tracks the engine is measuring its harness instead of the feature. The
  remaining requirement is therefore stronger: if the shipped page ever stops scheduling the interval on
  its own, these checks fail.
- **Boundary rule the code must keep.** Out-of-range or non-integer durations are **refused with a
  message**, never clamped silently: a clamped deadline would differ from the one the learner chose, and
  an exam that submits earlier than it was told to is a correctness bug, not a UI nicety. The same rule
  already applied inside `createExamAttempt`; the view now enforces it before an attempt is created.
- **One clock model, not two.** `examClockState` had a second copy of itself in `exam/attempts.js`.
  The build concatenates every module into one scope, so two functions with the same name is not a
  style problem but a broken build; the duplicate was deleted and the surviving model now normalises
  both shapes (a live clock with pause fields, and a stored attempt record with `timerMode`). The stored
  record path is pinned field-by-field in `tests/static-app.test.js` and by a dedicated case in
  `tests/exam-clock.test.mjs`, so the merge cannot quietly change what history shows.
- **Consequence for the document set.** `tests/static-app.test.js` contained two pins asserting that the
  exam view had **no** timer markup — those pins recorded DEF-02 as a known gap. They are now inverted to
  require the clock and to forbid a per-second live region. That inversion is deliberate: the pins were
  honest statements of an unimplemented feature, and leaving them in place would forbid the feature the
  owner asked for.
- **Status.** Agent-decided, recorded for owner review. If the owner wants an **official** per-paper
  duration instead of a derived one, the data has to be supplied and verified first; the field is
  already separate from the scoring path, so adding it changes only `examAuthenticMinutes`.


### DP-38 — What the archive interns, and what a damaged block must do (AGENT, decided 2026-12-16)

- **Raised by:** the payload audit in `AGENTS_LOG.md` item 13. The single-file PWA was shipping a
  10,849,195-byte `#exam-data` block whose largest components were not information but **repetition**:
  2,896 distinct `reasoning` strings occupying 0.623 MB of repeats, 709 distinct `limitations` lists
  occupying 1.071 MB, and three status enums restating 3–7 values across 0.46 MB. The owner's standing
  mandate is valuable feature work; a 15.4 MB first download on a Vietnamese mobile connection is the
  kind of cost a learner pays for every cold start, so this was treated as a product defect rather than
  an optimisation exercise.
- **Decisions, and the reason each was taken this way.**
  1. **Intern; do not chunk-load.** A lazy archive would break the invariants this branch already claims:
     offline-first single-file delivery, and DP-36's two channels that each *are* one file. Splitting
     `#exam-data` into network fetches would trade a solved problem for the service-worker cache
     versioning that DEF-04/DP-36 spent rounds stabilising. Repetition is the cost here, so removing
     repetition is the fix — 15.7 % off the block with no new failure mode.
  2. **Only low-entropy fields are interned.** `markdown` (106 unique transcripts, 4.350 MB) and the
     per-entry `sources` lists (5,721 distinct values, 1.362 MB) stay verbatim: interning unique text
     builds a string table as large as what it replaced, and the table would then have to be parsed
     *and* dereferenced for nothing. A field earns a slot only if it repeats; this is why the encoder
     interns values rather than field names.
  3. **A damaged envelope is refused, never repaired.** Any reference that is not a negative integer
     inside the table throws `Dữ liệu kho đề không phải JSON hợp lệ.` — including a float, a positive
     integer and an out-of-range slot. The alternative, "pass the unexpected number through", is
     strictly worse than a crash: `confidence: 3` or `reasoning: -1.5` would land in prose fields the
     scorer treats as answer data, and the learner would receive a confident grade derived from a wrong
     key. Failing closed makes the failure visible and unmissable.
  4. **A plain array still loads.** `#exam-catalogue` is a plain array, the hostile-input browser suites
     write plain arrays, and a page cached by the service worker before interning existed is still a
     plain array. Rejecting that shape would mean every offline client installed before this upgrade
     loses the exam tab. The pass-through is therefore scoped to *arrays*, not to "anything I do not
     recognise" — see `AGENTS_LOG.md` item 14 for the near-miss this distinction caught.
  5. **Two decoders, pinned to each other.** The runtime decoder is `expandExamPayload` in
     `src/app/exam/archive.js`; `scripts/exams/exam_block.mjs` is the copy the independent audits use,
     because an audit that imports the implementation it audits proves nothing. `tests/exam-archive-interning.test.mjs`
     compares them value-for-value on the shipped page and refusal-for-refusal across thirteen damaged
     envelopes, so the deliberate duplication cannot drift.
- **Invariant the change had to preserve.** `contentSha256` is computed from the transcript, and
  `paperKey` derives from it; the deep-equal comparison against the pre-interning build proves the whole
  `contentSha256` list is unchanged, so no learner's history, note or score is orphaned by the upgrade.
- **What is claimed, and what is not.** These are **file bytes**, not transfer bytes: Pages serves a
  compressed response and the strings interning removes were the most compressible part of the file, so
  the download saving is smaller than 1.7 MB. The measured runtime effect, from the alternating A/B
  artifacts bound to this build (`docs/perf/PERF_AB_*PHASE_A.json`, baseline = `df49974`):
  *page boot* (extract the three data blocks, parse them, boot the app) **184.99 -> 167.78 ms median,
  -9.3 %**, 31 samples per side, and the 95 % intervals do not overlap, so the decrease is measurable at
  this sample size; *exam open* (parse the archive block, then run the build's own loader — i.e. the cost
  of `expandExamPayload`) **59.62 -> 59.37 ms, -0.42 %**, intervals overlap, so the decode step costs
  nothing that this host can resolve; *node module parse* **44.44 -> 44.44 ms, 0 %**, unchanged, exactly as
  expected, because interning moved data and not code. `PERF-01` records these figures.

---

### DP-39 — Phase A exit scope: the two rows that need hardware (DECIDED BY THE OWNER, 2026-12-20)

**The decision.** A2.3 (manual screen-reader scenarios S1–S8 with named AT) and A2.4
(touch/mobile T1–T4 on real devices) are **accepted as deferred to a named v1.1.x
update**. The Phase A engineering exit is accepted on that basis and **Phase B's entry
gate is opened**.

**What this does not do, and the restriction is the point.** Neither row is claimed,
simulated or partially passed. A virtual screen reader was considered and rejected as
evidence (it computes an accessibility-tree walk; it does not record what a screen
reader announces), and emulated touch is not accepted by the plan. Both rows keep the
word **unperformed** in every document that carries them, and both keep their original
owner action — S1–S8 on one screen reader and one browser with the build hash and the
observed announcement text for each failure; T1–T3 on one phone and T4 on one low-end
Android. The deferral moves *when* they are done, never *whether the claim is made*.

**Why it was still an owner decision.** The register's own status summary said so
before this entry: three rows were blocked, each needing hardware the sandbox does not
have, and "a Phase A exit that requires all three is therefore an owner decision."
A1.4's diagnosis defect is fixed and its row stands as PARTIAL; the two hardware rows
are now a named deferral rather than an open blocker.

**Named update.** The deferral target is **v1.1.x**, and it must be named in the
release notes of whichever update carries it. Until then these two rows are the reason
Phase A is recorded as accepted-with-deferral and not as complete.

### DP-40 — Phase D toolchain: bounded local install first, native runners second (DECIDED BY THE OWNER, 2026-12-20)

**PR #121 result (2026-12-25):** the runner route was used for the Windows prototype. Run `51715918913` on `fc1bcc1` built, installed, launched, page-checked and uninstalled the unsigned NSIS prototype on a hosted Windows runner. Nothing was published. Signing (DP-02) and device acceptance (DP-04) are not covered by this result.

**The decision.** Attempt the Phase D toolchain in two steps. First a **bounded,
isolated local install** — npm for Bubblewrap/PWABuilder, pip where it is relevant —
with an explicit bound on how long and how much is spent on it. Only where that cannot
work (rustup, apt, the Windows toolchain) fall back to **native GitHub Actions
runners**, which are already provisioned and already run this repository's matrix.

**Hard limits that do not move.** No spending. No signing credentials created or
stored. A local attempt that exceeds its bound is abandoned and recorded as abandoned,
not extended; a toolchain that cannot be installed inside the sandbox is reported as
such rather than worked around with a substitute that would let a later step claim a
build that never happened.

**Why this shape.** The sandbox already measured the gap: `adb`, `cargo`, `java`,
`javac`, `dotnet`, `gradle`, `msbuild`, `makensis` and `wine` are all absent, and the
allowed hosts do not carry a package mirror that answers. Native runners have none of
those constraints, so the local step exists to catch what is cheap and self-contained
npm/pip work, and the runner step exists to do the rest without pretending the sandbox
grew capabilities it does not have.

**What stays separate from this decision.** Build success is never device or install
acceptance (D2's rule stands): a green runner proves a package was produced, not that
it installs, launches or passes on a real device.

---

## DP-12 / DP-13 — both answered by the B6 benchmark (2026-12-09; recorded here 2026-12-21)

**Status:** Resolved. The two rows above that used to read *Provisional* now point at this entry.

**Evidence:** `docs/v1.1.0/evidence/ARCHITECTURE_DECISION.md` (175 lines, 2026-12-09), built on
`evidence/benchmarks/results/architecture_benchmark.json` — four candidates, 15 samples each,
identical workloads, Chromium 133 — and the frozen baseline
`results/BASELINE_FROZEN_2026-12-09.md` (base `51d49eb`).

**DP-12, single file vs modular: resolved in favour of the current build.** The repository is
already 51 ES modules under `src/app/` concatenated by `scripts/build_app.py` into one inline
module script — candidate B's build shape, measured as written. Splitting code does not reduce
the bytes that dominate startup (97.0% embedded data), and modularisation would break the
data-URL test entry (`AR-01`). Data-delivery options were evaluated on the same workloads and
**rejected for v1.1.0** with the reason and the condition for revisiting recorded in the B6
record; they change the offline and single-file contract, so they need the static-app rule
update and an explicit justification before they are tried again.

**DP-13, JavaScript vs TypeScript: resolved in favour of JavaScript.** Adopting TypeScript
would change 51 source files' extensions and 40+ test entry points while the roadmap's own rule
(answer 46) requires benefit and migration cost to be shown. **No benefit on any measured axis
was shown and the migration cost is concrete**, so TypeScript is not adopted for v1.1.0. JSDoc
plus `tsc --noEmit` is recorded as the lower-cost option to evaluate if a modular build is ever
adopted.

**What this does not do.** It does not adopt candidate B or C, and it does not change
production — the record explicitly leaves `index.html` alone. B2 stays inside the existing
module + single-file build, and B3 proceeds along candidate C (manifest + service worker beside
`index.html`, cache-first with a versioned cache), which is the path the shipped
`service-worker.js` already follows.

**Re-opening either decision** requires new measurement on the same workloads, not a preference.

---

**End of decisions.** Related: `ROADMAP_V1.1.0.md`, `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `PRODUCT_SPEC_V1.1.0.md`, `RISK_REGISTER.md`, `evidence/REQUIREMENTS_TRACEABILITY.md`.
