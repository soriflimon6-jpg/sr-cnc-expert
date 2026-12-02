// SR CNC EXPERT — library page (Phase 4).
// Moved here from public/js/app.js when the grid left the home page:
// same behaviour — public library from /api/designs, cards, category chips,
// search (খাট -> 8), counts, BN/EN toggle, detail links to /design?id=.
// New: ?category=almari in the URL pre-selects that category.
(function () {
  'use strict';

  // This page owns the language toggle (see /js/auth.js).
  window.SR_LANG_TOGGLE_OWNED = true;
  let allDesigns = [];
  let categories = [];
  let activeCategory = '';

  const grid = document.getElementById('grid');
  const statusEl = document.getElementById('status');
  const countEl = document.getElementById('count');
  const chipsEl = document.getElementById('categories');
  const searchEl = document.getElementById('search');
  const langBtn = document.getElementById('langToggle');

  // ?category=almari pre-selects the category filter.
  try {
    const cat = new URLSearchParams(window.location.search).get('category') || '';
    if (/^[a-z_]+$/.test(cat)) activeCategory = cat;
  } catch (e) { /* no URL params — show all */ }

  function fmtNum(n) {
    // Round first: raw subtraction of two 2-decimal bounds can produce
    // float artefacts like 258.52999999999997 — never show those on cards.
    const s = typeof n === 'number' ? String(Math.round(n * 100) / 100) : String(n);
    return window.SR_LANG === 'bn' ? s.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]) : s;
  }

  function nameOf(d) {
    return window.SR_LANG === 'bn' ? d.name_bn : d.name_en;
  }

  function catName(c) {
    return window.SR_LANG === 'bn' ? c.category_bn : c.category_en;
  }

  function renderChips() {
    chipsEl.innerHTML = '';
    const mk = (value, label) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = label;
      b.setAttribute('aria-pressed', value === activeCategory ? 'true' : 'false');
      b.addEventListener('click', () => {
        activeCategory = value;
        renderChips();
        render();
      });
      return b;
    };
    chipsEl.appendChild(mk('', window.SR_T('home.all')));
    for (const c of categories) chipsEl.appendChild(mk(c.category, `${catName(c)} (${fmtNum(c.count)})`));
  }

  function render() {
    const q = (searchEl.value || '').trim().toLowerCase();
    const list = allDesigns.filter((d) => {
      if (activeCategory && d.category !== activeCategory) return false;
      if (!q) return true;
      return (d.name_bn + ' ' + d.name_en + ' ' + d.category_bn + ' ' + d.category_en).toLowerCase().includes(q);
    });
    grid.innerHTML = '';
    countEl.textContent = window.SR_T('home.count', { n: fmtNum(list.length) });
    if (!list.length) {
      statusEl.hidden = false;
      statusEl.textContent = window.SR_T('home.empty');
      statusEl.className = 'muted';
      return;
    }
    statusEl.hidden = true;
    for (const d of list) {
      const a = document.createElement('a');
      a.className = 'card';
      a.href = `/design?id=${encodeURIComponent(d.id)}`;
      const b = d.bounds;
      a.innerHTML =
        `<span class="thumb"><img loading="lazy" src="${d.preview_svg}" alt=""></span>` +
        `<span class="body"><h3></h3>` +
        `<span class="meta"></span>` +
        `<span class="row"><span class="badge">${window.SR_T('units.unknown')}</span></span></span>`;
      a.querySelector('h3').textContent = nameOf(d);
      a.querySelector('.meta').textContent =
        window.SR_T('card.bounds', { w: fmtNum(b[2] - b[0]), h: fmtNum(b[3] - b[1]) }) +
        ' • ' + window.SR_T('card.polylines', { n: fmtNum(d.entity_counts.POLYLINE || 0) });
      a.querySelector('.badge').textContent = window.SR_LANG === 'bn' ? d.category_bn : d.category_en;
      grid.appendChild(a);
    }
  }

  async function load() {
    statusEl.hidden = false;
    statusEl.textContent = window.SR_T('home.loading');
    statusEl.className = 'loading';
    try {
      const [dRes, cRes] = await Promise.all([fetch('/api/designs'), fetch('/api/categories')]);
      if (!dRes.ok || !cRes.ok) throw new Error('api error');
      const dJson = await dRes.json();
      const cJson = await cRes.json();
      allDesigns = dJson.designs || [];
      categories = cJson.categories || [];
      renderChips();
      render();
    } catch (e) {
      statusEl.textContent = window.SR_T('home.error');
      statusEl.className = 'error-box';
    }
  }

  langBtn.addEventListener('click', () => {
    // SR_SET_LANG dispatches 'sr-lang-changed', which re-renders below.
    window.SR_SET_LANG(window.SR_LANG === 'bn' ? 'en' : 'bn');
    langBtn.textContent = window.SR_T('lang.toggle');
  });
  searchEl.addEventListener('input', render);
  document.addEventListener('sr-lang-changed', () => { renderChips(); render(); });

  // Initial language + PWA registration.
  document.documentElement.lang = window.SR_LANG === 'bn' ? 'bn' : 'en';
  window.SR_SET_LANG(window.SR_LANG);
  langBtn.textContent = window.SR_T('lang.toggle');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* offline support is best-effort */ });
  }
  load();
})();
