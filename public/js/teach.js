// SR CNC EXPERT — Phase 3 Admin teaching screen ('সফটওয়্যারকে শেখানো').
// Admin-only: requires a signed-in Admin (via /api/auth/me). Non-admins
// and guests see a Bengali 'শুধুমাত্র অ্যাডমিন' message and no form.
// Admin panel calls ALSO need a PIN unlock token (x-admin-unlock header):
// if the server says an unlock is required, a 6-digit PIN box appears;
// the token is kept in sessionStorage ('sr-cnc-unlock') for this tab only.
// All UI strings live in /js/i18n.js (window.SR_I18N, Phase 5
// consolidation) — this file has no string table of its own. Static
// labels use data-i18n / data-i18n-ph in teach.html and are rendered by
// SR_SET_LANG; T() below is only for dynamic strings.

'use strict';

var TEACH_LANG = localStorage.getItem('sr-cnc-lang') || 'en';
if (TEACH_LANG !== 'bn' && TEACH_LANG !== 'en') TEACH_LANG = 'en';

// Read from the consolidated table (public/js/i18n.js).
function T(key) {
  return (typeof window.SR_T === 'function') ? window.SR_T(key) : key;
}

function applyLang() {
  // Static labels are rendered by SR_SET_LANG itself (teach.html uses
  // data-i18n now). This only syncs the local TEACH_LANG and re-renders the
  // dynamic list. NOTE: do NOT call SR_SET_LANG here — SR_SET_LANG
  // dispatches 'sr-lang-changed', which calls applyLang, which would
  // loop forever.
  TEACH_LANG = window.SR_LANG || localStorage.getItem('sr-cnc-lang') || 'en';
  if (TEACH_LANG !== 'bn' && TEACH_LANG !== 'en') TEACH_LANG = 'en';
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
