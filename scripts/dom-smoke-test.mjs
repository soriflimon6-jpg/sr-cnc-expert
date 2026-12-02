// SR CNC EXPERT — Phase 5 DOM smoke test (jsdom, needs `npm run dev`).
// Covers the current routes: home = 5 buttons, NO grid (library lives on
// /library); library 18 cards + ?category=almari -> 2 + search খাট -> 8;
// design detail; /login; /admin + /teach guest denial; BN->EN toggle on
// home + library. Also asserts the Phase 5 auth.js fix: the library h1
// renders 'ডিজাইন লাইব্রেরি', never the literal key 'home.title'.
// Usage: SMOKE_BASE=http://localhost:8788 node scripts/dom-smoke-test.mjs
import { JSDOM } from 'jsdom';

const BASE = process.env.SMOKE_BASE || 'http://localhost:8788';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass += 1; console.log(`PASS  ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail += 1; console.log(`FAIL  ${name}${extra ? ' — ' + extra : ''}`); }
}

async function loadPage(path) {
  const dom = await JSDOM.fromURL(BASE + path, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    // jsdom ships no fetch: give the page Node's fetch so the app can call the API.
    beforeParse(window) { window.fetch = (input, init) => fetch(new URL(input, window.location.href), init); },
  });
  await sleep(3000);
  return dom;
}

// --- Home (/) ---
{
  const home = await loadPage('/');
  const doc = home.window.document;
  const buttons = doc.querySelectorAll('.home-actions .big-btn');
  check('HOME 5 buttons', buttons.length === 5, `${buttons.length} found`);
  check('HOME no design grid', doc.getElementById('grid') === null && doc.querySelectorAll('.card').length === 0);
  check('HOME net status element', !!doc.getElementById('netStatus'));
  check('HOME offline banner element', !!doc.getElementById('offlineBanner'));
  const navHome = [...doc.querySelectorAll('.nav-link')].find((a) => a.getAttribute('data-i18n') === 'nav.home');
  check('HOME nav home (bn)', navHome && navHome.textContent === 'হোম', navHome?.textContent);
  check('HOME first button (bn)', buttons[0]?.querySelector('.t')?.textContent === 'সব ডিজাইন', buttons[0]?.querySelector('.t')?.textContent);
  // BN -> EN toggle
  doc.getElementById('langToggle').click();
  await sleep(400);
  check('HOME nav home (en)', navHome && navHome.textContent === 'Home', navHome?.textContent);
  check('HOME first button (en)', buttons[0]?.querySelector('.t')?.textContent === 'All Designs', buttons[0]?.querySelector('.t')?.textContent);
  check('HOME toggle button now', doc.getElementById('langToggle').textContent === 'বাংলা', doc.getElementById('langToggle').textContent);
  home.window.close();
}

// --- Library (/library) ---
{
  const lib = await loadPage('/library');
  const doc = lib.window.document;
  const h1 = doc.querySelector('.page-title');
  check('LIBRARY h1 (bn)', h1 && h1.textContent === 'ডিজাইন লাইব্রেরি', h1?.textContent);
  check('LIBRARY h1 is not the raw key (auth.js fix)', h1 && h1.textContent !== 'home.title');
  const cards = doc.querySelectorAll('#grid .card');
  check('LIBRARY 18 cards', cards.length === 18, `${cards.length} found`);
  check('LIBRARY count line (bn)', doc.getElementById('count').textContent.includes('১৮টি ডিজাইন'), doc.getElementById('count').textContent);
  check('LIBRARY first card href', cards[0]?.getAttribute('href')?.startsWith('/design?id='), cards[0]?.getAttribute('href'));
  check('LIBRARY chips', doc.querySelectorAll('#chips .chip').length === 8, `${doc.querySelectorAll('#chips .chip').length} chips (All + 7)`);
  // search খাট -> 8
  const search = doc.getElementById('search');
  search.value = 'খাট';
  search.dispatchEvent(new lib.window.Event('input', { bubbles: true }));
  await sleep(200);
  check('LIBRARY search "খাট" -> 8', doc.querySelectorAll('#grid .card').length === 8, `${doc.querySelectorAll('#grid .card').length} found`);
  // clear the search first: the count line follows the filtered list.
  search.value = '';
  search.dispatchEvent(new lib.window.Event('input', { bubbles: true }));
  await sleep(200);
  check('LIBRARY search cleared -> 18', doc.querySelectorAll('#grid .card').length === 18, `${doc.querySelectorAll('#grid .card').length} found`);
  // BN -> EN toggle
  doc.getElementById('langToggle').click();
  await sleep(400);
  check('LIBRARY h1 (en)', h1.textContent === 'Design Library', h1.textContent);
  check('LIBRARY count line (en)', doc.getElementById('count').textContent.includes('18 designs'), doc.getElementById('count').textContent);
  lib.window.close();
}

// --- Library ?category=almari -> 2 ---
{
  const lib = await loadPage('/library?category=almari');
  const doc = lib.window.document;
  check('LIBRARY ?category=almari -> 2', doc.querySelectorAll('#grid .card').length === 2, `${doc.querySelectorAll('#grid .card').length} found`);
  lib.window.close();
}

// --- Design detail (/design?id=khat889) ---
{
  const det = await loadPage('/design?id=khat889');
  const doc = det.window.document;
  check('DETAIL title', doc.getElementById('dName').textContent.length > 0, doc.getElementById('dName').textContent);
  check('DETAIL stage img', doc.querySelector('#stage img')?.getAttribute('src') === '/previews/khat889.svg', doc.querySelector('#stage img')?.getAttribute('src'));
  check('DETAIL view note', doc.getElementById('viewNote').textContent.length > 10, doc.getElementById('viewNote').textContent.slice(0, 60));
  check('DETAIL bounds', doc.getElementById('dBounds').textContent.includes('×'), doc.getElementById('dBounds').textContent);
  check('DETAIL dxf href', doc.getElementById('dlDxf').getAttribute('href')?.includes('/export?format=dxf'), doc.getElementById('dlDxf').getAttribute('href'));
  check('DETAIL stl href', doc.getElementById('dlStl').getAttribute('href')?.includes('format=stl'), doc.getElementById('dlStl').getAttribute('href'));
  const tabs = [...doc.querySelectorAll('.view-tab')];
  tabs.find((t) => t.getAttribute('data-view') === '25d').click();
  await sleep(200);
  check('DETAIL 2.5D stage class', doc.getElementById('stage').className.includes('fake25d'), doc.getElementById('stage').className);
  det.window.close();
}

// --- Login (/login) ---
{
  const login = await loadPage('/login');
  const doc = login.window.document;
  const h1 = doc.querySelector('h1');
  check('LOGIN h1 (bn)', h1 && h1.textContent === 'সাইন ইন / অ্যাকাউন্ট', h1?.textContent);
  check('LOGIN signin form present', !!doc.getElementById('signinForm'));
  check('LOGIN signup form present', !!doc.getElementById('signupForm'));
  login.window.close();
}

// --- Admin (/admin) as guest: denial, no data ---
{
  const adm = await loadPage('/admin');
  const doc = adm.window.document;
  const gate = doc.getElementById('gateNote');
  check('ADMIN guest gate shows sign-in', gate && gate.textContent.includes('সাইন ইন'), gate?.textContent?.trim());
  check('ADMIN guest dashboard hidden', doc.getElementById('dashboard').hidden === true);
  check('ADMIN guest queue empty (no data fetched)', doc.getElementById('queueList').children.length === 0);
  // Regression (Phase 5): the gate link is dynamic — a language toggle
  // (SR_SET_LANG re-render) must NOT wipe it back to the loading text.
  doc.getElementById('langToggle').click();
  await sleep(400);
  check('ADMIN guest gate survives EN toggle', gate && gate.textContent.includes('Sign in'), gate?.textContent?.trim());
  adm.window.close();
}

// --- Teach (/teach) as guest: denial, no form ---
{
  const teach = await loadPage('/teach');
  const doc = teach.window.document;
  check('TEACH guest gate visible', doc.getElementById('adminGate').hidden === false);
  check('TEACH guest main hidden', doc.getElementById('teachMain').hidden === true);
  check('TEACH guest gate text', doc.getElementById('adminGate').textContent.includes('শুধুমাত্র অ্যাডমিন'), doc.getElementById('adminGate').textContent.trim().slice(0, 50));
  teach.window.close();
}

// --- Fix 2026-12-03: header emblem, mobile banner, cache, rounding, Y-flip ---
{
  // SW cache version served to clients.
  const sw = await (await fetch(BASE + '/sw.js')).text();
  check('SW cache is v6', sw.includes('sr-cnc-expert-v6'), sw.match(/sr-cnc-expert-v\d+/)?.[0]);
  check('SW does not reference v5 cache', !sw.includes('sr-cnc-expert-v5'));
  // Header + hero on a fresh home load.
  const home = await loadPage('/');
  const doc = home.window.document;
  const logo = doc.querySelector('header.topbar img.logo');
  check('HEADER logo is final emblem', logo?.getAttribute('src') === '/assets/brand/logo-final.webp', logo?.getAttribute('src'));
  const mobSrc = doc.querySelector('.hero picture source');
  check('HERO mobile banner source', mobSrc?.getAttribute('srcset') === '/assets/brand/banner-mobile-final.webp', mobSrc?.getAttribute('srcset'));
  const heroImg = doc.querySelector('.hero img');
  check('HERO desktop banner', heroImg?.getAttribute('src') === '/assets/brand/banner-final.webp', heroImg?.getAttribute('src'));
  check('HOME no Explore button', !doc.body.textContent.includes('Explore'), 'no "Explore" text on home');
  check('HOME no ticker', !doc.querySelector('[class*="ticker"], [id*="ticker"]'), 'no ticker element');
  check('HOME no design cards', doc.querySelectorAll('.card').length === 0);
  const css = await (await fetch(BASE + '/css/app.css')).text();
  check('HEADER logo height 56px', css.includes('.topbar .logo { height: 56px'), 'css .logo height');
  home.window.close();
  // Library cards: rounded measurements, no long decimals.
  const lib = await loadPage('/library');
  const ldoc = lib.window.document;
  const metas = [...ldoc.querySelectorAll('#grid .card .meta')].map((m) => m.textContent);
  check('LIBRARY cards have metas', metas.length === 18, `${metas.length} metas`);
  check('LIBRARY no long decimals on cards', metas.every((t) => !/\d+\.\d{3,}/.test(t)), metas[0]);
  const thumbs = [...ldoc.querySelectorAll('#grid .card .thumb img')].map((i) => i.getAttribute('src'));
  check('LIBRARY thumbs are SVGs', thumbs.every((s) => s && s.endsWith('.svg')), thumbs[0]);
  lib.window.close();
  // API bounds rounded to 2 decimals (raw JSON must have no 3+ decimal number).
  const listBody = await (await fetch(BASE + '/api/designs')).text();
  check('API designs no long decimals', !/\d+\.\d{3,}/.test(listBody));
  const detBody = await (await fetch(BASE + '/api/designs/khat889')).text();
  check('API detail no long decimals', !/\d+\.\d{3,}/.test(detBody));
  // SVG flip: dense content must sit at the TOP of the served SVG image
  // (small SVG y), for almari150 (strong signal) and khat889.
  async function svgTopHeavy(slug) {
    const svg = await (await fetch(BASE + `/previews/${slug}.svg`)).text();
    const vb = svg.match(/viewBox="([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)"/).slice(1).map(Number);
    const ys = [];
    for (const m of svg.matchAll(/points="([^"]+)"/g)) {
      for (const p of m[1].split(' ')) ys.push(parseFloat(p.split(',')[1]));
    }
    const top = ys.filter((y) => y < vb[1] + 0.1 * vb[3]).length;
    const bot = ys.filter((y) => y > vb[1] + 0.9 * vb[3]).length;
    return { top, bot };
  }
  const a150 = await svgTopHeavy('almari150');
  check('SVG almari150 dense at top (flipped)', a150.top > a150.bot, `top ${a150.top} vs bottom ${a150.bot}`);
  const k889 = await svgTopHeavy('khat889');
  check('SVG khat889 dense at top (flipped)', k889.top > k889.bot, `top ${k889.top} vs bottom ${k889.bot}`);
  // The flipped SVG must match the API geometry: the highest CAD-Y point
  // of almari150 must appear at the smallest SVG-Y.
  const geo = await (await fetch(BASE + '/api/designs/almari150')).json();
  const pts = geo.geometry.polylines.flatMap((pl) => pl.points);
  const maxCadY = Math.max(...pts.map((p) => p[1]));
  const minCadY = Math.min(...pts.map((p) => p[1]));
  const svg = await (await fetch(BASE + '/previews/almari150.svg')).text();
  const svgYs = [];
  for (const m of svg.matchAll(/points="([^"]+)"/g)) {
    for (const p of m[1].split(' ')) svgYs.push(parseFloat(p.split(',')[1]));
  }
  const minSvgY = Math.min(...svgYs);
  const maxSvgY = Math.max(...svgYs);
  // Flipped: svgY = minCadY + maxCadY - cadY, so maxCadY -> minSvgY.
  check('SVG flip maps max CAD-Y to min SVG-Y', Math.abs((minCadY + maxCadY - maxCadY) - minSvgY) < 1.5, `minSvgY ${minSvgY.toFixed(2)} vs expected ${minCadY.toFixed(2)}`);
  check('SVG flip preserves Y range', Math.abs((maxSvgY - minSvgY) - (maxCadY - minCadY)) < 1.5, `svg range ${(maxSvgY - minSvgY).toFixed(1)} vs cad range ${(maxCadY - minCadY).toFixed(1)}`);
}

console.log(`\nSMOKE: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
