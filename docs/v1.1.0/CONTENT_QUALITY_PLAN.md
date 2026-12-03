# Chuyên Anh — v1.1.0 Content Quality Plan

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`)
**Branch:** `arena/f399620a-chuyen-anh` (PR #102 open, unmerged)
**Status:** planning only (revision 2). No vocabulary, phrase, exam, or answer-key data changes in this document.

This plan covers exam-content provenance/coverage, assessment reliability, listening, answer explanations, vocabulary quality, translation audit, CEFR, phrase-bank improvements, copyright, and the content-validation workflow.

Related: `ROADMAP_V1.1.0.md` (Phase C), `PRODUCT_SPEC_V1.1.0.md` (FR-4/FR-5), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (exam engine, PWA), `TECHNICAL_DEBT_AUDIT.md` (TD-07/TD-08/TD-09), `RISK_REGISTER.md` (copyright risk).

---

## 1. Verified content baseline

The following were independently re-verified against `data/exam-answer-keys.json`, `data/exam-curated-keys.json`, `data/vocabulary.json`, `data/phrases.json`:

| Item | Verified value | Source |
|---|---|---|
| Exam records | 106 | `data/exam-answer-keys.json` |
| Exam questions | 6,708 total; 5,155 scored; 1,553 exempt (5,155+1,553 = 6,708) | `data/exam-answer-keys.json` |
| Official answer keys cross-checked | 0 (`official_verified = 0`, `HIGH = 0`) | `data/exam-answer-keys.json`; `docs/exam-provenance-audit.md` |
| Confidence distribution | MEDIUM 4,281 · LOW 1,031 · VERY_LOW 1,396 · HIGH 0 | `data/exam-answer-keys.json` |
| Listening items | 868 (audio missing; transcript fallback where available) | `data/exam-answer-keys.json` |
| Writing/open-ended items | 157 `essay` + 1 `text` typed as text by the protected parser = 158 exempt (`exempt_open_ended`) | `data/exam-answer-keys.json` |
| Curated answer-key entries | 2,146 (1,407 curated_verified scorable + 739 formal exemptions) | `data/exam-curated-keys.json` |
| Source domain | 1 domain only (`tailieudieuky.com`, a repost); 0 Sở/trường official sources | `docs/exam-provenance-audit.md` |
| Papers cross-checked vs official original | 0/106 | `docs/exam-provenance-audit.md` |
| OCR/HTML papers needing format review | 22 | README.md; `docs/exam-anomaly-classification.md` |
| Anomalous questions (unique) | 937 questions in 92 papers | `docs/exam-anomaly-classification.json` `totals.questionsWithAnomalies` |
| Anomaly-category occurrences (summed) | 1,133 (truncated_prompt 520 + instruction_only 198 + shared_prompt 400 + option_overflow 15 + incomplete_option 0) | `docs/exam-anomaly-classification.json` `totals` |
| Vocabulary entries | 8,852 (8,112 headwords + 740 merged word-family rows); 8,928 senses; 75 multi-sense | `data/vocabulary.json` |
| Vocabulary evidence | `source_supported` 3,174 · `cross_validated` 1,670 · `disputed` 2,238 · `editorial_estimate` 1,846 | `data/vocabulary.json` (recomputed) |
| Phrase entries | 1,094 | `data/phrases.json` |

### Content-statistic inconsistencies resolved

- **`editorial_estimate` = 1,846**, not 1,945. Direct aggregation of current `data/vocabulary.json` yields 1,846 `editorial_estimate` senses, and the four evidence classes sum exactly to 8,928 senses (3,174 + 1,670 + 2,238 + 1,846 = 8,928). The 1,945 figure appeared in an older audit snapshot and is stale. This plan uses 1,846 as authoritative.
- **937 unique questions with anomalies vs. 1,133 summed anomaly-category occurrences.** A single question can carry more than one anomaly type (e.g. `truncated_prompt` + `shared_prompt`), so 1,133 is the total category assignments and 937 is the count of distinct affected questions. Both figures are correct; they measure different things. Categories overlap.

### Content honesty baseline (important)

- **No exam item is official.** `official_verified = 0` across all 6,708 questions. Every key is either reposted-transcription (`source_transcription_unverified`) or curated-domain-verified (SHA-256 bound, but still not an official provincial marking sheet).
- **Do not label unverified material as official.** This is a hard rule.
- **Do not claim complete national coverage.** Coverage is 106 papers from a single repost domain; not national.

---

## 2. Content scope and priorities

Per the mandate:

1. **Prioritize examination materials from 2020 onward.**
2. **Priority 1:** officially issued material + official answer keys (currently none available — a gap, not a claim).
3. **Priority 2:** credible reposts when official sources cannot be accessed (current state).
4. **Every item retains traceable provenance** (source/page, publisher, year, region, retrieval date, reliability, verification status, copyright/redistribution status, modifications).
5. **Do not expand vocabulary headwords.** Phrase-bank additions permitted.
6. **No new exercise types** (improve the existing eight first).
7. **IELTS Writing may be excluded** if reliable assessment cannot be justified (feasibility study; exclusion allowed with documented reasons).
8. **Listening audio offline only where redistribution is legally permitted.**

### Scope recommendation for v1.1.0

| Content | v1.1.0 treatment | Rationale |
|---|---|---|
| Grade-10 specialized entrance exams (2020+) | Core focus; reorganize existing 106 papers where they add value | Directly serves the primary audience |
| IELTS Academic / General Training | **In v1.1.0 scope, gated:** feasibility (C7) first; four skills and simulation mode (answer 56); legal content only, otherwise metadata and links (answer 57) | Audience-relevant; rights and quality are open (DP-09, DP-09a) |
| TOEFL / VSTEP | **In v1.1.0 scope, gated:** investigate (C7); profile per exam (C8); VSTEP sources are institution-published (no official ministry set located) | Lower audience fit, higher rights risk (answers 55, 59) |
| Listening module | Build; audio only where licensed | Mandate priority; transcript fallback is not a complete experience |
| IELTS Writing | Feasibility study; exclude if unreliable | Mandate explicitly permits exclusion |
| Vocabulary headwords | No additions | Mandate: no new headwords |
| Phrase bank | Add idioms/phrasal verbs/collocations | Permitted; quality-gated |
| Answer explanations | Editorial/source-backed | No unverified AI explanations as authoritative |

---

## 3. Exam-content provenance standard (three separate properties)

For examination content, **source provenance, answer-key verification, and copyright/redistribution permission are separate properties**. None implies the others.

### 3.1 Provenance (where the item came from)

Every exam item must carry these fields (make them mandatory and complete):

| Field | Meaning | Example |
|---|---|---|
| `source` | Original source page URL | `https://tailieudieuky.com/...` |
| `publisher` | Issuing organization where known | "Sở GD&ĐT An Giang" |
| `year` | Exam year | 2022 |
| `region` | Province/region | An Giang |
| `school` (optional proposal, DP-26) | School, where the source states it; otherwise absent or `unknown`. Not a required field; no school filter unless the metadata exists | Origin of the school requirement not traced to an owner answer |
| `retrievalDate` | When captured | 2026-11-08 |
| `sourceReliability` | `official` / `repost` / `unknown` | `repost` |
| `copyrightStatus` | Redistribution status | `cleared` / `not-cleared` / `unknown`/`pending` (`reposted` describes source provenance, not redistribution permission) |
| `modifications` | Transcription/normalization/editorial changes | "none" / "whitespace normalized" |

**Rules:**
- Never set `verificationStatus` to imply official without a primary source.
- A repost appearing in the repository is not evidence of official status.
- Items with no usable key, missing stimulus, or missing audio/transcript are reported "not scored" with a reason, never graded on a guess.
- Curated keys remain SHA-256 bound to `promptSha256`/`optionsSha256` (fail-closed, verified by `scripts/exams/verify_curated_keys.mjs`).
- The 22 OCR/HTML papers continue to carry low-confidence warnings; they are reviewed but not rewritten (rewriting = fabrication).

### 3.2 Answer-key verification (whether the key is trustworthy)

Separate from provenance. `verificationStatus` values: `source_transcription_unverified`, `curated_verified`, `curated_domain_verified`, `ambiguous_review`, `incomplete_stimulus`, `invalid_key`, `exempt_open_ended`. Verification status does **not** confer official status.

### 3.3 Copyright & redistribution (whether it may be distributed)

Separate from both provenance and verification. `copyrightStatus` records redistribution status. **Do not distribute materials whose redistribution rights have not been established.**

### Clearance gate before public distribution

The copyright/redistribution clearance gate applies to **all public distribution**, including the web application (GitHub Pages) and platform packages (Windows `.exe`, Android APK/AAB) — not only APK/EXE files. Before any exam content is embedded into a distributable artifact:

- `copyrightStatus` established for every item included (explicit rights states `cleared` / `not-cleared` / `unknown`/`pending`, backed by evidence — `reposted` describes provenance, not permission);
- items with `copyrightStatus = not-cleared` excluded from distributable packages;
- `unknown`/`pending` values remain unknown; never fill missing publisher, year, source, license, or rights information by inference;
- clearance documented in-repo;
- do not claim an artifact is rights-cleared without inspecting the actual payload;
- either demonstrate with tests that uncleared material is excluded from the final distributable artifact, or block public distribution until clearance is established.

This is a genuine distribution gate: all public distribution depends on Phase C's applicable content-rights clearance.

---

## 4. Listening module plan

### Current state (verified)
- 868 listening items across the archive; audio is **not embedded** in any paper.
- 325 items have transcript fallback; 543 lack both audio and transcript (exempt `missing_stimulus`).
- Items missing audio carry `listening-audio-unavailable` flag and confidence lowered to LOW/VERY_LOW.
- README: "Audio nghe không được nhúng. Câu trả lời chỉ được giữ trong bộ nhớ của trang đang mở và mất khi tải lại."

### Requirement
A dedicated listening module is a priority. It must:
- Play available audio (online when source URL is reachable; offline only where redistribution is licensed).
- Preserve audio provenance and licensing information with each item.
- Clearly label transcript fallback as a substitute, **not** a complete listening experience.
- Not assume an external audio link is a valid substitute for a complete listening experience.
- Keep `missing_stimulus` exemptions and LOW-confidence semantics unchanged (scoring integrity).

### Plan
1. Audit which listening items have legally redistributable audio (copyright status per item).
2. For licensed audio: embed or bundle with provenance; offline-capable.
3. For non-licensed audio: link to source when online; transcript fallback offline with a visible "audio unavailable — transcript only" label.
4. Do not change transcript-fallback scoring or LOW-confidence semantics without evidence + regression tests.

---

## 5. Answer explanations

### Principle
Every factual explanation must be defensible. Do not present unverified AI-generated explanations as authoritative.

### Explanation tiers

| Tier | Source | Use | Review |
|---|---|---|---|
| Editorial | In-house, clearly labeled "giải thích biên tập" | General vocabulary/phrase guidance | Editor sign-off |
| Source-backed | Cited exam key or curriculum | Exam answer justifications | Trace to source line |
| Generated (AI) | Not used as authoritative | Drafting aid only, must be human-reviewed | Mandatory human review; labeled |

### Plan
- Write explanations for curated_verified items where the source key supports them (verbatim from source where possible).
- For source_transcription_unverified items, label explanations as "the transcription records X" not "the answer is X".
- Provide an explanation queue and mark items needing review.
- Publish a quality-control workflow: explanation → editor review → source cross-check → publish or flag.

---

## 6. Vocabulary quality (no new headwords)

Per the mandate: **do not add new vocabulary headwords.** Prioritize quality:

### 6.1 CEFR classification
- Audit CEFR per sense (8,928 senses across 8,852 entries; 75 multi-sense; UNCLASSIFIED = 0, unresolved = 0).
- Evidence levels: `source_supported` 3,174 · `cross_validated` 1,670 · `disputed` 2,238 · `editorial_estimate` 1,846 (all 1,846 editorial estimates flagged `needsIndependentValidation: true`).
- 4,844/4,844 source-backed senses verified against pinned reference snapshots (CEFR-J 1.5, Octanove, Oxford 3000/5000, Cambridge EVP).
- **Status:** B2 + C1 is the current shipped default. It is NOT an owner-approved final decision. Answer 67 delegates CEFR analysis to the agent.
- **Corpus evidence (probe `evidence/audit/audit_probe_results.json`, 8,928 senses):** source_supported 3,174; disputed 2,238; editorial_estimate 1,846; cross_validated 1,670. 1,945 senses need independent validation. CEFR counts: B2 2,230; B1 1,930; C1 1,478; C2 1,188; A2 1,160; A1 942.
- **Recommendation (pending evidence):** keep B2 + C1 for the baseline only until the 2,238 disputed and 1,846 editorial senses are reviewed (TASK CQ-01). Any default change needs a written evidence report first.

### 6.2 English-definition style
- Comprehensible to the intended learner (grade-10 specialized-entrance audience, Vietnamese L1).
- Precise, consistent, useful for distinguishing senses.
- Adopt a **learner's-dictionary style**: concise, precise, level-appropriate English definitions that distinguish senses; one consistent style applied to new/edited definitions; legacy definitions audited for consistency without deleting valid headwords over a single defective gloss.
- Each sense carries two English fields (owner answer 65): a **simple definition** and an **advanced usage note** (register, collocations, common learner errors, exam relevance). Usage notes are sourced or labelled editorial; no unverified claims.

### 6.3 Vietnamese translation audit (mandatory policy)
For every suspicious translation:
1. Determine whether a recognized, natural Vietnamese equivalent exists.
2. Distinguish genuine established technical loanwords from mere phonetic renderings.
3. Prefer an accurate, established Vietnamese term.
4. Preserve a legitimate technical term when genuinely used in Vietnamese and appropriate to context.
5. If no defensible natural equivalent exists, **remove** the misleading translation or mark the item for review — never replace with an invented translation.
6. **Never** present a phonetic spelling such as "các-bon" as a meaningful Vietnamese definition.
7. Do not delete an entire valid English headword merely because one Vietnamese gloss is defective; evaluate the field separately.

All suspicious translations and their dispositions are logged (see §8). No fabricated Vietnamese words or technical terminology.

---

## 7. Phrase-bank improvement (additions permitted)

- Add idioms, phrasal verbs, collocations, useful multiword expressions, exam-relevant phrases.
- Organize by topic, skill, and examination relevance.
- Do not add low-quality entries merely to increase count.
- Current: 1,094 phrases (192 collocation, 184 phrasal verb, 133 idiom, 105 preposition, 90 linker, 76 pattern); 492 with `source:exam` locators, 288 dictionary locators.
- Separate word and phrase learning paths considered but lower priority.

---

## 8. Translation & CEFR audit log (dispositions to be maintained)

This section is the living record of content review decisions. Entries format: `<item id> | field | issue | disposition | evidence | date`.

Example (template — no entries fabricated):
```
| 1-s1 | meaning | gloss needs naturalness review | flagged for editor review | cambridge locator row 132 | 2026-12-02 (planned)
```

**No entries are fabricated in this plan.** The audit log is created empty and populated during Phase C execution. Suspicious items found during the audit are recorded here with disposition (remove / flag / keep with note), never replaced by an invented translation.

---

## 9. Mock-examination composition rules

Mock exams are assembled from existing practice papers. They are **not** authentic official papers and must be labeled accordingly.

Required rules (defined before implementation):

| Rule | Specification |
|---|---|
| Source question IDs | Every mock question references its source paper ID and question ID for traceability |
| Duplicate prevention | No duplicate question IDs within a mock; cross-paper duplicates detected by question ID |
| Section composition | Configurable sections drawn from source papers (reading, grammar, listening, writing) |
| Timer behavior | Configurable per-section timing; authentic exam timing / custom duration / disabled; pause/resume |
| Scoring denominator | Earned / scorable-denominator; exempt items never in the objective denominator |
| Exemption handling | Exempt items reported with reason; never graded on a guess |
| Authenticity labeling | Labeled "tự tổng hợp từ các bản chép" / "assembled from practice papers — not an official paper" |
| Provenance display | Provenance fields shown for each source item |

**Composition modes (owner answer 60; all three required):**

| Mode | Rule |
|---|---|
| Random across papers | Questions drawn at random from multiple source papers, subject to the duplicate-prevention and provenance rules above |
| By skill and difficulty | Composition constrained by skill and difficulty targets; targets recorded in the mock's metadata |
| Authentic structure | Preserves the section structure and item ratios of a chosen real exam profile (C8) |

Each mode records its source question IDs and its composition parameters, so the mock can be reproduced. Mode, profile and timer settings are stored with the result.

All mock examinations must be labeled as assembled practice material, never official papers.

---

## 10. Copyright and redistribution

- Exam materials: 106 papers from a single repost domain (`tailieudieuky.com`); 0 official sources. Redistribution status must be recorded per paper; none assumed cleared.
- Vocabulary sources: registry `docs/vocabulary-sources.json`; each `ref` must exist in the registry; `supports` must state what the source proves.
- Phrase sources: 492 exam-locator phrases tied to specific transcribed lines; 288 dictionary locators.
- Branding: existing logo `branding/logo-lockup.png` is the application identity; no replacement logo commissioned. Favicon/og assets exist in `branding/` but wiring is deferred (owner decision).
- Third-party notices: `THIRD_PARTY_NOTICES.md` documents reference-content copyright scope.
- **Do not distribute content without adequate permission.** When in doubt, treat as not-cleared and label provenance.
- **Clearance gate:** all public distribution (web application and platform packages) depends on Phase C's applicable content-rights clearance (§3.3).

---

## 11. Content-validation workflow

1. **Ingest:** new/existing papers get front matter + SHA-256 content hash; provenance fields mandatory.
2. **Parse:** `parseExamQuestions` / `extractExamAnswerKeys` (protected) extract items; boundaries automatic and marked unverified. **These protected functions are not modified unless an objectively demonstrated defect justifies a separately approved change.**
3. **Key assignment:** curated keys SHA-256 bound; fail-closed verification via `scripts/exams/verify_curated_keys.mjs`.
4. **Provenance review:** each item's source/reliability/verification/copyright recorded (three separate properties).
5. **Explanation review:** editorial/source-backed only; AI drafts human-reviewed and labeled.
6. **Vocabulary/phrase review:** CEFR + translation audit logged; no invented glosses; no headword additions.
7. **Publish gate:** no item labeled official without primary source; mocks labeled assembled; scores labeled application-calculated.
8. **Clearance gate:** copyright/redistribution status established before any item is embedded into downloadable artifacts.

---

## 12. External examinations (in v1.1.0 scope, gated)

**Approved scope (owner answers 55–59):** IELTS Academic and IELTS General Training (four skills; simulation mode); research into TOEFL, VSTEP and similar exams; one profile per exam system; Exam Engine as in DP-16.

**Candidate sources and rights position (research, accessed 2026-12-03; DP-09a):**

| Exam | Candidate source | Official? | Distribution position in this plan |
|---|---|---|---|
| IELTS | ielts.org sample test questions (Academic and General Training; Listening, Reading, Writing, Speaking; answer keys, transcripts, Writing samples with examiner comments) | Yes | Link and metadata. Redistribution terms not verified. |
| IELTS | British Council IELTS familiarisation test (no booking needed); IELTS Ready free account | Yes | Link only |
| IELTS | Cambridge IELTS sample papers | Publisher | Link only |
| TOEFL | ETS TOEFL iBT free practice test (full test with past questions), practice sets, paper-edition test zip | Yes | Link only; ETS terms not verified |
| VSTEP | University sample tests (Cần Thơ University; Hà Nội University of Languages and International Studies; Đồng Tháp University) | Institution-published | Link only until each institution's terms are confirmed |
| VSTEP | Commercial mock-test collections | Publisher | Not used (copyright and provenance unclear) |

Only sources the owner holds or is permitted to use may be embedded in a package (DP-09a). Everything else is link-only. The agent does not seek permission and does not buy materials.

**Gate C7: feasibility report.** Must cover: content availability and redistribution rights per source; assessment validity; scoring reliability; feedback quality; copyright; implementation cost; maintenance. Written before any external item is added.

**Delivery rules:**
- Four IELTS skills plus a simulation mode (answer 56).
- Where redistribution is not permitted, store and show metadata and source links only (answer 57). Never fabricate papers or questions.
- Each external profile is separate in the Exam Engine (answer 59; DP-16).
- **IELTS Writing** is excluded unless reliable scoring or feedback can be justified. The C7 report records the reason in these terms: validity, reliability, feedback quality, copyright, cost. An alternative learning experience is offered: official sample responses and examiner comments as labelled reference, and guided self-review against published criteria, labelled as self-assessment. Automated writing scores are never presented as authoritative.
- Items from an external source carry the same provenance fields as Chuyên Anh items (§3).

**Decision point:** C7 report, before any external-exam content is added. Release class: release-optional (roadmap §7).

---

## 13. Evidence references

- `data/exam-answer-keys.json` — 106 records; 6,708 / 5,155 / 1,553; confidence HIGH 0 / MEDIUM 4,281 / LOW 1,031 / VERY_LOW 1,396; listeningItems 868; writingItems 157.
- `data/exam-curated-keys.json` — 2,146 entries (1,407 scorable + 739 exempt).
- `docs/exam-provenance-audit.md` — 0/106 official cross-checks; one repost domain; 0 Sở/trường sources.
- `docs/exam-anomaly-classification.md` — 937 unique questions with anomalies; 1,133 summed category occurrences.
- `data/vocabulary.json` — 8,852 / 8,112 heads / 740 merged; 8,928 senses; 75 multi-sense; CEFR & evidence distributions.
- `data/phrases.json` — 1,094 entries.
- `docs/vocabulary-sources.json`, `docs/vocabulary-curation.json` — source registry & curation rules.
- `PRIVACY.md`, `THIRD_PARTY_NOTICES.md` — privacy & copyright scope.
- README.md — audio not embedded; transcript fallback; OCR review notes.
- DEFECTS.md D28 — 157 essay + 1 text = 158 open-ended reconciliation.

---

**End of content quality plan.** Related: `ROADMAP_V1.1.0.md`, `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `RISK_REGISTER.md`, `DECISIONS_PENDING.md`.
