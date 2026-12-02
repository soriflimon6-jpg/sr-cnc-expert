// SR CNC EXPERT — New Design page (Phase 4; Phase 5: strings in /js/i18n.js).
// Three paths: measurement (real geometry from W×H), learned-style (real
// scaling of a source design's stored geometry, with learned ratios from
// GET /api/learn/ratios shown as reference), and photo (honestly not
// implemented — no fake geometry, the button is disabled).
(function () {
  'use strict';

  // This page owns the language toggle (see /js/auth.js).
  window.SR_LANG_TOGGLE_OWNED = true;

  var guestNote = document.getElementById('guestNote');
  var forms = document.getElementById('forms');
  var ratioRef = document.getElementById('ratioRef');
  var sourceSel = document.getElementById('lSource');
  var resultSection = document.getElementById('resultSection');
  var resultList = document.getElementById('resultList');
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

  function showResult(data) {
    resultSection.hidden = false;
    var d = data.design;
    var div = document.createElement('div');
    div.className = 'item';
    var w = d.bounds ? Math.round(d.bounds[2] - d.bounds[0]) : '?';
    var h = d.bounds ? Math.round(d.bounds[3] - d.bounds[1]) : '?';
    div.innerHTML = '<h3></h3><p class="meta"></p><div class="btn-row"></div>';
    div.querySelector('h3').textContent = d.id + ' — ' + w + ' × ' + h + ' (' + (d.units || 'unknown') + ')';
    div.querySelector('.meta').textContent = window.SR_T('newdesign.result.note', {
      polys: data.polylines || 0, closed: data.closedPolylines || 0,
    });
    // Dead-end fix: link the new design's detail page (and Projects, where
    // the owner's own uploads + generated designs are listed). The design
    // starts private, so a non-Admin viewer sees the same 404 as an
    // unknown id until the Admin publishes it — the link still works for
    // the Admin and after publishing.
    var viewLink = document.createElement('a');
    viewLink.className = 'btn small';
    viewLink.href = '/design.html?id=' + encodeURIComponent(d.id);
    viewLink.textContent = window.SR_T('newdesign.result.view');
    div.querySelector('.btn-row').appendChild(viewLink);
    var projLink = document.createElement('a');
    projLink.className = 'btn ghost small';
    projLink.href = '/projects.html';
    projLink.textContent = window.SR_T('newdesign.result.projects');
    div.querySelector('.btn-row').appendChild(projLink);
    resultList.prepend(div);
  }

  async function generate(body, msgEl) {
    var res = await fetch('/api/generate', { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) });
    var data = null;
    try { data = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok) throw new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
    showMsg(msgEl, window.SR_T('newdesign.created'), true);
    showResult(data);
    return data;
  }

  document.getElementById('measureForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var msgEl = document.getElementById('measureMsg');
    try {
      await generate({
        mode: 'measurement',
        width: Number(document.getElementById('mWidth').value),
        height: Number(document.getElementById('mHeight').value),
        unit: document.getElementById('mUnit').value,
        category: document.getElementById('mCategory').value,
      }, msgEl);
    } catch (e) {
      showMsg(msgEl, e.message, false);
    }
  });

  document.getElementById('learnedForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var msgEl = document.getElementById('learnedMsg');
    var body = {
      mode: 'learned-style',
      width: Number(document.getElementById('lWidth').value),
      height: Number(document.getElementById('lHeight').value),
      unit: document.getElementById('lUnit').value,
      category: document.getElementById('lCategory').value,
    };
    if (sourceSel.value) body.sourceDesignId = sourceSel.value;
    try {
      await generate(body, msgEl);
    } catch (e) {
      showMsg(msgEl, e.message, false);
    }
  });

  async function loadRatios() {
    while (sourceSel.options.length > 1) sourceSel.remove(1);
    try {
      var res = await fetch('/api/learn/ratios');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      var cats = (data.categoryRatios || []).map(function (c) {
        return c.category + ' ' + c.ratio + ':1 (' + c.count + ')';
      }).join(' • ');
      ratioRef.textContent = cats
        ? window.SR_T('newdesign.ratios.label', { cats: cats })
        : window.SR_T('newdesign.ratios.none');
      // Source-design picker from the same reference data.
      (data.perDesign || []).forEach(function (d) {
        var o = document.createElement('option');
        o.value = d.designId;
        o.textContent = window.SR_T('newdesign.source.option', { name: d.name, w: d.width, h: d.height, r: d.ratio });
        sourceSel.appendChild(o);
      });
    } catch (e) {
      ratioRef.textContent = window.SR_T('newdesign.ratios.error');
      // Fallback picker: public library list.
      try {
        var dRes = await fetch('/api/designs');
        var dJson = await dRes.json();
        (dJson.designs || []).forEach(function (d) {
          var o = document.createElement('option');
          o.value = d.id;
          o.textContent = (window.SR_LANG === 'bn' ? d.name_bn : d.name_en) + ' (' + d.category + ')';
          sourceSel.appendChild(o);
        });
      } catch (e2) { /* offline */ }
    }
  }

  langBtn.addEventListener('click', function () {
    window.SR_SET_LANG(window.SR_LANG === 'bn' ? 'en' : 'bn');
    langBtn.textContent = window.SR_T('lang.toggle');
  });
  document.addEventListener('sr-lang-changed', function () {
    if (!forms.hidden) loadRatios();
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
    forms.hidden = false;
    await loadRatios();
  })();
})();
