// SR CNC EXPERT — Phase 3 Admin teaching screen ('সফটওয়্যারকে শেখানো').
// Admin-only: requires a signed-in Admin (via /api/auth/me). Non-admins
// and guests see a Bengali 'শুধুমাত্র অ্যাডমিন' message and no form.
// Admin panel calls ALSO need a PIN unlock token (x-admin-unlock header):
// if the server says an unlock is required, a 6-digit PIN box appears;
// the token is kept in sessionStorage ('sr-cnc-unlock') for this tab only.
// All UI strings live in STRINGS below (BN + EN); /js/i18n.js is NOT
// touched — a later phase consolidates i18n.

'use strict';

/* All teach strings — Bengali first. */
var STRINGS = {
  bn: {
    'lang.toggle': 'English',
    'nav.home': 'হোম',
    'nav.library': 'ডিজাইন লাইব্রেরি',
    'teach.title': 'সফটওয়্যারকে শেখানো',
    'teach.sub': 'অ্যাডমিন (লিমন) ভিডিও বা গাইডের লিংক পাঠিয়ে সফটওয়্যারকে নতুন দক্ষতা শেখাবেন।',
    'teach.honest': 'স্বয়ংক্রিয় ভিডিও বিশ্লেষণ এখনো আসেনি — আপনি যে দক্ষতার বিবরণ লিখবেন, সেটাই শেখার ভিত্তি।',
    'teach.admin.only': 'শুধুমাত্র অ্যাডমিন এই পাতাটি ব্যবহার করতে পারবেন। অ্যাডমিন অ্যাকাউন্ট দিয়ে সাইন ইন করুন।',
    'teach.signin.link': 'সাইন ইন করুন',
    'teach.unlock.title': 'অ্যাডমিন পিন দিয়ে আনলক করুন',
    'teach.unlock.note': 'শেখানোর কাজ করতে অ্যাডমিন পিন লাগবে (৩০ মিনিটের জন্য আনলক থাকবে)।',
    'teach.unlock.pin': 'অ্যাডমিন পিন (৬ সংখ্যা)',
    'teach.unlock.btn': 'আনলক করুন',
    'teach.unlocking': 'আনলক হচ্ছে…',
    'teach.unlock.done': 'আনলক হয়েছে।',
    'teach.form.title': 'নতুন কিছু শেখান',
    'teach.form.link': 'ভিডিও / গাইডের লিংক',
    'teach.form.link.ph': 'যেমন: https://www.youtube.com/watch?v=…',
    'teach.form.title.label': 'শিরোনাম',
    'teach.form.title.ph': 'যেমন: CNC খোদাই করা খাট',
    'teach.form.skill': 'কী দক্ষতা শেখাতে চান? (বিবরণ)',
    'teach.form.skill.ph': 'যেমন: ফুলের নকশা খোদাই করার ধাপ, মাপ ও কাটার নিয়ম',
    'teach.form.btn': 'শেখার তালিকায় যোগ করুন',
    'teach.form.sending': 'যোগ করা হচ্ছে…',
    'teach.form.done': 'যোগ হয়েছে — শেখার তালিকায় "অপেক্ষমাণ" অবস্থায় আছে।',
    'teach.list.title': 'শেখার উপাদান',
    'teach.list.empty': 'এখনো কোনো শেখার উপাদান নেই।',
    'teach.list.loading': 'লোড হচ্ছে…',
    'teach.status.pending': 'অপেক্ষমাণ',
    'teach.status.tried': 'চেষ্টা করা হয়েছে',
    'teach.status.learned': 'শেখা হয়েছে',
    'teach.btn.tried': 'চেষ্টা করেছি',
    'teach.btn.learned': 'শেখা হয়েছে',
    'teach.btn.working': '…',
    'teach.skill.label': 'দক্ষতা:',
    'teach.error.network': 'ইন্টারনেট সংযোগে সমস্যা — আবার চেষ্টা করুন।',
  },
  en: {
    'lang.toggle': 'বাংলা',
    'nav.home': 'Home',
    'nav.library': 'Design Library',
    'teach.title': 'Teach the Software',
    'teach.sub': 'The Admin (Limon) teaches the software new skills by sending video or guide links.',
    'teach.honest': 'Automatic video analysis is not here yet — the skill description you write is the basis of learning.',
    'teach.admin.only': 'Only the Admin can use this page. Please sign in with the Admin account.',
    'teach.signin.link': 'Sign In',
    'teach.unlock.title': 'Unlock with the Admin PIN',
    'teach.unlock.note': 'Teaching needs the Admin PIN (unlock lasts 30 minutes).',
    'teach.unlock.pin': 'Admin PIN (6 digits)',
    'teach.unlock.btn': 'Unlock',
    'teach.unlocking': 'Unlocking…',
    'teach.unlock.done': 'Unlocked.',
    'teach.form.title': 'Teach something new',
    'teach.form.link': 'Video / guide link',
    'teach.form.link.ph': 'e.g. https://www.youtube.com/watch?v=…',
    'teach.form.title.label': 'Title',
    'teach.form.title.ph': 'e.g. CNC carved bed',
    'teach.form.skill': 'What skill should it learn? (description)',
    'teach.form.skill.ph': 'e.g. steps, measurements and cutting rules for floral carving',
    'teach.form.btn': 'Add to the learning list',
    'teach.form.sending': 'Adding…',
    'teach.form.done': 'Added — it is "pending" in the learning list.',
    'teach.list.title': 'Learning materials',
    'teach.list.empty': 'No learning materials yet.',
    'teach.list.loading': 'Loading…',
    'teach.status.pending': 'Pending',
    'teach.status.tried': 'Tried',
    'teach.status.learned': 'Learned',
    'teach.btn.tried': 'Tried it',
    'teach.btn.learned': 'Learned',
    'teach.btn.working': '…',
    'teach.skill.label': 'Skill:',
    'teach.error.network': 'Connection problem — please try again.',
  },
};

var LANG = localStorage.getItem('sr-cnc-lang') || 'bn';
if (LANG !== 'bn' && LANG !== 'en') LANG = 'bn';

function T(key) {
  return (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.bn[key] || key;
}

function applyLang() {
  LANG = localStorage.getItem('sr-cnc-lang') || 'bn';
  if (LANG !== 'bn' && LANG !== 'en') LANG = 'bn';
  document.documentElement.lang = LANG === 'bn' ? 'bn' : 'en';
  document.querySelectorAll('[data-teach-i18n]').forEach(function (el) {
    el.textContent = T(el.getAttribute('data-teach-i18n'));
  });
  document.querySelectorAll('[data-teach-i18n-ph]').forEach(function (el) {
    el.setAttribute('placeholder', T(el.getAttribute('data-teach-i18n-ph')));
  });
  renderList(); // re-render dynamic list labels in the new language
}

/* ------------------------------------------------------------------ */
/* API client (Bearer session + x-admin-unlock)                        */
/* ------------------------------------------------------------------ */

var UNLOCK_KEY = 'sr-cnc-unlock';

function getUnlockToken() {
  try { return sessionStorage.getItem(UNLOCK_KEY); } catch (e) { return null; }
}

function setUnlockToken(token) {
  try {
    if (token) sessionStorage.setItem(UNLOCK_KEY, token);
    else sessionStorage.removeItem(UNLOCK_KEY);
  } catch (e) { /* storage unavailable */ }
}

function adminHeaders(extra) {
  var h = window.SR_AUTH ? window.SR_AUTH.headers() : { 'content-type': 'application/json' };
  var token = getUnlockToken();
  if (token) h['x-admin-unlock'] = token;
  if (extra) Object.assign(h, extra);
  return h;
}

async function api(path, options) {
  var res;
  try {
    res = await fetch(path, options || {});
  } catch (e) {
    throw new Error(T('teach.error.network'));
  }
  var data = null;
  try { data = await res.json(); } catch (e) { /* non-JSON response */ }
  if (!res.ok) {
    var err = new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function needsUnlock(err) {
  return err && err.status === 403 && err.data && typeof err.data.error === 'string'
    && /unlock/i.test(err.data.error);
}

/* ------------------------------------------------------------------ */
/* Page state + rendering                                              */
/* ------------------------------------------------------------------ */

var materials = [];
var unlockNeeded = false;

function showMsg(el, text, isError) {
  if (!el) return;
  el.textContent = text || '';
  el.className = 'teach-msg' + (text ? (isError ? ' error' : ' ok') : '');
}

function statusLabel(status) {
  if (status === 'tried') return T('teach.status.tried');
  if (status === 'learned') return T('teach.status.learned');
  return T('teach.status.pending');
}

function renderList() {
  var list = document.getElementById('teachList');
  if (!list) return;
  list.innerHTML = '';
  if (!materials.length) {
    var empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = T('teach.list.empty');
    list.appendChild(empty);
    return;
  }
  materials.forEach(function (m) {
    var card = document.createElement('div');
    card.className = 'teach-item';

    var head = document.createElement('div');
    head.className = 'teach-item-head';
    var title = document.createElement('strong');
    title.textContent = m.title;
    head.appendChild(title);
    var badge = document.createElement('span');
    badge.className = 'teach-badge teach-badge-' + m.status;
    badge.textContent = statusLabel(m.status);
    head.appendChild(badge);
    card.appendChild(head);

    if (m.url) {
      var link = document.createElement('a');
      link.href = m.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.className = 'teach-link';
      link.textContent = m.url;
      card.appendChild(link);
    }
    if (m.skill) {
      var skill = document.createElement('p');
      skill.className = 'teach-skill';
      skill.textContent = T('teach.skill.label') + ' ' + m.skill;
      card.appendChild(skill);
    }

    var actions = document.createElement('div');
    actions.className = 'teach-actions';
    if (m.status === 'pending') {
      actions.appendChild(makeStatusButton(m, 'tried', T('teach.btn.tried')));
    }
    if (m.status === 'pending' || m.status === 'tried') {
      actions.appendChild(makeStatusButton(m, 'learned', T('teach.btn.learned')));
    }
    card.appendChild(actions);
    list.appendChild(card);
  });
}

function makeStatusButton(material, status, label) {
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-secondary';
  btn.textContent = label;
  btn.addEventListener('click', async function () {
    btn.disabled = true;
    btn.textContent = T('teach.btn.working');
    try {
      var data = await api('/api/admin/teach/' + encodeURIComponent(material.id) + '/status', {
        method: 'POST',
        headers: adminHeaders(),
        body: JSON.stringify({ status: status }),
      });
      material.status = data.material.status;
      renderList();
    } catch (e) {
      if (needsUnlock(e)) {
        setUnlockToken(null);
        unlockNeeded = true;
        showUnlock();
      } else {
        showMsg(document.getElementById('teachMsg'), e.message, true);
      }
      renderList();
    }
  });
  return btn;
}

function showUnlock() {
  var box = document.getElementById('unlockBox');
  if (box) box.hidden = false;
  var form = document.getElementById('teachForm');
  if (form) form.hidden = true;
  var list = document.getElementById('teachListWrap');
  if (list) list.hidden = true;
}

function hideUnlock() {
  var box = document.getElementById('unlockBox');
  if (box) box.hidden = true;
  var form = document.getElementById('teachForm');
  if (form) form.hidden = false;
  var list = document.getElementById('teachListWrap');
  if (list) list.hidden = false;
}

async function loadMaterials() {
  var list = document.getElementById('teachList');
  if (list) list.textContent = T('teach.list.loading');
  try {
    var data = await api('/api/admin/teaching', { headers: adminHeaders() });
    materials = data.materials || [];
    unlockNeeded = false;
    hideUnlock();
    renderList();
  } catch (e) {
    if (needsUnlock(e)) {
      setUnlockToken(null);
      unlockNeeded = true;
      materials = [];
      showUnlock();
      renderList();
    } else {
      throw e;
    }
  }
}

async function init() {
  var gate = document.getElementById('adminGate');
  var main = document.getElementById('teachMain');
  var user = window.SR_AUTH ? await window.SR_AUTH.me() : null;
  if (!user || !user.isAdmin) {
    if (gate) gate.hidden = false;
    if (main) main.hidden = true;
    return;
  }
  if (gate) gate.hidden = true;
  if (main) main.hidden = false;

  var unlockForm = document.getElementById('unlockForm');
  if (unlockForm) {
    unlockForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var btn = unlockForm.querySelector('button[type="submit"]');
      var msg = document.getElementById('unlockMsg');
      btn.disabled = true;
      btn.textContent = T('teach.unlocking');
      showMsg(msg, '', false);
      try {
        var data = await api('/api/admin/pin-unlock', {
          method: 'POST',
          headers: window.SR_AUTH.headers(),
          body: JSON.stringify({ pin: document.getElementById('unlockPin').value.trim() }),
        });
        setUnlockToken(data.unlockToken);
        showMsg(msg, T('teach.unlock.done'), false);
        unlockForm.reset();
        await loadMaterials();
      } catch (e) {
        showMsg(msg, e.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = T('teach.unlock.btn');
      }
    });
  }

  var teachForm = document.getElementById('teachForm');
  if (teachForm) {
    teachForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var btn = teachForm.querySelector('button[type="submit"]');
      var msg = document.getElementById('teachMsg');
      btn.disabled = true;
      btn.textContent = T('teach.form.sending');
      showMsg(msg, '', false);
      try {
        await api('/api/admin/teach', {
          method: 'POST',
          headers: adminHeaders(),
          body: JSON.stringify({
            title: document.getElementById('teachTitle').value.trim(),
            url: document.getElementById('teachUrl').value.trim(),
            skill: document.getElementById('teachSkill').value.trim(),
          }),
        });
        showMsg(msg, T('teach.form.done'), false);
        teachForm.reset();
        await loadMaterials();
      } catch (e) {
        if (needsUnlock(e)) {
          setUnlockToken(null);
          unlockNeeded = true;
          showUnlock();
        } else {
          showMsg(msg, e.message, true);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = T('teach.form.btn');
      }
    });
  }

  try {
    await loadMaterials();
  } catch (e) {
    showMsg(document.getElementById('teachMsg'), e.message, true);
  }
}

document.addEventListener('DOMContentLoaded', function () {
  applyLang();
  document.addEventListener('sr-lang-changed', applyLang);
  init();
});
