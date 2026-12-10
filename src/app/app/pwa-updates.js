// PWA support stays optional: file:// use and browsers without service workers
// continue to run the same standalone page. Updates are explicitly user-approved
// (Q44: no auto-install without permission; declining keeps the worker waiting).
// Ported from the v1.1.0 stack line's single-file implementation onto the src/
// module build; the service worker itself is ./service-worker.js at the deploy root.
// Node-safe on purpose: this file is concatenated into the one page script that the
// exam verifier also parses under `vm`, so nothing here may touch `navigator`,
// `location` or `document` at evaluation time — only inside the guarded block or a
// function body that runs after those guards pass.

// Not eligible: the index is simply built on the first visit to Tra cứu.
function showOfflineSetupNotice() {
  if (document.getElementById('pwa-offline-notice')) return;
  const notice = document.createElement('div');
  notice.id = 'pwa-offline-notice';
  notice.className = 'pwa-offline-notice';
  notice.setAttribute('role', 'status');
  const message = document.createElement('span');
  message.textContent = 'Không thể lưu bản offline mới. Bản đang mở vẫn dùng được; hãy kết nối ổn định rồi thử lại.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Thử lại';
  retry.addEventListener('click', () => {
    retry.disabled = true;
    navigator.serviceWorker.register(new URL('./service-worker.js', location.href), { scope: './' })
      .then(registration => registration.update())
      .catch(error => console.warn('Offline cache retry failed.', error))
      .finally(() => { retry.disabled = false; });
  });
  notice.append(message, retry);
  document.body.append(notice);
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register(new URL('./service-worker.js', location.href), { scope: './' })
    .then(registration => {
      let updatePromptOpen = false;
      const offerUpdate = worker => {
        if (!navigator.serviceWorker.controller || updatePromptOpen || !worker || worker.state !== 'installed') return;
        updatePromptOpen = true;
        const accepted = confirm('Đã có bản cập nhật. Tải lại trang để cài đặt ngay?');
        if (accepted) {
          navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
          worker.postMessage({ type: 'ACCEPT_OFFLINE_UPDATE' });
        } else {
          updatePromptOpen = false;
        }
      };
      navigator.serviceWorker.addEventListener('message', event => {
        if (event.data?.type === 'OFFLINE_UPDATE_READY') offerUpdate(registration.waiting || registration.installing);
        if (event.data?.type === 'OFFLINE_SETUP_FAILED') showOfflineSetupNotice();
      });
      const watchInstalling = worker => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') offerUpdate(worker);
        });
      };
      registration.addEventListener('updatefound', () => watchInstalling(registration.installing));
      watchInstalling(registration.installing);
      if (registration.waiting) offerUpdate(registration.waiting);
    })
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
