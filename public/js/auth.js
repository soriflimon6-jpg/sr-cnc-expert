// SR CNC EXPERT — Phase 2 auth client.
// Standalone: login.html loads ONLY this file (not js/i18n.js), so all auth
// strings live in the STRINGS object below — a later phase consolidates
// i18n. Bengali first, English toggle, same pattern as the library pages.
//
// Responsibilities:
//  - API client: register / login / me / logout / first-password.
//  - Token in localStorage (key 'sr-cnc-token'), session restore on load.
//  - Header auth-state injection: on ANY page that loads this script, if a
//    token exists, fetch /api/auth/me and inject a login/profile element
//    into .topbar showing the display name + 👑 Admin badge when isAdmin.
//    Pure DOM injection — no edits to index.html / design.html.
//    NOTE (Phase 2 limitation): index.html and design.html do not yet load
//    this script (those files are owned by Phase 1 and were off-limits), so
//    the badge currently appears only on pages that include auth.js
//    (login.html). Adding `<script src="/js/auth.js">` to the other pages
//    is a one-line follow-up for the next phase.
//  - Login page wiring (tabs, forms, first-password form, language toggle).
// No secret, PIN or password is ever logged or stored anywhere except the
// session token in localStorage.

'use strict';

/* All auth strings — Bengali first. */
var STRINGS = {
  bn: {
    'lang.toggle': 'English',
    'nav.home': 'হোম',
    'nav.library': 'ডিজাইন লাইব্রেরি',
    'auth.title': 'সাইন ইন / অ্যাকাউন্ট',
    'auth.sub': 'ডিজাইন সংরক্ষণ, প্রজেক্ট ও অ্যাডমিন কাজের জন্য সাইন ইন করুন।',
    'auth.tab.signin': 'সাইন ইন',
    'auth.tab.signup': 'অ্যাকাউন্ট খুলুন',
    'auth.identifier': 'ইউজারনেম বা জিমেইল',
    'auth.identifier.ph': 'যেমন: srlimonsharif বা soriflimon6@gmail.com',
    'auth.password': 'পাসওয়ার্ড',
    'auth.password.ph': 'পাসওয়ার্ড দিন',
    'auth.name': 'নাম',
    'auth.name.ph': 'আপনার নাম',
    'auth.username': 'ইউজারনেম',
    'auth.username.ph': 'যেমন: rahim123 (@ ব্যবহার করা যাবে না)',
    'auth.email': 'জিমেইল (ঐচ্ছিক)',
    'auth.email.ph': 'যেমন: rahim@gmail.com',
    'auth.phone': 'ফোন (ঐচ্ছিক)',
    'auth.phone.ph': 'যেমন: 01700000000',
    'auth.new.password': 'নতুন পাসওয়ার্ড',
    'auth.new.password.ph': 'কমপক্ষে ৬ অক্ষর',
    'auth.signin.btn': 'সাইন ইন করুন',
    'auth.signup.btn': 'অ্যাকাউন্ট খুলুন',
    'auth.signing.in': 'সাইন ইন হচ্ছে…',
    'auth.signing.up': 'অ্যাকাউন্ট খোলা হচ্ছে…',
    'auth.signed.in.as': 'সাইন ইন করা আছে',
    'auth.sign.out': 'সাইন আউট',
    'auth.sign.in.link': 'সাইন ইন',
    'auth.admin.badge': '👑 Admin',
    'auth.firstpw.link': 'প্রথমবার পাসওয়ার্ড সেট করুন',
    'auth.firstpw.title': 'প্রথমবার পাসওয়ার্ড সেট করুন',
    'auth.firstpw.note': 'যে অ্যাকাউন্টে এখনো পাসওয়ার্ড সেট করা হয়নি, সেটির জন্য অ্যাডমিন পিন দিয়ে নতুন পাসওয়ার্ড সেট করুন।',
    'auth.pin': 'অ্যাডমিন পিন (৬ সংখ্যা)',
    'auth.pin.ph': '৬ সংখ্যার পিন',
    'auth.firstpw.btn': 'পাসওয়ার্ড সেট করুন',
    'auth.firstpw.setting': 'পাসওয়ার্ড সেট হচ্ছে…',
    'auth.firstpw.done': 'পাসওয়ার্ড সেট হয়েছে — এখন সাইন ইন করুন।',
    'auth.signup.done': 'অ্যাকাউন্ট খোলা হয়েছে — এখন সাইন ইন করুন।',
    'auth.back.library': '← লাইব্রেরিতে ফিরুন',
    'auth.error.network': 'ইন্টারনেট সংযোগে সমস্যা — আবার চেষ্টা করুন।',
  },
  en: {
    'lang.toggle': 'বাংলা',
    'nav.home': 'Home',
    'nav.library': 'Design Library',
    'auth.title': 'Sign In / Account',
    'auth.sub': 'Sign in to save designs, projects and Admin work.',
    'auth.tab.signin': 'Sign In',
    'auth.tab.signup': 'Create Account',
    'auth.identifier': 'Username or Gmail',
    'auth.identifier.ph': 'e.g. srlimonsharif or soriflimon6@gmail.com',
    'auth.password': 'Password',
    'auth.password.ph': 'Enter your password',
    'auth.name': 'Name',
    'auth.name.ph': 'Your name',
    'auth.username': 'Username',
    'auth.username.ph': 'e.g. rahim123 (no @ allowed)',
    'auth.email': 'Gmail (optional)',
    'auth.email.ph': 'e.g. rahim@gmail.com',
    'auth.phone': 'Phone (optional)',
    'auth.phone.ph': 'e.g. 01700000000',
    'auth.new.password': 'New password',
    'auth.new.password.ph': 'At least 6 characters',
    'auth.signin.btn': 'Sign In',
    'auth.signup.btn': 'Create Account',
    'auth.signing.in': 'Signing in…',
    'auth.signing.up': 'Creating account…',
    'auth.signed.in.as': 'Signed in as',
    'auth.sign.out': 'Sign Out',
    'auth.sign.in.link': 'Sign In',
    'auth.admin.badge': '👑 Admin',
    'auth.firstpw.link': 'Set your password for the first time',
    'auth.firstpw.title': 'Set your password for the first time',
    'auth.firstpw.note': 'For an account that has no password yet, set a new password with the Admin PIN.',
    'auth.pin': 'Admin PIN (6 digits)',
    'auth.pin.ph': '6-digit PIN',
    'auth.firstpw.btn': 'Set Password',
    'auth.firstpw.setting': 'Setting password…',
    'auth.firstpw.done': 'Password set — now please sign in.',
    'auth.signup.done': 'Account created — now please sign in.',
    'auth.back.library': '← Back to library',
    'auth.error.network': 'Connection problem — please try again.',
  },
};

var LANG = localStorage.getItem('sr-cnc-lang') || 'bn';
if (LANG !== 'bn' && LANG !== 'en') LANG = 'bn';

function T(key) {
  return (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.bn[key] || key;
}

function applyLang() {
  document.documentElement.lang = LANG === 'bn' ? 'bn' : 'en';
  document.querySelectorAll('[data-i18n]').forEach(function (el) {
    el.textContent = T(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(function (el) {
    el.setAttribute('placeholder', T(el.getAttribute('data-i18n-ph')));
  });
  var toggle = document.getElementById('langToggle');
  if (toggle) toggle.textContent = T('lang.toggle');
  document.dispatchEvent(new CustomEvent('sr-lang-changed', { detail: { lang: LANG } }));
}

function setLang(lang) {
  LANG = lang === 'en' ? 'en' : 'bn';
  localStorage.setItem('sr-cnc-lang', LANG);
  applyLang();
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
    }
    var out = document.createElement('button');
    out.type = 'button';
    out.className = 'nav-link sr-auth-logout';
    out.setAttribute('data-i18n', 'auth.sign.out');
    out.textContent = T('auth.sign.out');
    out.addEventListener('click', async function () {
      await Auth.logout();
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

document.addEventListener('DOMContentLoaded', function () {
  applyLang();
  var toggle = document.getElementById('langToggle');
  if (toggle) {
    toggle.addEventListener('click', function () {
      setLang(LANG === 'bn' ? 'en' : 'bn');
    });
  }
  wireLoginPage();
  injectHeaderAuth();
});
