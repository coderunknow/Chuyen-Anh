#!/usr/bin/env python3
"""Hold Pages until the exact application version is published in its release channel.

This is an additional gate, not a replacement for DEPLOY_HOLD. Prereleases may
deploy once their matching GitHub prerelease is published; stable versions also
require explicit separate workflow_dispatch authorization (`STABLE_DEPLOY_AUTHORIZED=true`)
so a push to `main` after stable release publication cannot deploy without explicit
confirmation. The deploy workflow permits its manual force override for both gates.
"""
from __future__ import annotations

import datetime
import json
import os
import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[1]
VERSION = re.compile(r'v\d+\.\d+\.\d+(?:-(?:dev|beta|rc)\d+)?\Z')
# A stable tag has no prerelease suffix; the preview channel needs one of these to keep at the root.
STABLE_RE = re.compile(r'v\d+\.\d+\.\d+\Z')
# Full commit SHA only: an abbreviated SHA names a commit, it is not the commit.
COMMIT = re.compile(r'[0-9a-f]{40}(?:[0-9a-f]{24})?\Z')
DECLARATION = re.compile(r'^\s*export\s+const\s+APP_VERSION\s*=\s*[\'"]([^\'"]+)[\'"]\s*;', re.MULTILINE)
TIMEOUT = 15


def app_version(path: pathlib.Path) -> str | None:
    """Extract the single validated APP_VERSION string from index.html, or None."""
    try:
        matches = DECLARATION.findall(path.read_text(encoding='utf-8'))
    except (OSError, UnicodeError):
        return None
    return matches[0] if len(matches) == 1 and VERSION.fullmatch(matches[0]) else None


# Three outcomes, not a boolean. `gh api` exits non-zero both for a confirmed 404 and for a
# network/5xx failure, and collapsing them made a transient lookup failure look like "this release
# does not exist" -- which is exactly the state the untagged preview path is allowed to publish
# from. A lookup we could not complete is not evidence that a release is absent.
RELEASE_PUBLISHED = 'published'
RELEASE_ABSENT = 'absent'
RELEASE_LOOKUP_ERROR = 'lookup-error'


def release_lookup(version: str, repo: str) -> str:
    """Where `version` stands: RELEASE_PUBLISHED, RELEASE_ABSENT, or RELEASE_LOOKUP_ERROR.

    RELEASE_ABSENT means GitHub answered and the release is genuinely not there (a confirmed 404,
    or a 200 whose payload describes something else). RELEASE_LOOKUP_ERROR means we could not find
    out: `gh` missing, timeout, a non-zero exit that is not a 404, or a response we cannot parse.
    Only RELEASE_ABSENT may feed the untagged preview path; RELEASE_LOOKUP_ERROR has to hold.
    """
    if not VERSION.fullmatch(version or '') or not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        # A malformed request never names a real release, but it also never fails: there is nothing
        # to look up, so this is a confirmed absence rather than an unavailable answer.
        return RELEASE_ABSENT
    try:
        result = subprocess.run(['gh', 'api', f'repos/{repo}/releases/tags/{version}'],
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                check=False, timeout=TIMEOUT)
    except (OSError, subprocess.TimeoutExpired):
        # `gh` not installed, or the query outran its budget: no answer at all.
        return RELEASE_LOOKUP_ERROR
    if result.returncode != 0:
        # `gh api` reports a missing tag as `Not Found (HTTP 404)` on stderr and exits 1; a 5xx,
        # a DNS failure and an auth failure all exit non-zero too, and none of them mean "absent".
        if 'HTTP 404' in (getattr(result, 'stderr', '') or ''):
            return RELEASE_ABSENT
        return RELEASE_LOOKUP_ERROR
    try:
        payload = json.loads(result.stdout)
    except ValueError:
        return RELEASE_LOOKUP_ERROR
    if not isinstance(payload, dict):
        # A 200 whose body is not the release object is an answer we cannot trust.
        return RELEASE_LOOKUP_ERROR
    published = payload.get('published_at')
    if not isinstance(published, str):
        # The release exists but carries no publication timestamp (still a draft, or unpublished):
        # GitHub did answer, so this is a confirmed absence of a *published* release.
        return RELEASE_ABSENT
    try:
        timestamp = datetime.datetime.fromisoformat(published.replace('Z', '+00:00'))
    except ValueError:
        return RELEASE_LOOKUP_ERROR
    if timestamp.tzinfo is None:
        return RELEASE_ABSENT
    if (payload.get('tag_name') == version and payload.get('draft') is False
            and payload.get('prerelease') is ('-' in version)):
        return RELEASE_PUBLISHED
    return RELEASE_ABSENT


def release_is_published(version: str, repo: str) -> bool:
    """True only on a confirmed published release; a lookup we could not complete is not True."""
    return release_lookup(version, repo) == RELEASE_PUBLISHED


def stable_tag_matches_main(version: str, repo: str, main_sha: str) -> bool:
    """True only if the release tag (stable or prerelease) resolves to exactly `main_sha`.

    Fail-closed: a query error, a timeout, a non-dict payload, a missing/abbreviated
    `sha`, or any difference is False. Ancestry and version strings are not
    evidence — the deploy must publish the very commit the tag names.
    """
    if not VERSION.fullmatch(version or ''):
        return False
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return False
    if not COMMIT.fullmatch(main_sha or ''):
        return False
    try:
        result = subprocess.run(['gh', 'api', f'repos/{repo}/commits/{version}'],
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=False, timeout=TIMEOUT)
        if result.returncode != 0:
            return False
        payload = json.loads(result.stdout)
    except (OSError, subprocess.TimeoutExpired, ValueError, TypeError):
        return False
    if not isinstance(payload, dict):
        return False
    return payload.get('sha') == main_sha


def deployed_commit() -> str:
    """The full commit SHA this job actually deployed from.

    `GITHUB_SHA` is what the workflow run was started for; `git rev-parse HEAD`
    in the checked-out tree is what the job's files are. Both must agree, so an
    unusual checkout or a locally modified tree cannot pass off another commit
    as the deployment commit. Any disagreement or failure returns '' (blocked).
    """
    try:
        head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              check=True, timeout=TIMEOUT).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ''
    event_sha = os.environ.get('GITHUB_SHA', '').strip()
    if event_sha and event_sha != head:
        return ''
    return head if COMMIT.fullmatch(head) else ''


RUNTIME_ASSETS = ('index.html', 'service-worker.js', 'manifest.webmanifest', 'assets/pwa-icon.svg')


def deployed_runtime_assets() -> dict[str, str]:
    """Git object IDs for every public runtime asset, or {} if any is unverifiable."""
    objects: dict[str, str] = {}
    for relative in RUNTIME_ASSETS:
        path = ROOT / relative
        if not path.is_file():
            return {}
        try:
            result = subprocess.run(['git', 'hash-object', str(path)], cwd=ROOT, text=True,
                                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    check=True, timeout=TIMEOUT)
        except (OSError, subprocess.SubprocessError):
            return {}
        object_id = result.stdout.strip()
        if not re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', object_id):
            return {}
        objects[relative] = object_id
    return objects


def release_runtime_assets(repo: str, version: str) -> dict[str, str]:
    """GitHub object IDs for all runtime assets at a release tag, stable or prerelease, or {}.

    Rejecting prereleases here used to make a prerelease deployment never compare its bytes with its own tag:
    `v1.1.0-beta1` published at commit A could then be deployed from commit B, so the published identity stopped
    naming the application learners received. Binding an identity to bytes is not a stable-only property.
    """
    if not VERSION.fullmatch(version or ''):
        return {}
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return {}
    objects: dict[str, str] = {}
    for relative in RUNTIME_ASSETS:
        try:
            result = subprocess.run(['gh', 'api', f'repos/{repo}/contents/{relative}?ref={version}', '--jq', '.sha'],
                                    text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    check=False, timeout=TIMEOUT)
        except (OSError, subprocess.TimeoutExpired):
            return {}
        object_id = result.stdout.strip()
        if result.returncode != 0 or not re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', object_id):
            return {}
        objects[relative] = object_id
    return objects


def deployed_application() -> str:
    """True object id of the application this job would publish, or ''.

    `git hash-object` of the checked-out `index.html` names its content, so two
    commits that ship identical bytes name the same application no matter how
    far ahead `main` has moved. Anything unreadable returns '' (blocked).
    """
    app = ROOT / 'index.html'
    if not app.is_file():
        return ''
    try:
        result = subprocess.run(['git', 'hash-object', str(app)], cwd=ROOT, text=True,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=True, timeout=TIMEOUT)
    except (OSError, subprocess.SubprocessError):
        return ''
    object_id = result.stdout.strip()
    return object_id if re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', object_id) else ''


def release_application_sha(repo: str, version: str) -> str:
    """Object id of `index.html` at a release tag (stable or prerelease), read from GitHub, or ''.

    This is the *second* half of the SHA consistency guard: the tag must name
    the same application bytes the deploy publishes, which is what makes a
    release "the one deployed" even though `main` may carry later non-app
    commits (a docs or workflow commit must not freeze Pages forever).
    """
    if not VERSION.fullmatch(version or ''):
        return ''
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return ''
    try:
        result = subprocess.run(['gh', 'api', f'repos/{repo}/contents/index.html?ref={version}',
                                 '--jq', '.sha'],
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=False, timeout=TIMEOUT)
        if result.returncode != 0:
            return ''
        object_id = result.stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return ''
    return object_id if re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', object_id) else ''


def stable_tag_matches_deployment(version: str, repo: str, deployed: str) -> bool:
    """The deployable application at the tag must be the application deployed.

    Accepts an exact commit match or, when `main` legitimately advanced past the
    tag with non-application commits, an identical `index.html` object. A
    differing application, an unverifiable tag, or an unknown deployment commit
    is False.
    """
    if not deployed:
        return False
    if stable_tag_matches_main(version, repo, deployed):
        return True
    tag_assets = release_runtime_assets(repo, version)
    deployed_assets = deployed_runtime_assets()
    # A non-app commit on main is deployable only if every byte staged for Pages
    # is exactly the corresponding stable-tag asset. Matching index.html alone
    # cannot authorize an untagged worker, manifest or icon.
    return bool(tag_assets) and tag_assets == deployed_assets


def declared_stable_version() -> str:
    """`LATEST_STABLE_VERSION` as this repository declares it, or '' when it is not declared uniquely.

    The site root's identity is a reviewed decision, not ambient release state. Owner decision DP-36 keeps
    stable at the root and beta under `/preview/`, and `src/app/core/constants.js` is where that choice is
    declared and where the app itself reads it (`release-channels.js`), so the deploy gate uses the same
    source. Deriving it from `newest_published_stable()` instead let a preview deployment perform a stable
    cutover: publish a new stable, leave its separate stable-deploy authorization pending, run any eligible
    preview deploy, and the new stable reached the root without that approval.
    """
    try:
        source = (ROOT / 'src' / 'app' / 'core' / 'constants.js').read_text(encoding='utf-8')
    except OSError:
        return ''
    hits = re.findall(r"^export const LATEST_STABLE_VERSION = '([^']+)';$", source, re.MULTILINE)
    return hits[0] if len(hits) == 1 else ''


def newest_published_stable(repo: str) -> str | None:
    """The tag of the newest published, non-draft, non-prerelease stable release, or None.

    Only the preview decision needs this, and it needs it absolutely: the preview deployment keeps
    the site root serving the newest published stable build, so if that tag cannot be identified the
    preview must not publish at all. Fail closed — a query error, a timeout, an unreadable payload,
    a non-string date, or a release list with no stable entry is None. Sorting by published_at (not
    by name) is deliberate: `v1.0.10` sorts below `v1.0.9` as text.
    """
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo or ''):
        return None
    try:
        result = subprocess.run(
            ['gh', 'api', '--paginate', f'repos/{repo}/releases',
             '--jq', '[.[] | select(.draft == false and .prerelease == false) | {tag: .tag_name, at: .published_at}]'],
            text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=False, timeout=TIMEOUT)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    # `--paginate` runs the `--jq` filter once per page, so a release list that spans pages arrives as
    # several JSON values concatenated — `[...]` then `[...]`. `json.loads` reads the first and then
    # reports "Extra data", which used to make this return None on exactly the repositories large
    # enough to paginate: a silently missing newest stable, and a preview publish that cannot decide
    # what the site root should serve. Reading every value in the stream is the shape the flag
    # actually produces.
    decoder = json.JSONDecoder()
    rows: list[object] = []
    position = 0
    try:
        while position < len(result.stdout):
            while position < len(result.stdout) and result.stdout[position] in ' \t\r\n':
                position += 1
            if position >= len(result.stdout):
                break
            value, position = decoder.raw_decode(result.stdout, position)
        # Each page must be an array of candidate objects; a bare object or a scalar means the
        # response is not the release list, which is a reason to refuse, not to guess.
            if not isinstance(value, list):
                return None
            rows.extend(value)
    except ValueError:
        return None
    if not rows:
        return None
    candidates: list[tuple[str, str]] = []
    for row in rows:
        if not isinstance(row, dict):
            return None
        tag, published = row.get('tag'), row.get('at')
        if not STABLE_RE.fullmatch(tag or '') or not isinstance(published, str):
            continue
        try:
            moment = datetime.datetime.fromisoformat(published.replace('Z', '+00:00'))
        except ValueError:
            return None
        if moment.tzinfo is None:
            return None
        candidates.append((tag, moment.isoformat()))
    if not candidates:
        return None
    candidates.sort(key=lambda item: item[1], reverse=True)
    return candidates[0][0]

def preview_root_version(repo: str, declared: str | None = None) -> str | None:
    """Which version the site root must declare while a prerelease occupies `/preview/`, or None.

    One resolution, used by the gate and by `served_versions()`, because the smoke test that checks the
    published site has to expect exactly what the gate staged: the DECLARED stable identity
    (`LATEST_STABLE_VERSION` in `src/app/core/constants.js`), and only when that tag is a published release
    the staging step can actually fetch. A declaration that has not been published, or a newer stable someone
    published without authorizing its deployment, both resolve to None — which holds the preview instead of
    letting either one silently become the root.
    """
    # `declared` lets a caller state the identity the DEPLOYMENT was staged with instead of reading
    # this checkout's constant. A pull-request checkout may carry a different `LATEST_STABLE_VERSION`
    # than the build Pages is serving, so the smoke test that derives the root expectation from this
    # function has to pass the deployed build's own declaration (T50).
    stable = declared_stable_version() if declared is None else declared
    if not stable or not release_is_published(stable, repo):
        return None
    return stable


def served_versions(version: str | None, repo: str, declared: str | None = None) -> tuple[str | None, str | None]:
    """What the live site must declare at its root, and what /preview/ must declare.

    The deploy gate publishes one of two shapes, and the smoke test has to expect the same one:
      * a stable build                                             -> this build owns the whole site;
      * any prerelease, published or not (the preview channel)     -> the root keeps the DECLARED stable
        identity (`LATEST_STABLE_VERSION`, DP-36) and this build appears under /preview/.

    `declared` is the `LATEST_STABLE_VERSION` the deployed build declares; when it is None the
    declaration is read from this checkout (the deploy gate's own case).

    Returns (root_version, preview_version), with preview None when there is no preview path. It
    fails closed: an unclassifiable version yields (None, None) so a caller cannot probe a page whose
    identity is unknown, and a preview channel with no identifiable stable release yields (None,
    version) — there is nothing to expect at the root, which is a finding, not a pass.
    """
    if not version or not VERSION.fullmatch(version):
        return (None, None)
    if '-' not in version:
        return (version, None)
    # DP-36: a prerelease is the preview slot whether or not its release is published. Publication decides
    # whether the slot may be written, never which version the root declares - that belongs to the stable
    # channel, and it is the reason a published beta must not read as `(version, None)` here.
    return (preview_root_version(repo, declared), version)

def resolve_repo() -> tuple[str, str]:
    """The repository whose release state this gate reads, and where that name came from.

    Every GitHub lookup here is scoped to `owner/repo`. A runner supplies it through `GITHUB_REPOSITORY`; a
    plain shell does not, and an empty name makes each lookup fail exactly as an unpublished release does — so
    a developer running this script locally was told "v1.0.0 is not a published release" about a release that
    is published, and sent looking for a defect that only existed in their environment. Falling back to the
    `origin` remote makes a checkout answer the same question the runner answers, and the source is returned
    with it so the printed line states its own reach.
    """
    from_env = (os.environ.get('GITHUB_REPOSITORY') or '').strip().strip('/')
    if from_env:
        return from_env, 'GITHUB_REPOSITORY'
    url = ''
    try:
        url = subprocess.run(['git', 'config', '--get', 'remote.origin.url'], cwd=str(ROOT),
                             capture_output=True, text=True, timeout=15).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        url = ''
    if url:
        path = url.split('://', 1)[-1] if '://' in url else url.split('@', 1)[-1]
        parts = [seg for seg in path.replace(':', '/').split('/') if seg][-2:]
        if len(parts) == 2 and all(parts):
            return '/'.join(parts).removesuffix('.git'), 'git remote origin'
    return '', 'unavailable'


#: C1 records redistribution rights per paper. The roadmap states that this gate blocks every
#: artifact until rights evidence exists; this is where that statement becomes executable.
RIGHTS_REGISTRY = ROOT / 'docs' / 'v1.1.0' / 'exam-provenance-registry.json'


def distribution_rights_cleared(registry: pathlib.Path | None = None) -> tuple[bool, str]:
    """Fail closed: only a registry that says *every* embedded paper is cleared opens distribution.

    Returns ``(allowed, reason)`. Every non-``cleared`` value counts as not cleared, a missing or
    unreadable registry counts as not cleared, and an empty record list counts as not cleared --
    there is no path through here that publishes on the absence of evidence. Rights are not a
    maintainer override either: ``FORCE_DEPLOY`` is a decision about *which build* goes out, not a
    statement that somebody holds the copyright to 106 examination papers.
    """
    path = pathlib.Path(registry) if registry is not None else RIGHTS_REGISTRY
    try:
        payload = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError) as error:
        return False, f'redistribution rights unreadable ({error}); held'
    records = payload.get('records') if isinstance(payload, dict) else None
    if not isinstance(records, list) or not records:
        return False, 'redistribution rights registry holds no records; held'
    # Built with an explicit loop rather than a comprehension: the projection has to run
    # only on records that are actually objects, and a record that is a bare string is
    # itself evidence the registry cannot be trusted, not a reason to raise out of a gate.
    uncleared = []
    for record in records:
        if not isinstance(record, dict):
            uncleared.append('<malformed record>')
            continue
        if ((record.get('copyright') or {}).get('copyrightStatus') != 'cleared'):
            uncleared.append(record.get('id', '<no id>'))
    if uncleared:
        return False, (
            f'{len(uncleared)} of {len(records)} embedded papers are not copyright-cleared '
            '(redistribution rights unknown); held until rights evidence exists'
        )
    return True, f'{len(records)} of {len(records)} embedded papers copyright-cleared'


def main() -> int:
    """Evaluate application release publication and stable-deploy authorization for GitHub Actions.

    Dispatch-only escape hatches (both require an explicit manual workflow_dispatch,
    documented on deploy.yml's inputs): FORCE_DEPLOY=true alone deploys an unpublished
    prerelease; FORCE_DEPLOY=true together with STABLE_DEPLOY_AUTHORIZED=true deploys a
    stable release even before its tag is published. FORCE_DEPLOY alone never deploys a
    stable release — and when APP_VERSION cannot be classified (missing, malformed, or
    duplicated declaration), the build cannot be proven non-stable, so force alone is
    also denied: it requires the same separate STABLE_DEPLOY_AUTHORIZED=true as a
    known-stable tag.
    """
    force = os.environ.get('FORCE_DEPLOY', '').strip().lower() in {'1', 'true', 'yes'}
    stable_auth = os.environ.get('STABLE_DEPLOY_AUTHORIZED', '').strip().lower() in {'1', 'true', 'yes'}
    version = app_version(ROOT / 'index.html')
    is_stable = bool(version and '-' not in version)
    repo, repo_source = resolve_repo()
    reach = 'gh api' if repo else 'no repository name, so every release lookup fails'
    print(f'app-release gate: release state read from {repo or "UNRESOLVED"} ({repo_source}; {reach})')
    release_state = release_lookup(version, repo) if version else RELEASE_ABSENT
    published = release_state == RELEASE_PUBLISHED
    # A lookup that failed is neither "published" nor "absent": the deployment must wait for an
    # answer rather than guess one, because the untagged preview path publishes precisely when a
    # release looks absent.
    lookup_error = release_state == RELEASE_LOOKUP_ERROR
    # Stable publication and authorization are necessary but not sufficient: the
    # release tag must name the exact commit this job deploys. Checked before any
    # decision branch so no override combination (force, stable_deploy_authorized)
    # can deploy a stable build from a different commit.
    # The identity being deployed has to name the bytes being deployed, in either channel. `is_stable` used
    # to gate this, so a published prerelease could deploy from a later `main` commit: the tag still said
    # `v1.1.0-beta1` while learners received different code, which makes the release neither reproducible nor
    # reviewable. An unpublished prerelease has no tag yet, so there is nothing to bind.
    sha_mismatch = False
    if version and ((is_stable and version) or ('-' in version and published)):
        sha_mismatch = not stable_tag_matches_deployment(version, repo, deployed_commit())
    if lookup_error:
        # Before every other branch, including force: an override chooses which build goes out, it
        # does not supply the answer to a question we failed to ask.
        allowed = False
        reason = (f'release lookup for {version} could not be completed (not a confirmed 404); '
                  'the published identity is unknown, so neither channel may publish')
    elif sha_mismatch:
        allowed = False
        reason = (f'release {version} tag does not carry the exact application being '
                  'deployed (or the SHA could not be verified); held')
    elif force and (version is None or is_stable) and not stable_auth:
        if version is None:
            reason = ('APP_VERSION unclassified (missing, malformed, or duplicated declaration): '
                      'the build cannot be proven non-stable, so force override also requires '
                      'stable_deploy_authorized=true')
        else:
            reason = f'stable release {version} requires separate stable_deploy_authorized=true; force override not sufficient'
        allowed = False
    elif force:
        allowed = True
        reason = 'manual force override' if version is not None else 'manual force override with explicit stable_deploy_authorized (APP_VERSION unclassified)'
    elif not published:
        allowed = False
        reason = f'application release {version or "unknown"} not verified; held'
    elif is_stable and not stable_auth:
        allowed = False
        reason = f'stable release {version} requires separate stable_deploy_authorized=true; held'
    elif version and '-' in version:
        # DP-36, and the point of this branch: publishing the beta release is not a promotion of the beta to
        # the site root. `release-published-dispatch.yml` fires on any published release, so without this the
        # act of testing a prerelease in public would replace the stable application at `/`.
        allowed = False
        reason = (f'prerelease {version} is published, but the site root belongs to the stable channel '
                  '(DP-36); this build may publish under /preview/ only')
    else:
        allowed = True
        reason = f'exact release {version} published in the correct channel'
    # The preview channel: an unpublished prerelease build may be published at <root>/preview while
    # the site root keeps serving the newest published STABLE build. This is deliberately additive —
    # it never changes `deploy`, so an authorised stable release still becomes the whole site exactly
    # as before, and a published prerelease dispatched for testing is unaffected.
    #
    # Conditions, all required: the app version is a well-formed prerelease (so it cannot be a stable
    # build arriving by accident), the stable release gate held it (not `force`, which is an explicit
    # maintainer decision about the root), and the newest published stable tag can actually be read.
    # No git tag and no GitHub release is created by this path; nothing here authorises a stable
    # deploy, and `stable_deploy_authorized` never appears in it.
    # `not sha_mismatch` belongs here: the same drift that holds a stable deploy holds a preview publish. If
    # `v1.1.0-beta1` is published at commit A and this checkout carries different runtime bytes, writing them
    # to /preview/ under that identity makes the published release lie about what it contains.
    preview = (not allowed and not force and not sha_mismatch and not lookup_error
               and version is not None and '-' in version
               and VERSION.fullmatch(version) is not None)
    stable_tag = ''
    if preview:
        # The root is staged from the identity the owner declared, not from whatever stable was published most
        # recently: reading the newest tag made a preview deployment perform the stable cutover that
        # `stable_deploy_authorized` exists to require. The declared tag must also be real, because staging
        # fetches its tree and bytes - an unpublished or misspelled declaration holds the preview too.
        stable_tag = preview_root_version(repo) or ''
        if not stable_tag:
            preview = False
            reason += ('; preview channel held (LATEST_STABLE_VERSION is not declared uniquely in '
                       'src/app/core/constants.js, or that tag is not a published release)')
        if not preview:
            # Cleared, not left populated: `stable_tag` is an output the workflow feeds to staging, and a
            # held publish must not hand it a tag it was never authorized to stage.
            stable_tag = ''
        else:
            newest = newest_published_stable(repo)
            if newest and newest != stable_tag:
                # Reported, not obeyed: promoting a newer stable to the root is its own authorized deploy.
                reason += (f'; root stays the declared {stable_tag} although {newest} is published '
                           '(a stable cutover needs its own authorization)')
    # Distribution rights, applied after every branch so no combination of force,
    # stable_deploy_authorized or channel identity can route around it. Both outputs are
    # held together: publishing the beta to /preview/ distributes the same embedded exam
    # archive that publishing the root does, so a rights hold that only closed one channel
    # would be a hold on the wrong thing. `stable_tag` is cleared with `preview` for the
    # same reason a held publish clears it everywhere else -- an output must never carry a
    # value the gate was not authorised to hand over.
    rights_ok, rights_reason = distribution_rights_cleared()
    if not rights_ok:
        if preview:
            preview = False
            stable_tag = ''
        if allowed:
            allowed = False
        reason = f'{reason}; {rights_reason}'
    print(f'app-release gate: deploy={str(allowed).lower()} ({reason})')
    if preview:
        print(f'app-release gate: preview=true (root stays {stable_tag}, this build {version} is published under /preview/)')
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
            output.write(f'deploy={str(allowed).lower()}\n')
            output.write(f'preview={str(preview).lower()}\n')
            output.write(f'stable_tag={stable_tag}\n')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
