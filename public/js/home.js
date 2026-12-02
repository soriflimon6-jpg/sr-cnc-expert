// SR CNC EXPERT — home page (Phase 4; Phase 5: strings in /js/i18n.js).
// Home = banner + exactly 5 big buttons; NO designs load here (the library
// lives on /library). This script only: online/offline indicator + banner,
// live counts on two buttons, the upload-permission request form, SW
// registration, and the language toggle.
(function () {
  'use strict';

  // This page owns the language toggle (see /js/auth.js).
  window.SR_LANG_TOGGLE_OWNED = true;

  var netStatus = document.getElementById('netStatus');
  var offlineBanner = document.getElementById('offlineBanner');
  var langBtn = document.getElementById('langToggle');

  function fmtNum(n) {
    return window.SR_LANG === 'bn' ? String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[+d]; }) : String(n);
  }

  function renderNet() {
    var online = navigator.onLine !== false;
    netStatus.textContent = window.SR_T(online ? 'net.online' : 'net.offline');
    netStatus.classList.toggle('online', online);
    netStatus.classList.toggle('offline', !online);
    offlineBanner.classList.toggle('show', !online);
    // Upload-permission request cannot be sent offline: disable its button.
    // (Looked up fresh: renderNet() first runs before `form` is assigned.)
    var reqForm = document.getElementById('uploadReqForm');
    var reqBtn = reqForm && reqForm.querySelector('button[type="submit"]');
    if (reqBtn) reqBtn.disabled = !online;
  }
  window.addEventListener('online', renderNet);
  window.addEventListener('offline', renderNet);
  renderNet();

  // Live counts for the buttons (best-effort; static labels stay if offline).
  function loadCounts() {
    fetch('/api/designs').then(function (r) { return r.json(); }).then(function (j) {
      var sub = document.getElementById('allDesignsSub');
      if (sub && typeof j.count === 'number') {
        sub.textContent = window.SR_T('home.count.designs', { n: fmtNum(j.count) });
      }
    }).catch(function () { /* offline: keep the static label */ });
    fetch('/api/categories').then(function (r) { return r.json(); }).then(function (j) {
      var sub = document.getElementById('categoriesSub');
      if (sub && typeof j.count === 'number') {
        sub.textContent = window.SR_T('home.count.categories', { n: fmtNum(j.count) });
      }
    }).catch(function () { /* offline: keep the static label */ });
  }
  loadCounts();

  // Upload-permission request form (signed-in users only).
  var form = document.getElementById('uploadReqForm');
  var guestNote = document.getElementById('uploadReqGuest');
  var msg = document.getElementById('uploadReqMsg');
  var reasonEl = document.getElementById('uploadReqReason');
  function showMsg(text, ok) {
    msg.textContent = text || '';
    msg.className = 'msg' + (text ? (ok ? ' ok' : ' err') : '');
  }
  function refreshAuth() {
    var signedIn = !!(window.SR_AUTH && window.SR_AUTH.getToken());
    form.hidden = !signedIn;
    guestNote.hidden = signedIn;
  }
  refreshAuth();
  // auth.js resolves the session asynchronously; re-check shortly after load.
  setTimeout(refreshAuth, 800);
  // Re-fetch counts so the sublabels follow the new language.
  document.addEventListener('sr-lang-changed', loadCounts);
  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var reason = (reasonEl.value || '').trim();
    if (!reason) {
      showMsg(window.SR_T('home.req.reason.required'), false);
      return;
    }
    if (navigator.onLine === false) {
      showMsg(window.SR_T('home.req.offline'), false);
      return;
    }
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    showMsg('', true);
    try {
      var res = await fetch('/api/upload-requests', {
        method: 'POST',
        headers: window.SR_AUTH.headers(),
        body: JSON.stringify({ reason: reason }),
      });
      var data = null;
      try { data = await res.json(); } catch (e) { /* ignore */ }
      if (!res.ok) throw new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
      showMsg(window.SR_T('home.req.sent'), true);
      form.reset();
    } catch (e) {
      showMsg(e.message, false);
    } finally {
      btn.disabled = false;
    }
  });

  langBtn.addEventListener('click', function () {
    window.SR_SET_LANG(window.SR_LANG === 'bn' ? 'en' : 'bn');
    langBtn.textContent = window.SR_T('lang.toggle');
    renderNet();
  });
  document.documentElement.lang = window.SR_LANG === 'bn' ? 'bn' : 'en';
  window.SR_SET_LANG(window.SR_LANG);
  langBtn.textContent = window.SR_T('lang.toggle');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () { /* best-effort */ });
  }
})();
