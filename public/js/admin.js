// SR CNC EXPERT — Admin panel (Phase 4).
// Requires a signed-in Admin (GET /api/auth/me); non-admins get a Bengali
// denial and NO data is fetched. Sensitive sections need a PIN unlock
// (POST /api/admin/pin-unlock, 30-min token in sessionStorage, sent as
// x-admin-unlock). All strings live in the STRINGS object below (BN+EN).
'use strict';

/* All admin strings — Bengali first. */
var STRINGS = {
  bn: {
    'lang.toggle': 'English',
    'admin.checking': 'অ্যাডমিন যাচাই করা হচ্ছে…',
    'admin.signin': 'অ্যাডমিন প্যানেল দেখতে সাইন ইন করুন।',
    'admin.denied': 'দুঃখিত — এই পাতাটি শুধুমাত্র অ্যাডমিনের জন্য।',
    'admin.unlocked': 'আনলক করা আছে — সংবেদনশীল অংশ খোলা।',
    'admin.unlock.need': 'সংবেদনশীল অংশ দেখতে পিন দিয়ে আনলক করুন।',
    'admin.unlocking': 'আনলক হচ্ছে…',
    'admin.unlock.done': 'আনলক হয়েছে।',
    'admin.unlock.btn': 'আনলক করুন',
    'admin.publish.btn': 'প্রকাশ করুন',
    'admin.published': 'প্রকাশ করা হয়েছে।',
    'admin.unpublish.btn': 'প্রাইভেট করুন',
    'admin.decide.approve': 'অনুমোদন করুন',
    'admin.decide.reject': 'বাতিল করুন',
    'admin.decided': 'সিদ্ধান্ত নেওয়া হয়েছে।',
    'admin.teach.tried': 'চেষ্টা করেছি',
    'admin.teach.learned': 'শেখা হয়েছে',
    'admin.teach.advanced': 'এগিয়ে নেওয়া হয়েছে।',
    'admin.settings.saved': 'সেটিংস সংরক্ষিত হয়েছে।',
    'admin.settings.save': 'সংরক্ষণ করুন',
    'admin.gmail.added': 'অ্যাডমিন জিমেইল যোগ করা হয়েছে।',
    'admin.gmail.add': 'অ্যাডমিন যোগ করুন',
    'admin.gmail.remove': 'সরান',
    'admin.gmail.removed': 'অ্যাডমিন জিমেইল সরানো হয়েছে।',
    'admin.backup.export': 'ব্যাকআপ ডাউনলোড (JSON)',
    'admin.backup.downloaded': 'ব্যাকআপ ডাউনলোড হয়েছে।',
    'admin.backup.restoring': 'পুনরুদ্ধার হচ্ছে…',
    'admin.backup.restored': 'পুনরুদ্ধার সম্পন্ন হয়েছে।',
    'admin.backup.restore': 'পুনরুদ্ধার করুন',
    'admin.pin.saved': 'পিন সংরক্ষিত হয়েছে।',
    'admin.pin.save': 'পিন সংরক্ষণ করুন',
    'admin.error.network': 'ইন্টারনেট সংযোগে সমস্যা — আবার চেষ্টা করুন।',
    'admin.empty.queue': 'পাবলিশের অপেক্ষায় কোনো ডিজাইন নেই।',
    'admin.empty.requests': 'কোনো অনুরোধ নেই।',
    'admin.empty.learned': 'এখনো কিছু শেখা হয়নি।',
    'admin.empty.teaching': 'শেখার কোনো উপাদান নেই।',
    'admin.empty.activity': 'এখনো কোনো কাজের রেকর্ড নেই।',
    'admin.private': 'প্রাইভেট',
    'admin.public': 'পাবলিক',
    'admin.pending': 'অপেক্ষায়',
    'admin.approved': 'অনুমোদিত',
    'admin.rejected': 'বাতিল',
  },
  en: {
    'lang.toggle': 'বাংলা',
    'admin.checking': 'Checking Admin…',
    'admin.signin': 'Sign in to see the Admin panel.',
    'admin.denied': 'Sorry — this page is for the Admin only.',
    'admin.unlocked': 'Unlocked — sensitive sections are open.',
    'admin.unlock.need': 'Unlock with your PIN to see the sensitive sections.',
    'admin.unlocking': 'Unlocking…',
    'admin.unlock.done': 'Unlocked.',
    'admin.unlock.btn': 'Unlock',
    'admin.publish.btn': 'Publish',
    'admin.published': 'Published.',
    'admin.unpublish.btn': 'Make private',
    'admin.decide.approve': 'Approve',
    'admin.decide.reject': 'Reject',
    'admin.decided': 'Decision recorded.',
    'admin.teach.tried': 'Tried it',
    'admin.teach.learned': 'Learned',
    'admin.teach.advanced': 'Advanced.',
    'admin.settings.saved': 'Settings saved.',
    'admin.settings.save': 'Save',
    'admin.gmail.added': 'Admin Gmail added.',
    'admin.gmail.add': 'Add Admin',
    'admin.gmail.remove': 'Remove',
    'admin.gmail.removed': 'Admin Gmail removed.',
    'admin.backup.export': 'Download backup (JSON)',
    'admin.backup.downloaded': 'Backup downloaded.',
    'admin.backup.restoring': 'Restoring…',
    'admin.backup.restored': 'Restore complete.',
    'admin.backup.restore': 'Restore',
    'admin.pin.saved': 'PIN saved.',
    'admin.pin.save': 'Save PIN',
    'admin.error.network': 'Connection problem — please try again.',
    'admin.empty.queue': 'No designs waiting to be published.',
    'admin.empty.requests': 'No requests.',
    'admin.empty.learned': 'Nothing learned yet.',
    'admin.empty.teaching': 'No teaching materials.',
    'admin.empty.activity': 'No activity records yet.',
    'admin.private': 'Private',
    'admin.public': 'Public',
    'admin.pending': 'Pending',
    'admin.approved': 'Approved',
    'admin.rejected': 'Rejected',
  },
};

var LANG = localStorage.getItem('sr-cnc-lang') || 'bn';
if (LANG !== 'bn' && LANG !== 'en') LANG = 'bn';
function T(key) {
  return (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.bn[key] || key;
}
function fmtNum(n) {
  return LANG === 'bn' ? String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[+d]; }) : String(n);
}

var UNLOCK_KEY = 'sr-cnc-unlock';
var unlockToken = null;
try { unlockToken = sessionStorage.getItem(UNLOCK_KEY); } catch (e) { unlockToken = null; }

var gateNote = document.getElementById('gateNote');
var deniedEl = document.getElementById('denied');
var pinSection = document.getElementById('pinSection');
var dashboard = document.getElementById('dashboard');
var unlockMsg = document.getElementById('unlockMsg');
var unlockState = document.getElementById('unlockState');

function setUnlockToken(token) {
  unlockToken = token || null;
  try {
    if (token) sessionStorage.setItem(UNLOCK_KEY, token);
    else sessionStorage.removeItem(UNLOCK_KEY);
  } catch (e) { /* storage unavailable */ }
  unlockState.textContent = unlockToken ? T('admin.unlocked') : T('admin.unlock.need');
}

function headers(extra) {
  var h = { 'content-type': 'application/json' };
  var token = window.SR_AUTH && window.SR_AUTH.getToken();
  if (token) h.authorization = 'Bearer ' + token;
  if (unlockToken) h['x-admin-unlock'] = unlockToken;
  if (extra) Object.assign(h, extra);
  return h;
}

async function api(path, options) {
  var res;
  try {
    res = await fetch(path, options || {});
  } catch (e) {
    throw new Error(T('admin.error.network'));
  }
  var data = null;
  try { data = await res.json(); } catch (e) { /* non-JSON */ }
  if (!res.ok) {
    var err = new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
    err.status = res.status;
    throw err;
  }
  return data;
}

function showMsg(el, text, ok) {
  if (!el) return;
  el.textContent = text || '';
  el.className = 'msg' + (text ? (ok ? ' ok' : ' err') : '');
}

function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

/* ------------------------------------------------------------------ */
/* Publish queue (TOP): private designs + learned designs              */
/* ------------------------------------------------------------------ */

async function publishDesign(id, btn) {
  // Phase 3 publish endpoint (works for any design id, body {visibility}).
  // Falls back to the Phase 4 design publish endpoint (no body).
  try {
    await api('/api/admin/learned/' + encodeURIComponent(id) + '/publish', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ visibility: 'public' }),
    });
  } catch (e) {
    if (e.status === 404) {
      await api('/api/admin/designs/' + encodeURIComponent(id) + '/publish', {
        method: 'POST',
        headers: headers(),
      });
    } else {
      throw e;
    }
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = T('admin.published');
  }
}

function queueItem(d, learnedFrom) {
  var div = el('div', 'item');
  var name = (LANG === 'bn' ? (d.name_bn || d.nameBn) : (d.name_en || d.nameEn)) || d.id;
  var w = d.bounds ? Math.round(d.bounds[2] - d.bounds[0]) : null;
  var h = d.bounds ? Math.round(d.bounds[3] - d.bounds[1]) : null;
  div.appendChild(el('h3', null, name));
  var meta = (d.category || '') + (w !== null ? ' • ' + w + ' × ' + h : '') +
    (d.provenance ? ' • ' + d.provenance : '') +
    (learnedFrom ? ' • ' + learnedFrom : '');
  div.appendChild(el('p', 'meta', meta));
  var row = el('div', 'btn-row');
  var pill = el('span', 'pill private', T('admin.private'));
  row.appendChild(pill);
  var btn = el('button', 'btn small', T('admin.publish.btn'));
  btn.type = 'button';
  btn.addEventListener('click', async function () {
    btn.disabled = true;
    try {
      await publishDesign(d.id || d.designId, btn);
      await loadQueue();
    } catch (e) {
      btn.disabled = false;
      btn.textContent = T('admin.publish.btn');
      showMsg(unlockMsg, e.message, false);
    }
  });
  row.appendChild(btn);
  div.appendChild(row);
  return div;
}

async function loadQueue() {
  var list = document.getElementById('queueList');
  var empty = document.getElementById('queueEmpty');
  list.innerHTML = '';
  var seen = {};
  var count = 0;
  var add = function (d, learnedFrom) {
    var id = d.id || d.designId;
    if (!id || seen[id]) return;
    seen[id] = true;
    count += 1;
    list.appendChild(queueItem(d, learnedFrom));
  };
  try {
    var priv = await api('/api/admin/designs?visibility=private');
    (priv.designs || []).forEach(function (d) { add(d, null); });
  } catch (e) { /* keep what we have */ }
  try {
    var learned = await api('/api/admin/learned');
    (learned.learned || []).forEach(function (l) {
      if (l.visibility !== 'public') {
        add({ id: l.designId, name_bn: l.nameBn, name_en: l.nameEn, category: l.category, bounds: l.bounds, provenance: 'learned' }, l.learnedFrom);
      }
    });
  } catch (e) { /* Phase 3 endpoint may be absent — queue still works */ }
  empty.hidden = count > 0;
}

/* ------------------------------------------------------------------ */
/* Learned (a) + feed, Teaching (b)                                    */
/* ------------------------------------------------------------------ */

async function loadLearned() {
  var list = document.getElementById('learnedList');
  list.innerHTML = '';
  try {
    var data = await api('/api/admin/learned');
    var learned = data.learned || [];
    var knowledge = data.knowledge || [];
    if (!learned.length && !knowledge.length) {
      list.appendChild(el('p', 'muted', T('admin.empty.learned')));
    }
    learned.forEach(function (l) {
      var div = el('div', 'item');
      var name = (LANG === 'bn' ? l.nameBn : l.nameEn) || l.designId;
      var r = l.ratios || {};
      div.appendChild(el('h3', null, name));
      div.appendChild(el('p', 'meta',
        (l.category || '') + ' • ' + (l.learnedFrom || '') +
        (r.ratio ? ' • ratio ' + r.ratio + ':1' : '') +
        (r.width ? ' • ' + r.width + ' × ' + r.height : '')));
      var row = el('div', 'btn-row');
      row.appendChild(el('span', 'pill ' + (l.visibility === 'public' ? 'public' : 'private'),
        l.visibility === 'public' ? T('admin.public') : T('admin.private')));
      list.appendChild(div);
      div.appendChild(row);
    });
    knowledge.forEach(function (k) {
      if (k.status === 'candidate') return; // candidates live on /teach.html
      var div = el('div', 'item');
      div.appendChild(el('h3', null, k.title || k.id));
      div.appendChild(el('p', 'meta', (k.skill || '') + ' • ' + (k.status || '') + (k.provenance ? ' • ' + k.provenance : '')));
      list.appendChild(div);
    });
  } catch (e) {
    list.appendChild(el('p', 'muted', T('admin.empty.learned')));
  }
  // Learning feed.
  var feedList = document.getElementById('feedList');
  feedList.innerHTML = '';
  try {
    var feed = await api('/api/admin/feed');
    (feed.feed || []).forEach(function (f) {
      var div = el('div', 'item');
      var detail = f.detail ? JSON.stringify(f.detail) : '';
      div.appendChild(el('h3', null, f.action));
      div.appendChild(el('p', 'meta', (f.userName || '') + ' • ' + (f.createdAt || '') + (detail ? ' • ' + detail.slice(0, 160) : '')));
      feedList.appendChild(div);
    });
    if (!(feed.feed || []).length) feedList.appendChild(el('p', 'muted', T('admin.empty.activity')));
  } catch (e) {
    feedList.appendChild(el('p', 'muted', T('admin.empty.activity')));
  }
}

async function loadTeaching() {
  var list = document.getElementById('teachingList');
  list.innerHTML = '';
  try {
    var data = await api('/api/admin/teaching');
    var mats = data.materials || [];
    if (!mats.length) {
      list.appendChild(el('p', 'muted', T('admin.empty.teaching')));
      return;
    }
    mats.forEach(function (m) {
      var div = el('div', 'item');
      div.appendChild(el('h3', null, m.title));
      div.appendChild(el('p', 'meta', (m.skill || '') + ' • ' + (m.status || '') + (m.createdByName ? ' • ' + m.createdByName : '')));
      var row = el('div', 'btn-row');
      if (m.url) {
        var a = el('a', 'btn small ghost', '↗');
        a.href = m.url;
        a.target = '_blank';
        a.rel = 'noopener';
        row.appendChild(a);
      }
      ['tried', 'learned'].forEach(function (st) {
        if ((m.status === 'pending' && (st === 'tried' || st === 'learned')) ||
            (m.status === 'tried' && st === 'learned')) {
          var b = el('button', 'btn small', st === 'tried' ? T('admin.teach.tried') : T('admin.teach.learned'));
          b.type = 'button';
          b.addEventListener('click', async function () {
            b.disabled = true;
            try {
              await api('/api/admin/teach/' + encodeURIComponent(m.id) + '/status', {
                method: 'POST',
                headers: headers(),
                body: JSON.stringify({ status: st }),
              });
              await loadTeaching();
              await loadLearned();
            } catch (e) {
              b.disabled = false;
              showMsg(unlockMsg, e.message, false);
            }
          });
          row.appendChild(b);
        }
      });
      div.appendChild(row);
      list.appendChild(div);
    });
  } catch (e) {
    list.appendChild(el('p', 'muted', T('admin.empty.teaching')));
  }
}

/* ------------------------------------------------------------------ */
/* Users (d) + activity, requests (e), settings (f), backup (g), PIN (h) */
/* ------------------------------------------------------------------ */

async function loadUsers() {
  var list = document.getElementById('usersList');
  list.innerHTML = '';
  try {
    var data = await api('/api/admin/users');
    (data.users || []).forEach(function (u) {
      var div = el('div', 'item');
      div.appendChild(el('h3', null, u.displayName + (u.isAdmin ? ' 👑' : '')));
      div.appendChild(el('p', 'meta', (u.username || '') + (u.email ? ' • ' + u.email : '') + (u.phone ? ' • ' + u.phone : '')));
      list.appendChild(div);
    });
  } catch (e) {
    list.appendChild(el('p', 'muted', e.message));
  }
}

async function loadActivity() {
  var list = document.getElementById('activityList');
  list.innerHTML = '';
  try {
    var data = await api('/api/admin/activity');
    var rows = data.activity || [];
    if (!rows.length) {
      list.appendChild(el('p', 'muted', T('admin.empty.activity')));
      return;
    }
    rows.forEach(function (a) {
      var div = el('div', 'item');
      div.appendChild(el('h3', null, a.action));
      var detail = a.detail ? JSON.stringify(a.detail) : '';
      div.appendChild(el('p', 'meta', (a.userName || '') + ' • ' + (a.createdAt || '') + (detail ? ' • ' + detail.slice(0, 160) : '')));
      list.appendChild(div);
    });
  } catch (e) {
    list.appendChild(el('p', 'muted', e.message));
  }
}

async function loadRequests() {
  var list = document.getElementById('requestsList');
  var empty = document.getElementById('requestsEmpty');
  list.innerHTML = '';
  try {
    var data = await api('/api/admin/upload-requests');
    var reqs = data.requests || [];
    empty.hidden = reqs.length > 0;
    reqs.forEach(function (r) {
      var div = el('div', 'item');
      div.appendChild(el('h3', null, (r.userName || r.username || '') + ' — ' + T('admin.' + r.status));
      div.appendChild(el('p', 'meta', (r.reason || '') + ' • ' + (r.createdAt || '')));
      if (r.status === 'pending') {
        var row = el('div', 'btn-row');
        ['approved', 'rejected'].forEach(function (st) {
          var b = el('button', 'btn small', st === 'approved' ? T('admin.decide.approve') : T('admin.decide.reject'));
          b.type = 'button';
          b.addEventListener('click', async function () {
            b.disabled = true;
            try {
              await api('/api/admin/upload-requests/' + encodeURIComponent(r.id) + '/decide', {
                method: 'POST',
                headers: headers(),
                body: JSON.stringify({ status: st }),
              });
              await loadRequests();
            } catch (e) {
              b.disabled = false;
              showMsg(unlockMsg, e.message, false);
            }
          });
          row.appendChild(b);
        });
        div.appendChild(row);
      }
      list.appendChild(div);
    });
  } catch (e) {
    empty.hidden = false;
  }
}

async function loadSettings() {
  try {
    var data = await api('/api/admin/settings');
    document.getElementById('setEmail').value = data.adminEmail || '';
    document.getElementById('setUsername').value = data.adminUsername || '';
    var list = document.getElementById('gmailList');
    list.innerHTML = '';
    (data.adminGmails || []).forEach(function (g) {
      var div = el('div', 'item');
      div.appendChild(el('h3', null, g));
      var row = el('div', 'btn-row');
      var b = el('button', 'btn small danger', T('admin.gmail.remove'));
      b.type = 'button';
      b.addEventListener('click', async function () {
        b.disabled = true;
        try {
          await api('/api/admin/settings', {
            method: 'POST',
            headers: headers(),
            body: JSON.stringify({ removeAdminGmail: g }),
          });
          showMsg(document.getElementById('settingsMsg'), T('admin.gmail.removed'), true);
          await loadSettings();
        } catch (e) {
          b.disabled = false;
          showMsg(document.getElementById('settingsMsg'), e.message, false);
        }
      });
      row.appendChild(b);
      div.appendChild(row);
      list.appendChild(div);
    });
  } catch (e) {
    showMsg(document.getElementById('settingsMsg'), e.message, false);
  }
}

async function loadDashboard() {
  await loadQueue();
  await loadLearned();
  await loadTeaching();
  await loadUsers();
  await loadActivity();
  await loadRequests();
  await loadSettings();
}

async function tryUnlockedLoad() {
  // Probe with a cheap unlocked endpoint: if the stored token is stale,
  // the server answers 403 and we fall back to the unlock form.
  try {
    await api('/api/admin/designs?visibility=private');
    dashboard.hidden = false;
    unlockState.textContent = T('admin.unlocked');
    await loadDashboard();
    return true;
  } catch (e) {
    if (e.status === 403 || e.status === 401) {
      setUnlockToken(null);
      dashboard.hidden = true;
      return false;
    }
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Forms                                                               */
/* ------------------------------------------------------------------ */

document.getElementById('unlockForm').addEventListener('submit', async function (ev) {
  ev.preventDefault();
  var pin = document.getElementById('pinInput').value.trim();
  var btn = this.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = T('admin.unlocking');
  showMsg(unlockMsg, '', true);
  try {
    var data = await api('/api/admin/pin-unlock', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ pin: pin }),
    });
    setUnlockToken(data.unlockToken);
    showMsg(unlockMsg, T('admin.unlock.done'), true);
    document.getElementById('pinInput').value = '';
    await tryUnlockedLoad();
  } catch (e) {
    showMsg(unlockMsg, e.message, false);
  } finally {
    btn.disabled = false;
    btn.textContent = T('admin.unlock.btn');
  }
});

document.getElementById('settingsForm').addEventListener('submit', async function (ev) {
  ev.preventDefault();
  var msgEl = document.getElementById('settingsMsg');
  var btn = this.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await api('/api/admin/settings', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        adminEmail: document.getElementById('setEmail').value.trim(),
        adminUsername: document.getElementById('setUsername').value.trim(),
      }),
    });
    showMsg(msgEl, T('admin.settings.saved'), true);
    await loadSettings();
  } catch (e) {
    showMsg(msgEl, e.message, false);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('addGmailForm').addEventListener('submit', async function (ev) {
  ev.preventDefault();
  var msgEl = document.getElementById('addGmailMsg');
  var btn = this.querySelector('button[type="submit"]');
  var gmail = document.getElementById('addGmail').value.trim();
  btn.disabled = true;
  try {
    await api('/api/admin/settings', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ addAdminGmail: gmail }),
    });
    showMsg(msgEl, T('admin.gmail.added'), true);
    document.getElementById('addGmail').value = '';
    await loadSettings();
  } catch (e) {
    showMsg(msgEl, e.message, false);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('backupExportBtn').addEventListener('click', async function () {
  var btn = this;
  btn.disabled = true;
  try {
    var res = await fetch('/api/admin/backup', { headers: headers() });
    if (!res.ok) {
      var data = null;
      try { data = await res.json(); } catch (e) { /* ignore */ }
      throw new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
    }
    var blob = await res.blob();
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'sr-cnc-expert-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    showMsg(document.getElementById('backupMsg'), T('admin.backup.downloaded'), true);
  } catch (e) {
    showMsg(document.getElementById('backupMsg'), e.message, false);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('backupRestoreForm').addEventListener('submit', async function (ev) {
  ev.preventDefault();
  var msgEl = document.getElementById('backupMsg');
  var file = document.getElementById('backupFile').files[0];
  if (!file) return;
  var btn = this.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = T('admin.backup.restoring');
  try {
    var fd = new FormData();
    fd.append('file', file);
    var h = {};
    var token = window.SR_AUTH && window.SR_AUTH.getToken();
    if (token) h.authorization = 'Bearer ' + token;
    if (unlockToken) h['x-admin-unlock'] = unlockToken;
    var res = await fetch('/api/admin/backup/restore', { method: 'POST', headers: h, body: fd });
    var data = null;
    try { data = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok) throw new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
    showMsg(msgEl, T('admin.backup.restored') + ' ' + JSON.stringify(data.counts || {}), true);
    await loadDashboard();
  } catch (e) {
    showMsg(msgEl, e.message, false);
  } finally {
    btn.disabled = false;
    btn.textContent = T('admin.backup.restore');
  }
});

document.getElementById('pinSetupForm').addEventListener('submit', async function (ev) {
  ev.preventDefault();
  var msgEl = document.getElementById('pinSetupMsg');
  var btn = this.querySelector('button[type="submit"]');
  var body = { newPin: document.getElementById('newPin').value.trim() };
  var oldPin = document.getElementById('oldPin').value.trim();
  if (oldPin) body.oldPin = oldPin;
  btn.disabled = true;
  try {
    await api('/api/admin/pin-setup', { method: 'POST', headers: headers(), body: JSON.stringify(body) });
    showMsg(msgEl, T('admin.pin.saved'), true);
    document.getElementById('pinSetupForm').reset();
  } catch (e) {
    showMsg(msgEl, e.message, false);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('langToggle').addEventListener('click', function () {
  window.SR_SET_LANG(window.SR_LANG === 'bn' ? 'en' : 'bn');
  document.getElementById('langToggle').textContent = window.SR_T('lang.toggle');
});
document.documentElement.lang = LANG === 'bn' ? 'bn' : 'en';
window.SR_SET_LANG(LANG);
document.getElementById('langToggle').textContent = window.SR_T('lang.toggle');
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(function () { /* best-effort */ });
}

setUnlockToken(unlockToken);

(async function init() {
  var user = null;
  try {
    user = await window.SR_AUTH.me();
  } catch (e) {
    user = null;
  }
  if (!user) {
    gateNote.innerHTML = '';
    var a = document.createElement('a');
    a.href = '/login.html';
    a.textContent = T('admin.signin');
    gateNote.appendChild(a);
    return;
  }
  if (!user.isAdmin) {
    gateNote.hidden = true;
    deniedEl.hidden = false;
    return; // No data is fetched for non-admins.
  }
  gateNote.hidden = true;
  pinSection.hidden = false;
  var ok = false;
  try {
    ok = await tryUnlockedLoad();
  } catch (e) {
    showMsg(unlockMsg, e.message, false);
  }
  if (!ok) setUnlockToken(null);
})();
