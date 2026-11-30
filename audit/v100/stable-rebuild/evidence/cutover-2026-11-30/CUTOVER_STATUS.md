# `v1.0.0` cutover — verified state (2026-11-30)

**Outcome: tag and draft exist; release NOT published; Pages NOT authorized.**
Every claim below was read back from the GitHub API or recomputed from the
tagged tree during this session. Nothing here is inferred from a green workflow.

## Fixed identities

| Item | Value |
| --- | --- |
| `RELEASE_SHA` (commit the tag names) | `d9731a26839bfa5ec19af5e3eda90d885645c172` |
| Annotated tag object | `ed5057472f0f9a92e087db61617ba5f359f1ca08` (`refs/tags/v1.0.0`, target type `commit`) |
| `main` HEAD at cutover completion | `7cd3c43d93d3d3a4515abb2592799a6b3e180cd3` |
| `index.html` blob at `main` **and** at `v1.0.0` | `8e0b2a97088341ca47179bfdc329eb12c9a063c2` |
| `APP_VERSION` at `RELEASE_SHA` | `v1.0.0` |
| `DEPLOY_HOLD` | `v1.0.0-rc11` (unchanged) |

`main` advanced beyond `RELEASE_SHA` only through this session's own docs and
workflow commits (#91–#93). The deployable application is provably identical on
both commits (same blob), which is exactly the condition the stable SHA guard
accepts.

## Pull requests

| PR | Purpose | State | Head CI |
| --- | --- | --- | --- |
| #91 | Fail-closed SHA guard (artifacts + Pages), docs sync | merged → `d9731a2` | 16/16 success (run `46427177495`) |
| #92 | Origin step made idempotent (first tag run failed closed here) | merged → `1b0b54e` | 16/16 success (run `46431202821`) |
| #93 | Resumable packaging (`create_if_missing`) | merged → `7cd3c43` | 16/16 success (run `46433546537`) |

## Workflows on `main` at `RELEASE_SHA` (`d9731a2`)

- Static checks — success (16/16 jobs, run `46429434374`)
- Deploy Flashcard — success, **publish steps `skipped`** (run `46429434383`);
  steps `Stage standalone HTML`, `Configure Pages`, `Upload Pages artifact`,
  `Deploy` skipped because the stable gate holds. This is *not* a deployment.
- Pages deployment record `8167214944` exists for that SHA with state
  `success` and an **empty `environment_url`** — no Pages artifact was
  uploaded, so nothing was published.

## Draft release

`id=463461055`, `tag_name=v1.0.0`, `draft=true`, `prerelease=false`,
`assets=[]`.

Created by `scripts/release_artifacts.py` run from `main` with
`INPUT_TAG=v1.0.0`, `CREATE_IF_MISSING=true` — the exact script and environment
`release-artifacts.yml` uses. The stable SHA guard passed (tag vs `origin/main`
plus the identical `index.html` blob), every source test in `test_source()`
passed, and the three assets were built:

| Asset | SHA-256 |
| --- | --- |
| `chuyen-anh-v1.0.0.html` | `0fc13854569aea3565cd84a0152642885d9bad699a5291c5ec918f78c327d1f2` |
| `chuyen-anh-v1.0.0.zip` | `af953ac5377b0b478dfa7adee012bc498fab9fac2db73b727cdc79d478597520` |
| `chuyen-anh-v1.0.0-checksums.txt` | `cd02fc9f613501d3d18a5e6d9cde6654d39c2e59746f6ec0c97e8dd359aaa3cf` |

**Reproducibility control:** an independent rebuild from
`git archive d9731a2` in this session — separate code, `ZipInfo` with
`(1980,1,1)` timestamps and mode `0o100644` — produced the *same* HTML and ZIP
digests (`0fc1385…`, `af953ac…`), and every ZIP member was byte-identical to the
tagged tree. The digests above are therefore a property of the tagged commit,
not of one BUILD environment.

## Blocker: asset upload

`gh release upload` failed at `POST https://uploads.github.com/...` with
`EOF`; a direct `curl` stops in `SSL_connect` (`SSL_ERROR_SYSCALL`). This
sandbox's network policy allows only `github.com`, `codeload.github.com`,
`api.github.com` (plus npm/PyPI), so **assets cannot be uploaded from here** and
that is an infrastructure limit, not a code defect. Because an upload failure
leaves the release in an unverified state, the run aborted before its
post-upload re-download verification, exactly as designed.

Consequently the draft has **no assets** and must not be published. Publishing
it would create a stable release whose asset set violates the three-artifact
contract, so it was deliberately not done.

## Remaining steps (not performed)

1. Run `release-artifacts.yml` with `tag=v1.0.0`, `create_if_missing=true` from
   an environment that can reach `uploads.github.com` (a GitHub runner). It
   reuses the existing draft, uploads the three assets, re-downloads them and
   compares digests. The tag is not moved to do this.
2. Verify the draft independently (names, channel, HTML vs `index.html`@
   `RELEASE_SHA`, ZIP members, manifest, `sha256sum -c` on a fresh download).
3. Publish the verified draft.
4. Dispatch `release-published-dispatch.yml` on `main` with
   `stable_deploy_authorized=true` (the second, separate authorization).
5. Verify the Pages deployment state, its SHA (`= RELEASE_SHA`) and the live
   `APP_VERSION` through `pages-smoke.yml` with `release_tag=v1.0.0`.

## Compliance

No tag was moved, re-created or force-pushed. No release was published. No
Pages artifact was uploaded from the authorized path, `DEPLOY_HOLD` was not
touched, and no gate was bypassed.
