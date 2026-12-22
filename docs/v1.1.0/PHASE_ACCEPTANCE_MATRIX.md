# Chuyên Anh v1.1.0 — phase acceptance matrix

**Branch:** `arena/27fc588f-chuyen-anh` · **base:** `72d9dc3` · **PR:** #121 (open, 100 commits, 52 since base).
**Final implementation HEAD:** `e9bfc4251f66e394340c889beac3a5d17fade18c` (this record is the commit immediately after it) · **diff at that head:** 134 files, +33 441 / −3 758.
**Verified:** 2026-12-21 (UTC), on `e9bfc42` — the head every number below was measured on.
**Verdict: PHASE INCOMPLETE.** The matrix below says exactly what is done, what is partial and
what is blocked, and what each one needs. Nothing in this document claims accessibility
conformance, device acceptance, rights clearance or a benchmark improvement that was not
measured.

---

## 1. Commits delivered in this run (each one phase-scoped, each one green in CI)

| Commit | Phase | What it did |
|---|---|---|
| `94f5401` | C5 / EX-01 | The three mock modes ship as `composeMockPaper` behind `MOCK_SECTION_REQUIRED`: skill, mixed-skill with the union partition asserted, full paper with an empty-allowed guard |
| `c254386` | E1 / GM-01 | `LEVELS`, `LEVEL_STEP` and the streak have their own switches in settings; the streak is a **state-based observation**, not an XP component |
| `0429635` | C6 (filters) | `EXAM_CONTENT_SKILLS` / `EXAM_CONTENT_TYPES` (indexable, source-anchored) drive both the filter UI and the **decision** |
| `4537da9` | E2 / GM-02 | XP = `correctFirstPass + completedSession + levelStep`; the two volume-rewarding rules are **gone, not relabelled** |
| `88720e6` | GM-04 | `motion-budget.json` + `tests/motion-budget.test.mjs` (8 cases) + the CI node that reads them |
| `526c68a` | D2 / DP-40 | The DP-40 bounded local attempt was **made** (JDK 17 installed, Bubblewrap 0.21.0) and stopped at its bound; the walls and the reason are recorded |
| `16430d6` | B2 flow 2 | Three study-session prototypes, a discriminating benchmark, direction **D** selected |
| `e9bfc42` | B2 flow 3 | Three exam-attempt prototypes, a benchmark that **did** separate the layouts, direction **G** selected, and a prototype that failed axe |

## 2. Gates, on `e9bfc42`

| Gate | Result |
|---|---|
| `node --test tests/static-app.test.js` | **1345 tests / 1340 pass / 5 skipped / 0 fail** (1340/5 is the CI-parity figure with playwright absent; with playwright installed it is 1345/1345) |
| Python unittest (585 tests) | **OK**, 0 failures, 0 skips in CI parity |
| Evidence manifest | **13 entries, 0 failures, 0 unbound artifacts** |
| `mutation-critical-paths` | **34/34 killed, 0 survived, 0 inconclusive** |
| `readiness_counts.py --check` | `ok: readiness counts match the measured suites` (1448 pass / 5 skipped / 0 fail of 1453) — only when playwright is **absent**, which is the CI state |
| Archive validation | **5/5 pass** |
| `validate_module_graph.py` | **OK** |
| `shard_browser_suite --check` | **OK, 3253** |
| `browser-english-ui.cjs` (local Chromium 133) | **PASS** |
| Hosted CI on `e9bfc42` | **all green** — Static checks success, accessibility (WCAG 2.2 AA) success, 15/15 browser shards success (chromium/firefox/webkit), checks success, probe success, validate success, Pages content smoke success, Validate exam archive success |

## 3. Phase-by-phase matrix

### A — Audit and baseline

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| A1 static baseline | DONE | — | — | Static checks |
| A1.4 runtime failure inventory | PARTIAL | `FAILURE_STATE_INVENTORY.md` (48 rows) is **absent from the repo** and the roadmap's A1.4 row does not carry its status; the row cites `audit/v100/FAILURE_STATE_INVENTORY.md` (163 lines) which exists | — (agent: either land the missing doc or correct the citation) | `test_audit_document_counts` |
| A2.2 browser harness | DONE | — | — | browser shards |
| A2.3 manual keyboard layers | **DEFERRED** | Not attempted: no Android, no keyboard OS, no screen reader | Re-run in a browser **only when a keyboard is available** (DP-39) | none until then |
| A2.4 device + low-end | **BLOCKED** | `DEVICE_MANIFEST.md` `NOT PERFORMED — no Android or TWA build in this tree`; no `adb` in the sandbox (verified `command -v adb` → empty) | Provide Android + `adb` + the test device, **or** DP-39's "when no device exists" waiver | D2 / B5 |
| PERF-01 performance | PARTIAL | No `adb`, no `PERF_TRACE.md`; a Chrome trace **was** taken on a local 1040 ms reference run but it cannot reproduce against the app's own budget | Provide Android + `adb`, or accept the desktop-trace reading as a different measurement | `RECORDED_NOT_MEASURED` |
| DEF-04 CI job investigation | **UNRESOLVED** | Two historical failures have **no established root cause**: the WebKit cancel (run `47049796648`) and Firefox shard 4 (run `47028583473`). The roadmap also records the cache/install bound as **unverified beyond one run**. Neither was reproduced in this run — every job on `e9bfc42` passed | Re-run those two historical jobs, or close DEF-04 with a root cause on the current evidence | DEF-04 |
| Release readiness for v1.1.0 | **NOT RECORDED** | `audit/v100/FINAL_READINESS_CHECKLIST.md` is the **v1.0.0** checklist; no v1.1.0 readiness conclusion exists in the repo | Write the v1.1.0 readiness conclusion | release gate |
| Roadmap / decision-log reconciliation | DONE | — | — | — |
| `SEC-01_INVENTORY` | DONE | — | — | mutation, SEC-01 gates |

### B — Application UX

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| **B1** exam setup | **DONE** | — | — | DP-17 gate: `prototype_tasks.json` = axe 0 violations, T1 and T2 complete; prototype A chosen (one question at a time, never a multi-column question bank on mobile, answer grid reachable with no horizontal scroll) |
| **B2** other screens | **PARTIAL — 4 of 11 flows** | Navigation, dashboard, vocabulary and phrase learning, listening, statistics, progress, settings have **no prototypes and no benchmarks** | Agent to build each flow's 2–3 prototypes and its benchmark before entering B2 for it (DP-17) | DP-17 for those flows |
| — flow 2, study session | DONE | n = 1, structural only; **no screen reader, no manual keyboard, no timing** | same | same |
| — flow 3, exam execution | DONE | same limits; **H's `definition-list` failure is in a prototype, not the app** | same | same |
| — flow 4, exam review | DONE | same limits; **all six axe scans clean**, so this flow's decision rests on task and layout numbers alone; the paged layout's per-question extrapolation is structural, not measured | same | same |
| **B3** PWA/offline | DONE | — | — | — |
| — evidence | — | `manifest.webmanifest`, `service-worker.js` (versioned cache from `APP_VERSION`), `data/learner-stores.js` quota preflight, `boot-recovery.js`, `update-prompt.js` (ACCEPT/DEFER), 16 unit tests (`service-worker` 7, `pwa-offline-notice` 4, `boot-recovery` 5) and `browser-pwa.cjs` (offline navigation after warm-up, full offline HTML cached, update notice) | — | browser shards |
| **B4** accessibility | **PARTIAL** | Automated layer green (WCAG 2.2 AA gate passes; axe 0 on every prototype measured). The **manual layers are not performed**: keyboard-only on a real keyboard, touch target size, reflow at 200 %/400 % zoom, 200 % text spacing, native zoom, contrast sampling — all held by DP-39 and DP-24 | Provide a keyboard device; then re-run | `a11y_manual_layers` |
| **B5** performance | **PARTIAL** | No Android, no `adb`, no low-end device. Reproducible A/B **does** exist for architecture (`architecture_benchmark.json`, 15 samples/candidate, Chromium 133) but there is **no baseline for the app's own page-weight/latency budget on a low-end device** | Provide Android + `adb` + the target device; provide DP-04's API/RAM | B5 budget gate |
| **B6** architecture benchmark | **DONE** | `architecture_benchmark.json` (Chromium 133, 15 samples/candidate) + `BASELINE_FROZEN_2026-12-09.md` (base `51d49eb`) + `ARCHITECTURE_DECISION.md` (175 lines, 2026-12-09) | — | — |
| — roadmap citation | DONE | — | — | — |
| GM-03 dark theme | NOT STARTED | No evidence in the roadmap or the code | — | — |

### C — Content

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| C1 schema/provenance | DONE | `evidence/rights/README.md` + `registry.json` + `tests/test_audit_document_counts.py` | — | rights gate |
| C2 vocabulary + phrase audits | PARTIAL | Audits **complete and green**: `gloss.v1` 8852 headwords / 8928 senses / 53 phrase-bank entries / `check ok`. Authoring **blocked**: `usageNote` **0 / 8928** (all 8,928 required) and `definition` present on only **2 461 of 8 928** senses (27.6 %, WordNet-covered) — **6,467 senses have no definition at all** | Content rights and editorial capacity (DP-07, DP-08) | `AUDIT_COMPLETE_AUTHORING_BLOCKED` |
| C3 listening + explanations | **BLOCKED (content)** | `data/vocabulary.json` (8852 rows): `audio` 0, `transcript` 0, `explanation` 0. `data/phrases.json` (1094 rows): `explanation` 0. `data/audio/` is **empty**. The **schema is ready** (C1 `audio` / `transcript` / `explanation` fields and the `phrase-card` explanation slot) but there is no licensed content to put in it | Same gate as C2: licensed audio and source-backed explanations (DP-07, DP-08) | content-rights gate |
| C4 exam engine | DONE | `profiles.js` ships `chuyen-anh-grade10` only, as C4 specifies | — | DP-16 |
| **C5** mock composition | DONE | `composeMockPaper` + 19 new tests; guards `MOCK_SECTION_REQUIRED`, `MOCK_MIXED_INSUFFICIENT_POOL`, `MOCK_TEMPLATE_EMPTY`; mixed-skill union partition asserted **per selection** | — | browser-english-ui |
| **C6** filters, timer, screen | **PARTIAL** | Skill + question-type filters **built** and indexed; timer mode **built** (`exam-clock-setup`, `exam-pause-confirm`, `exam-timer-mode`). The **C6 exam screen** row in the roadmap still reads "No exam screen" — the Chuyên Anh
  practice view exists, but the C6 screen has not been built | Agent (remaining B2 work) | — |
| C7 / C8 IELTS·TOEFL·VSTEP | **BLOCKED** | `HOSTS` = the app's GitHub Pages host + `localhost`/`127.0.0.1`; `archive/hosts.py:2` says the list is **only for the archive validator** and never an export allowlist. DP-17 forbids entering B2 for these screens. **No redistribution rights are verified for any IELTS/TOEFL/VSTEP material** | Owner: publish the hosts needed (HTTPS), supply rights evidence, or drop the hosts | `HOSTS_ALLOWLIST` |

### D — Packaging

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| D1 export/import | DONE (substantially) | Versioned export (`version: 1`), validated import, backup-before-import (`backup-preview` 14 tests), duplicate/unknown-id detection (`droppedIds`), migration tests for old v1 backups (`learner-import` 7, `file-actions` 32), documented rollback (`docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md`) | — | — |
| D2 TWA | **BLOCKED at its bound** | DP-40 wall evidence: `openjdk-17-jre-headless 17.0.41+9` and `@bubblewrap/cli 0.21.0` were **actually installed and verified**; `bubblewrap init` then needed the Android SDK (`dl.google.com` → **no route**) and its manifest fetch from the **GitHub Pages production origin** (`chuyen-anh.github.io` → **no route**), both off the network allowlist, with the JDK bootstrap prompt interactive (`bubblewrap --version` does not print a version, it asks). Abandoned within the bound. **No TWA bundle, no install, no offline/device evidence** | Publish the two hosts, or use a runner that already has the Android SDK. **Install/offline on device** (DP-04) and **`assetlinks.json` on the production origin** are owed regardless | `HOSTS_ALLOWLIST`, `DP-40` |
| D3 Windows NSIS | **BLOCKED** | `makensis` absent, no Windows runner, no `windows/` build script | Owner: NSIS + a Windows runner, or a waiver | `PLATFORM_TOOLCHAIN` |
| D4 updater | web DONE, packaged **BLOCKED** | `update-prompt.js`, `ACCEPT_OFFLINE_UPDATE`, `test-pwa-update` (6 tests), `browser-pwa.cjs` update notice. No packaged install ⇒ no packaged update path | blocked by D2/D3/D6 | — |
| D5 macOS | **BLOCKED** | No macOS toolchain, no `macos/` build script | same | `PLATFORM_TOOLCHAIN` |
| D6 Linux installers | **BLOCKED** | `appimage-builder`/`appimagetool`/`dpkg`/`rpmbuild`/`docker` **absent**; no `scripts/build_linux_installer.sh` | same | `PLATFORM_TOOLCHAIN` |

### E — Engagement

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| E0 default scope | DONE | `SIMULATION_ONLY` | — | — |
| **E1** levels + streak | **PARTIAL** | Both have switches (off in production) and are excluded from XP (`levelStep` only, streak not an XP component). Leagues **not built**; the non-addictive floor **not met** | Design the league concept against the floor, or accept PARTIAL | E1 gate |
| **E2** XP | **PARTIAL** | Volume rules **deleted** (`correctFirstPass 10`, `completedSession 25`, `levelStep 500`; seed **10800** unchanged, so `browser-learning.cjs:2113` holds). Leagues unbuilt; **FR-6.5 retention half is open** (explicitly recorded as the record's honest limit) | same | same |
| **E3** evidence-based personalisation | **DONE** | `SIGNAL_STORAGE_KEY='chuyen-anh.signals.v1'`, `SIGNAL_KINDS`, `SIGNAL_RULES.recurringMisses 2 / falseMasteryMisses 2`, `KIND_RANK` falseMastery 0 → recurringMiss 1 → dormant 2 → overdue 3; **36/36 tests** | — | — |
| E4 reduced-motion + A/B + metrics | **NOT STARTED (by design)** | E4 is explicitly **post-release** (DP-24, "do not start E4 in this phase") | Post-release | — |
| GM-01 | PARTIAL | Leagues unbuilt | — | — |
| GM-02 | DONE | with the recorded limit (retention half open) | — | — |
| **GM-04** motion budget | DONE (budget) / PARTIAL (surface) | `motion-budget.json` + 8/8 tests + CI node + 4 reduced-motion blocks. Two declared PARTIAL exceptions (`.option.wrong shake` + `.feedback card-in`; `.summary-mark pop` + `.badge--new pop`) | Agent: split those pairs into separate elements if full coverage is wanted | motion budget |

### F — Platform features

| Item | Status | Missing evidence | Owner action | Gate affected |
|---|---|---|---|---|
| F0 | DONE | `SIMULATION_ONLY` | — | — |
| F1 auth | **BLOCKED** | Hosts needed (`api.supabase.com`, `auth.example.com`) are outside the allowlist | Publish the hosts; verify against **current official Supabase docs** (DP-05) | `HOSTS_ALLOWLIST` |
| F2–F4 sync / account / privacy | **BLOCKED** | Gated behind DP-05, owner input on retention, deletion and rollback semantics | Owner decisions | DP-05, DP-19, DP-23, DP-29, DP-30, DP-36, DP-39 |
| F5 audit/rollback | **BLOCKED** | Same host dependency | same | `HOSTS_ALLOWLIST` |
| Signed-out learning | DONE | Offline-first, no auth required | — | — |

## 4. Benchmarks actually taken (reproducible, vs the previous valid baseline)

| Benchmark | Baseline | Result | Claim |
|---|---|---|---|
| `architecture_benchmark.json` | `51d49eb` (frozen in `BASELINE_FROZEN_2026-12-09.md`) | A 1000.0 / B 1108.0 / C 998.0 ms cold median, 15 samples/candidate, Chromium 133 | **No improvement is claimed.** C is not better than A; C wins on payload, B on offline, A on cold median. The decision was recorded on trade-offs |
| `prototype_tasks.json` (B1) | — | axe 0 on all three; T1 and T2 complete on both viewports | direction A selected |
| `learn_tasks.json` (B2 flow 2) | — | axe 0 × 6 runs; task metrics **did not discriminate** (recorded as such); layout metrics did | direction D selected |
| `exam_exec_tasks.json` (B2 flow 3) | — | axe 0/0, 0/**1**, 0/0; X2 key presses 11 / 13 / 22; mobile scroll 0 / 95 / 0 px | direction G selected |
| `payload_breakdown.json`, `boot_ab_51d49eb_vs_branch.json` | `51d49eb` | re-measured, recorded | no improvement claimed |

**No low-end-device, no Android and no `adb` benchmark exists.** That gap is the reason B5 and
PERF-01 stay PARTIAL.

## 5. Risks still open

1. **B2 is 4/11.** Seven screens have no prototypes and no benchmarks, and DP-17 forbids
   entering B2 for them until they do.
2. **No manual accessibility layer has been performed** — keyboard-only, touch target size,
   reflow, zoom, text spacing, native zoom and contrast are all unperformed (DP-39, DP-24).
   The green WCAG gate is the **automated** layer only and is not a conformance claim.
3. **No device, no install, no `assetlinks.json`.** Build success is not install acceptance
   (DP-40), and the two network walls are still open.
4. **Content authoring is blocked** on rights and editorial capacity (C2/C3, DP-07/DP-08):
   8,928 usage notes, definitions for 6,467 senses, every explanation, every audio file.
5. **One prototype axe defect was found and is recorded rather than fixed** — H's
   `definition-list` failure (prototype only; production keeps the timer outside a `<dl>`). It
   is the clearest demonstration that these benchmarks measure something.
6. **C7/C8 host and rights gates** remain closed; nothing may be added for those screens.
7. **There is no v1.1.0 release-readiness conclusion**, and DEF-04's two historical CI
   failures still have no established root cause. (Reconciliation of the roadmap, decision log
   and design log with what was actually built **is** done: B3, B6 and D1 now carry status
   blocks, and DP-12/DP-13 read *Resolved* with the B6 citation.)

## 6. Owner actions required

| # | Action | Unblocks |
|---|---|---|
| 1 | Provide Android + `adb` + a test device, **or** DP-39's waiver | A2.4, PERF-01, B5, D2 |
| 2 | Publish `dl.google.com` and the GitHub Pages production origin to the sandbox allowlist, **or** run on a runner with the Android SDK | D2 |
| 3 | Decide DP-05 (Supabase host publish) with current official docs | F1–F5 |
| 4 | Decide DP-07 / DP-08 (content rights + editorial capacity) | C2, C3 |
| 5 | Provide NSIS / Windows, macOS and Linux toolchains, **or** record waivers | D3, D5, D6 |
| 6 | Publish the hosts C7/C8 need **and** supply redistribution-rights evidence, **or** drop those hosts | C7, C8 |
| 7 | Write the v1.1.0 release-readiness conclusion, and root-cause or close DEF-04 | DEF-04, release gate |
| 8 | Provide a keyboard device so the manual accessibility layers can run | B4, DP-39 |

## 7. Verdict

**PHASE INCOMPLETE.**

Every criterion that could be satisfied inside this sandbox has been satisfied and is green on
`e9bfc42`: C5, E1, C6 filters, E2, GM-04, D2's bounded record, B2 flows 2 and 3, plus the
pre-existing B1, B3, B6, C1, C4, E0, E3 and F0. The blockers are **not** test failures — they
are missing real-world evidence (devices, toolchains, network hosts, licensed content, manual
accessibility layers) and they are listed above with the exact gate each one holds. No blocked
mandatory scope has been dropped, and no simulation has been substituted for acceptance.
