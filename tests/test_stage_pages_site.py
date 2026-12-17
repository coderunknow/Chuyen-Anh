"""The Pages staging step is the only thing between a beta and the stable site.

`deploy.yml` runs this script on the path that publishes to GitHub Pages, and its whole purpose is
that a preview build must NOT become the site root. Every control here drives the real entry point
(`main()`, the way CI calls it) with the two network reads replaced at their seam, so nothing
touches the network and no shell hides the logic. Each one has to fail closed: a staging step that
quietly writes the wrong bytes publishes them to learners.
"""
from __future__ import annotations

import importlib.util
import json
import os
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location("stage_pages_site", ROOT / "scripts" / "stage_pages_site.py")
sps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sps)

VERSION = "v1.1.0-beta1"
STABLE = "v1.0.0"


def page_bytes(version: str) -> bytes:
    return ("export const APP_VERSION = '%s';\n" % version).encode("utf-8")


def worker_bytes(version: str) -> bytes:
    return ("const APP_VERSION = '%s';\n"
            "const CACHE_PREFIX = 'chuyen-anh-offline-';\n"
            "const CHANNELS = { root: 'root-', preview: 'preview-' };\n"
            "const CACHE_NAME = `${CACHE_PREFIX}${channelToken}${APP_VERSION}`;\n" % version).encode("utf-8")


def build_set(version: str) -> dict[str, bytes]:
    return {"index.html": page_bytes(version),
            "manifest.webmanifest": b'{"name": "Chuyen Anh"}\n',
            "service-worker.js": worker_bytes(version),
            "assets/pwa-icon.svg": b"<svg/>"}


class StagingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.site = self.tmp / "_site"
        self.write_build(build_set(VERSION))
        patcher = mock.patch.object(sps, "ROOT", self.tmp)
        patcher.start()
        self.addCleanup(patcher.stop)

    def write_build(self, files: dict[str, bytes]) -> None:
        for name, data in files.items():
            target = self.tmp / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)

    def stage(self, mode: str, *, stable: dict[str, bytes] | None = None,
              stable_tag: str = STABLE, repo: str = "coderunknow/Chuyen-Anh",
              tree_ids: dict[str, str] | None = None) -> dict[str, bytes]:
        published = stable if stable is not None else build_set(stable_tag)
        ids = ({name: sps.git_blob_sha(data) for name, data in published.items()}
               if tree_ids is None else tree_ids)
        # Reads go by object id now, so the fake answers from the id the tree named and returns
        # something else for an id it did not name — which is precisely what a tampered tree must hit.
        by_sha = {sps.git_blob_sha(data): data for data in published.values()}

        def fetch(_repo: str, sha: str) -> bytes:
            return by_sha.get(sha, b"not the bytes the tagged tree names")

        def tree(_repo: str, ref: str) -> dict[str, str]:
            assert ref == stable_tag, f"read the tree of {ref!r} while the newest published stable was {stable_tag!r}"
            return ids

        argv = ["stage_pages_site.py", "--site", str(self.site), "--mode", mode]
        if mode == "preview":
            argv += ["--stable", stable_tag, "--repo", repo]
        with mock.patch.object(sys, "argv", argv), \
                mock.patch.object(sps, "fetch_stable_blob", fetch), \
                mock.patch.object(sps, "fetch_tree_ids", tree):
            code = sps.main()
        written = {p.relative_to(self.site).as_posix(): p.read_bytes()
                   for p in self.site.rglob("*") if p.is_file()} if self.site.exists() else {}
        return {"code": code, "files": written}

    # ------------------------------------------------------------------ app mode

    def test_app_mode_writes_the_build_at_the_site_root(self):
        result = self.stage("app")
        self.assertEqual(result["code"], 0)
        self.assertEqual(sorted(result["files"]), sorted(sps.PAGES_FILES))
        self.assertEqual(result["files"]["index.html"], page_bytes(VERSION))
        self.assertNotIn(f"{sps.PREVIEW_DIRECTORY}/index.html", result["files"],
                         "app mode must not leave a preview directory in the artifact")

    def test_app_mode_refuses_a_page_that_disagrees_with_its_version(self):
        self.write_build({"index.html": page_bytes("v0.9.9")})
        self.assertEqual(self.stage("app")["code"], 1)

    def test_app_mode_refuses_a_missing_runtime_file(self):
        (self.tmp / "manifest.webmanifest").unlink()
        self.assertEqual(self.stage("app")["code"], 1)

    def test_staging_clears_a_previous_attempt(self):
        self.site.mkdir(parents=True)
        (self.site / "left-behind.txt").write_text("x", encoding="utf-8")
        self.assertEqual(self.stage("app")["code"], 0)
        self.assertNotIn("left-behind.txt", self.stage("app")["files"],
                         "a stale file in _site would be published with the real one")

    # ------------------------------------------------------------------ preview mode

    def test_preview_serves_the_stable_at_the_root_and_this_build_under_preview(self):
        result = self.stage("preview")
        self.assertEqual(result["code"], 0, "the happy path must publish: a preview nobody can reach is not a channel")
        prefix = sps.PREVIEW_DIRECTORY
        self.assertEqual(sorted(result["files"]),
                         sorted(list(sps.PAGES_FILES) + [f"{prefix}/{name}" for name in sps.PAGES_FILES]))
        self.assertEqual(result["files"]["index.html"], page_bytes(STABLE))
        self.assertEqual(result["files"][f"{prefix}/index.html"], page_bytes(VERSION))
        self.assertEqual(result["files"]["service-worker.js"], worker_bytes(STABLE))
        self.assertEqual(result["files"][f"{prefix}/service-worker.js"], worker_bytes(VERSION))

    def test_the_blob_id_matches_what_git_computes(self):
        # The re-fetch only means something if the id compared below is git's real object id, so it
        # is pinned against `git hash-object` output rather than against the function under test.
        self.assertEqual(sps.git_blob_sha(b"hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a")

    def test_a_tampered_blob_is_refused(self):
        ids = {name: sps.git_blob_sha(data) for name, data in build_set(STABLE).items()}
        ids["index.html"] = "0" * 40
        result = self.stage("preview", tree_ids=ids)
        self.assertEqual(result["code"], 1)
        self.assertNotIn("index.html", result["files"], "a refused staging must not leave a partial root")

    def test_a_root_that_is_not_the_stable_version_is_refused(self):
        # The exact failure this step exists to prevent: the beta published as the site root.
        hijacked = build_set(STABLE)
        hijacked["index.html"] = page_bytes(VERSION)
        self.assertEqual(self.stage("preview", stable=hijacked)["code"], 1)

    def test_a_missing_asset_at_the_tag_is_fatal(self):
        published = build_set(STABLE)
        del published["manifest.webmanifest"]
        self.assertEqual(self.stage("preview", stable=published)["code"], 1)

    def test_preview_requires_a_plain_stable_tag_and_repository(self):
        # Each of these reaches `gh api` argument positions or a path component if it is not
        # rejected first; `v1.0.0-rc1` is rejected because a prerelease may not hold the site root.
        cases = [("missing tag", "", "o/r"), ("missing repo", STABLE, ""), ("traversal", "../../etc", "o/r"),
                 ("injection in tag", "v1.0.0; curl -s evil", "o/r"), ("injection in repo", STABLE, "o/r; echo x"),
                 ("short tag", "v1.0", "o/r"), ("prerelease as root", "v1.0.0-rc1", "o/r")]
        for _label, stable, repo in cases:
            with self.subTest(stable=stable, repo=repo):
                self.assertEqual(self.stage("preview", stable_tag=stable, repo=repo)["code"], 1)

    def test_preview_refuses_a_stable_app_version(self):
        # A stable release takes app mode. Arriving here with a stable identity means the gate and
        # the tree disagree, and staging a stable build into a subdirectory would strand every
        # learner on the previous version.
        self.write_build({"index.html": page_bytes(STABLE), "service-worker.js": worker_bytes(STABLE)})
        self.assertEqual(self.stage("preview")["code"], 1)

    def test_a_worker_that_lost_its_channel_segment_is_refused(self):
        # Without the channel segment in the cache name, activating the preview deletes the stable
        # channel's offline cache: opening a beta link would break an installed app.
        legacy = ("const APP_VERSION = 'v1.1.0-beta1';\n"
                  "const CACHE_PREFIX = 'chuyen-anh-offline-';\n"
                  "const CACHE_NAME = `${CACHE_PREFIX}${APP_VERSION}`;\n").encode("utf-8")
        self.write_build({"service-worker.js": legacy})
        self.assertEqual(self.stage("preview")["code"], 1)


class NetworkReadTests(unittest.TestCase):
    """The two `gh api` reads, exercised through a fake `gh` on PATH rather than through a mock.

    Both bugs this class pins were in the command line, not in the Python around it: `gh` turns a
    `-f` parameter into a POST, and a tree read without `recursive` silently omits every nested path.
    Patching `subprocess.run` and asserting on the argv list would have caught the first and missed
    the second's real consequence, so these tests run the functions for real against a shim that
    records the argv it received and answers the way GitHub does.
    """

    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.gh = self.tmp / "gh"
        self.calls = self.tmp / "calls.txt"

    def shim(self, body: str) -> None:
        """A `gh` that records its argv and answers with the bytes GitHub would return.

        The payload goes in a file rather than in the script body so quoting cannot change what the
        test asserts about it.
        """
        payload = self.tmp / "payload.txt"
        payload.write_text(body, encoding="utf-8")
        self.gh.write_text("#!/bin/sh\n"
                           f'printf \'%s\\n\' "$*" >> {self.calls}\n'
                           f"cat {payload}\n", encoding="utf-8")
        self.gh.chmod(0o755)

    def run_read(self, function, *args):
        env = dict(os.environ, PATH=f"{self.tmp}{os.pathsep}{os.environ.get('PATH', '')}")
        previous = os.environ.get("PATH")
        os.environ["PATH"] = env["PATH"]
        try:
            return function(*args)
        finally:
            os.environ["PATH"] = previous

    def test_a_stable_blob_is_read_with_get_and_hashes_to_the_id_asked_for(self):
        payload = b"export const APP_VERSION = 'v1.0.0';\n"
        self.shim(payload.decode("utf-8"))
        sha = sps.git_blob_sha(payload)
        fetched = self.run_read(sps.fetch_stable_blob, "o/r", sha)
        self.assertEqual(fetched, payload)
        self.assertEqual(sps.git_blob_sha(fetched), sha,
                         "the transport must return the object the tree named, byte for byte")
        argv = self.calls.read_text(encoding="utf-8")
        self.assertIn("--method GET", argv,
                      f"gh switched the read to POST because a parameter was added; argv was: {argv}")
        self.assertIn(f"repos/o/r/git/blobs/{sha}", argv,
                      "the read must ask for the object id the tagged tree named")

    def test_an_object_id_that_is_not_a_sha_is_refused_before_it_reaches_gh(self):
        # The value comes from a JSON response and lands in a URL path segment. A tree entry shaped
        # like `../../evil` or `x; curl -s evil` must never reach the command line at all.
        self.shim("{}")
        for sha in ("", "../..", "0" * 39, "not-a-sha; curl -s evil", "A" * 40):
            with self.subTest(sha=sha):
                with self.assertRaises(sps.StagingError):
                    self.run_read(sps.fetch_stable_blob, "o/r", sha)
        self.assertFalse(self.calls.exists(), "a refused read must not have invoked gh")

    def test_the_tagged_tree_is_read_recursively(self):
        # A response in GitHub's real shape: a `tree` entry for assets/ plus nested blobs listed by
        # the recursive traversal. Only the blobs the tag actually publishes carry a path here.
        self.shim(json.dumps({
            "sha": "commit-sha", "truncated": False,
            "tree": [
                {"path": "index.html", "mode": "100644", "type": "blob", "sha": "a" * 40, "size": 10},
                {"path": "assets", "mode": "040000", "type": "tree", "sha": "b" * 40},
                {"path": "assets/pwa-icon.svg", "mode": "100644", "type": "blob", "sha": "c" * 40, "size": 6},
                {"path": "manifest.webmanifest", "mode": "100644", "type": "blob", "sha": "d" * 40, "size": 7},
                {"path": "service-worker.js", "mode": "100644", "type": "blob", "sha": "e" * 40, "size": 8},
            ],
        }))
        ids = self.run_read(sps.fetch_tree_ids, "o/r", "v1.0.0")
        argv = self.calls.read_text(encoding="utf-8")
        self.assertIn("?recursive=1", argv, f"the tree read was not recursive: {argv}")
        self.assertEqual(ids["assets/pwa-icon.svg"], "c" * 40,
                         "a nested Pages file must appear in the authority the bytes are verified against")
        self.assertNotIn("assets", ids, "a directory entry is not a file the site can serve")

    def test_a_truncated_tree_is_refused(self):
        self.shim(json.dumps({"truncated": True, "tree": [{"path": "index.html", "type": "blob", "sha": "a" * 40}]}))
        with self.assertRaises(sps.StagingError):
            self.run_read(sps.fetch_tree_ids, "o/r", "v1.0.0")


class StableFileSetTests(unittest.TestCase):
    """The site root mirrors the stable release, not the build being previewed."""

    def test_a_pre_pwa_stable_tag_stages_the_application_alone(self):
        # `v1.0.0`, tagged 2026-11-30, is exactly this: no manifest, no worker, no icon. Refusing that
        # tag is what made every preview staging attempt fail before it could publish anything.
        ids = {"index.html": "a" * 40}
        self.assertEqual(sps.stable_pages_files(ids), ("index.html",))

    def test_a_pwa_era_stable_tag_stages_all_four(self):
        ids = {name: "a" * 40 for name in sps.PAGES_FILES}
        self.assertEqual(sps.stable_pages_files(ids), sps.PAGES_FILES)

    def test_a_partial_pwa_set_is_refused(self):
        # A manifest with no worker, or an icon nothing names, is a release that was staged by a broken
        # build; re-staging it byte for byte would put a half-installed PWA on the site root.
        ids = {"index.html": "a" * 40, "manifest.webmanifest": "b" * 40}
        with self.assertRaises(sps.StagingError) as caught:
            sps.stable_pages_files(ids)
        self.assertIn("service-worker.js", str(caught.exception))

    def test_a_tag_without_the_application_is_refused(self):
        with self.assertRaises(sps.StagingError):
            sps.stable_pages_files({"manifest.webmanifest": "b" * 40})


class StableRootStagingTests(unittest.TestCase):
    """End-to-end through main(), with the pre-PWA stable that the shipped `v1.0.0` tag represents."""

    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.site = self.tmp / "_site"
        for name, data in build_set(VERSION).items():
            target = self.tmp / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        patcher = mock.patch.object(sps, "ROOT", self.tmp)
        patcher.start()
        self.addCleanup(patcher.stop)

    def stage_with_stable(self, stable: dict[str, bytes]):
        ids = {name: sps.git_blob_sha(data) for name, data in stable.items()}
        by_sha = {sps.git_blob_sha(data): data for data in stable.values()}

        def fetch(_repo, sha):
            return by_sha.get(sha, b"not the bytes the tagged tree names")

        argv = ["stage_pages_site.py", "--site", str(self.site), "--mode", "preview",
                "--stable", STABLE, "--repo", "o/r"]
        with mock.patch.object(sys, "argv", argv), \
                mock.patch.object(sps, "fetch_stable_blob", fetch), \
                mock.patch.object(sps, "fetch_tree_ids", lambda *_: ids):
            code = sps.main()
        written = {q.relative_to(self.site).as_posix(): q.read_bytes()
                   for q in self.site.rglob("*") if q.is_file()} if self.site.exists() else {}
        return code, written

    def test_preview_stages_a_pre_pwa_root_plus_the_four_preview_files(self):
        code, written = self.stage_with_stable({"index.html": page_bytes(STABLE)})
        self.assertEqual(code, 0, "a stable release predating the PWA must still be stageable")
        self.assertEqual(sorted(written), sorted(["index.html"] + [f"preview/{name}" for name in sps.PAGES_FILES]))
        self.assertEqual(written["index.html"], page_bytes(STABLE))
        self.assertEqual(written["preview/index.html"], page_bytes(VERSION))

    def test_a_late_verification_failure_leaves_no_partial_root(self):
        # Tamper the LAST file the staging writes. With a write-while-verifying loop the earlier
        # files would already be on disk, and the artifact would be a root the stable tag never was.
        stable = build_set(STABLE)
        ids = {name: sps.git_blob_sha(data) for name, data in stable.items()}
        by_sha = {sps.git_blob_sha(data): data for data in stable.values()}
        # The tree now names a different object for the LAST file it stages: everything before that
        # must still not have been written.
        ids["assets/pwa-icon.svg"] = "0" * 40

        def fetch(_repo, sha):
            return by_sha.get(sha, b"not the bytes the tagged tree names")

        argv = ["stage_pages_site.py", "--site", str(self.site), "--mode", "preview",
                "--stable", STABLE, "--repo", "o/r"]
        with mock.patch.object(sys, "argv", argv), \
                mock.patch.object(sps, "fetch_stable_blob", fetch), \
                mock.patch.object(sps, "fetch_tree_ids", lambda *_: ids):
            code = sps.main()
        written = sorted(q.relative_to(self.site).as_posix() for q in self.site.rglob("*")
                         if q.is_file()) if self.site.exists() else []
        self.assertEqual(code, 1)
        self.assertEqual([name for name in written if not name.startswith("preview/")], [],
                         f"a refused stable root must write nothing, wrote {written}")


if __name__ == "__main__":
    unittest.main()
