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
