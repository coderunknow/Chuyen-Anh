# Chuyên Anh — v1.1.0 UX & Accessibility Audit

**Product:** Chuyên Anh — offline flashcard & grade-10 specialized English entrance-exam practice
**Repository:** `https://github.com/coderunknow/Chuyen-Anh`
**Baseline commit:** `main` = `2035df8` (`APP_VERSION = 'v1.0.0'`, `index.html` 28,279,108 bytes)
**Status:** Phase 1 planning only. No production code changes in this phase.

Target: **WCAG 2.2 AA** for core flows (learn, exam practice, settings). This audit reports current findings, the Classic/Studio redesign direction, responsive behavior, interaction design, visual direction, animation principles, and a WCAG 2.2 AA gap analysis.

Related: `ROADMAP_V1.1.0.md` (Phase A a11y workstream TD-02), `PERFORMANCE_AUDIT.md` (motion/animation cost), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (UI shell module), `PRODUCT_SPEC_V1.1.0.md` (FR-3 accessibility requirements).

---

## 1. Current UI state (audited from index.html and README)

### 1.1 What exists and works

- **Two interfaces on the same DOM/logic:** Classic ("Premium Academic": light surface, navy topbar, green/teal accent, card shadows) and Modern/Studio ("paper-warm masthead, horizontal navigation, flat panels, hard shadow buttons, mono labels") switched via `document.documentElement.dataset.ui`, no per-interface code branches. Interface choice stored in `chuyen-anh.presentation.v1`, togglable from the topbar (≥680 px) and Settings.
- **Themes:** system/light/dark (default follows `prefers-color-scheme`, manual choice persisted). CSS custom properties per theme.
- **Language:** Vietnamese/English, persisted separately (`chuyen-anh.language.v1`), not in progress backups.
- **Focus:** `:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }`.
- **Reduced motion:** honored (`prefers-reduced-motion`); transitions zero-duration under reduced motion (a prior regression — nonzero global transition duration — was fixed).
- **Controls:** answer choices are named `<role="group">` + `aria-label` groups matching real controls; keyboard shortcuts (`Space`, `1–4`, `Enter`, `R`) act on the displayed card only.
- **SVG icons** embedded in the file; responsive grid layout with sidebar on desktop, stacked task-focused layout on narrow screens.
- **Feedback:** immediate correct/incorrect; animated progress; confetti only at real milestones (new badge or perfect session ≥5 turns); CSS/canvas only, no external libs, non-blocking, no audio.
- **Meaning show/hide** (`chuyen-anh.presentation.v1`): `show`/`hide`, per-item "Hiện nghĩa" unlock without changing global setting or writing localStorage.
- **Session types:** due/weak/new/random/favorites/sprint/mixed; due session excludes never-studied `new` cards.
- **Error handling:** import validated before write (never overwrites a good backup on invalid import); storage-write failures reported as errors, not success.

### 1.2 What is unsatisfactory (the user's stated position)

The user considers the existing UI unsatisfactory, **particularly examination practice**. The redesign must address the application as a whole, not just change colors. Specific known pain points (from the product mandate and README):

- Excessive scrolling; screen separation and task-focused workflows need improvement.
- Dashboard/learning overview, exam setup and execution, vocabulary/phrase learning, listening, statistics, and progress screens need redesign.
- The user wants a professional, polished, compelling visual presentation across the whole app.
- Animation quality matters more than quantity; no excessive decorative motion, counters, badges, or widgets.
- Gamification may draw high-level inspiration from Duolingo without copying protected visual assets, exact interface, or trade dress.

---

## 2. Known UX defects (evidence-based)

| # | Defect | Evidence | Impact |
|---|---|---|---|
| UX-01 | Examination practice UI is the least satisfying flow | User mandate: "existing UI unsatisfactory, particularly examination practice" | Core workflow affected; learners avoid exams |
| UX-02 | Excessive scrolling / poor screen separation | Mandate: "Excessive scrolling", "Screen separation and task-focused workflows" | Fatigue on mobile; context lost between sections |
| UX-03 | No dedicated, polished listening experience | `listening-audio-unavailable` flag; no embedded audio; transcript fallback only | Listening module incomplete (mandate priority) |
| UX-04 | Favicon / `og:`/`twitter:` metadata not wired | branding/README: "NO favicon or meta wiring exists in index.html yet"; static-app test forbids `<link>` | Poor tab/bookmark/social identity; deferred, owner decision needed |
| UX-05 | Animation/reduced-motion regressions possible | Historical: "global nonzero reduced-motion transition duration introduced transitions even on normally nonanimated elements" (fixed); "unreadable inherited text on a dark-mode toggle with reduced motion" (reproduced) | Motion-sensitivity a11y risk |
| UX-06 | WCAG 2.2 AA not verified | No automated a11y release gate; axe used in browser suites but not as a gate | Compliance unknown |

---

## 3. Accessibility gap analysis (WCAG 2.2 AA)

Method: document review of `index.html` markup/ARIA patterns plus the browser suites' axe usage. **Not** a full automated scan (no browser automation available in this sandbox for the current build); automated-only results are explicitly not claimed as compliance.

### 3.1 WCAG 2.2 AA success criteria — status (assessed by inspection)

| WCAG 2.2 AA criterion | Assessment | Basis |
|---|---|---|
| 1.4.1 Use of Color | Partial | Color used with custom-property themes; need to verify color is never the only conveyor of state |
| 1.4.3 Contrast (Minimum) 4.5:1 / 3:1 large | Partial | Theme token palette defined; light/dark ratios not measured |
| 1.4.10 Reflow (320 px equiv.) | Partial | Responsive grid exists; not verified at 320 px / 400% zoom |
| 1.4.11 Non-text Contrast 3:1 | Partial | UI component tokens defined; unmeasured |
| 2.1.1 Keyboard | Partial | Keyboard shortcuts exist; full keyboard-only traversal of exam flow unverified |
| 2.1.2 No Keyboard Trap | Unknown | Not tested |
| 2.4.3 Focus Order | Partial | Logical layout asserted; unverified |
| 2.4.7 Focus Visible | Yes | `:focus-visible` 3px outline defined |
| 2.4.11 Focus Appearance (AA) | Partial | 3px outline exists; contrast/size against theme not measured |
| 2.5.7 Dragging / 2.5.8 Target Size 24×44 CSS px | Unknown | Touch targets not measured |
| 3.2.1 On Focus / 3.2.2 On Input | Partial | Controls asserted not to change state on focus alone |
| 3.3.1 Error Identification / 3.3.3 Error Suggestion | Partial | Import errors reported in Vietnamese; exam errors labeled; comprehensiveness unverified |
| 4.1.2 Name, Role, Value | Partial | Answer groups have `role="group"`+`aria-label`; not all controls audited |
| 4.1.3 Status Messages | Partial | `aria-live="polite"` handoff strip used; coverage unverified |
| 2.2.2 Pause, Stop, Hide / reduced motion | Partial | `prefers-reduced-motion` honored; confetti only at milestones |
| 2.5.5 Target Size (AAA) / 2.5.6 Concurrent Input | Out of AA scope | Not required for AA |

**Key gap:** none of the above has been verified by an actual automated scan or keyboard/screen-reader session on the current build. The audit must treat WCAG 2.2 AA as a **target to verify**, not a status already held.

### 3.2 What "not automated-only" means here

Per the mandate: "Do not claim WCAG compliance based solely on an automated scanner." The browser suites already use axe-core (`wcag2a,wcag2aa,wcag21a,wcag21aa`) but only within `browser-exams.cjs`/`browser-learning.cjs`, not as a release gate, and not runnable in this sandbox. Phase A must add a dedicated a11y CI gate plus documented manual keyboard/screen-reader checks (TD-02).

---

## 4. Redesign direction (Classic and Studio retained)

Both modes are retained as distinct experiences unless evidence shows a compelling reason to consolidate. No evidence yet supports consolidation; the single-DOM/single-logic switch is an asset to preserve.

### 4.1 Navigation & information architecture

- **Top-level:** Learn (sessions), Exams (papers), Vocabulary (search/browse), Phrases, Statistics, Settings. Task-focused screens, not one crowded dashboard.
- **Mobile-first stacking:** narrow screens use a bottom or drawer navigation; desktop keeps the sidebar + grid. Avoid forcing identical layouts across platforms.
- **Reduce scrolling:** split long screens into task-focused screens with clear "next action"; pagination remains capped at 50 rows.

### 4.2 Examination practice redesign (priority)

- Setup screen: pick paper, year, region, skill, timer mode (authentic/custom/disabled, per-section timing, pause/resume), then start — one screen, not a multi-step scroll.
- Execution screen: one question at a time, answers hidden until submit, clear "not scored / exempt" reasons, timer prominent but configurable.
- Review screen: answer, candidate key, verification status, source, confidence, explanation; flag/redo incorrect.

### 4.3 Visual direction

- Professional, coherent, polished; one visual system shared by Classic and Studio (tokens for color, type, spacing, radius, shadow, touch target, breakpoint, motion).
- No excessive decorative elements, counters, badges, motion, or widgets.
- Motion used purposefully: state changes, progress, feedback, interaction; quality over quantity; respects `prefers-reduced-motion`.
- High-level inspiration from Duolingo (motivation, clarity) without copying protected assets or trade dress.
- Existing logo (`branding/logo-lockup.png`) is the application identity; favicon/og wiring is a deferred owner decision (UX-04).

### 4.4 Animation principles

- Purposeful only: progress, feedback, state change, interaction.
- Zero-duration under `prefers-reduced-motion`.
- Non-blocking, no layout thrash, no focus stealing, no audio.
- CSS/canvas internal, no external animation libraries.

### 4.5 Gamification (UX layer)

- Each optional component (XP, levels, badges, streaks, animations) has an individual on/off toggle; none forced.
- No manipulative pressure, meaningless XP inflation, or rewards disconnected from learning.

---

## 5. Responsive behavior

- Grid layout (sidebar 232 px + main) on ≥ breakpoint; stacked on narrow screens.
- Must support 320/375/768/1024/1440 px widths (browser suites already test these sizes).
- Text scaling and reflow without loss of content (WCAG 1.4.10).
- Touch targets ≥ 44×44 CSS px (to verify, 2.5.8 AA).

---

## 6. Recommended a11y / UX workstream (Phase A)

| Step | Action | Exit criterion |
|---|---|---|
| A1 | Add axe-core `wcag2aa` to CI as a release gate on core flows | CI fails on `wcag2aa` violations |
| A2 | Keyboard-only pass over learn + exam + settings | All functions reachable via Tab/Space/Enter/1–4 |
| A3 | Focus-order + focus-visible verification on all themes | Focus visible, logical order, no traps |
| A4 | Contrast audit of light/dark token pairs | ≥ 4.5:1 normal / 3:1 large / 3:1 non-text |
| A5 | Reduced-motion + text-scale spot checks | Motion zero-duration when enabled; reflow OK at 320 px |
| A6 | Screen-reader spot check (NVDA/VoiceOver) on one learn + one exam flow | State, errors, progress announced |

Unverified items are marked; none are claimed as passing until the above is executed.

---

## 7. Evidence references

- `index.html` — theme tokens (`--bg`, `--primary`, etc.), `:focus-visible`, `[data-theme="dark"]`, `.brand-mark`, `.topbar`, `.layout`, `.sidebar` (lines 1–~400); `aria-live="polite"` handoff strip (~line 548900 region); answer groups `role="group"`+`aria-label`.
- README.md — "Giao diện 'Premium Academic' và chuyển động", "Hai giao diện Classic và Modern", meaning show/hide, reduced motion, gamification/XP/badges, responsive layout, keyboard shortcuts.
- branding/README.md — logo-lockup.png identity; favicon/og wiring deferred; `<link>` forbidden by static-app test.
- `audit/v100/DEFECTS.md` — D7/D8 (Chromium focus-outline and skip-rotation pins), D14 (axe wcag21 rules added).
- `.github/workflows/ci.yml` — browser matrix with axe-core (not a release gate).
- WCAG 2.2 AA — W3C recommendation; criteria referenced by number (assessment by inspection, not a scan).

---

**End of UX & accessibility audit.** Related: `TECHNICAL_DEBT_AUDIT.md` (TD-02), `PERFORMANCE_AUDIT.md`, `ARCHITECTURE_PROPOSAL_V1.1.0.md`, `ROADMAP_V1.1.0.md`.
