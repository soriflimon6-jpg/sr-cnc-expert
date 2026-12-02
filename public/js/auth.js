// SR CNC EXPERT — Phase 2 auth client (Phase 5: i18n consolidated).
// All auth strings live in public/js/i18n.js (window.SR_I18N) — this file
// has NO string table of its own. T() reads the full table through
// window.SR_T() and falls back to the raw key only if i18n.js failed to
// load; applyAuthLang() delegates to window.SR_SET_LANG() so it can never
// clobber other pages' strings (the Phase 4 auth-i18n-fix.js workaround
// is deleted — this fix replaces it).
//
// Responsibilities:
//  - API client: register / login / me / logout / first-password.
//  - Token in localStorage (key 'sr-cnc-token'), session restore on load.
//  - Header auth-state injection: on ANY page that loads this script, if a
//    token exists, fetch /api/auth/me and inject a login/profile element
//    into .topbar showing the display name + 👑 Admin badge when isAdmin.
//    Pure DOM injection — no edits to index.html / design.html.
//  - Login page wiring (tabs, forms, first-password form, language toggle).
// No secret, PIN or password is ever logged or stored anywhere except the
// session token in localStorage.

'use strict';

var LANG = localStorage.getItem('sr-cnc-lang') || 'en';
if (LANG !== 'bn' && LANG !== 'en') LANG = 'en';

// Read from the consolidated table (public/js/i18n.js). If i18n.js
// failed to load, fall back to the raw key (login.html loads i18n.js
// first, so this only matters on a broken load).
function T(key) {
  return (typeof window.SR_T === 'function') ? window.SR_T(key) : key;
}

function applyAuthLang() {
  if (typeof window.SR_SET_LANG === 'function') {
    // The full table owns every [data-i18n] element — re-render from it.
    // This is the fix for the old clobbering bug: auth.js used to rewrite
    // all [data-i18n] from its own small table, turning e.g. the library
    // h1 into the literal key 'home.title'.
    window.SR_SET_LANG(LANG);
    return;
  }
  // i18n.js not ready yet (its script can lag behind this handler when
  // scripts load out of order): poll briefly for it and apply the
  // language as soon as it lands. In a real browser parser-blocking
  // scripts make this a non-issue; the poll is defence in depth for
  // any loader that delivers scripts out of order.
  var tries = 0;
  var timer = setInterval(function () {
    if (typeof window.SR_SET_LANG === 'function' || ++tries >= 15) {
      clearInterval(timer);
      if (typeof window.SR_SET_LANG === 'function') window.SR_SET_LANG(LANG);
    }
  }, 200);
  // i18n.js missing: only the language attribute + toggle can be set.
  document.documentElement.lang = LANG === 'bn' ? 'bn' : 'en';
  var toggle = document.getElementById('langToggle');
  if (toggle) toggle.textContent = LANG === 'bn' ? 'English' : 'বাংলা';
  document.dispatchEvent(new CustomEvent('sr-lang-changed', { detail: { lang: LANG } }));
}

function setLang(lang) {
  LANG = lang === 'en' ? 'en' : 'bn';
  localStorage.setItem('sr-cnc-lang', LANG);
  applyAuthLang();
  injectHeaderAuth(); // re-render the injected header element in the new language
}

/* ------------------------------------------------------------------ */
/* API client                                                          */
/* ------------------------------------------------------------------ */

var TOKEN_KEY = 'sr-cnc-token';

var Auth = {
  getToken: function () {
    try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
  },
  setToken: function (token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* storage unavailable — session stays in memory only */ }
  },
  headers: function (extra) {
    var h = { 'content-type': 'application/json' };
    var token = this.getToken();
    if (token) h.authorization = 'Bearer ' + token;
    if (extra) Object.assign(h, extra);
    return h;
  },
  api: async function (path, options) {
    var res;
    try {
      res = await fetch(path, options || {});
    } catch (e) {
      throw new Error(T('auth.error.network'));
    }
    var data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON response */ }
    if (!res.ok) {
      var msg = (data && (data.error_bn || data.error)) || ('HTTP ' + res.status);
      var err = new Error(msg);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },
  register: async function (fields) {
    var data = await this.api('/api/auth/register', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(fields),
    });
    return data; // { token, user } — caller decides whether to store it
  },
  login: async function (identifier, password) {
    var data = await this.api('/api/auth/login', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ identifier: identifier, password: password }),
    });
    this.setToken(data.token);
    return data.user;
  },
  me: async function () {
    if (!this.getToken()) return null;
    try {
      var data = await this.api('/api/auth/me', { headers: this.headers() });
      return data.user;
    } catch (e) {
      if (e.status === 401) this.setToken(null);
      return null;
    }
  },
  logout: async function () {
    try {
      await this.api('/api/auth/logout', { method: 'POST', headers: this.headers() });
    } catch (e) { /* token already dead — still clear it locally */ }
    this.setToken(null);
  },
  firstPassword: async function (identifier, pin, newPassword) {
    return this.api('/api/auth/first-password', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ identifier: identifier, pin: pin, newPassword: newPassword }),
    });
  },
};

window.SR_AUTH = Auth;

/* ------------------------------------------------------------------ */
/* Google sign-in                                                      */
/* ------------------------------------------------------------------ */

// Token handoff after a Google sign-in: the callback endpoint sets a
// short-lived cookie (sr-cnc-google-token) with the new session token.
// Move it into localStorage — the app's normal session store — and
// delete the cookie immediately, so the token never lingers in a cookie.
function claimGoogleToken() {
  try {
    var m = /(?:^|; )sr-cnc-google-token=([^;]*)/.exec(document.cookie || '');
    if (!m) return;
    var token = decodeURIComponent(m[1]);
    document.cookie = 'sr-cnc-google-token=; Path=/; Max-Age=0; SameSite=Lax';
    if (token) Auth.setToken(token);
  } catch (e) { /* storage/cookie unavailable — session stays unset */ }
}

// Start Google sign-in: probe /api/auth/google first so that, when Google
// login is not configured yet, the user sees a clear message instead of
// a raw 501 page. When configured the endpoint redirects to Google's
// account chooser — navigate there so the browser follows the redirect.
function startGoogleLogin(msgEl) {
  function showMsg(text) {
    if (!msgEl) return;
    msgEl.textContent = text || '';
    // Home uses .msg/.msg.err, login uses .auth-msg/.auth-msg.error —
    // keep the element's own base class and use its error suffix.
    var base = (msgEl.className || 'msg').split(' ')[0] || 'msg';
    var err = base === 'msg' ? 'err' : 'error';
    msgEl.className = text ? base + ' ' + err : base;
  }
  showMsg('');
  fetch('/api/auth/google', { redirect: 'manual' }).then(function (res) {
    if (res.status === 501) {
      return res.json().catch(function () { return null; }).then(function (data) {
        showMsg((data && (data.error_bn || data.error)) || T('landing.google.notsetup'));
      });
    }
    // 302 (or an opaque redirect): the endpoint is configured — navigate
    // so the browser follows the redirect to Google's account chooser.
    window.location.href = '/api/auth/google';
  }).catch(function () {
    // Probe failed (offline?): navigate anyway; the server answers
    // with the 501 message or the redirect to Google.
    window.location.href = '/api/auth/google';
  });
}
window.SR_GOOGLE_LOGIN = startGoogleLogin;

/* ------------------------------------------------------------------ */
/* Header auth-state injection (pure DOM — no edits to other pages)    */
/* ------------------------------------------------------------------ */

async function injectHeaderAuth() {
  var topbar = document.querySelector('.topbar');
  if (!topbar) return;
  var old = document.getElementById('srAuthSlot');
  if (old) old.remove();

  var slot = document.createElement('span');
  slot.id = 'srAuthSlot';
  slot.className = 'sr-auth-slot';

  var user = await Auth.me();
  if (!user) {
    // Landing page (body.no-guest-nav): NO nav row before login — the
    // header is logo + wordmark + online badge only. The sign-in link is
    // not injected here; login is reached from the landing buttons.
    if (document.body && document.body.classList.contains('no-guest-nav')) return;
    var a = document.createElement('a');
    a.className = 'nav-link';
    a.href = '/login.html';
    a.setAttribute('data-i18n', 'auth.sign.in.link');
    a.textContent = T('auth.sign.in.link');
    slot.appendChild(a);
  } else {
    var wrap = document.createElement('span');
    wrap.className = 'sr-auth-user';
    wrap.title = T('auth.signed.in.as') + ' ' + user.displayName;
    var name = document.createElement('a');
    name.className = 'nav-link sr-auth-name';
    name.href = '/login.html';
    name.textContent = user.displayName;
    wrap.appendChild(name);
    if (user.isAdmin) {
      var badge = document.createElement('span');
      badge.className = 'sr-admin-badge';
      badge.textContent = T('auth.admin.badge');
      wrap.appendChild(badge);
      // Admin entrance (Admins only — never for guests or normal users):
      // the audit found no Admin entrance link anywhere, so an Admin had
      // to type /admin.html directly. Shown only when the validated
      // session's user is an Admin.
      var adminLink = document.createElement('a');
      adminLink.className = 'nav-link sr-admin-link';
      adminLink.href = '/admin.html';
      adminLink.setAttribute('data-i18n', 'nav.admin');
      adminLink.textContent = T('nav.admin');
      wrap.appendChild(adminLink);
      // Teach entrance (Admins only, next to the Admin entrance): the
      // Admin panel links to /teach.html, but there was no Teach link
      // reachable from the header, so an Admin had to type the URL.
      var teachLink = document.createElement('a');
      teachLink.className = 'nav-link sr-teach-link';
      teachLink.href = '/teach.html';
      teachLink.setAttribute('data-i18n', 'nav.teach');
      teachLink.textContent = T('nav.teach');
      wrap.appendChild(teachLink);
    }
    var out = document.createElement('button');
    out.type = 'button';
    out.className = 'nav-link sr-auth-logout';
    out.setAttribute('data-i18n', 'auth.sign.out');
    out.textContent = T('auth.sign.out');
    out.addEventListener('click', async function () {
      await Auth.logout();
      document.dispatchEvent(new CustomEvent('sr-auth-changed'));
      injectHeaderAuth();
      if (window.location.pathname === '/login.html') window.location.reload();
    });
    wrap.appendChild(out);
    slot.appendChild(wrap);
  }

  var toggle = document.getElementById('langToggle');
  if (toggle) topbar.insertBefore(slot, toggle);
  else topbar.appendChild(slot);
}

/* ------------------------------------------------------------------ */
/* Login page wiring (only runs when the login forms exist)            */
/* ------------------------------------------------------------------ */

function showMsg(el, text, isError) {
  if (!el) return;
  el.textContent = text || '';
  el.className = 'auth-msg' + (text ? (isError ? ' error' : ' ok') : '');
}

function wireLoginPage() {
  var signinTab = document.getElementById('tabSignin');
  var signupTab = document.getElementById('tabSignup');
  var signinForm = document.getElementById('signinForm');
  var signupForm = document.getElementById('signupForm');
  if (!signinForm || !signupForm) return; // not the login page

  var signinMsg = document.getElementById('signinMsg');
  var signupMsg = document.getElementById('signupMsg');
  var firstpwMsg = document.getElementById('firstpwMsg');

  function showTab(which) {
    var signin = which === 'signin';
    signinForm.hidden = !signin;
    signupForm.hidden = signin;
    signinTab.classList.toggle('active', signin);
    signupTab.classList.toggle('active', !signin);
    signinTab.setAttribute('aria-selected', signin ? 'true' : 'false');
    signupTab.setAttribute('aria-selected', !signin ? 'true' : 'false');
  }
  signinTab.addEventListener('click', function () { showTab('signin'); });
  signupTab.addEventListener('click', function () { showTab('signup'); });

  // Deep link from the guest landing: /login.html?tab=signup|signin.
  var tabParam = new URLSearchParams(window.location.search).get('tab');
  if (tabParam === 'signup' || tabParam === 'signin') showTab(tabParam);

  // Google sign-in button (same flow as the guest landing button).
  var googleBtn = document.getElementById('googleLoginBtn');
  var googleMsg = document.getElementById('googleLoginMsg');
  if (googleBtn) {
    googleBtn.addEventListener('click', function () { startGoogleLogin(googleMsg); });
  }

  signinForm.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var btn = signinForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = T('auth.signing.in');
    showMsg(signinMsg, '', false);
    try {
      await Auth.login(
        document.getElementById('signinIdentifier').value.trim(),
        document.getElementById('signinPassword').value,
      );
      window.location.href = '/';
    } catch (e) {
      showMsg(signinMsg, e.message, true);
      btn.disabled = false;
      btn.textContent = T('auth.signin.btn');
    }
  });

  signupForm.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var btn = signupForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = T('auth.signing.up');
    showMsg(signupMsg, '', false);
    try {
      // Sign Up does NOT auto-login: go to Sign In with a green confirmation.
      await Auth.register({
        displayName: document.getElementById('signupName').value.trim(),
        username: document.getElementById('signupUsername').value.trim(),
        password: document.getElementById('signupPassword').value,
        email: document.getElementById('signupEmail').value.trim() || undefined,
        phone: document.getElementById('signupPhone').value.trim() || undefined,
      });
      showTab('signin');
      showMsg(signinMsg, T('auth.signup.done'), false);
      btn.disabled = false;
      btn.textContent = T('auth.signup.btn');
    } catch (e) {
      showMsg(signupMsg, e.message, true);
      btn.disabled = false;
      btn.textContent = T('auth.signup.btn');
    }
  });

  var firstpwLink = document.getElementById('firstpwLink');
  var firstpwSection = document.getElementById('firstpwSection');
  var firstpwForm = document.getElementById('firstpwForm');
  if (firstpwLink && firstpwSection && firstpwForm) {
    firstpwLink.addEventListener('click', function (ev) {
      ev.preventDefault();
      firstpwSection.hidden = !firstpwSection.hidden;
    });
    firstpwForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var btn = firstpwForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = T('auth.firstpw.setting');
      showMsg(firstpwMsg, '', false);
      try {
        await Auth.firstPassword(
          document.getElementById('firstpwIdentifier').value.trim(),
          document.getElementById('firstpwPin').value.trim(),
          document.getElementById('firstpwNewPassword').value,
        );
        showMsg(firstpwMsg, T('auth.firstpw.done'), false);
        firstpwForm.reset();
        btn.disabled = false;
        btn.textContent = T('auth.firstpw.btn');
      } catch (e) {
        showMsg(firstpwMsg, e.message, true);
        btn.disabled = false;
        btn.textContent = T('auth.firstpw.btn');
      }
    });
  }

  // If already signed in, show who — the header slot shows it too.
  Auth.me().then(function (user) {
    if (user) showMsg(signinMsg, T('auth.signed.in.as') + ' ' + user.displayName, false);
  });
}

function initAuth() {
  applyAuthLang();
  claimGoogleToken(); // Google callback handoff, before the header renders
  var toggle = document.getElementById('langToggle');
  // Only wire the toggle when no page script owns it: pages with their own
  // toggle handler (home, library, design, admin, upload, projects,
  // new-design) set window.SR_LANG_TOGGLE_OWNED at parse time, before this
  // handler runs. Two toggling handlers on one button double-toggle
  // (the second reads the already-flipped language).
  // teach.html and login.html have no page handler, so auth.js owns it.
  if (toggle && !window.SR_LANG_TOGGLE_OWNED) {
    toggle.addEventListener('click', function () {
      setLang((window.SR_LANG || LANG) === 'bn' ? 'en' : 'bn');
    });
  }
  wireLoginPage();
  injectHeaderAuth();
}

// Normally this script runs while the document is still parsing, so
// DOMContentLoaded fires after it. But scripts can also arrive late
// (async loading): if parsing is already done, run the init now instead
// of waiting for an event that already fired — otherwise the header and
// the language render never happen.
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAuth);
} else {
  initAuth();
}
