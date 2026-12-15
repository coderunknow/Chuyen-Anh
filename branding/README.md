# Chuyên Anh — brand assets

## Current identity: 2026

The selected 2026 identity is documented in [IDENTITY.md](2026/IDENTITY.md). It introduces the **Convergent Aperture** system: two opposing structured planes framing a central point of recall.

Current vector masters:
- [Standalone emblem](2026/emblem.svg), [monochrome emblem](2026/emblem-monochrome.svg), and [dark-surface emblem](2026/emblem-dark.svg)
- [Wordmark](2026/wordmark.svg) and [dark wordmark](2026/wordmark-dark.svg)
- [Light horizontal lockup](2026/lockup-light.svg) and [dark horizontal lockup](2026/lockup-dark.svg)
- [Simplified favicon](2026/favicon.svg)

The SVG masters use transparent backgrounds, no external dependencies, and the exact UTF-8 wordmark **Chuyên Anh**. PNG exports at practical sizes are supplied in the companion downloadable bundle.

## Previous identity retained for rollback

The prior exam-bank roundel and its exports remain unchanged at the root of this directory. They are retained as legacy assets until the replacement is accepted:
- logo-exam-bank-emblem.png
- logo-roundel.png
- logo-lockup.png / logo-lockup-dark.png
- favicon.svg, favicon.ico, favicon-16.png, favicon-32.png
- apple-touch-icon.png and social-preview.png

## Offline integration constraint

The app remains a standalone HTML file with embedded data. Its static-app test rejects `<link>` elements and external script sources. This change updates the repository README image reference to the SVG lockup, but deliberately does not add an external stylesheet, script, font, or linked favicon. Favicon wiring and replacing the in-app `CA` header tile require a separately validated inline-only change to `index.html`.

See [the 2026 identity rationale and selection](2026/IDENTITY.md).
