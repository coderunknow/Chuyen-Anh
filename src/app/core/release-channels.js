// The two release channels a learner can choose, and how to reach each of them.
//
// Why this is derived from the URL rather than from a request: the application is one offline
// HTML file that never contacts a server, so "latest stable" and "latest preview" are values the
// build declares (see constants.js) and CI verifies against the real GitHub releases
// (scripts/validate_release_channels.py). What the *browser* has to contribute is only where it
// is: the Pages site publishes the stable build at its root and the preview build in
// PREVIEW_DIRECTORY, so the link to the other channel is a relative path, never a hostname.
// That keeps the same file working on the project page (/Chuyen-Anh/), on a custom domain, in a
// local `_site` preview, and from file:// — and it cannot leak a wrong absolute origin.
//
// The channel preference itself is deliberately informational: it records which channel the
// learner intends to use and shows the version each channel names. It does not change scheduling,
// scoring, data or any stored value, and it does not fetch anything.
import { APP_VERSION, LATEST_STABLE_VERSION, LATEST_PREVIEW_VERSION, PREVIEW_DIRECTORY } from './constants.js';

export const VERSION_CHANNELS = Object.freeze(['stable', 'preview']);

const withTrailingSlash = path => (path.endsWith('/') ? path : `${path}/`);

/** Directory part of a pathname, always ending in '/'. 'index.html' is not a directory. */
export function directoryOf(pathname = '') {
  const clean = String(pathname || '').split('?')[0].split('#')[0];
  const cut = clean.lastIndexOf('/');
  // A pathname with no slash at all (the empty string a non-browser caller passes, or a bare
  // 'index.html') is the current directory, not the filesystem root — returning '/' here would
  // turn the stable link into an absolute path off a project page.
  if (cut < 0) return './';
  return withTrailingSlash(clean.slice(0, cut + 1));
}

/** True when the page is being served from inside the preview directory. */
export function isPreviewLocation(pathname = '') {
  const dir = directoryOf(pathname);
  const needle = `/${PREVIEW_DIRECTORY}`;
  return dir === needle || dir.endsWith(needle);
}

/** Which channel the running page belongs to — where it is served from, not what the learner picked. */
export function servingChannel(pathname = '') {
  return isPreviewLocation(pathname) ? 'preview' : 'stable';
}

/**
 * Both channels with the version each one names, whether this running build is that version,
 * and the relative path to it. `href` values are relative on purpose (see the note above).
 */
export function channelInfo(pathname = '') {
  const inPreview = isPreviewLocation(pathname);
  const stable = {
    id: 'stable',
    version: LATEST_STABLE_VERSION,
    href: inPreview ? '../' : './',
    isThisBuild: APP_VERSION === LATEST_STABLE_VERSION
  };
  const preview = {
    id: 'preview',
    version: LATEST_PREVIEW_VERSION,
    href: inPreview ? './' : PREVIEW_DIRECTORY,
    isThisBuild: APP_VERSION === LATEST_PREVIEW_VERSION
  };
  return { thisBuild: APP_VERSION, serving: servingChannel(pathname), channels: { stable, preview } };
}

/**
 * The channel a learner would arrive at if they switched away from `channel`. An unknown value resolves
 * to `stable` rather than to `preview`: sending someone to the tested-but-not-shipped build because a
 * stored preference was corrupt is the wrong direction to guess in.
 */
export function otherChannelId(channel) {
  if (channel === 'stable') return 'preview';
  return 'stable';          // 'preview' maps back to stable; anything unknown stays on stable
}

/**
 * Decide what "convert to the other channel" means for the page the learner is looking at.
 *
 * Pure on purpose: the browser-side facts (is the network up, is the other channel's document
 * already in a cache) are passed in, so the rule is testable without a browser and the view cannot
 * invent a navigation of its own. `href` stays relative for the same reason `channelInfo` keeps it
 * relative — this file must describe the other build without assuming a hostname.
 *
 * `hasCachedTarget` is tri-state: `null` means "nobody looked", which is NOT evidence that the
 * target is missing. Only an explicit `false` while offline refuses the switch.
 */
export function planChannelSwitch({ pathname = '', target = '', online = true, hasCachedTarget = null } = {}) {
  const info = channelInfo(pathname);
  if (!VERSION_CHANNELS.includes(target)) return { ok: false, reason: 'unknown-channel', info };
  const entry = info.channels[target];
  if (info.serving === target) return { ok: false, reason: 'already-here', href: entry.href, target, info };
  if (online === false && hasCachedTarget === false) {
    return { ok: false, reason: 'offline-uncached', href: entry.href, target, info };
  }
  return {
    ok: true,
    href: entry.href,
    // Which cache keys prove the target is reachable offline. A directory href is what a link needs, but
    // a service worker stores the document under its resolved file name — the preview worker caches
    // `/preview/index.html`, never `/preview/` — so asking CacheStorage about the directory alone reports a
    // cached build as missing and refuses a switch that would have worked. Any listed key is evidence.
    cacheKeys: cacheKeysFor(entry.href),
    target,
    info,
    // `true` when the target's offline availability was never checked: the view may navigate, but it
    // must not claim the other build is ready offline.
    uncertain: online === false && hasCachedTarget === null,
  };
}

/**
 * The cache keys that stand for `href`: the path a link uses, and the same path resolved to the
 * directory's index document. Pure, so the storage shape `service-worker.js` writes can be pinned in a
 * unit test instead of being guessed at by the view.
 */
export function cacheKeysFor(href) {
  const directory = href.endsWith('/') ? href : href.replace(/[^/]*$/, '');
  const keys = [`${directory}index.html`];
  // Deduplicated because a bare `index.html` is its own document key: listing it twice would make the
  // view probe the same entry twice and read that as two independent pieces of evidence.
  for (const candidate of [href, directory]) if (candidate && !keys.includes(candidate)) keys.push(candidate);
  return keys;
}
