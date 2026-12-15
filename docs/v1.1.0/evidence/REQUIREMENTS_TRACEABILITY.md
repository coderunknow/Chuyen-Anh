# Requirements traceability — v1.1.0 (revision 4)

Source wording: `evidence/OWNER_ANSWERS_RECORD.md` (verbatim owner answers, supplied 2026-12-03). Destinations are task IDs in `ROADMAP_V1.1.0.md` §15 and DP IDs in `DECISIONS_PENDING.md`.

**Unavailable:** answers 2–38 (never supplied). **Unanswered:** answer 80 and clarifications 1–3 (questions supplied, no answer). Nothing is inferred for either.

| Answer | Owner wording | Requirement | Destination | Phase | Acceptance criterion | Status |
|---|---|---|---|---|---|---|
| 1 | Product goals include personalisation and gamification improvements. Exact wording not in the supplied record; cited in revisions 1–2. | FR-6 goals | E (E1–E3) | Tracked via E tasks | Partly mapped; wording unverified |
| 2 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 3 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 4 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 5 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 6 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 7 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 8 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 9 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 10 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 11 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 12 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 13 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 14 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 15 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 16 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 17 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 18 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 19 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 20 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 21 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 22 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 23 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 24 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 25 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 26 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 27 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 28 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 29 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 30 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 31 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 32 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 33 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 34 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 35 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 36 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 37 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 38 | NOT IN SUPPLIED RECORD. Not inferred. | — | — | — | UNAVAILABLE (DP-20) |
| 39 | C. Agent nghiên cứu rồi đề xuất kiến trúc tối ưu. (Owner note: "Mình nghiêng về C trước khi có kết quả audit.") | Architecture model: agent researches, then proposes (owner note: leaning to C before audit). | ARCH-01; AR-01 | B (B6) | Decision record with all seven criteria measured on identical workloads | Delegated (agent) |
| 40 | D. Agent đề xuất sau khi so sánh. | Windows executable type: agent proposes after comparison. | PL-02; PL-06 | D (D0, D3) | Comparison recorded; owner sees the choice | Delegated (agent) |
| 41 | Có tất cả native đa platform nếu được. | Native packages across platforms where feasible. The `.msi` sub-question is not explicitly answered; `.msi` evaluation comes from standing correction F. | PL-03; PL-06 | D (D0, D5) | Feasibility notes with dated sources; `.msi` decision recorded | Partly mapped; `.msi` sub-question unanswered |
| 42 | D. Agent xác định compatibility sau khi kiểm tra framework. | Windows OS support: agent determines compatibility after checking the framework. | PL-02 | D (D0, D3) | Compatibility claimed only for tested versions | Delegated (agent) |
| 43 | C. Nghiên cứu chi phí và phương án trước. | Code signing: research cost and options first. | PL-02; DP-02 | D (D3) | Cost record before any spend; spend needs owner approval | Delegated (agent); spend owner-gated |
| 44 | B nhưng có thể tự cài đặt sau khi cho phép từ người dùng. | Auto-update: notify; user downloads; install after permission (owner addition: user may install after giving permission). | PL-04 | D (D4) | No install without permission; checksum failure blocks install | Decided (owner) |
| 45 | D. Agent nghiên cứu phương án ít tốn RAM, ổn định nhất. | Android product: agent chooses the one with lowest RAM use and highest stability. | PL-01 | D (D2) | Measured comparison recorded with numbers | Delegated (agent) |
| 46 | c. (Agent đánh giá lợi ích và chi phí migration.) | TypeScript: agent evaluates benefit and migration cost. | TS-01 | B (B6) | Decision recorded with migration cost | Delegated (agent) |
| 47 | c. (Agent quyết định theo hiệu năng offline và khả năng triển khai.) | Web distribution files: agent decides by offline performance and deployability. | ARCH-01 | B (B6) | Benchmark on identical workloads | Delegated (agent) |
| 48 | A. Không, người dùng có thể học mà không cần tài khoản; đăng nhập chỉ để sync. | Accounts optional; sign-in only for sync. | ACC-01 | F (F1) | Every core flow works signed out | Decided (owner) |
| 49 | E. Agent nghiên cứu và đề xuất. | Sign-in methods: agent researches and proposes. | ACC-02 | F (F0) | Research record; owner approves before F1 build | Delegated (agent) |
| 50 | A nhưng có rollback rõ ràng. | Supabase and Vercel: use current infrastructure, with clear rollback. | SY-02 | F (F5) | Audit document; RLS tests; tested rollback steps | Decided (owner), with rollback condition |
| 51 | E. Toàn bộ dữ liệu người dùng có ý nghĩa. | Sync all meaningful user data. | SY-05; AR-02 | F (F2, F4) | Each data category has a rule, toggle and test | Decided (owner) |
| 52 | D. (Owner note: "Mình đặc biệt không khuyến nghị giải quyết mọi xung đột bằng cách ghi đè dữ liệu mới nhất theo timestamp.") | Offline conflicts: agent researches the most reliable mechanism. Owner rejects silent overwrite by latest timestamp. | SY-01 | F (F0, F2) | Per-class tests; no universal timestamp overwrite | Delegated (agent) with owner constraint |
| 53 | E. Tất cả. | Account data controls: export, delete account and cloud data, sign out all devices, sync status and history. | SY-03; SY-06 | F (F3) | Each control tested end to end with two accounts | Decided (owner) |
| 54 | Đồng ý. (Owner agrees with the five principles as listed in the question: no real name or date of birth unless needed; no answer contents or lookup words sent to the server without a published purpose and proper consent; view, export and delete data; diagnostics opt-in and off by default; strict account-data protection and access control.) | Privacy principles agreed (no real name or birth date unless needed; no answer or lookup sent without disclosed purpose and consent; view, export, delete; diagnostics opt-in and off by default; strict account protection). | SY-04; SY-07 | F (F4) | Consent and default-off tests; data-minimisation review | Decided (owner); principles agreed as listed in the question |
| 55 | D. Cả hai và nghiên cứu thêm TOEFL, VSTEP, các kỳ thi tương tự. | IELTS scope: Academic and General Training; research TOEFL, VSTEP and similar exams. | EX-05; EX-06 | C (C7, C8) | Each profile gated on source rights and verified format | Decided (owner); gated |
| 56 | E. Đầy đủ bốn kỹ năng, có chế độ thi mô phỏng. Bỏ writing nếu được và nói rõ lí do. | IELTS: four skills with simulation mode; Writing may be excluded with a stated reason. | EX-05 | C (C8) | Each excluded skill has a documented reason and alternative | Decided (owner); Writing exclusion conditional |
| 57 | B. Có thể lưu metadata và link tới nguồn bên ngoài khi không được phép tái phân phối. | Copyrighted material: metadata and external links where redistribution is not permitted. | EX-07; CQ-04 | C (C7) | Each source has a rights tier and evidence | Decided (owner) |
| 58 | 2020 trở đi. | Chuyên Anh archive scope: from 2020 onwards. | EX-03 | C (C1) | 2020 and 2021 each sourced or recorded unavailable | Decided (owner); 2020–2021 not yet sourced |
| 59 | có. | Exam Engine for several exams with separate profiles, scoring, timer, question types and grading. | EX-04; AR-03 | C (C4) | Five profiles validated by schema; Grade-10 profile reproduces v1.0.0 scoring | Decided (owner) |
| 60 | D. Cả ba chế độ. | Mock exams: random across papers; by skill and difficulty; real structure and ratios (all three). | EX-01 | C (C5) | Duplicate-prevention and denominator tests; provenance shown | Decided (owner) |
| 61 | B, C, F, D, E, A và có thể chỉnh. | Timer: authentic by default; custom; can be disabled; pause and resume; auto-submit on expiry; remaining time per section. | DEF-02; EX-08 | C (C5) | Each option tested; auto-submit works in both timer modes | Decided (owner); **wired on this branch 2026-12-15** — `src/app/exam/exam-clock.js` + the practice view (`tests/exam-clock.test.mjs`, `tests/browser-exam-clock.cjs`); default duration is derived, not an official figure (DP-37) |
| 62 | B, A. | Scoring change: allowed only when an error is proven (A) or accuracy improves with migration tests (B). | EX-09 | C (C4) | Written gate; evidence and migration test in each scoring PR | Decided (owner) |
| 63 | C. Kết hợp nội dung kiểm chứng sẵn và lời giải được biên soạn có ghi rõ trạng thái. | Explanations: verified content combined with compiled explanations, each with its status labelled. | EX-02 | C (C3) | Every explanation carries a status label | Decided (owner) |
| 64 | Xóa nếu không thể dịch thành thuật ngữ tiếng Việt tự nhiên và có thật thay vì bịa ra hay phiên âm. | Phonetic-style Vietnamese glosses: delete an entry if no natural real Vietnamese term exists; do not invent or transliterate. | CQ-02; DP-32 | C (C2) | Deletion log per entry; zero transliterated glosses remain | Decided (owner); interpretation CONFIRMED (DP-32) within stated limits |
| 65 | C. Có cả simple English definition và advanced usage note. | English definitions: simple English definition and advanced usage note. | CQ-06; DP-08 | C (C2) | Every sense has a simple definition; advanced notes sourced | Decided (owner) |
| 66 | A. Có, ưu tiên idioms và phrasal verbs. | Phrase bank: expansion allowed; idioms and phrasal verbs first. | CQ-03; DP-31 | C (C2) | Headword count unchanged; new phrases sourced | Decided (owner); interpretation CONFIRMED (DP-31) within stated limits |
| 67 | C. Agent phân tích dữ liệu đề và nhu cầu thi chuyên Anh, sau đó đề xuất. | CEFR defaults: agent analyses exam data and needs, then proposes; no default change before data. | CQ-01; DP-07 | C (C2) | Evidence report with sample sizes and agreement | Delegated (agent) |
| 68 | A. Có, giữ cả hai nhưng thiết kế lại toàn diện. | Keep Classic and Studio; redesign both comprehensively. | UX-03 | B (B2) | Both modes redesigned; flows measured against baseline | Decided (owner) |
| 69 | E. Agent nghiên cứu UX rồi đưa 2–3 phương án prototype. | UX: agent researches and presents 2–3 prototypes for representative flows. | UX-01 | B (B1) | Structural measurements for every flow and design | Delegated (agent); exam setup only so far |
| 70 | Logo đã có để vào ứng dụng. | Logo already exists; use it in the app. | UI-01; CQ-07 | B (B2) | Existing logo in the app shell; no new logo asset | Decided (owner) |
| 71 | F và quan trọng là phần hình ảnh có animation bắt mắt chứ không phải nhét nhiều là tốt. | Gamification: rewards for genuine recall (F); animations attractive, not crowded. | GM-02; GM-04 | E (E2) | Spam input earns no reward; motion budget per screen | Decided (owner) |
| 72 | Có toogle để người dùng tắt riêng từng cái. | Protection against over-gamification: a toggle for each component. | GM-01 | E (E1) | Each toggle tested alone | Decided (owner) |
| 73 | E nhưng người dùng có quyền kiểm soát. | Personalisation: deep (E) with user control; new scheduler only with evidence it is better. | PERS-01; GM-03 | E (E0, E3, E4) | Each signal has a user control; scheduler change needs evidence | Decided (owner); evidence gate applies |
| 74 | Có. | Low-end Android device available for testing. | PERF-02 | D (D2) | Device record with model, OS and RAM | Decided (owner); details not supplied (DP-04) |
| 75 | Có. | WCAG 2.2 AA verified in three layers: automated, manual keyboard and accessibility, screen reader. | A11Y-01 | B (B4) | Three records per core flow | Decided (owner) |
| 76 | Không. | Extra stress-test scenarios: not required. | — | — | Not a requirement | Declined (owner) |
| 77 | Không. | v1.0.0 data migration is not a merge precondition; backup, validation, confirmation and rollback are kept. | PL-05; DEF-01 | D (D1) | Round-trip tests; backup and rollback tested | Decided (owner); safeguards kept |
| 78 | Đúng. | Nine-document structure approved. | DOC-01 | — | Checker passes | Decided (owner) |
| 79 | Có. | Agent may choose technology, prototype and benchmark, without changing the official product. | ARCH-01; UX-01 | B (B1, B6) | Prototypes and benchmarks kept outside product code | Decided (owner) |
| 80 | QUESTION SUPPLIED; NO ANSWER GIVEN. Question text: "Một số giới hạn cần xác nhận cuối cùng: có điều gì tuyệt đối không được làm ngoài các yêu cầu đã nêu không?" | Question supplied: absolute limits that must never be crossed beyond the listed requirements. No answer given. | — | — | Awaiting owner answer | UNANSWERED (DP-20) |
| ENG-PRIORITY | Owner priorities: stability and correctness; technical-debt reduction; architecture and modularity; performance and resource efficiency; UX and accessibility. | §0 priorities | All | All | Applied to every workstream | Decided (owner) |
| D>C>A | Selection recorded as "D > C > A". Descriptions of the options not supplied. | DP-27 | — | — | Not mapped to any workstream | UNRESOLVED (DP-27) |
| PR90 | PR #90 stays open; not modified. | DP-01 | — | — | PR #90 open and unmodified | Decided (owner) |
| VERSION | No tag, release or deployment. The owner answered clarification 3 on 2026-12-14 (“Bump version v1.1.0-dev1”); on 2026-12-15 the identity became **exactly `v1.1.0-beta1`** — the first beta-channel build of the line, still untagged and unreleased. `DEPLOY_HOLD` stays `v1.0.0` on purpose (the hold gate must be open for the preview publish, whose root is that very release), and Pages serves stable at the root with this build under `/preview/` (DP-36). | DP-30, DP-36 | — | `src/app/core/constants.js`, `tests/helpers/release_version.cjs`, `tests/test_deploy_gate.py` | Version literal coupled, not typed into tests | ANSWERED (DP-30, 2026-12-14) |
| CLAR-1 | Stability versus product change; quality gate per module (clarification question; no answer). | DP-27 | — | — | Awaiting answer | UNANSWERED |
| CLAR-2 | Desktop and cloud as mandatory parts of one product with shared progress and offline study (clarification question; no answer). | DP-29 | — | — | Awaiting answer | UNANSWERED (DP-29) |
| CLAR-3 | Meaning of v1.1.0-dev1 — answered 2026-12-14: the identity of the current build, not a release. | DP-30, DP-36 | — | `docs/v1.1.0/DECISIONS_PENDING.md` §DP-30 | Recorded with the standing no-deploy rule | ANSWERED (DP-30) |
| DP-33 | Raised in review of PR #120, not in the supplied answers: a control the learner just used must keep focus after its own redraw. | E1 exit quality; `rerenderKeepingFocus` | E (E1) | Settings | Nine-control focus-restoration sweep in `tests/a11y-wcag22-gate.cjs` passes on a live page | CLOSED for Settings (DECISIONS_PENDING §DP-33); study-config controls remain |
| DP-34 | Not derived from any supplied owner answer: "hear the word" pronunciation, added under the standing mandate for valuable feature work. | FR-6 (personalisation intent only) | — | v1.1.0 | `tests/pronunciation.test.mjs`, `tests/browser-speech.cjs`, WCAG gate states | OPEN (owner to confirm the feature stays in v1.1.0) |
