// SR CNC EXPERT — upload page (Phase 4).
// Admin sees the full kind chooser (photo / design / learning / backup);
// a signed-in user sees only design files (DXF/SVG/STL, max 25 MB) —
// photos are rejected server-side with the Bengali message. Uploads are
// blocked while offline. Downloads use fetch+blob (Bearer cannot ride a
// plain <a href>).
(function () {
  'use strict';

  // This page owns the language toggle (see /js/auth.js).
  window.SR_LANG_TOGGLE_OWNED = true;

  // All strings live in /js/i18n.js (window.SR_I18N, Phase 5
  // consolidation) — this file has no string table of its own.
  function T(k) { return (typeof window.SR_T === 'function') ? window.SR_T(k) : k; }

  var netBanner = document.getElementById('offlineBanner');
  var guestNote = document.getElementById('guestNote');
  var section = document.getElementById('uploadSection');
  var mineSection = document.getElementById('mineSection');
  var kindEl = document.getElementById('kind');
  var kindNote = document.getElementById('kindNote');
  var fileEl = document.getElementById('file');
  var msgEl = document.getElementById('uploadMsg');
  var mineList = document.getElementById('mineList');
  var mineEmpty = document.getElementById('mineEmpty');
  var uploadBtn = document.getElementById('uploadBtn');
  var langBtn = document.getElementById('langToggle');

  function renderNet() {
    var online = navigator.onLine !== false;
    netBanner.classList.toggle('show', !online);
    uploadBtn.disabled = !online;
  }
  window.addEventListener('online', renderNet);
  window.addEventListener('offline', renderNet);

  function showMsg(text, ok) {
    msgEl.textContent = text || '';
    msgEl.className = 'msg' + (text ? (ok ? ' ok' : ' err') : '');
  }

  function updateKindNote() {
    var map = { design: 'upload.design.note', photo: 'upload.photo.note', learning: 'upload.learning.note', backup: 'upload.backup.note' };
    kindNote.textContent = T(map[kindEl.value] || 'upload.design.note');
  }
  kindEl.addEventListener('change', updateKindNote);

  function authHeaders() {
    var h = {};
    var token = window.SR_AUTH && window.SR_AUTH.getToken();
    if (token) h.authorization = 'Bearer ' + token;
    return h;
  }

  async function loadMine() {
    try {
      var res = await fetch('/api/uploads/mine', { headers: authHeaders() });
      if (!res.ok) return;
      var data = await res.json();
      var files = data.files || [];
      mineList.innerHTML = '';
      mineEmpty.hidden = files.length > 0;
      files.forEach(function (f) {
        var div = document.createElement('div');
        div.className = 'item';
        var meta = f.filename + ' • ' + (f.kind || '') + ' • ' + Math.round((f.sizeBytes || 0) / 1024) + ' KB • ' + T('mine.private');
        if (f.metadata && f.metadata.bounds) {
          var b = f.metadata.bounds;
          meta += ' • ' + Math.round(b[2] - b[0]) + ' × ' + Math.round(b[3] - b[1]);
        }
        div.innerHTML = '<h3></h3><p class="meta"></p><div class="btn-row"><button class="btn small" type="button"></button></div>';
        div.querySelector('h3').textContent = f.designNameBn || f.designNameEn || f.filename;
        div.querySelector('.meta').textContent = meta;
        var btn = div.querySelector('button');
        btn.textContent = T('mine.download');
        btn.addEventListener('click', async function () {
          try {
            var r = await fetch(f.downloadUrl, { headers: authHeaders() });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            var blob = await r.blob();
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = f.filename;
            a.click();
            setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
          } catch (e) {
            showMsg(T('upload.error.network'), false);
          }
        });
        mineList.appendChild(div);
      });
    } catch (e) { /* offline: leave the list empty */ }
  }

  async function init() {
    renderNet();
    updateKindNote();
    var user = await window.SR_AUTH.me();
    if (!user) {
      guestNote.hidden = false;
      section.hidden = true;
      mineSection.hidden = true;
      return;
    }
    guestNote.hidden = true;
    section.hidden = false;
    mineSection.hidden = false;
    if (!user.isAdmin) {
      // Users only ever upload design files: hide the Admin-only kinds.
      Array.prototype.forEach.call(kindEl.querySelectorAll('[data-admin-only]'), function (opt) { opt.remove(); });
      document.getElementById('sizeNote').textContent = T('upload.size.user');
    }
    await loadMine();
  }

  document.getElementById('uploadForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    showMsg('', true);
    if (navigator.onLine === false) {
      showMsg(T('upload.offline'), false);
      return;
    }
    var file = fileEl.files && fileEl.files[0];
    if (!file) {
      showMsg(T('upload.no.file'), false);
      return;
    }
    var fd = new FormData();
    fd.append('file', file);
    fd.append('kind', kindEl.value);
    fd.append('category', document.getElementById('category').value);
    uploadBtn.disabled = true;
    uploadBtn.textContent = T('upload.uploading');
    try {
      var res = await fetch('/api/uploads', { method: 'POST', headers: authHeaders(), body: fd });
      var data = null;
      try { data = await res.json(); } catch (e) { /* non-JSON */ }
      if (!res.ok) throw new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
      showMsg(data && data.design ? T('upload.design.done') : T('upload.done'), true);
      fileEl.value = '';
      await loadMine();
    } catch (e) {
      showMsg(e.message, false);
    } finally {
      uploadBtn.disabled = navigator.onLine === false;
      uploadBtn.textContent = T('upload.btn');
    }
  });

  langBtn.addEventListener('click', function () {
    window.SR_SET_LANG(window.SR_LANG === 'bn' ? 'en' : 'bn');
    langBtn.textContent = window.SR_T('lang.toggle');
  });
  document.documentElement.lang = window.SR_LANG === 'bn' ? 'bn' : 'en';
  window.SR_SET_LANG(window.SR_LANG);
  langBtn.textContent = window.SR_T('lang.toggle');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () { /* best-effort */ });
  }
  init();
})();
