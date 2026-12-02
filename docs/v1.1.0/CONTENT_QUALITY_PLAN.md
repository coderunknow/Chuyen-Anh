# Chuyên Anh — v1.1.0 Content Quality Plan

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`)
**Status:** Phase 1 planning only. No vocabulary, phrase, exam, or answer-key data is modified by this document.

This plan covers exam-content provenance/coverage, assessment reliability, listening, answer explanations, vocabulary quality, translation audit, CEFR, phrase-bank improvements, copyright, and the content-validation workflow.

Related: `ROADMAP_V1.1.0.md` (Phase C), `PRODUCT_SPEC_V1.1.0.md` (FR-4/FR-5), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (exam engine), `TECHNICAL_DEBT_AUDIT.md` (TD-07/TD-08/TD-09), `RISK_REGISTER.md` (copyright risk).

---

## 1. Verified content baseline

The following were independently re-verified against `data/exam-answer-keys.json`, `data/exam-curated-keys.json`, `data/vocabulary.json`, `data/phrases.json`:

| Item | Verified value | Source |
|---|---|---|
| Exam records | 106 | `data/exam-answer-keys.json` |
| Exam questions | 6,708 total; 5,155 scored; 1,553 exempt (5,155+1,553 = 6,708) | `data/exam-answer-keys.json` |
| Official answer keys cross-checked | 0 (`official_verified = 0`, `HIGH = 0`) | `data/exam-answer-keys.json`; `docs/exam-provenance-audit.md` |
| Confidence distribution | MEDIUM 4,281; LOW 1,031; VERY_LOW 1,396; HIGH 0 | `data/exam-answer-keys.json` |
| Listening items | 868 (audio missing; transcript fallback where available) | `data/exam-answer-keys.json` |
| Writing/open-ended items | 157 `essay` + 1 `text` typed as text by the protected parser = 158 exempt (`exempt_open_ended`) | `data/exam-answer-keys.json`; DEFECTS.md D28 reconciliation |
| Curated answer-key entries | 2,146 (1,407 curated_verified scorable + 739 formal exemptions) | `data/exam-curated-keys.json` |
| Source domain | 1 domain only (`tailieudieuky.com`, a repost); 0 Sở/trường official sources | `docs/exam-provenance-audit.md` |
| Papers cross-checked vs official original | 0/106 | `docs/exam-provenance-audit.md` |
| OCR/HTML papers needing format review | 22 | README.md; `docs/exam-anomaly-classification.md` |
| Sentences with anomalies | 937 in 92 papers (`truncated_prompt` 520, `shared_prompt` 400, `instruction_only` 198, `option_overflow` 15) | `docs/exam-anomaly-classification.md` |
| Vocabulary entries | 8,852 (8,112 headwords + 740 merged word-family rows); 8,928 senses; 75 multi-sense | `data/vocabulary.json` |
| Phrase entries | 1,094 | `data/phrases.json` |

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
6. **No new exercise types** (improve the existing eight).
7. **IELTS Writing may be excluded** if reliable assessment cannot be justified (feasibility study).
8. **Listening audio offline only where redistribution is legally permitted.**

### Scope recommendation for v1.1.0

| Content | v1.1.0 treatment | Rationale |
|---|---|---|
| Grade-10 specialized entrance exams (2020+) | Core focus; reorganize existing 106 papers where they add value | Directly serves the primary audience |
| IELTS Academic / General Training | Feasibility study only | Audience-relevant, but content rights & quality are open |
| TOEFL / VSTEP | Investigate; likely deferrable | Lower audience fit, higher rights risk |
| Listening module | Build; audio only where licensed | Mandate priority; transcript fallback is not a complete experience |
| IELTS Writing | Feasibility study; exclude if unreliable | Mandate explicitly permits exclusion |
| Vocabulary headwords | No additions | Mandate: no new headwords |
| Phrase bank | Add idioms/phrasal verbs/collocations | Permitted; quality-gated |
| Answer explanations | Editorial/source-backed | No unverified AI explanations as authoritative |

---

## 3. Exam-content provenance standard

Every exam item must carry these fields (already partially present; make them mandatory and complete):

| Field | Meaning | Example |
|---|---|---|
| `source` | Original source page URL | `https://tailieudieuky.com/...` |
| `publisher` | Issuing organization where known | "Sở GD&ĐT An Giang" |
| `year` | Exam year | 2022 |
| `region` | Province/region | An Giang |
| `retrievalDate` | When captured | 2026-11-08 |
| `sourceReliability` | `official` / `repost` / `unknown` | `repost` |
| `verificationStatus` | `source_transcription_unverified` / `curated_verified` / `curated_domain_verified` / … | per item |
| `copyrightStatus` | Redistribution status | `reposted` / `pending` |
| `modifications` | Transcription/normalization/editorial changes | "none" / "whitespace normalized" |

**Rules:**
- Never set `verificationStatus` to imply official without a primary source.
- A repost appearing in the repository is not evidence of official status.
- Items with no usable key, missing stimulus, or missing audio/transcript are reported "not scored" with a reason, never graded on a guess.
- Curated keys remain SHA-256 bound to `promptSha256`/`optionsSha256` (fail-closed, verified by `scripts/exams/verify_curated_keys.mjs`).
- The 22 OCR/HTML papers continue to carry low-confidence warnings; they are reviewed but not rewritten (rewriting = fabrication).

### Mock-exam labeling

Generated mocks assembled from multiple papers are **not** authentic official papers. Label them "tự tổng hợp từ các bản chép" / "assembled from practice papers". Never imply authenticity.

---

## 4. Listening module plan

### Current state (verified)
- 868 listening items across the archive; audio is **not embedded** in any paper.
- 325 items have transcript fallback; 543 lack both audio and transcript (exempt `missing_stimulus` / `listening_audio_and_transcript_missing`).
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
- Evidence levels: `source_supported` 3,174 · `cross_validated` 1,670 · `disputed` 2,238 · `editorial_estimate` 1,846 (all 1,945 editorial estimates flagged `needsIndependentValidation: true`).
- 4,844/4,844 source-backed senses verified against pinned reference snapshots (CEFR-J 1.5, Octanove, Oxford 3000/5000, Cambridge EVP).
- **Recommendation:** default learning levels B2 + C1 (the specialized-entrance-exam band), C2 optional, "Chưa phân loại" never auto-on. This is the agent's evidence-based recommendation (user-delegated). Confirm via `CONTENT_QUALITY_PLAN` review.

### 6.2 English-definition style
- Comprehensible to the intended learner (grade-10 specialized-entrance audience, Vietnamese L1).
- Precise, consistent, useful for distinguishing senses.
- One style for all new/edited definitions; legacy definitions audited for consistency.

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

## 9. Copyright and redistribution

- Exam materials: 106 papers from a single repost domain (`tailieudieuky.com`); 0 official sources. Redistribution status must be recorded per paper; none assumed cleared.
- Vocabulary sources: registry `docs/vocabulary-sources.json`; each `ref` must exist in the registry; `supports` must state what the source proves.
- Phrase sources: 492 exam-locator phrases tied to specific transcribed lines; 288 dictionary locators.
- Branding: existing logo `branding/logo-lockup.png` is the application identity; no replacement logo commissioned. Favicon/og assets exist in `branding/` but wiring is deferred (owner decision).
- Third-party notices: `THIRD_PARTY_NOTICES.md` documents reference-content copyright scope.
- **Do not distribute content without adequate permission.** When in doubt, treat as not-cleared and label provenance.

---

## 10. Content-validation workflow

1. **Ingest:** new/existing papers get front matter + SHA-256 content hash; provenance fields mandatory.
2. **Parse:** `parseExamQuestions` / `extractExamAnswerKeys` (protected) extract items; boundaries automatic and marked unverified.
3. **Key assignment:** curated keys SHA-256 bound; fail-closed verification via `verify_curated_keys.mjs`.
4. **Provenance review:** each item's source/reliability/verification/copyright recorded.
5. **Explanation review:** editorial/source-backed only; AI drafts human-reviewed and labeled.
6. **Vocabulary/phrase review:** CEFR + translation audit logged; no invented glosses; no headword additions.
7. **Publish gate:** no item labeled official without primary source; mocks labeled assembled; scores labeled application-calculated.

---

## 11. IELTS scope decision (feasibility)

Investigate IELTS Academic, IELTS General Training, TOEFL, VSTEP. Recommend realistic scope based on audience relevance, content availability, legal redistribution rights, assessment quality, implementation complexity, maintenance cost.

**IELTS Writing:** feasibility study. If reliable scoring/feedback cannot be justified (assessment validity, copyright, implementation cost), exclude and document the exact reason. Do not present automated writing scores as authoritative.

This decision is recorded in `DECISIONS_PENDING.md`.

---

## 12. Evidence references

- `data/exam-answer-keys.json` — 106 records; 6,708 / 5,155 / 1,553; confidence HIGH 0 / MEDIUM 4,281 / LOW 1,031 / VERY_LOW 1,396; listeningItems 868; writingItems 157.
- `data/exam-curated-keys.json` — 2,146 entries (1,407 scorable + 739 exempt).
- `docs/exam-provenance-audit.md` — 0/106 official cross-checks; one repost domain; 0 Sở/trường sources.
- `docs/exam-anomaly-classification.md` — 937 sentences in 92 papers.
- `data/vocabulary.json` — 8,852 / 8,112 heads / 740 merged; 8,928 senses; 75 multi-sense; CEFR & evidence distributions.
- `data/phrases.json` — 1,094 entries.
- `docs/vocabulary-sources.json`, `docs/vocabulary-curation.json` — source registry & curation rules.
- `PRIVACY.md`, `THIRD_PARTY_NOTICES.md` — privacy & copyright scope.
- README.md — audio not embedded; transcript fallback; OCR review notes.
- DEFECTS.md D28 — 157 essay + 1 text = 158 open-ended reconciliation.

---

**End of content quality plan.** Related: `ROADMAP_V1.1.0.md`, `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `RISK_REGISTER.md`, `DECISIONS_PENDING.md`.
