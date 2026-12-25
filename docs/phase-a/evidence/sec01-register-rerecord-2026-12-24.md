# SEC-01 register re-record, 2026-12-24

The frozen exception snapshot (`sec01-exceptions-snapshot-8542405.txt`) is unchanged. It still
lists the 44 EXCEPTIONS keys and reasons, and the current scanner reproduces the same 44 pairs in the
same order.

This change re-records two **static-site** entries in `docs/phase-a/sec01-innerhtml-register.json`. It
adds no exception and no new `${…}` expression, and it does not change the scanner or the
EXCEPTIONS table.

| Field | Before | After | Reason |
|---|---|---|---|
| `sites[38]` (exam-view.js, id 39) `interpolations[121]` | `escapeHtml(transcript)` | `escapeHtml(transcriptOf(question))` | T-04 stimulus plumbing: the transcript is chosen per item; still escaped |
| `sites[22]` / shell-view.js id 2 literal | "Luyện tập không bấm giờ…" | "Luyện tập có đồng hồ dẫn xuất (60 giây…)…" | Stale claim corrected to DP-37 |
| anchor of `exam-view.js` renderExamPractice call | `…, keysOverride);` | `…, keysOverride, stimulus);` | T-04 added the stimulus argument |

- `sha256 register.json` before: `30b6d2c2590b41ac4d99189baa078a161817392ccaa4348f92528efab0ef74ef`
- `sha256 register.json` after:  `2415fe9d3a320cacc6822a8a5cbba76ccdbe4928c86c8b28cb41ddfc995b4c72`
- `scripts/sec01_invariants.mjs` and `scripts/sec01_interpolations.mjs` are unchanged
  (`aab5793463e6…`, `fa5a6bb68d4e…`).
- Verification: `sec01-html-escaping.test.js`, `sec01-static-interpolations.test.mjs`,
  `sec01-invariants.test.mjs`: 54/54 pass.
