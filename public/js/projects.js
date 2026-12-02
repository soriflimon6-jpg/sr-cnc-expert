// SR CNC EXPERT — My Projects page (Phase 4; Phase 5: strings in /js/i18n.js).
// Lists the signed-in user's projects (with design names + dimensions) and
// their own uploaded files (with downloads). Create + delete via
// /api/projects. Guests see only the sign-in note.
(function () {
  'use strict';

  // This page owns the language toggle (see /js/auth.js).
  window.SR_LANG_TOGGLE_OWNED = true;

  var guestNote = document.getElementById('guestNote');
  var createSection = document.getElementById('createSection');
  var listSection = document.getElementById('listSection');
  var filesSection = document.getElementById('filesSection');
  var projectList = document.getElementById('projectList');
  var projectEmpty = document.getElementById('projectEmpty');
  var fileList = document.getElementById('fileList');
  var fileEmpty = document.getElementById('fileEmpty');
  var designSel = document.getElementById('pDesign');
  var langBtn = document.getElementById('langToggle');

  function authHeaders() {
    var h = { 'content-type': 'application/json' };
    var token = window.SR_AUTH && window.SR_AUTH.getToken();
    if (token) h.authorization = 'Bearer ' + token;
    return h;
  }

  function showMsg(el, text, ok) {
    el.textContent = text || '';
    el.className = 'msg' + (text ? (ok ? ' ok' : ' err') : '');
  }

  function downloadFile(f) {
    return fetch(f.downloadUrl, { headers: authHeaders() })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = f.filename;
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      });
  }

  function renderFiles(files) {
    fileList.innerHTML = '';
    fileEmpty.hidden = files.length > 0;
    files.forEach(function (f) {
      var div = document.createElement('div');
      div.className = 'item';
      var meta = f.filename + ' • ' + (f.kind || '');
      if (f.metadata && f.metadata.bounds) {
        var b = f.metadata.bounds;
        meta += ' • ' + Math.round(b[2] - b[0]) + ' × ' + Math.round(b[3] - b[1]);
      }
      div.innerHTML = '<h3></h3><p class="meta"></p><div class="btn-row"><button class="btn small" type="button"></button></div>';
      div.querySelector('button').textContent = window.SR_T('projects.download');
      div.querySelector('h3').textContent = f.designNameBn || f.designNameEn || f.filename;
      div.querySelector('.meta').textContent = meta;
      div.querySelector('button').addEventListener('click', function () {
        downloadFile(f).catch(function () {
          if (navigator.onLine === false) {
            showMsg(document.getElementById('createMsg'), window.SR_T('common.offline.download'), false);
          }
        });
      });
      fileList.appendChild(div);
    });
  }

  function renderProjects(projects) {
    projectList.innerHTML = '';
    projectEmpty.hidden = projects.length > 0;
    projects.forEach(function (p) {
      var div = document.createElement('div');
      div.className = 'item';
      var meta = (p.designNameBn || p.designNameEn || '') + (p.designNameBn ? ' • ' : '');
      if (p.dimensions) {
        var d = p.dimensions;
        var parts = [];
        if (d.length) parts.push('L ' + d.length);
        if (d.width) parts.push('W ' + d.width);
        if (d.thickness) parts.push('T ' + d.thickness);
        if (parts.length) meta += parts.join(' × ') + ' ' + (d.unit || 'unknown');
      }
      meta += (meta ? ' • ' : '') + (p.status || 'draft');
      div.innerHTML = '<h3></h3><p class="meta"></p><div class="btn-row"><button class="btn small danger" type="button"></button></div>';
      div.querySelector('button').textContent = window.SR_T('projects.delete');
      div.querySelector('h3').textContent = p.name;
      div.querySelector('.meta').textContent = meta;
      div.querySelector('button').addEventListener('click', async function () {
        if (!window.confirm(window.SR_T('projects.delete.confirm'))) return;
        try {
          var res = await fetch('/api/projects/' + encodeURIComponent(p.id), { method: 'DELETE', headers: authHeaders() });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          await load();
        } catch (e) {
          showMsg(document.getElementById('createMsg'), window.SR_T('projects.delete.error'), false);
        }
      });
      projectList.appendChild(div);
    });
  }

  async function load() {
    var res = await fetch('/api/projects', { headers: authHeaders() });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var data = await res.json();
    renderProjects(data.projects || []);
    renderFiles(data.files || []);
    // Design picker: public designs + own uploaded designs.
    var seen = {};
    designSel.innerHTML = '<option value="">' + window.SR_T('projects.no.design') + '</option>';
    var addOpt = function (id, label) {
      if (!id || seen[id]) return;
      seen[id] = true;
      var o = document.createElement('option');
      o.value = id;
      o.textContent = label;
      designSel.appendChild(o);
    };
    try {
      var dRes = await fetch('/api/designs');
      var dJson = await dRes.json();
      (dJson.designs || []).forEach(function (d) {
        addOpt(d.id, (window.SR_LANG === 'bn' ? d.name_bn : d.name_en) + ' (' + d.category + ')');
      });
    } catch (e) { /* offline */ }
    (data.files || []).forEach(function (f) {
      if (f.designId) addOpt(f.designId, (f.designNameBn || f.designNameEn || f.filename) + window.SR_T('projects.uploaded.suffix'));
    });
  }

  document.getElementById('createForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var msgEl = document.getElementById('createMsg');
    var name = document.getElementById('pName').value.trim();
    if (!name) {
      showMsg(msgEl, window.SR_T('projects.name.required'), false);
      return;
    }
    var dims = {};
    var len = Number(document.getElementById('pLength').value);
    var wid = Number(document.getElementById('pWidth').value);
    var th = Number(document.getElementById('pThickness').value);
    if (Number.isFinite(len) && len > 0) dims.length = len;
    if (Number.isFinite(wid) && wid > 0) dims.width = wid;
    if (Number.isFinite(th) && th > 0) dims.thickness = th;
    dims.unit = document.getElementById('pUnit').value;
    var body = { name: name };
    if (designSel.value) body.designId = designSel.value;
    if (Object.keys(dims).length > 1 || dims.length || dims.width || dims.thickness) {
      body.dimensionsJson = dims;
    }
    try {
      var res = await fetch('/api/projects', { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) });
      var data = null;
      try { data = await res.json(); } catch (e) { /* ignore */ }
      if (!res.ok) throw new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
      showMsg(msgEl, window.SR_T('projects.created'), true);
      document.getElementById('createForm').reset();
      await load();
    } catch (e) {
      showMsg(msgEl, e.message, false);
    }
  });

  langBtn.addEventListener('click', function () {
    window.SR_SET_LANG(window.SR_LANG === 'bn' ? 'en' : 'bn');
    langBtn.textContent = window.SR_T('lang.toggle');
  });
  document.addEventListener('sr-lang-changed', function () {
    if (!createSection.hidden) load().catch(function () { /* offline */ });
  });
  document.documentElement.lang = window.SR_LANG === 'bn' ? 'bn' : 'en';
  window.SR_SET_LANG(window.SR_LANG);
  langBtn.textContent = window.SR_T('lang.toggle');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () { /* best-effort */ });
  }

  (async function init() {
    var user = await window.SR_AUTH.me();
    if (!user) {
      guestNote.hidden = false;
      return;
    }
    guestNote.hidden = true;
    createSection.hidden = false;
    listSection.hidden = false;
    filesSection.hidden = false;
    try {
      await load();
    } catch (e) {
      showMsg(document.getElementById('createMsg'), window.SR_T('projects.load.error'), false);
    }
  })();
})();
