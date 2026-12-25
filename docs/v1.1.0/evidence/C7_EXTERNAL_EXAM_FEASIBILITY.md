# C7 — External-exam feasibility report (IELTS, TOEFL, VSTEP)

**Plan item:** P2-05 (`docs/v1.1.0/PR121_COMPLETION_PLAN.md` §4.1 and §11).
**Scope decision (owner, 2026-12-24, OWNER-6):** C7 and C8 stay in v1.1.0 as **metadata and external links only**. No exam content is redistributed, and nothing is copied into `data/`.
**Date of this report:** 2026-12-24 (UTC). **Status:** report written; the profiles are in `c8-external-exam-profiles.json`. The profiles are **not yet shown in the app's UI**, and the link check is a recorded check date plus a format test (`tests/c8-link-profiles.test.mjs`). Nothing here fetches the network at test time.

## 1. What this report decides

1. Each exam is offered to the learner as a **link to the publisher's own practice material**, with its name, its level and what the link is for. The app does not host, parse, score or reproduce any item from these sources.
2. A profile carries **metadata only**: `id`, `exam`, `skills`, `publisher`, `officialUrl`, `rightsPosition`, `verifiedAt`. It carries no question, answer key, transcript or audio.
3. A source is shown only if its link was checked on the date recorded in the profile. A link that is not checked is not shown.
4. No source is treated as cleared for redistribution. Owner confirmation of rights is needed before any content could be used, and that is not part of v1.1.0.

## 2. Candidate sources and what was checked

Candidates come from the DP-09a research table (accessed 2026-12-03). The URLs below were re-checked on 2026-12-24.

| Exam | Source | Official | Check on 2026-12-24 | Rights position | Use in v1.1.0 |
|---|---|---|---|---|---|
| IELTS | IELTS sample test questions, Academic (`https://ielts.org/take-a-test/preparation-resources/sample-test-questions`) | Yes (IELTS partners: British Council, IDP, Cambridge) | Page reached through search (title "IELTS sample test questions and practice papers"); a direct fetch of the path returned an error, so the page is re-checked before every release | Link only; redistribution terms not verified | Link profile |
| IELTS | Academic sample test page (`https://www.ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test`) | Yes | Found through search; not fetched | Link only | Link profile (second URL) |
| TOEFL | ETS TOEFL iBT prepare page (`https://www.ets.org/toefl/test-takers/ibt/prepare.html`) | Yes (ETS) | Fetched; lists a free Full-Length Practice Test 1 and 2 and an Interactive Sample | Link only; ETS terms not verified for redistribution | Link profile |
| VSTEP | University-published sample tests (Cần Thơ University, Hà Nội University of Languages and International Studies, Đồng Tháp University) | Institution-published, not the ministry | **Not verified.** No institution URL was confirmed in this pass | Link only until each institution's terms are confirmed | **No link is shown** until the URL is checked |
| VSTEP | Commercial collections | Publisher | Not used | Copyright and provenance unclear | Excluded |
| VSTEP | Third-party sites that republish sample papers (found in search, not official) | No | Not used as a source | Unclear | Excluded |

**Unverified claim carried from DP-09a:** a third-party summary says IELTS moved to computer delivery in 2026. It was not checked against an official notice in this pass and does not change the scope decision.

## 3. Feasibility by exam

- **IELTS.** Official sample papers exist for Academic and General Training (all four skills, with examiner comments for Writing). The app's profile is link-only. A profile that copied the sample content would breach the rights position above, so it is not offered.
- **TOEFL iBT.** ETS publishes free full-length practice tests and paid official practice sets. The profile links to ETS's prepare page. Paid products are not recommended by the app.
- **VSTEP.** The Ministry's framework (Thông tư 33/2026/TT-BGDĐT, as cited by institutions) fixes the four-skill structure. Institutional sample papers exist, but none has a verified URL and terms in this pass. The VSTEP profile therefore lists the exam and its structure with **no link** until a link is verified, and it says so.

## 4. What is not claimed

- No exam content is redistributed, and no score is derived from any official paper.
- No rights clearance is claimed for any source (DP-09a: owner confirms rights only where the owner holds them).
- No IELTS, TOEFL or VSTEP scoring equivalence is implied.
- The app's own practice timer is described as derived, not official (`src/app/i18n/english-ui.js`: "60 giây mỗi câu chấm được, không phải thời lượng chính thức"). This is the only exam-copy statement checked in this pass.

## 5. Acceptance (plan §11.2, C7 and C8)

- Report published: **this file**.
- Each source marked link-only: **yes**, see §2 and the `rightsPosition` field of each profile.
- Links verified: **partly**. The TOEFL link was fetched. The IELTS link was found by search, and its direct fetch failed, so it must be re-checked before release. VSTEP has no link. No live link check runs in CI.
- C8 profiles contain metadata and external links only, and no content is in `data/`: checked by `tests/c8-link-profiles.test.mjs`.
