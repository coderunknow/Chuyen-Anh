// PWA support stays optional: file:// use and browsers without service workers
// continue to run the same standalone page. Updates are explicitly user-approved
// (Q44: no auto-install without permission; declining keeps the worker waiting).
// Ported from the v1.1.0 stack line's single-file implementation onto the src/
// module build; the service worker itself is ./service-worker.js at the deploy root.
// Node-safe on purpose: this file is concatenated into the one page script that the
// exam verifier also parses under `vm`, so nothing here may touch `navigator`,
// `location` or `document` at evaluation time — only inside the guarded block or a
// function body that runs after those guards pass.

let updatePromptOpen = false;

// The interface language of the running page. The prompt is a native dialog
// and the offline notice is appended to the body, so neither is reached by the
// module's localizer: both are written in the page's own language here.
// `document.documentElement.lang` is set by the presentation controller when
// the app starts, and this code only runs in a browser.
const interfaceLanguage = () => {
  try {
    if (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang === 'en') return 'en';
  } catch (error) { /* no document yet: the default language is used */ }
  return 'vi';
};

const UPDATE_PROMPTS = {
  vi: 'Đã có bản cập nhật. Tải lại trang để cài đặt ngay?',
  en: 'An update is ready. Reload the page to install it now?'
};

const offerUpdate = worker => {
  if (!navigator.serviceWorker.controller || updatePromptOpen || !worker || worker.state !== 'installed') return;
  updatePromptOpen = true;
  const accepted = confirm(UPDATE_PROMPTS[interfaceLanguage()]);
  if (accepted) {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    worker.postMessage({ type: 'ACCEPT_OFFLINE_UPDATE' });
  } else {
    updatePromptOpen = false;
  }
};
const watchInstalling = worker => {
  if (!worker) return;
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed') offerUpdate(worker);
  });
};
// Module scope, not the guarded block below: the retry callback inside
// showOfflineSetupNotice must attach these observers to its replacement
// registration too, so they have to be reachable from both call sites.
// One observer set per registration OBJECT: register() with the same script
// and scope resolves with the already-observed registration (not a new object),
// so an unguarded re-observe would stack duplicate `updatefound` listeners —
// each one re-running watchInstalling — and a declined update could prompt
// again from the second listener. A genuinely NEW registration (the first
// install failed and was removed) is absent from the set and gets observers.
const observedRegistrations = new WeakSet();
const observeRegistration = registration => {
  if (!registration || observedRegistrations.has(registration)) return;
  observedRegistrations.add(registration);
  registration.addEventListener('updatefound', () => watchInstalling(registration.installing));
  watchInstalling(registration.installing);
  if (registration.waiting) offerUpdate(registration.waiting);
};

// The copy of the offline-setup notice, in the interface language.
//
// The notice lives outside the app root, so the module's localizer cannot
// reach it: it is written here, in the page's own language.
function offlineSetupCopy() {
  return interfaceLanguage() === 'en'
    ? { message: 'The new offline copy could not be saved. The copy you have open still works; connect a stable network and try again.', retry: 'Try again' }
    : { message: 'Không thể lưu bản offline mới. Bản đang mở vẫn dùng được; hãy kết nối ổn định rồi thử lại.', retry: 'Thử lại' };
}

// Not eligible: the index is simply built on the first visit to Tra cứu.
// Exported for the test that drives it with a fake document: the notice is
// outside the app root, so nothing else in the app can reach it.
export function showOfflineSetupNotice() {
  const existing = document.getElementById('pwa-offline-notice');
  // The notice is already on screen: refresh its copy in the current
  // interface language. The retry handler and its disabled state belong to the
  // button, not to the text, so they survive the refresh. (A second failure
  // arrives here too, and it must not leave a stale message behind.)
  if (existing) {
    const copy = offlineSetupCopy();
    const message = existing.querySelector('span');
    const retry = existing.querySelector('button');
    if (message) message.textContent = copy.message;
    if (retry) retry.textContent = copy.retry;
    return;
  }
  const notice = document.createElement('div');
  notice.id = 'pwa-offline-notice';
  notice.className = 'pwa-offline-notice';
  notice.setAttribute('role', 'status');
  const copy = offlineSetupCopy();
  const message = document.createElement('span');
  message.textContent = copy.message;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = copy.retry;
  retry.addEventListener('click', () => {
    retry.disabled = true;
    navigator.serviceWorker.register(new URL('./service-worker.js', location.href), { scope: './' })
      // A failed first install leaves a removed registration behind; the retry
      // creates a distinct replacement registration object per the spec, so the
      // same observers must be attached to it, not only to the first attempt.
      .then(registration => { observeRegistration(registration); return registration.update(); })
      .catch(error => console.warn('Offline cache retry failed.', error))
      .finally(() => { retry.disabled = false; });
  });
  notice.append(message, retry);
  document.body.append(notice);
}

// Success is the worker's own OFFLINE_UPDATE_READY announcement (its install
// completed), not a resolved update() promise — only the announcement proves
// the cache exists, and it is what dismisses the failure notice.
function dismissOfflineSetupNotice() {
  document.getElementById('pwa-offline-notice')?.remove();
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  // The interface language can change while the notice is on screen. The
  // notice is outside the app root, so the redraw does not touch it; the
  // document's own language attribute is watched instead, and the copy is
  // refreshed when it changes.
  if (typeof MutationObserver !== 'undefined' && document.documentElement) {
    new MutationObserver(() => {
      if (document.getElementById('pwa-offline-notice')) showOfflineSetupNotice();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }
  // One navigator-level message listener for every registration this page ever
  // creates (first attempt and retries alike): the worker announces install
  // success and cache failures to whichever document is listening.
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data?.type === 'OFFLINE_UPDATE_READY') {
      dismissOfflineSetupNotice();
      navigator.serviceWorker.getRegistration()
        .then(registration => offerUpdate(registration?.waiting || registration?.installing))
        .catch(() => {});
    }
    if (event.data?.type === 'OFFLINE_SETUP_FAILED') showOfflineSetupNotice();
  });
  navigator.serviceWorker.register(new URL('./service-worker.js', location.href), { scope: './' })
    .then(observeRegistration)
    .catch(error => {
      // The notice is reserved for a worker that was REACHABLE and reported a
      // cache failure (OFFLINE_SETUP_FAILED) — there, a retry can succeed and the
      // learner needs the affordance. A registration rejection means the worker
      // script itself never loaded: this origin does not ship the offline feature
      // (or the network is down, in which case the page could only have loaded
      // from an already-installed worker). A permanent banner would then overlay
      // the page and misreport a missing feature as a failed save, which the
      // rendered-contrast gate caught as a real regression, not a probe artifact.
      console.warn('Offline support could not be installed; the online app remains available.', error);
    });
}
