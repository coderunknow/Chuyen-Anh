# Storage Integrity & Rollback Design — v1.1.0 Phase A (A5)

**Status:** implemented mechanisms documented below are live in `index.html`; §9 lists what remains design-only (Phase D3 scope). This document closes the Phase A exit criterion *"storage-integrity/rollback design documented"* and is guarded against drift by `tests/storage-inventory.test.cjs` (wired into the CI `checks` job).

**Verified against:** `index.html` at session base `6919c853db3e249c28dab03d8877da9ccf90dce8` (baseline `6919c853`: Python 365 OK / 9 skip, Node primary 331/331; after this change Node primary 335/335, Python unchanged).

**Related:** `ROADMAP_V1.1.0.md` §9 (A5, D3), `ARCHITECTURE_PROPOSAL_V1.1.0.md` (recovery & rollback), `TECHNICAL_DEBT_AUDIT.md` TD-10, `PRIVACY.md` (telemetry scope).

---

## 1. Scope and non-goals

- **In scope:** every persistent store the web application writes in browser `localStorage`, the v1 progress-backup contract, the device-settings backup, cross-tab synchronization, quota/corruption failure behavior, and the import rollback procedure.
- **Out of scope:** the embedded exam/vocabulary/phrase data (read-only files inside `index.html`, not storage); the service-worker Cache Storage (application-code cache only, see `service-worker.js`); cloud synchronization (deferred beyond v1.1.0, DP-05); telemetry transmission (opt-in, one-shot, documented in `PRIVACY.md`).
- **No automatic backup exists.** Backups are learner-initiated exports (§5). Nothing is transmitted unless the learner clicks Send (telemetry only).

## 2. Store inventory

Every persistent key is version-suffixed `.v1`. Classes: `v1-contract` (progress-backup contract block), `v1-optional` (optional progress-backup block), `device-settings` (per-device UI state, separate export), `exam-local` (exam result/attempt stores), `telemetry-local` (opt-in diagnostics log and its consent flag), `display-local` (v1.1.0 dismissed learning-signal rows: pure presentation state for one device). `Exported in v1 backup` describes what `exportProgressBundle` writes (`always` = real values every time; `optional` = block may be absent or carry "no opinion"; `no` = never in the progress backup). `Cross-tab sync` is membership in `SYNCED_STORAGE_KEYS` (a `storage` event refreshes those keys only).

<!-- inventory:start -->
| Key | Defined by | Store class | Exported in v1 backup | Cross-tab sync |
|---|---|---|---|---|
| `chuyen-anh.progress.v1` | `STORAGE_KEYS.progress` | v1-contract | always | yes |
| `chuyen-anh.xp-awards.v1` | `XP_AWARD_STORAGE_KEY` | v1-contract | no | no |
| `chuyen-anh.prefs.v1` | `STORAGE_KEYS.prefs` | v1-contract | always | yes |
| `chuyen-anh.favorites.v1` | `STORAGE_KEYS.favorites` | v1-contract | always | yes |
| `chuyen-anh.history.v1` | `STORAGE_KEYS.history` | v1-contract | always | yes |
| `chuyen-anh.streak.v1` | `STORAGE_KEYS.streak` | v1-contract | always | yes |
| `chuyen-anh.study.v1` | `STUDY_STORAGE_KEYS.study` | v1-optional | optional | yes |
| `chuyen-anh.flagged.v1` | `STUDY_STORAGE_KEYS.flagged` | v1-optional | optional | yes |
| `chuyen-anh.badges.v1` | `STUDY_STORAGE_KEYS.badges` | v1-optional | optional | yes |
| `chuyen-anh.phrases.v1` | `PHRASE_STORAGE_KEY` | v1-optional | optional | yes |
| `chuyen-anh.theme.v1` | `STUDY_STORAGE_KEYS.theme` | device-settings | no | yes |
| `chuyen-anh.cefr.v1` | `STUDY_STORAGE_KEYS.cefr` | device-settings | no | yes |
| `chuyen-anh.language.v1` | `LANGUAGE_STORAGE_KEY` | device-settings | no | yes |
| `chuyen-anh.presentation.v1` | `PRESENTATION_STORAGE_KEY` | device-settings | no | yes |
| `chuyen-anh.exam-results.v1` | `EXAM_RESULTS_KEY` | exam-local | no | yes |
| `chuyen-anh.exam-history.v1` | `EXAM_HISTORY_KEY` | exam-local | no | no |
| `chuyen-anh.telemetry.v1` | `TELEMETRY_LOG_KEY` | telemetry-local | no | no |
| `chuyen-anh.telemetry-consent.v1` | `TELEMETRY_CONSENT_KEY` | telemetry-local | no | no |
| `chuyen-anh.signals.v1` | `SIGNAL_STORAGE_KEY` | display-local | no | no |
<!-- inventory:end -->

`chuyen-anh.xp-awards.v1` is a mirror of the GM-02 XP award markers (`xpAwards` on each progress record). It is written in the same commit as the progress key and read on every progress load, so a record whose `xpAwards` the stable build (v1.0.0) dropped gets its marker back. It is not in the backup because each marker is already inside the progress record it belongs to, and it is not separately synced because it changes only with progress.

**`display-local` (`chuyen-anh.signals.v1`, added in v1.1.0-dev1).** The signal panel is opt-in (roadmap §9 E3,
decision DP-18), and each row can be hidden. A hidden row is remembered under its own key as
`{ "<kind>:<wordId>": { fingerprint, at } }`, where `fingerprint` is `"<kind>:<evidence value>"`. Two properties
matter for integrity:

* **Nothing learner-owned is stored.** No progress record, no schedule and no score is derived from this map, and
  deleting it only makes dismissed hints visible again. It is therefore *not* part of the v1 progress backup and
  *not* in `SYNCED_STORAGE_KEYS`: a backup cannot restore a display choice from another device, and a second tab
  keeps its own hidden rows. **No backup schema changed**, so this feature needs no migration and no rollback
  procedure beyond the ordinary one.
* **A dismissal cannot outlive its evidence.** Because the value is bound to the numbers that produced the claim,
  changing those numbers makes the row reappear on its own — there is no "restore dismissed signals" control to
  build, forget, or break. Corruption or an unreadable value reads as `{}` (nothing dismissed) rather than throwing:
  a lost display preference must never block the dashboard, and `sanitizeSignalDismissals` drops keys whose kind this
  version does not know (so a future release's kinds cannot be stored forever by an older build).


**Transient key:** `__chuyen-anh.import.probe` — quota-preflight probe written only for the duration of a **staged** commit; **not import-specific**: imports *and* routine learner saves go through `commitStagedWrites`, so any staged save that needs the preflight can write this probe (§6). Settings written directly to storage without staging — the theme toggle (`saveTheme`) among them — never touch the probe. The probe never overwrites an occupied key: it selects the first **unoccupied** name — the base key itself or `.1`–`.7` — and writes there, then removes that scratch key — **best-effort**: if the removal itself fails (the store shrank underneath), app-owned scratch text may remain under the probe name; no pre-existing user value is ever overwritten or restored, and the commit may still succeed in that case (`tests/storage-fault-matrix.test.mjs` pins exactly this fallback — a fault-injected failed probe removal must not fail a fitting commit and must leave no residue outside the probe name). If reading a candidate key fails, the probe refuses and the commit reports not-fits without touching anything.

**History retention:** `HISTORY_LIMIT = 50` — the same last-50 window applies to in-memory state, the `chuyen-anh.history.v1` store, the exported backup, and the importer, so a backup/restore round trip can never silently drop the oldest sessions (constant and comment in `src/app/core/state-and-storage.js`; the text is concatenated into the built `index.html`, which the inventory test sweeps).

## 3. Read/write primitives (corruption & failure behavior)

- `readJson(storage, key, fallback)` — `getItem` + `JSON.parse` inside `try/catch`; **any** unreadable value (corrupt JSON, throwing storage) yields `fallback`, never an exception. A corrupted store therefore degrades to defaults for that key only; other keys are untouched.
- `writeJson(storage, key, value)` — `setItem` inside `try/catch`; returns `false` on quota/security errors instead of throwing, so a failed single-key save (e.g. history append) cannot crash a session. The in-memory state remains authoritative until reload.
- `memorySafeStorage()` — returns `null` when `localStorage` is unavailable (private mode, blocked storage); all writers null-guard (`if (!storage) return false`), so the app boots and runs session-only rather than failing.

- **Pref fields are whitelisted, and a whitelist is a security boundary.** `sanitizePrefs`
  (`src/app/storage/learner-data.js`) rebuilds the object from `PREF_TYPES` rather than merging, so a
  stored or imported key this version does not name cannot enter the profile at all — it is dropped
  and the next write does not persist it. Each field is validated by its own reader: the booleans
  (`speech`, the `panel*` switches, `celebrations`) are true only for the value `true`, so a
  truthy string from a hand-edited file cannot turn a feature on, and `speechAccent` is accepted
  only if it is one of `SPEECH_ACCENTS` — an unknown accent falls back to `en-GB` instead of being
  handed to the speech engine as a language tag. Pronunciation therefore adds **no new storage
  key**: `speech` and `speechAccent` live inside `chuyen-anh.prefs.v1`, which is exported in the v1
  backup, and the import validator rejects a malformed prefs block as a whole (RT-07) rather than
  sanitising it into place.

## 4. Cross-tab synchronization

A `storage` event listener refreshes in-memory state when another tab writes. Membership is explicit: `isSyncedStorageKey(key)` accepts `key === null` (the payload of `localStorage.clear()` — treated as "everything changed") and every key in `SYNCED_STORAGE_KEYS`, whose defining expression the drift test resolves at test time. **14 of the 17 stores are synced.** The three exceptions — `chuyen-anh.telemetry.v1`, `chuyen-anh.telemetry-consent.v1` and `chuyen-anh.exam-history.v1` — are read and written per tab and are never reloaded from another tab's view.

## 5. Backup contracts

### 5.1 v1 progress backup (JSON file, learner-exported)

- **Always exported (the v1 contract):** the five `STORAGE_KEYS` — progress, prefs, favorites, history, streak (`exportProgressBundle`).
- **Optional blocks:** `study`, `flagged` (hard words), `badges` (`achievements.seenBadges`), `phrases`. What the exporter writes: `study` is always written as an **object** (the default configuration when the device has none — `sanitizeStudyConfig(null)` never emits `null`), `flagged` and `achievements.seenBadges` are always written as **arrays** (possibly empty), and `phrases` is **omitted** when empty. A present block always **wins** on import — an empty `flagged` array clears the device's list — so only an *omitted* block preserves the device's current values; an older v1 file without the optional blocks still imports (copy in the settings UI states this explicitly).
- **Import requirements (`validateImportPayload`):** the file must carry valid `progress`, `favorites`, `history` and `streak` — the importer rejects it otherwise. `prefs` is **not** required: an absent `prefs` block falls back to `DEFAULT_PREFS` (a present-but-invalid one still rejects). For the optional blocks, an absent block **preserves the device's current values as this tab last read them** (the importer's internal "no opinion" sentinel) — with one cross-tab caveat: `commitLearnerImport` stages the study block even when the file omits it (it writes the device's current configuration), so a concurrent save from another tab whose `storage` event has not yet reached this tab can be overwritten by those stale in-memory values. That overwrite is not self-healing: a later re-import reads and writes the same stale settings and cannot recover the lost values — wait for other tabs' saves to settle **before** importing, or restore the desired settings from a backup exported after those saves. A present block wins, even when empty. A file that contains `"study": null` is **rejected** by `validateImportPayload` — only the block's *omission from the file* carries the "no opinion" meaning, never a JSON `null`.
- **Excluded, by design:**
  - device settings (`theme`, `cefr`, `language`, `presentation`) — per-device UI state, exported separately (§5.2);
  - `exam-results` and `exam-history` — exam stores are not part of the progress backup (results have their own per-attempt JSON download);
  - `telemetry` and `telemetry-consent` — local opt-in state, never exported with progress;
  - the offline exam archive — embedded in the HTML file, not storage.

### 5.2 Device-settings backup (separate JSON file)

`exportDeviceSettings` / `importDeviceSettings` cover exactly the four device keys (`cefr`, `theme`, `language`, `presentation`), applied through `applyDeviceSettings` (§6). This keeps the progress backup portable across devices while device-specific UI choices stay out of it.

## 6. Import: staged all-or-nothing commit (RT-07)

Both the progress import (`importFile`) and the device-settings import (`applyDeviceSettings`) route every write through `createWriteStaging` + `commitStagedWrites`:

1. **Stage:** savers write into a recording proxy first — no real key changes while payloads are being built.
2. **Refuse-invalid:** `applyDeviceSettings` requires every expected key to have been staged; a saver that refused an invalid value makes the whole operation return `write-failed` instead of applying a partial set dressed as success.
3. **Snapshot:** every target key's current value is snapshotted before any write; a failing snapshot aborts the commit (`false`) with nothing touched.
4. **Quota preflight:** net byte growth is probed via `__chuyen-anh.import.probe` (net + 4096 B + 50% margin). If the pre-read of a pre-existing probe value fails, the commit refuses outright — a probe must never overwrite a value it could not restore.
5. **Shrink-first order:** keys are written smallest-delta first, so the large stores free space before the smaller ones consume it; while the whole set fits, every prefix of the order also fits.
6. **Rollback:** any write failure restores every key from the snapshot (remove if it did not exist before). Success → `true`; clean refusal (nothing written / fully rolled back) → retry-safe failure; incomplete rollback → `'rollback-failed'`, and the UI says the device may be inconsistent instead of promising that a reload fixes it.
7. **Memory re-sync:** on failure `reloadLearnerStores()` re-reads storage so memory matches what the store really holds.
8. **Conflict refusal (Phase A staged saves):** the staging snapshot is also the conflict baseline. `commitStagedWrites` compares each staged key with its base value and refuses with `'conflict'` — writing nothing — when another tab changed that key between the snapshot and the commit, so a concurrent writer's newer value is never overwritten silently. This is an optimistic check, not an atomic compare-and-set: `localStorage` has no such primitive, so a change landing between the check and the first write is not excluded. The baseline is registered against the live storage object and advanced by every write path (`commitStagedWrites` and `writeJson`), because a baseline only `persist()` maintained converted the tab's own direct writes (theme, presentation, favourites, history, streak) into false conflicts and dropped the graded answer (root cause and reproduction: `docs/phase-a/PHASE_A_REPORT.md` §33.4).

**Invariants:** a failed import never reports success with a block missing; a successful import is all-or-nothing; rollback order mirrors the write order.

## 7. Failure-mode matrix

| Failure | Behavior | Recovery |
|---|---|---|
| Corrupt JSON in one key | `readJson` → that key's fallback; other keys unaffected | Re-learn/re-sync from next save; re-import backup to restore |
| Quota exceeded on a normal save | `writeJson` returns `false`; session continues in memory | Free space (other sites/origins), then re-save or re-import |
| `localStorage` unavailable | App boots session-only (`memorySafeStorage()` → `null`) | Leave private mode / allow storage, then reload |
| Import exceeds quota | Preflight probe fails → nothing written (clean refusal) | Free space, retry import |
| Import write fails mid-commit | Snapshot rollback; `'rollback-failed'` if restore incomplete | Honest toast; reload re-reads store; re-import |
| Another tab writes / `localStorage.clear()` | `storage` event with synced key (or `null`) refreshes memory | Automatic re-sync |
| Older backup file | Required blocks (`progress`, `favorites`, `history`, `streak`) validated; absent optional blocks → the **device's current values are preserved** (`"study": null` is rejected — only an omitted block means "no opinion"); absent `prefs` → `DEFAULT_PREFS`; a present optional block wins even when empty | Re-import a backup that contains the blocks you want restored |
| App update leaves stale code | Service-worker network-first navigation + explicit update prompt (`service-worker.js`) | Learner accepts update; `localStorage` untouched by updates |

## 8. Rollback runbook

- **Learner data:** import the previously exported v1 JSON (or device-settings file). Imports are all-or-nothing (§6): a clean refusal or a completed rollback leaves the pre-import **stored** state intact — the refused import's `reloadLearnerStores()` refreshes memory from storage, so unsaved in-memory values are replaced by what storage actually holds (the intact guarantee covers stored data, not the in-memory view) — but the `rollback-failed` outcome means **stored data may be partial — audit the stores before relying on them (§6)**; it does not mean the pre-import state was restored. A successful import restores **only the blocks the file contains**: the required blocks plus any optional block present in the file. One exception: an accepted file that omits `prefs` imports `DEFAULT_PREFS` and saves those defaults unconditionally, so the device's current prefs are not kept in that case. Device settings (§5.2) and the exam stores are not in the progress backup and keep their current values; the telemetry log is not restored by a backup either, though a successful import **does append its own `import-ok` event** when consent is enabled, so the log is not unchanged by the import itself — with the caveat that event persistence is **best-effort**: the event is always added to the in-memory log, but a failed storage write is ignored (`recordTelemetry`), so the *stored* log may remain unchanged; an older file without optional blocks preserves the device's current values for those blocks rather than restoring them. `resetProgress` (settings UI) is the destructive alternative and requires the learner's own action.
- **Application:** redeploy the previous `index.html` blob byte-for-byte (the documented release rollback path in `PERFORMANCE_AUDIT.md` § rollback). `localStorage` keys are `.v1`-suffixed and untouched by application rollback; a future incompatible schema must introduce a new key suffix plus a migration, never a silent rewrite of `.v1` data.
- **Telemetry:** revoking consent deletes the local log (`chuyen-anh.telemetry.v1`); nothing was transmitted without an explicit click.

## 9. Design-only (not yet implemented — Phase D3 scope)

- Versioned export format beyond v1 (schema negotiation, forward/backward migration rules) and duplicate/conflict detection on import.
- Round-trip migration test web ↔ desktop and per-store coverage of every `localStorage` store in a packaged-app context (blocked on Phase D platform work; DP-02/DP-04 are owner inputs).
- Automatic/background backup (explicitly **not** designed: backups stay learner-initiated to avoid silent data movement).

## 10. Verification

```bash
node --test tests/storage-inventory.test.cjs   # doc ↔ code inventory drift guard
node --test tests/static-app.test.js           # RT-07 staging/rollback regressions
node --test tests/exam-scoring.test.js         # rollback-failed tracing
python -m unittest discover -s tests -p 'test_*.py'
```

- `tests/static-app.test.js` pins `createWriteStaging`/`commitStagedWrites` (quota probe, shrink-first order, rollback of failed writes, null-storage refusal) — the RT-01/RT-07 red-team regressions.
- `tests/storage-inventory.test.cjs` fails if `index.html` gains/loses/renames a persistent key without this document being updated — keys are discovered by sweeping every `'chuyen-anh.*.v1'` literal, independently of the constant groups — or if backup-contract columns drift from `exportProgressBundle`/`validateImportPayload`, if the sync columns drift from the `SYNCED_STORAGE_KEYS` definition, or if `HISTORY_LIMIT`/the probe key (including its best-effort restoration) are undocumented.
- **Not tested here:** real-browser quota pressure at device scale (needs a reference device — DP-04) and packaged-desktop storage (Phase D).
