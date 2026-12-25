# v1.1.0 release notes — DRAFT, NOT FOR PUBLICATION

**Status: v1.1.0 is NOT READY for release.** The release-blocking set in `ROADMAP_V1.1.0.md` §10.3 is not met (see `RELEASE_READINESS_CONCLUSION.md`). No tag, GitHub Release, deployment or store listing exists or is authorised by this draft. These notes exist so that every known gap is named in writing before the owner decides anything.

## What is in this build

- Local-first flashcards and exam practice; the app works offline once loaded.
- Learner backup export and import, validated before any write, with a 4 MiB bound and history capped at 50 entries.
- Exam archive, mock papers and practice clock (DP-37 wording: derived duration and pacing; hidden mode still expires).
- Pronunciation control (DP-34, KEEP): opt-in, off by default, local-only.
- Telemetry is opt-in and off by default. Expiry of telemetry records is triggered by writes; there is no scheduled purge (see `PRIVACY.md`).

## Known gaps (owner decisions and unmet criteria)

1. **No device acceptance.** Owner waiver recorded (DP-04). Install, offline launch and performance budgets were **not** measured on the Redmi 13C (4 GB RAM; Android version unknown). No low-end device result is claimed.
2. **No Android package.** The TWA build was not produced (D2 BLOCKED for the build). macOS, Linux and iOS are **not shipped** (DP-14, DP-14a).
3. **Windows build is a non-distributable prototype.** It is produced only by a dispatch-only CI workflow, is unsigned, and triggers SmartScreen warnings. It is not a public installer. Signing is open (DP-02).
4. **Packaged update path not verified** (D4). The web update notice works; no packaged install was updated.
5. **Manual accessibility layers not performed.** Keyboard and screen-reader testing by hand is a named v1.1.x deferral (OWNER-2b). The automated WCAG 2.2 AA gate runs in CI. **No WCAG conformance is claimed.**
6. **Content deferred:** C2 (vocabulary and phrase usage notes and definitions) and C3 (listening audio and explanations) are v1.1.1 deferrals. Phase C is partial and is not claimed complete.
7. **External exams:** IELTS, TOEFL and VSTEP are link-only metadata in v1.1.0. No exam content is redistributed. VSTEP has no verified source link.
8. **Leagues** (E1/E2) are a named v1.1.x deferral.
9. **Cloud sync, accounts and telemetry upload (F1–F5)** are deferred to a named v1.1.x update. v1.1.0 is local-only with sync off. No Supabase or Vercel write was made.
10. **Rights clearance** has not been completed for every distributed artifact.
11. **Performance budgets** are measured only on a sandbox proxy, not on a reference device (see gap 1).

## Not claimed

Release readiness, WCAG conformance, device acceptance, rights clearance, store publication, a signed Windows installer, benchmark improvement, and any cloud-side behaviour.
