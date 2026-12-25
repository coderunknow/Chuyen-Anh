# D0 / P4-01 platform feasibility notes (macOS, Linux, iOS) — PR #121

Status: **feasibility notes only. Nothing was built, signed, notarised or published for these platforms.** No Apple enrolment, no store account and no signing credential was used (DP-40: no spending, no signing). The Windows route is covered separately in `.github/workflows/d0-windows-prototype.yml` and the matrix D3 row.

Sources for the platform facts below are the Tauri project's own documentation. They describe Tauri 2 as of the time of reading and were **not** re-verified by building in this sandbox.

## Platform support floor (Tauri project README)

Tauri 2 targets: macOS 10.15 and later; Linux via webkit2gtk 4.1 (for example Ubuntu 22.04); iOS/iPadOS 9 and later; Android 7 and later (currently 8 and later) [GitHub: tauri-apps/tauri](https://github.com/tauri-apps/tauri).

## macOS

- Bundle formats: `app` and `dmg` [tauri-docs distribute](https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/index.mdx).
- Signing and notarisation: a DMG shipped outside the App Store requires code signing and notarisation; both are needed before a public build is credible [tauri-docs distribute](https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/index.mdx).
- Build host: a macOS runner or a Mac. The sandbox has neither.
- **Owner decision needed (DP-14a):** an Apple developer enrolment is required for signing, and this has a cost. Not requested in this PR.
- Feasibility: **plausible, not prototyped.** Blocked by enrolment and by a Mac host, not by the code.

## Linux

- Bundle formats per Tauri: `deb`, `rpm` and `appimage`; Flatpak, Snap and AUR are distributed by community or packaging channels [tauri-docs distribute](https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/index.mdx).
- Signing: Linux `deb`, `rpm` and `appimage` bundles ship unsigned under Tauri's default flow, so no signing enrolment is needed for a prototype [tauri-docs distribute](https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/index.mdx).
- Runtime dependency: webkit2gtk 4.1 on the target machine [GitHub: tauri-apps/tauri](https://github.com/tauri-apps/tauri).
- Feasibility: **plausible, not prototyped.** A Linux runner could build a prototype with no owner spend. It is not in scope for v1.1.0 and is recorded as not shipped (P4-06, DP-14).

## iOS

- Requires macOS, the full Xcode app and an Apple Developer account. Code signing needs enrolment in the Apple Developer program, a bundle identifier registered in App Store Connect, a signing certificate and a provisioning profile [tauri-docs iOS signing](https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/Sign/ios.mdx).
- Store distribution uses `app-store-connect` export and a Tauri-generated Xcode project [tauri-docs iOS signing](https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/distribute/Sign/ios.mdx).
- Cost and approval: enrolment has an annual fee and requires owner approval (DP-14a). **No enrolment was made.**
- Feasibility: **not feasible within the v1.1.0 constraints** (no spend, no Apple account, no Mac host). Recorded as not shipped (P4-06).

## Summary for the matrix and roadmap

| Target | Feasibility note | Blocker | v1.1.0 status |
|---|---|---|---|
| macOS (`.dmg`) | Plausible; needs signing and notarisation | Apple enrolment (DP-14a) and a Mac host | Not shipped (D5) |
| Linux (`.deb`/`.rpm`/`.AppImage`) | Plausible; unsigned bundles | Not in v1.1.0 scope; a runner prototype is possible without spend | Not shipped (D5) |
| iOS | Requires Apple enrolment and Xcode on macOS | Owner approval and cost (DP-14a); no Mac host | Not shipped (D5) |

Nothing in this note is a claim of a working build for any of these platforms.
