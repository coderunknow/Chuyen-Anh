# Chuyên Anh — identity system 2026

## Brand reading
Chuyên Anh's distinctive system moves from a large evidence-backed lexical archive to deliberate retrieval: 8,112 headword roots, 1,094 phrases, spaced repetition, CEFR-aware practice, and 106 transcribed specialist-exam papers. The identity represents **structured knowledge becoming usable mastery**, not “education” as a generic category.

## Three concept routes
| Route | Philosophy | Strengths | Weaknesses | Score / 25 |
|---|---|---|---|---:|
| **A — Convergent Aperture** (selected) | Two opposing stepped planes frame a central aperture; a restrained diamond marks information resolving into recall. | Distinct silhouette, negative space, simple geometry, monochrome support, strong small-size performance. | Abstract at first glance; diamond may feel generic unless the stepped geometry remains consistent. | **23** |
| **B — Lexical Strata** | Three offset layers align into a vertical spine, referencing index entries and progressive consolidation. | Directly tied to information architecture; scalable; easy to animate. | Can resemble a generic database/list icon; weaker long-term ownability. | **19** |
| **C — Theorem Knot** | Two folded strokes intersect to form a knot, representing language, logic and relationships between ideas. | Most expressive and distinctive at large sizes; strong intellectual metaphor. | More intricate at favicon sizes; may read as a generic chain/link. | **18** |

The selection scores are design judgements on a 1–5 scale across conceptual depth, originality, recognition, scalability and longevity. Route A wins on the balance of meaning and immediate recognition, not novelty alone.

## Symbol construction
- Two mirrored stepped planes form the silhouette.
- Their inner cuts frame a central aperture; the diamond is the point of focused recall.
- No fine strokes, gradients, shadows, books, caps, globes, flags or generic checks.
- At 16–32 px use favicon.svg, not a scaled full lockup.

## Palette
| Token | Hex | Role |
|---|---|---|
| Midnight ink | #17263A | Primary symbol and wordmark: authority, focus, legibility. |
| Warm ivory | #F6F2E9 | Dark-surface wordmark and calm paper-like contrast. |
| Champagne | #9C7D49 | Single focal accent: the transition from information to retained mastery. |
| Slate | #647286 | Secondary explanatory tone. |
| Paper | #FBFAF6 | Optional light surface; never baked into transparent logo masters. |

The accent is restrained and must not become a blanket gold treatment. The emblem must work in one colour.

## Typography
- Wordmark: Noto Serif semibold with modest negative tracking. The serif introduces academic authority; the geometric emblem provides contemporary contrast.
- Product UI: retain the existing system-font stack for offline reliability; do not load a web font.
- SVG uses the exact UTF-8 string **Chuyên Anh** (NFC), with no tagline.

## Production files
- emblem.svg — primary standalone two-tone emblem.
- emblem-monochrome.svg — one-colour master.
- emblem-dark.svg — standalone mark for dark surfaces.
- wordmark.svg / wordmark-dark.svg — wordmark variants.
- lockup-light.svg / lockup-dark.svg — horizontal transparent variants.
- favicon.svg — reduced high-contrast square favicon.
- Optimized PNG exports at practical sizes are delivered in the companion ZIP.

## Previous identity comparison
The previous system used an exam-bank roundel, violet/emerald palette, and literal card-based favicon. The 2026 direction removes the roundel, star, stacked-card illustration and violet/emerald treatment. It replaces category illustration with a self-contained geometric symbol and a functional palette. Previous assets remain untouched in the parent branding directory for immediate rollback.

## Offline integration boundaries
- No changes are made to index.html, embedded vocabulary, phrase data, exam data, localStorage schemas, learning logic, scripts or tests.
- The static-app test prohibits link elements and external script sources in index.html. Favicon wiring is therefore intentionally deferred rather than weakening the standalone offline contract.
- The README brand illustration uses the tracked SVG lockup. The app's inline CA header tile remains unchanged and requires a separately validated inline-only update.
