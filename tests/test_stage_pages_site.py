"""The Pages staging step is the only thing between a beta and the stable site.

`deploy.yml` runs this script on the path that publishes to GitHub Pages, and its whole purpose is
that a preview build must NOT become the site root. Every control here drives the real entry point
(`main()`, the way CI calls it) with the two network reads replaced at their seam, so nothing
touches the network and no shell hides the logic. Each one has to fail closed: a staging step that
quietly writes the wrong bytes publishes them to learners.
"""
from __future__ import annotations

import importlib.util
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

        def fetch(_repo: str, path: str, ref: str) -> bytes:
            assert ref == stable_tag, f"fetched {ref!r} while the newest published stable was {stable_tag!r}"
            return published[path]

        def tree(_repo: str, ref: str) -> dict[str, str]:
            return ids

        argv = ["stage_pages_site.py", "--site", str(self.site), "--mode", mode]
        if mode == "preview":
            argv += ["--stable", stable_tag, "--repo", repo]
        with mock.patch.object(sys, "argv", argv), \
                mock.patch.object(sps, "fetch_stable_file", fetch), \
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


if __name__ == "__main__":
    unittest.main()
