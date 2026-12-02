// SR CNC EXPERT — upload page (Phase 4).
// Admin sees the full kind chooser (photo / design / learning / backup);
// a signed-in user sees only design files (DXF/SVG/STL, max 25 MB) —
// photos are rejected server-side with the Bengali message. Uploads are
// blocked while offline. Downloads use fetch+blob (Bearer cannot ride a
// plain <a href>).
(function () {
  'use strict';

  var STRINGS = {
    bn: {
      'upload.guest': 'আপলোড করতে সাইন ইন করুন।',
      'upload.design.note': 'সম্পূর্ণ ডিজাইন ফাইল (DXF, SVG বা STL) আপনার ব্যক্তিগত সংরক্ষণ হিসেবে রাখা হবে। ছবি আপলোড করা যাবে না।',
      'upload.photo.note': 'রিকভারি / রেফারেন্স ছবি — শুধুমাত্র অ্যাডমিন। ফাইল হিসেবে সংরক্ষিত হবে।',
      'upload.learning.note': 'শেখার উপাদান (টিউটোরিয়াল, রেফারেন্স, গাইড) — শুধুমাত্র অ্যাডমিন।',
      'upload.backup.note': 'ব্যাকআপ পুনরুদ্ধার — JSON ব্যাকআপ এখনই পুনরুদ্ধার হবে; ZIP শুধু সংরক্ষিত হবে।',
      'upload.no.file': 'একটি ফাইল বেছে নিন।',
      'upload.offline': 'অফলাইনে আছেন — আপলোড বন্ধ।',
      'upload.uploading': 'আপলোড হচ্ছে…',
      'upload.done': 'আপলোড হয়েছে।',
      'upload.design.done': 'ডিজাইন সংরক্ষিত হয়েছে (প্রাইভেট) — অ্যাডমিন প্রকাশ করলে লাইব্রেরিতে দেখা যাবে।',
      'upload.error.network': 'ইন্টারনেট সংযোগে সমস্যা — আবার চেষ্টা করুন।',
      'mine.empty': 'এখনো কোনো ফাইল আপলোড করা হয়নি।',
      'mine.download': 'ডাউনলোড',
      'mine.private': 'প্রাইভেট',
    },
    en: {
      'upload.guest': 'Sign in to upload.',
      'upload.design.note': 'A complete design file (DXF, SVG or STL) is kept as your personal storage. Photos are not accepted.',
      'upload.photo.note': 'Recovery / reference photo — Admin only. Stored as a file.',
      'upload.learning.note': 'Learning material (tutorials, references, guides) — Admin only.',
      'upload.backup.note': 'Backup restore — a JSON backup is restored immediately; a ZIP is only stored.',
      'upload.no.file': 'Choose a file.',
      'upload.offline': 'You are offline — uploads are disabled.',
      'upload.uploading': 'Uploading…',
      'upload.done': 'Uploaded.',
      'upload.design.done': 'Design saved (private) — it will appear in the library once the Admin publishes it.',
      'upload.error.network': 'Connection problem — please try again.',
      'mine.empty': 'No files uploaded yet.',
      'mine.download': 'Download',
      'mine.private': 'Private',
    },
  };
  var LANG = localStorage.getItem('sr-cnc-lang') || 'bn';
  if (LANG !== 'bn' && LANG !== 'en') LANG = 'bn';
  function T(k) { return (STRINGS[LANG] && STRINGS[LANG][k]) || STRINGS.bn[k] || k; }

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
      document.getElementById('sizeNote').textContent = LANG === 'bn'
        ? 'সর্বোচ্চ ২৫ MB। শুধুমাত্র সম্পূর্ণ ডিজাইন ফাইল (DXF, SVG বা STL)।'
        : 'Max 25 MB. Complete design files only (DXF, SVG or STL).';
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
      uploadBtn.textContent = LANG === 'bn' ? 'আপলোড করুন' : 'Upload';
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
