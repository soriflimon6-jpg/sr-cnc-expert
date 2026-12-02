// SR CNC EXPERT — home page (Phase 4; Phase 5: strings in /js/i18n.js).
// Two layouts, one page:
//  - Guest (logged out): ONLY the banner + a short intro + 3 login buttons
//    (Sign Up / Sign In / Google) + popular designs + contact. The
//    signed-in dashboard (#signedInHome: 5 buttons, units notice,
//    upload-permission request, About) and the footer stay hidden.
//  - Signed in: exactly the old home (banner + 5-button dashboard +
//    contact); the guest landing is hidden.
// The gate is the session token in localStorage (synchronous, so the
// right layout shows on first paint); auth.js re-validates the token
// asynchronously and clears it on 401, so the layout is re-checked
// shortly after load and on every auth change.
// This script only: online/offline indicator + banner, live counts on
// two buttons (signed in only), the upload-permission request form, SW
// registration, the language toggle, and the Google button.

(function () {
  'use strict';

  // This page owns the language toggle (see /js/auth.js).
  window.SR_LANG_TOGGLE_OWNED = true;

  var netStatus = document.getElementById('netStatus');
  var offlineBanner = document.getElementById('offlineBanner');
  var langBtn = document.getElementById('langToggle');
  var guestLanding = document.getElementById('guestLanding');
  var signedInHome = document.getElementById('signedInHome');
  var siteFooter = document.getElementById('siteFooter');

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
  // Signed-in dashboard only — guests never see these buttons.
  function loadCounts() {
    if (!signedInHome || signedInHome.hidden) return;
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

  // Guest landing <-> signed-in dashboard gate.
  function refreshLayout() {
    var signedIn = !!(window.SR_AUTH && window.SR_AUTH.getToken());
    if (guestLanding) guestLanding.hidden = signedIn;
    if (signedInHome) signedInHome.hidden = !signedIn;
    if (siteFooter) siteFooter.hidden = !signedIn;
    // The nav row (হোম / সম্পর্কে / language toggle) lives in the header
    // and is hidden before login — it appears only after entering.
    // (The injected "Sign In" slot is gated in auth.js via the
    // no-guest-nav body class; the #about link points at a section that
    // only exists inside the signed-in dashboard.)
    var navLinks = document.querySelectorAll('.topbar .nav-link');
    navLinks.forEach(function (a) { a.hidden = !signedIn; });
    if (langBtn) langBtn.hidden = !signedIn;
    refreshAuth();
    if (signedIn) loadCounts();
  }
  refreshLayout();
  // auth.js resolves the session asynchronously and clears a dead token;
  // re-check shortly after load so a stale token flips back to the guest
  // landing. Also re-check on sign-out (auth.js dispatches sr-auth-changed).
  setTimeout(refreshLayout, 800);
  document.addEventListener('sr-auth-changed', refreshLayout);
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

  // Google sign-in button (guest landing). The starter lives in auth.js
  // (shared with login.html); it probes /api/auth/google first so an
  // unconfigured Google login shows a clear message, never a raw 501.
  var googleBtn = document.getElementById('googleLoginBtn');
  var googleMsg = document.getElementById('googleLoginMsg');
  if (googleBtn && typeof window.SR_GOOGLE_LOGIN === 'function') {
    googleBtn.addEventListener('click', function () {
      window.SR_GOOGLE_LOGIN(googleMsg);
    });
  }

  // Popular-design card names follow the language toggle.
  function renderPopularNames() {
    var cards = document.querySelectorAll('.popular-name');
    cards.forEach(function (el) {
      var name = el.getAttribute(window.SR_LANG === 'bn' ? 'data-name-bn' : 'data-name-en');
      if (name) el.textContent = name;
    });
  }
  document.addEventListener('sr-lang-changed', renderPopularNames);
  renderPopularNames();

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
