import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, LATEST_STABLE_VERSION, LATEST_PREVIEW_VERSION, PREVIEW_DIRECTORY } from '../src/app/core/constants.js';
import { channelInfo, directoryOf, isPreviewLocation, servingChannel, VERSION_CHANNELS } from '../src/app/core/release-channels.js';
import { declaredVersion, pageVersion } from './helpers/release_version.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the two channels are declared in the release forms the gate classifies', () => {
  assert.match(APP_VERSION, /^v\d+\.\d+\.\d+-(dev|beta|rc)\d+$/, `${APP_VERSION} must be a prerelease form so the preview build can never be mistaken for a stable release`);
  assert.match(LATEST_STABLE_VERSION, /^v\d+\.\d+\.\d+$/, `${LATEST_STABLE_VERSION} must be a stable form (no prerelease suffix)`);
  assert.deepEqual([...VERSION_CHANNELS], ['stable', 'preview']);
});

// The bug this pins: Settings telling a learner the preview is some version other than the file
// they are looking at. scripts/validate_release_channels.py enforces the same rule against GitHub;
// this one costs nothing to check on every run.
test('the advertised preview version IS this build', () => {
  assert.equal(LATEST_PREVIEW_VERSION, APP_VERSION, 'LATEST_PREVIEW_VERSION must equal APP_VERSION');
  assert.notEqual(LATEST_STABLE_VERSION, APP_VERSION, 'the stable channel must name a different version than this prerelease build');
});

test('the built page carries the same version identity as the sources', () => {
  const page = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(pageVersion(), declaredVersion(), 'index.html must be rebuilt after a version bump');
  for (const [name, value] of [['LATEST_STABLE_VERSION', LATEST_STABLE_VERSION], ['LATEST_PREVIEW_VERSION', LATEST_PREVIEW_VERSION], ['PREVIEW_DIRECTORY', PREVIEW_DIRECTORY]]) {
    assert.ok(page.includes(`export const ${name} = '${value}';`), `index.html must declare ${name} = '${value}'`);
  }
  const worker = readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
  assert.equal(worker.match(/const APP_VERSION = '([^']+)';/)[1], APP_VERSION, 'the offline cache name must be derived from this build');
});

test('the preview directory composes as a relative path only', () => {
  assert.match(PREVIEW_DIRECTORY, /^[a-z0-9-]+\/$/, 'must be a bare relative directory with a trailing slash');
  assert.ok(!PREVIEW_DIRECTORY.startsWith('/'), 'a leading slash would break on a project page (/Chuyen-Anh/)');
});

test('directoryOf normalises a pathname to the directory that contains the page', () => {
  assert.equal(directoryOf('/'), '/');
  assert.equal(directoryOf('/Chuyen-Anh/'), '/Chuyen-Anh/');
  assert.equal(directoryOf('/Chuyen-Anh/index.html'), '/Chuyen-Anh/');
  assert.equal(directoryOf('/Chuyen-Anh/preview/'), '/Chuyen-Anh/preview/');
  assert.equal(directoryOf('/Chuyen-Anh/preview/index.html'), '/Chuyen-Anh/preview/');
  assert.equal(directoryOf('/Chuyen-Anh/preview/?v=1'), '/Chuyen-Anh/preview/');
  assert.equal(directoryOf('/Chuyen-Anh/#learn'), '/Chuyen-Anh/');
  assert.equal(directoryOf(''), './');
});

test('the serving channel is where the page lives, not what the learner picked', () => {
  for (const [pathname, expected] of [['/', 'stable'], ['/Chuyen-Anh/', 'stable'], ['/Chuyen-Anh/index.html', 'stable'],
    ['/Chuyen-Anh/preview/', 'preview'], ['/Chuyen-Anh/preview/index.html', 'preview'], ['/preview/', 'preview']]) {
    assert.equal(servingChannel(pathname), expected, `servingChannel(${pathname})`);
    assert.equal(isPreviewLocation(pathname), expected === 'preview');
  }
});

// Both builds are served from one origin, so the switch can only ever be a relative path: an
// absolute URL would hardcode the Pages host and break the local `_site` preview and file:// use.
test('every channel href is relative and reachable from the current directory', () => {
  const atRoot = channelInfo('/Chuyen-Anh/');
  assert.equal(atRoot.serving, 'stable');
  assert.equal(atRoot.channels.stable.href, './');
  assert.equal(atRoot.channels.preview.href, 'preview/');
  const inPreview = channelInfo('/Chuyen-Anh/preview/');
  assert.equal(inPreview.serving, 'preview');
  assert.equal(inPreview.channels.stable.href, '../');
  assert.equal(inPreview.channels.preview.href, './');
  for (const info of [atRoot, inPreview]) {
    for (const entry of Object.values(info.channels)) {
      assert.ok(!/^[a-z]+:\/\//i.test(entry.href) && !entry.href.startsWith('/'), `${entry.href} must not be absolute`);
      assert.ok(!entry.href.includes('index.html'), `${entry.href} should name a directory, not a file`);
      assert.ok(typeof entry.isThisBuild === 'boolean');
    }
    assert.ok(info.channels.stable.isThisBuild !== info.channels.preview.isThisBuild,
      'exactly one channel may claim to be this build');
  }
  assert.equal(atRoot.thisBuild, APP_VERSION);
  assert.equal(inPreview.channels.preview.isThisBuild, true);
  assert.equal(inPreview.channels.stable.isThisBuild, false);
});

test('settings-view renders the channel row from the shared model, not a typed literal', () => {
  const source = readFileSync(path.join(ROOT, 'src/app/app/settings-view.js'), 'utf8');
  assert.match(source, /import \{ channelInfo \} from '\.\.\/core\/release-channels\.js';/);
  assert.match(source, /id="channel-versions"/);
  assert.match(source, /aria-describedby="channel-help channel-versions-help"/);
  assert.ok(!source.includes("'v1.0.0'") && !source.includes('`v1.0.0`'),
    'settings-view must read the stable version from constants, never type it');
});
