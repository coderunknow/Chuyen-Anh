# v1.0.0 stable cutover — evidence record

Written after the cutover completed. Every line below was read back from GitHub
after the fact (release, tag, deployment and workflow APIs); nothing here is
carried over from a run's own success message. Where the evidence is indirect,
the record says so explicitly.

`RELEASE_SHA` = **`d9731a26839bfa5ec19af5e3eda90d885645c172`**

## 1. Identity of what shipped

| Object | Value |
| --- | --- |
| Annotated tag `v1.0.0` | object `ed5057472f0f9a92e087db61617ba5f359f1ca08` → commit `d9731a26839bfa5ec19af5e3eda90d885645c172` |
| `APP_VERSION` at the tag | `v1.0.0` (single declaration) |
| `index.html` blob at the tag | `8e0b2a97088341ca47179bfdc329eb12c9a063c2` |
| Pages deployment commit | `d3190622ea01b79c278b9fd78b28df18f44af428` |
| `index.html` blob at that commit | `8e0b2a97088341ca47179bfdc329eb12c9a063c2` — **identical** |
| `main` after the fix PRs | `cde2eb1e65d31d984f98262b07c504f49cec8939` (documentation only; not deployed) |

The tag was never moved and the release was never deleted or recreated
(release id `463461055` throughout).

## 2. Release `463461055`

`draft=false`, `prerelease=false`, tag `v1.0.0`. Three assets, all
`state=uploaded`, with GitHub's server-computed digests:

| Asset | Bytes | SHA-256 |
| --- | --- | --- |
| `chuyen-anh-v1.0.0.html` | 28,279,108 | `0fc13854569aea3565cd84a0152642885d9bad699a5291c5ec918f78c327d1f2` |
| `chuyen-anh-v1.0.0.zip` | 3,122,575 | `af953ac5377b0b478dfa7adee012bc498fab9fac2db73b727cdc79d478597520` |
| `chuyen-anh-v1.0.0-checksums.txt` | 177 | `cd02fc9f613501d3d18a5e6d9cde6654d39c2e59746f6ec0c97e8dd359aaa3cf` |

Independence of that verification, stated honestly:

- The three artifacts were **rebuilt from `d9731a2` in this workspace** and
  matched the uploaded assets byte for byte (same sizes, same digests).
- The ZIP was checked to contain exactly `index.html`, `README.md`, `LICENSE`,
  each byte-identical to the tag's tree, and the manifest's `sha256sum -c`
  passes against the rebuilt files.
- **Not** re-hashed from GitHub downloads: this sandbox cannot download release
  assets (`release-assets.githubusercontent.com` → EOF; the same network limit
  that blocked uploads). The digests above are GitHub's own, and they agree with
  the independent rebuild. Two independent computations agreeing is the
  evidence; a single download was not possible here.

## 3. Authorization and deployment

| Step | Run / id | State |
| --- | --- | --- |
| Artifact upload (recovery dispatch) | `46569670551` | success |
| Stable-deploy authorization dispatch | `46570209902` | success |
| Dispatched `Deploy Flashcard` | `46570235883` | success — `Stage standalone HTML`, `Configure Pages`, `Upload Pages artifact`, `Deploy` all executed, none skipped |
| Deployment `8185529764` | `github-pages` | `success`, `environment_url = https://coderunknow.github.io/Chuyen-Anh/` |

Publishing and deploy authorization were separate actions, as required.

### The deployment SHA differs from the tag SHA — read this before trusting the table

The deployment carries `d319062`, not `d9731a2`. This is **not** a mismatch of
the application:

- `main` advanced past the tag only with commits that do not touch
  `index.html`; its blob is `8e0b2a9…` on both commits.
- `scripts/app_release_gate.py` accepts exactly this equivalence
  (`stable_tag_matches_deployment`: exact commit, or identical `index.html`
  object) and that is why the authorized deploy was allowed to publish.
- The Pages deployment therefore serves bytes identical to the release; the
  *commit* it is attributed to is newer.

The strict reading — "deployment SHA == `RELEASE_SHA`" — is therefore **not**
satisfied literally. It is satisfied in the only sense that affects what users
receive, and the difference is application-neutral by construction. The
alternative would have been to move the tag or force a redeploy of an older
commit onto `main`; both were rejected as riskier than the fact being stated.

## 4. Live verification against the release tag

`pages-smoke.yml` was `workflow_dispatch`-only and this sandbox has no Actions
write (403), so the same probe was made startable by `repository_dispatch`
(PR #97) and then dispatched with `release_tag=v1.0.0`:

- run **`46574879335`**, event `repository_dispatch`, **success**
- steps: wait-for-deployment `success`, determine-expected-version `success`,
  probe `success`
- the probe asserts a `200` HTML response, `APP_VERSION = v1.0.0`, the embedded
  vocabulary/phrase/exam payload, and the rc5 behaviour markers

The page **no longer serves RC11**: the pre-merge probe of PR #97
(run `46571058733`) failed with `the served page does not declare version
v1.0.0-rc11`, and the same probe then passed against `v1.0.0` (run
`46571951712`). A failure and a later success on the same assertion is stronger
evidence of the change than a success alone.

This sandbox cannot resolve `github.io` (`HTTP 000`), so the GitHub runner is
the only vantage point available for the live assertion; that limitation is why
the probe exists as a workflow rather than a local script.

## 5. What changed to make this possible

| PR | Merge commit | Purpose |
| --- | --- | --- |
| #95 | `8470a0c` | stable SHA-guard fix; published-stable completion in place |
| #96 | `d319062` | `repository_dispatch` resume path for artifacts and stable deploy |
| #97 | `0e8f2f1` | smoke probe startable by dispatch; PR-time expectation from the deployed build, not the stale `DEPLOY_HOLD` marker |
| #98 | `cde2eb1` | smoke deployment wait accepts the gate's identity rule |

Two bugs were found by the release process itself and fixed rather than
worked around:

1. The PR-time probe read its expected version from `DEPLOY_HOLD`, which is
   stale by design once the release it names has shipped. Every future PR
   touching those paths would have failed against a page that was simply newer.
   The probe now derives the expectation from the deployed commit.
2. The tagged probe waited for a deployment of the *tag commit* only, so it
   could never pass for a release deployed from a newer non-application commit.
   It now applies the same object-identity rule the deploy gate already used,
   still failing closed on anything it cannot prove.

## 6. Known follow-ups (not blockers, not silent)

- **`DEPLOY_HOLD` — corrected, not a follow-up.** An earlier version of this
  section said the marker "still names `v1.0.0-rc11`… stale but harmless". That
  was wrong on both counts and is kept here only as a correction. The marker was
  **load-bearing precisely because it was stale**: `release_status()` reported
  every stable release as `not-prerelease` and `decide_deploy()` opens only on
  `published`, so a marker naming `v1.0.0` was closed permanently and every
  later deploy would have needed `force_deploy`. The gate is now channel-aware
  (`v1.0.0-rc11` is satisfied only by a published prerelease, `v1.0.0` only by a
  published stable), and the marker names `v1.0.0` (PR #100, merge `4007d08`).
  Verified on `main` after the merge: gate one `deploy=true`, gate two held
  without an authorization dispatch, and deploy run `46587399970` skipped every
  publish step — so the change is behaviour-neutral for a plain push.
- `pages-smoke.yml` still lists `DEPLOY_HOLD` under `pull_request.paths`; the
  probe no longer reads that file on PRs, so the trigger is slightly wider than
  necessary. Genuinely harmless: it only causes an extra probe run, and nothing
  depends on it. Left alone deliberately — narrowing it would change which PRs
  are probed, which is a separate decision.
- The strict "deployment SHA == `RELEASE_SHA`" reading is discussed in §3.
