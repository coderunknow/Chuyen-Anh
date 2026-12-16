import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, LATEST_STABLE_VERSION, LATEST_PREVIEW_VERSION, PREVIEW_DIRECTORY } from '../src/app/core/constants.js';
import { cacheKeysFor, channelInfo, directoryOf, isPreviewLocation, otherChannelId, planChannelSwitch, servingChannel, VERSION_CHANNELS } from '../src/app/core/release-channels.js';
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
  assert.match(source, /import \{ channelInfo, planChannelSwitch \} from '\.\.\/core\/release-channels\.js';/,
    'the view must take both the channel table and the switch decision from the shared model');
  assert.match(source, /id="channel-versions"/);
  assert.match(source, /aria-describedby="channel-help channel-versions-help"/);
  assert.ok(!source.includes("'v1.0.0'") && !source.includes('`v1.0.0`'),
    'settings-view must read the stable version from constants, never type it');
});

// The interface control that "converts" between channels is only allowed to navigate when the move can
// actually land. These cases pin the decision table the view asks, because a switch that sends an offline
// learner to a build that has never been cached produces a browser error page, not a different version.
test('planChannelSwitch: the move is a relative navigation, and it is refused when it cannot land', () => {
  const fromRoot = planChannelSwitch({ pathname: '/Chuyen-Anh/', target: 'preview', online: true });
  assert.equal(fromRoot.ok, true);
  assert.equal(fromRoot.href, 'preview/', 'the target path stays relative');
  assert.equal(fromRoot.uncertain, false, 'online, so nothing about the cache matters');

  const fromPreview = planChannelSwitch({ pathname: '/Chuyen-Anh/preview/', target: 'stable', online: true });
  assert.equal(fromPreview.ok, true);
  assert.equal(fromPreview.href, '../', 'from the preview directory, stable is one level up');

  // The channel this page already serves cannot be "switched to": a button for it would be a lie.
  assert.equal(planChannelSwitch({ pathname: '/Chuyen-Anh/', target: 'stable' }).reason, 'already-here');
  assert.equal(planChannelSwitch({ pathname: '/Chuyen-Anh/preview/', target: 'preview' }).reason, 'already-here');
  assert.equal(planChannelSwitch({ pathname: '/Chuyen-Anh/', target: 'beta' }).reason, 'unknown-channel');
  assert.equal(planChannelSwitch({ pathname: '/Chuyen-Anh/', target: '' }).reason, 'unknown-channel');

  // Offline is where the refusal earns its keep. `hasCachedTarget: null` means nobody looked, which is
  // NOT evidence of absence: the view may still navigate, but it is told the answer is uncertain.
  assert.equal(planChannelSwitch({ pathname: '/Chuyen-Anh/', target: 'preview', online: false, hasCachedTarget: false }).reason,
    'offline-uncached');
  assert.equal(planChannelSwitch({ pathname: '/Chuyen-Anh/', target: 'preview', online: false, hasCachedTarget: true }).ok, true);
  // The keys the view may ask CacheStorage about. `service-worker.js` stores the preview document under
  // its resolved file name (`new URL('index.html', scopeUrl)`), never under the directory, so a plan that
  // only named `preview/` would report a cached build as missing and refuse a switch that works.
  assert.deepEqual(planChannelSwitch({ pathname: '/Chuyen-Anh/', target: 'preview', online: true }).cacheKeys,
    ['preview/index.html', 'preview/']);
  assert.deepEqual(planChannelSwitch({ pathname: '/Chuyen-Anh/preview/', target: 'stable', online: true }).cacheKeys,
    ['../index.html', '../']);
  const unchecked = planChannelSwitch({ pathname: '/Chuyen-Anh/', target: 'preview', online: false });
  assert.equal(unchecked.ok, true);
  assert.equal(unchecked.uncertain, true, 'an unchecked cache must be reported as uncertain, not as ready');

  for (const target of VERSION_CHANNELS) {
    const plan = planChannelSwitch({ pathname: '/Chuyen-Anh/preview/', target, online: true });
    if (plan.ok) assert.ok(!/^[a-z]+:\/\//i.test(plan.href) && !plan.href.startsWith('/'), `${plan.href} must stay relative`);
  }
});

test('otherChannelId is the pair the interface offers, and nothing else', () => {
  assert.equal(otherChannelId('stable'), 'preview');
  assert.equal(otherChannelId('preview'), 'stable');
  assert.equal(otherChannelId('unheard-of'), 'stable', 'an unknown value falls back to the default channel');
});

test('cacheKeysFor names the document before the directory, for every relative form', () => {
  assert.deepEqual(cacheKeysFor('preview/'), ['preview/index.html', 'preview/']);
  assert.deepEqual(cacheKeysFor('../'), ['../index.html', '../']);
  assert.deepEqual(cacheKeysFor('./'), ['./index.html', './']);
  assert.deepEqual(cacheKeysFor('index.html'), ['index.html'], 'a bare document name is its own key, listed once');
  assert.deepEqual(cacheKeysFor(''), ['index.html'], 'an empty href still names the index document');
  for (const href of ['preview/', '../', './']) {
    const keys = cacheKeysFor(href);
    assert.ok(keys.length >= 2, `${href} needs both the document key and the link key`);
    assert.ok(keys.some(key => key.endsWith('index.html')), `${href} must name a document`);
    assert.ok(!/^[a-z]+:\/\//i.test(keys[0]) && !keys[0].startsWith('/'), `${href} stays relative`);
  }
});
