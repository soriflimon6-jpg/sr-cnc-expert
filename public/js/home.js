// SR CNC EXPERT — home page (Phase 4).
// Home = banner + exactly 5 big buttons; NO designs load here (the library
// lives on /library). This script only: online/offline indicator + banner,
// live counts on two buttons, the upload-permission request form, SW
// registration, and the language toggle.
(function () {
  'use strict';

  var netStatus = document.getElementById('netStatus');
  var offlineBanner = document.getElementById('offlineBanner');
  var langBtn = document.getElementById('langToggle');

  function fmtNum(n) {
    return window.SR_LANG === 'bn' ? String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[+d]; }) : String(n);
  }

  function renderNet() {
    var online = navigator.onLine !== false;
    netStatus.textContent = online ? '● অনলাইন' : '● অফলাইন';
    netStatus.classList.toggle('online', online);
    netStatus.classList.toggle('offline', !online);
    offlineBanner.classList.toggle('show', !online);
  }
  window.addEventListener('online', renderNet);
  window.addEventListener('offline', renderNet);
  renderNet();

  // Live counts for the buttons (best-effort; static labels stay if offline).
  fetch('/api/designs').then(function (r) { return r.json(); }).then(function (j) {
    var sub = document.getElementById('allDesignsSub');
    if (sub && typeof j.count === 'number') {
      sub.textContent = window.SR_LANG === 'bn'
        ? 'মালিকের আসল CNC ডিজাইন — ' + fmtNum(j.count) + 'টি'
        : 'The owner’s real CNC designs — ' + j.count;
    }
  }).catch(function () { /* offline: keep the static label */ });
  fetch('/api/categories').then(function (r) { return r.json(); }).then(function (j) {
    var sub = document.getElementById('categoriesSub');
    if (sub && typeof j.count === 'number') {
      sub.textContent = window.SR_LANG === 'bn'
        ? 'ক্যাটাগরি অনুযায়ী ডিজাইন দেখুন — ' + fmtNum(j.count) + 'টি ক্যাটাগরি'
        : 'Browse designs by category — ' + j.count + ' categories';
    }
  }).catch(function () { /* offline: keep the static label */ });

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
  document.addEventListener('sr-lang-changed', function () {
    if (document.getElementById('allDesignsSub')) {
      // Re-fetch counts so the sublabels follow the new language.
      fetch('/api/designs').then(function (r) { return r.json(); }).then(function (j) {
        var sub = document.getElementById('allDesignsSub');
        if (sub && typeof j.count === 'number') {
          sub.textContent = window.SR_LANG === 'bn'
            ? 'মালিকের আসল CNC ডিজাইন — ' + fmtNum(j.count) + 'টি'
            : 'The owner’s real CNC designs — ' + j.count;
        }
      }).catch(function () {});
    }
  });
  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var reason = (reasonEl.value || '').trim();
    if (!reason) {
      showMsg('অনুরোধের কারণ লিখুন।', false);
      return;
    }
    if (navigator.onLine === false) {
      showMsg('অফলাইনে আছেন — অনুরোধ পাঠানো যাবে না।', false);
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
      showMsg('অনুরোধ পাঠানো হয়েছে — অ্যাডমিন দেখে সিদ্ধান্ত নেবেন।', true);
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
