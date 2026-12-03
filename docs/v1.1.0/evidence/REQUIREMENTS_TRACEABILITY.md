# Requirements traceability matrix — v1.1.0 planning (rev 2)

Maps every owner answer number to its source, the requirement it produced, the destination document section, phase, acceptance criterion, and status.

**Scope of source:** answers are cited by number as they appear in the planning documents. The original answer wording is not in this workspace for every number; rows state the topic as used by the citing documents. Answers 2–38 and 80 are not present in the source available to this package and are listed as unavailable. Nothing is inferred for them (DP-20).

**Status key:** Mapped · Partly mapped · Gated (in scope, release or feature gated) · Declined · Delegated (agent decision) · Unavailable (DP-20).

| Answer | Topic | Requirement / destination | Phase | Acceptance criterion | Status |
|---|---|---|---|---|---|
| 1 | Personalisation and gamification as goals | FR-6; DP-18 | Phase E (E1–E3) | Each component toggleable; defaults off | Mapped (release status open: DP-19) |
| 2 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 3 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 4 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 5 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 6 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 7 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 8 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 9 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 10 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 11 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 12 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 13 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 14 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 15 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 16 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 17 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 18 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 19 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 20 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 21 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 22 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 23 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 24 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 25 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 26 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 27 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 28 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 29 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 30 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 31 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 32 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 33 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 34 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 35 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 36 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 37 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 38 | Not in source (unavailable) | — | — | Not inferred | Unavailable (DP-20) |
| 39 | Architecture: agent researches and proposes modules | ARCHITECTURE §8; DP-12 | Phase B6 | Benchmark on identical workloads, median and p95 | Mapped (delegated) |
| 40 | Windows: `.exe` in release plus `.msi` | ARCHITECTURE §3.4; ROADMAP §8.3; DP-02 | Phase D3 | `.exe` produced and installed on Windows; `.msi` only if built on Windows host | Mapped (signing spend: DP-02) |
| 41 | Native packages across platforms where feasible | ARCHITECTURE §3.4; ROADMAP §9 D0–D5 | Phases D0–D5 | Per-platform feasibility report; packages only when tested | Mapped |
| 42 | Agent determines OS compatibility after framework check | ARCHITECTURE §3.4; DP-03 | Phase D0 | Compatibility matrix from official docs | Mapped (delegated) |
| 43 | Research code signing before spend | ARCHITECTURE §3.4; DP-02; DP-14a | Phase D0 | Cost table with sources; no spend without approval | Mapped (spend: owner) |
| 44 | Auto-update: notify; user downloads and installs after permission | PRODUCT_SPEC FR-2; DP-15 | Phase D4 | No silent install in tests | Mapped (decided) |
| 45 | Agent chooses Android product with lowest RAM and highest stability | ARCHITECTURE §3.4; DP-04 | Phase D2 | Product choice recorded with evidence; device-specific acceptance blocked until DP-04 | Mapped (device: DP-04) |
| 46 | TypeScript for suitable modules if benefit and migration cost shown | ARCHITECTURE §8; DP-13 | Phase B6 | Benefit and cost measured; no migration without evidence | Mapped (delegated) |
| 47 | Agent decides module structure on performance, offline, and deployability | ARCHITECTURE §8; DP-12 | Phase B6 | Decision record with benchmark data | Mapped (delegated) |
| 48 | Accounts optional; sign-in only for sync | PRODUCT_SPEC J4, FR-7; ROADMAP §5 | Phase F1 | Learning works signed out | Mapped |
| 49 | Email and password plus optional OAuth | PRODUCT_SPEC FR-7; ROADMAP §8 | Phase F1 | Provider list checked against current Supabase Auth docs | Mapped (OAuth check pending) |
| 50 | Audit existing Supabase/Vercel stack with rollback before reuse | PRODUCT_SPEC FR-7.5; ROADMAP F5 | Phase F5 | Audit document and rollback plan approved before any write path | Mapped |
| 51 | Sync all meaningful user data | PRODUCT_SPEC FR-7.2; DP-05; DP-05a | Phase F2 | Each data category listed in sync settings | Mapped |
| 52 | Conflict handling by data class, not universal last-write-wins | PRODUCT_SPEC FR-7.2; DP-23; RISK_REGISTER R-16 | Phase F0, F2 | Two-device offline tests per class | Mapped (recommendation; gate F0) |
| 53 | Account controls: export, delete, sign out all devices, sync status | PRODUCT_SPEC FR-7; ROADMAP F3 | Phase F3 | Each control tested end to end | Mapped |
| 54 | Written responses and item answers behind separate toggle | DP-05a; PRODUCT_SPEC J4 | Phase F3 | Toggle off by default; disclosure shown | Mapped |
| 55 | TOEFL and VSTEP in scope, gated | CONTENT_QUALITY_PLAN §2, §12; DP-09 | Phase C7, C8 | Feasibility report before any external content | Mapped (gated) |
| 56 | IELTS four skills plus simulation; Writing excludable only with stated reason | CONTENT_QUALITY_PLAN §12; DP-09 | Phase C7 | Reason recorded; alternative offered | Mapped (gated) |
| 57 | Licensed content only; otherwise metadata and links | CONTENT_QUALITY_PLAN §10, §12; DP-09a | Phase C7, C8 | No embedded item without rights record | Mapped |
| 58 | Not recorded in source | DECISIONS_PENDING DP-20 | — | Not inferred | Unavailable (DP-20) |
| 59 | Separate exam profiles in the Exam Engine | CONTENT_QUALITY_PLAN §12; DP-16 | Phase C4, C8 | Each profile tested separately | Mapped |
| 60 | Three mock modes | CONTENT_QUALITY_PLAN §9; DP-10 | Phase C5 | Each mode's composition rules tested | Mapped |
| 61 | Timer: authentic default, custom, disabled, per-section, pause, auto-submit | PRODUCT_SPEC FR-5; ROADMAP C5 | Phase C5 | Timer behaviour tested per mode | Mapped |
| 62 | Scoring changes only with accuracy gain plus regression and migration tests | PRODUCT_SPEC FR-5.11; ROADMAP §5 | Phase C4 | No scoring change without evidence | Mapped (constraint) |
| 63 | Not recorded in source | DECISIONS_PENDING DP-20 | — | Not inferred | Unavailable (DP-20) |
| 64 | Natural Vietnamese terms; no invented phonetic substitutes | PRODUCT_SPEC FR-4.7; CONTENT_QUALITY_PLAN §6 | Phase C2 | Flagged items reviewed | Mapped |
| 65 | English definitions: simple definition plus advanced usage note | DECISIONS_PENDING DP-08; CONTENT_QUALITY_PLAN §5 | Phase C2 | Both parts present for each entry in scope | Mapped |
| 66 | Not recorded in source | DECISIONS_PENDING DP-20 | — | Not inferred | Unavailable (DP-20) |
| 67 | Agent decides delegated technical items with evidence | DECISIONS_PENDING (AGENT entries) | All phases | Evidence and gate named per decision | Mapped (delegated) |
| 68 | Keep Classic and Studio, comprehensively redesigned | PRODUCT_SPEC FR-3.8; UX_ACCESSIBILITY_AUDIT §6.5 | Phase B1, B2 | Both pass FR-3 three-layer verification | Mapped |
| 69 | Two to three prototypes before redesign is committed | UX_ACCESSIBILITY_AUDIT §6.5; DP-17; evidence/prototypes | Phase B2 | Prototypes built and measured on same tasks; owner choice pending | Partly mapped (built and structurally measured; no usability study; DP-17 open) |
| 70 | Not recorded in source | DECISIONS_PENDING DP-20 | — | Not inferred | Unavailable (DP-20) |
| 71 | Gamification rewards genuine retrieval, no spam or artificial streaks | PRODUCT_SPEC FR-6; ROADMAP E2 | Phase E2 | No reward for volume; no artificial streak mechanism | Mapped |
| 72 | Gamification and personalisation as optional components | PRODUCT_SPEC FR-6; DP-18 | Phase E1 | Individual toggles tested | Mapped |
| 73 | Personalisation requires evidence over existing scheduler, with user control | PRODUCT_SPEC FR-6; ROADMAP E0, E3, E4; DP-24 | Phase E0, E3, E4 | Signals show evidence; dismissible; scheduler unchanged without E4 evidence | Mapped |
| 74 | Low-end Android device available; details not supplied | DP-04; ROADMAP D2 | Phase D2 | Device acceptance blocked until details supplied; no invented model | Mapped (owner input: DP-04) |
| 75 | WCAG 2.2 AA with three verification layers | PRODUCT_SPEC FR-3.7; UX_ACCESSIBILITY_AUDIT; ROADMAP §10 | Phases A2, B4 | Automated, manual keyboard, and screen-reader records | Mapped |
| 76 | Extra stress-test campaign | DP-21 | — | Not a mandatory gate | Declined (owner) |
| 77 | Migration not a merge precondition; keep backup, validation, confirmation, rollback | PRODUCT_SPEC FR-8.6; DP-21; ROADMAP §12 | Phase D1 | Backup, validation, confirmation, and rollback tested | Mapped (corrected) |
| 78 | Nine-document planning structure | DP-22 | — | Document set complete | Mapped (decided) |
| 79 | Agent may prototype and benchmark | DP-22; evidence/ | Phase B5, B6 | Results labelled by what was run | Mapped (delegated) |
| 80 | Not recorded in source | DECISIONS_PENDING DP-20 | — | Not inferred | Unavailable (DP-20) |
