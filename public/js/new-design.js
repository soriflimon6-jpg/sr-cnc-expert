// SR CNC EXPERT — New Design page (Phase 4).
// Three paths: measurement (real geometry from W×H), learned-style (real
// scaling of a source design's stored geometry, with learned ratios from
// GET /api/learn/ratios shown as reference), and photo (honestly not
// implemented — no fake geometry, the button is disabled).
(function () {
  'use strict';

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
    div.innerHTML = '<h3></h3><p class="meta"></p>';
    div.querySelector('h3').textContent = d.id + ' — ' + w + ' × ' + h + ' (' + (d.units || 'unknown') + ')';
    div.querySelector('.meta').textContent =
      (data.polylines || 0) + ' polylines, ' + (data.closedPolylines || 0) + ' closed • প্রাইভেট — অ্যাডমিন প্রকাশ করলে লাইব্রেরিতে দেখা যাবে, তখন DXF/SVG/STL ডাউনলোড করা যাবে।';
    resultList.prepend(div);
  }

  async function generate(body, msgEl) {
    var res = await fetch('/api/generate', { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) });
    var data = null;
    try { data = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok) throw new Error((data && (data.error_bn || data.error)) || ('HTTP ' + res.status));
    showMsg(msgEl, 'ডিজাইন বানানো হয়েছে — প্রাইভেট হিসেবে সংরক্ষিত।', true);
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
    try {
      var res = await fetch('/api/learn/ratios');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      var cats = (data.categoryRatios || []).map(function (c) {
        return c.category + ' ' + c.ratio + ':1 (' + c.count + ')';
      }).join(' • ');
      ratioRef.textContent = cats
        ? 'শেখা অনুপাত (প্রস্থ:উচ্চতা, ক্যাটাগরির গড়): ' + cats
        : 'শেখা অনুপাত এখনো আসেনি।';
      // Source-design picker from the same reference data.
      (data.perDesign || []).forEach(function (d) {
        var o = document.createElement('option');
        o.value = d.designId;
        o.textContent = d.name + ' — ' + d.width + ' × ' + d.height + ' (অনুপাত ' + d.ratio + ':1)';
        sourceSel.appendChild(o);
      });
    } catch (e) {
      ratioRef.textContent = 'শেখা অনুপাত এখনো লোড করা যায়নি — মূল ডিজাইনের আসল মাপ দিয়েই স্কেল করা হবে।';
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
