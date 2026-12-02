// SR CNC EXPERT — Phase 1 design detail page.
// 2D = real stored geometry. 2.5D/3D = the SAME geometry shown with an honest
// illustrative effect, always labelled as such. Never a fake CAD model.
(function () {
  'use strict';
  // This page owns the language toggle (see /js/auth.js).
  window.SR_LANG_TOGGLE_OWNED = true;
  const params = new URLSearchParams(location.search);
  const id = params.get('id') || '';
  const statusEl = document.getElementById('status');
  const detailEl = document.getElementById('detail');
  const stage = document.getElementById('stage');
  const viewNote = document.getElementById('viewNote');
  const langBtn = document.getElementById('langToggle');
  let design = null;
  let currentView = '2d';

  function fmtNum(n) {
    const s = typeof n === 'number' ? String(Math.round(n * 100) / 100) : String(n);
    return window.SR_LANG === 'bn' ? s.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]) : s;
  }

  function renderView() {
    if (!design) return;
    stage.className = 'stage';
    const svgUrl = design.preview_svg;
    if (currentView === 'png') {
      stage.innerHTML = '';
      const img = document.createElement('img');
      img.src = design.preview_png;
      img.alt = design.name_en + ' — original render';
      stage.appendChild(img);
      viewNote.textContent = window.SR_T('detail.png.note');
      return;
    }
    stage.innerHTML = '';
    const img = document.createElement('img');
    img.src = svgUrl;
    img.alt = design.name_en + ' — 2D geometry preview';
    stage.appendChild(img);
    if (currentView === '25d') {
      stage.classList.add('fake25d');
      viewNote.textContent = window.SR_T('detail.view25d.note');
    } else if (currentView === '3d') {
      stage.classList.add('fake3d');
      viewNote.textContent = window.SR_T('detail.view3d.note');
    } else {
      viewNote.textContent = window.SR_T('detail.view2d.note');
    }
  }

  function renderDetail() {
    document.title = `SR CNC EXPERT — ${window.SR_LANG === 'bn' ? design.name_bn : design.name_en}`;
    document.getElementById('dName').textContent = window.SR_LANG === 'bn' ? design.name_bn : design.name_en;
    document.getElementById('dCategory').textContent = window.SR_LANG === 'bn' ? design.category_bn : design.category_en;
    document.getElementById('dCat').textContent = window.SR_LANG === 'bn' ? design.category_bn : design.category_en;
    const b = design.bounds;
    document.getElementById('dBounds').textContent = `${fmtNum(b[2] - b[0])} × ${fmtNum(b[3] - b[1])} (${window.SR_T('units.unknown')})`;
    document.getElementById('dEntities').textContent = Object.entries(design.entity_counts)
      .map(([k, v]) => `${k}: ${fmtNum(v)}`).join(', ');
    document.getElementById('dPolys').textContent = fmtNum(design.polylines);
    document.getElementById('dClosed').textContent = fmtNum(design.closed_polylines);
    document.getElementById('dOpen').textContent = fmtNum(design.open_polylines);
    document.getElementById('dSource').textContent = design.source_file;
    document.getElementById('dHash').textContent = design.source_sha256 + '…';
    const base = `/api/designs/${encodeURIComponent(design.id)}/export`;
    document.getElementById('dlDxf').href = `${base}?format=dxf`;
    document.getElementById('dlSvg').href = `${base}?format=svg`;
    const stlBtn = document.getElementById('dlStl');
    const setStl = () => {
      const t = Math.min(100, Math.max(1, Number(document.getElementById('thickness').value) || 18));
      stlBtn.href = `${base}?format=stl&thickness=${t}`;
    };
    document.getElementById('thickness').addEventListener('input', setStl);
    setStl();
    renderView();
  }

  document.querySelectorAll('.view-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentView = btn.getAttribute('data-view');
      document.querySelectorAll('.view-tab').forEach((b) =>
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
      renderView();
    });
  });

  // Downloads are a signed-in feature (server returns 401 for guests).
  // Resolve the viewer once at load: a guest who clicks a download link
  // gets a login prompt here instead of a bare 401 / failed download.
  // (i18n.js is owned by the landing worker — no new keys added; the
  // prompt below is a short inline literal, same wording in both langs.)
  let loggedIn = false;
  (async () => {
    try {
      loggedIn = !!(window.SR_AUTH && (await window.SR_AUTH.me()));
    } catch (e) { loggedIn = false; }
  })();
  function showLoginPrompt() {
    dlMsg.innerHTML = '';
    const a = document.createElement('a');
    a.href = '/login.html';
    a.textContent = window.SR_T('auth.sign.in.link');
    dlMsg.appendChild(a);
    dlMsg.appendChild(document.createTextNode(
      window.SR_LANG === 'bn' ? ' — ডাউনলোড করতে সাইন ইন করুন।' : ' — sign in to download.',
    ));
    dlMsg.className = 'msg err';
  }

  // Offline rule (owner): downloads are blocked while offline, with a
  // Bengali message. Plain <a download> links would otherwise fail with
  // a bare browser error page.
  const dlMsg = document.getElementById('dlMsg');
  ['dlDxf', 'dlSvg', 'dlStl'].forEach((dlId) => {
    document.getElementById(dlId).addEventListener('click', (ev) => {
      if (navigator.onLine === false) {
        ev.preventDefault();
        dlMsg.textContent = window.SR_T('common.offline.download');
        dlMsg.className = 'msg err';
      } else if (!loggedIn) {
        ev.preventDefault();
        showLoginPrompt();
      } else {
        dlMsg.textContent = '';
        dlMsg.className = 'msg';
      }
    });
  });
  window.addEventListener('offline', () => {
    if (dlMsg) { dlMsg.textContent = window.SR_T('common.offline.download'); dlMsg.className = 'msg err'; }
  });
  window.addEventListener('online', () => {
    if (dlMsg) { dlMsg.textContent = ''; dlMsg.className = 'msg'; }
  });

  langBtn.addEventListener('click', () => {
    window.SR_SET_LANG(window.SR_LANG === 'bn' ? 'en' : 'bn');
    langBtn.textContent = window.SR_T('lang.toggle');
    if (design) renderDetail();
  });
  document.addEventListener('sr-lang-changed', () => { if (design) renderDetail(); });

  document.documentElement.lang = window.SR_LANG === 'bn' ? 'bn' : 'en';
  window.SR_SET_LANG(window.SR_LANG);
  langBtn.textContent = window.SR_T('lang.toggle');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  (async () => {
    if (!id) {
      statusEl.textContent = window.SR_T('detail.error');
      statusEl.className = 'error-box';
      return;
    }
    try {
      const res = await fetch(`/api/designs/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error('not found');
      design = await res.json();
      statusEl.hidden = true;
      detailEl.hidden = false;
      renderDetail();
    } catch (e) {
      statusEl.textContent = window.SR_T('detail.error');
      statusEl.className = 'error-box';
    }
  })();
})();
