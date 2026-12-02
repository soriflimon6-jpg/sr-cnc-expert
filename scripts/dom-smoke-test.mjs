// SR CNC EXPERT — Phase 5 DOM smoke test (jsdom, needs `npm run dev`).
// Covers the current routes: home = 5 buttons, NO grid (library lives on
// /library); library 18 cards + ?category=almari -> 2 + search খাট -> 8;
// design detail; /login; /admin + /teach guest denial; BN->EN toggle on
// home + library. Also asserts the Phase 5 auth.js fix: the library h1
// renders 'ডিজাইন লাইব্রেরি', never the literal key 'home.title'.
// Usage: SMOKE_BASE=http://localhost:8788 node scripts/dom-smoke-test.mjs
import { JSDOM } from 'jsdom';
import { execSync } from 'node:child_process';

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

// --- Home (/) as guest: landing only, English default, gold title, no nav ---
{
  const home = await loadPage('/');
  const doc = home.window.document;
  // Fresh load (clean localStorage) renders ENGLISH.
  const signupBtn = [...doc.querySelectorAll('#guestLanding .landing-auth a')].find((a) => a.getAttribute('href')?.includes('tab=signup'));
  const signinBtn = [...doc.querySelectorAll('#guestLanding .landing-auth a')].find((a) => a.getAttribute('href')?.includes('tab=signin'));
  check('HOME guest signup button (en)', signupBtn?.textContent === 'Sign Up', signupBtn?.textContent);
  check('HOME guest signin button (en)', signinBtn?.textContent === 'Sign In', signinBtn?.textContent);
  check('HOME guest google button (en)', doc.getElementById('googleLoginBtn')?.textContent.includes('Continue with Google'), doc.getElementById('googleLoginBtn')?.textContent?.trim());
  // Google button with no credentials configured: clear message, no navigation.
  doc.getElementById('googleLoginBtn').click();
  await sleep(800);
  check('HOME google button shows not-set-up message', (doc.getElementById('googleLoginMsg')?.textContent || '').includes('সেটআপ করা হয়নি'), doc.getElementById('googleLoginMsg')?.textContent);
  const intro = doc.querySelector('.landing-intro')?.textContent || '';
  check('HOME guest intro EN first', intro.trim().startsWith('Real furniture designs'), intro.trim().slice(0, 40));
  check('HOME guest intro has BN second line', intro.includes('আসল ফার্নিচার ডিজাইন'), 'BN line present');
  check('HOME guest popular heading (en)', doc.querySelector('#guestLanding .section-title')?.textContent === 'Popular Designs', doc.querySelector('#guestLanding .section-title')?.textContent);
  check('HOME guest contact heading (en)', doc.querySelector('.contact-card h2')?.textContent === 'Contact Us', doc.querySelector('.contact-card h2')?.textContent);
  check('HOME guest landing visible', doc.getElementById('guestLanding').hidden === false);
  check('HOME guest dashboard hidden', doc.getElementById('signedInHome').hidden === true);
  check('HOME guest footer hidden', doc.getElementById('siteFooter').hidden === true);
  // No nav row before login: links + toggle hidden, no injected sign-in slot.
  check('HOME guest nav links hidden', [...doc.querySelectorAll('.topbar .nav-link')].every((a) => a.hidden === true), `${doc.querySelectorAll('.topbar .nav-link').length} nav links`);
  check('HOME guest lang toggle hidden', doc.getElementById('langToggle').hidden === true);
  check('HOME guest no auth slot', doc.getElementById('srAuthSlot') === null);
  check('HOME guest no admin link', doc.querySelector('.sr-admin-link') === null);
  check('HOME guest no teach link', doc.querySelector('.sr-teach-link') === null);
  // No clutter: no 5-button dashboard visible, no units notice, no long boxes.
  check('HOME guest no 5 buttons visible', doc.getElementById('signedInHome').hidden === true && doc.querySelectorAll('#signedInHome .big-btn').length === 5);
  check('HOME guest no units notice visible', doc.querySelector('#guestLanding .notice') === null);
  check('HOME guest no design grid', doc.getElementById('grid') === null && doc.querySelectorAll('.card').length === 0);
  check('HOME net status element', !!doc.getElementById('netStatus'));
  check('HOME offline banner element', !!doc.getElementById('offlineBanner'));
  // Popular designs: 6 cards, each linking to a design detail page.
  const popular = doc.querySelectorAll('.popular-card');
  check('HOME guest 6 popular cards', popular.length === 6, `${popular.length} found`);
  check('HOME guest popular links', [...popular].every((c) => c.getAttribute('href')?.startsWith('/design.html?id=')), popular[0]?.getAttribute('href'));
  check('HOME guest popular names (en)', popular[0]?.querySelector('.popular-name')?.textContent === 'Bed 889', popular[0]?.querySelector('.popular-name')?.textContent);
  // Hero title: gold Montserrat Bold, bigger than before (40px desktop).
  const title = doc.getElementById('homeTitle');
  const cs = home.window.getComputedStyle(title);
  check('HOME title font Montserrat', cs.fontFamily.includes('Montserrat'), cs.fontFamily);
  check('HOME title weight 700', String(cs.fontWeight) === '700', cs.fontWeight);
  check('HOME title size >=38px desktop', parseFloat(cs.fontSize) >= 38, cs.fontSize);
  // jsdom may not resolve var(--gold) in computed color; accept either the
  // resolved gold or the variable, and verify the variable's value in CSS.
  check('HOME title gold', cs.color === 'rgb(197, 161, 91)' || cs.color === 'var(--gold)', cs.color);
  // Bengali still reachable: SR_SET_LANG('bn') flips the landing strings.
  home.window.SR_SET_LANG('bn');
  await sleep(200);
  check('HOME landing flips to BN', signupBtn?.textContent === 'অ্যাকাউন্ট খুলুন', signupBtn?.textContent);
  check('HOME title flips to BN', home.window.document.title === 'SR CNC EXPERT — হোম', home.window.document.title);
  check('HOME landing popular flips to BN', doc.querySelector('#guestLanding .section-title')?.textContent === 'জনপ্রিয় ডিজাইন', doc.querySelector('#guestLanding .section-title')?.textContent);
  check('HOME landing popular names flip to BN', popular[0]?.querySelector('.popular-name')?.textContent === 'খাট ৮৮৯', popular[0]?.querySelector('.popular-name')?.textContent);
  home.window.SR_SET_LANG('en');
  await sleep(200);
  check('HOME title flips back to EN', home.window.document.title === 'SR CNC EXPERT — Home', home.window.document.title);
  home.window.close();
}

// --- Home (/) signed in: dashboard + nav appear ---
// Register-or-login (idempotent across re-runs: a re-run finds the user
// already registered and logs in instead of failing on a duplicate).
async function registerOrLogin(body) {
  let r = await fetch(BASE + '/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((x) => x.json());
  if (!r.token) {
    r = await fetch(BASE + '/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: body.email || body.username, password: body.password }),
    }).then((x) => x.json());
  }
  if (!r.token) {
    // Login can be 429 right after verify-phase5.sh's login-burst check
    // burned the 15-minute failure budget — register a fresh throwaway
    // user instead of failing the whole run on sequencing.
    const stamp = Date.now().toString(36);
    r = await fetch(BASE + '/api/auth/register', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, username: `${body.username}-${stamp}`, email: `smoke-${stamp}@example.com` }),
    }).then((x) => x.json());
  }
  return r.token;
}
async function loadAuthedHome(token) {
  const dom = await JSDOM.fromURL(BASE + '/', {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(window) {
      window.fetch = (input, init) => fetch(new URL(input, window.location.href), init);
      window.localStorage.setItem('sr-cnc-token', token);
    },
  });
  await sleep(3000);
  return dom;
}
async function loadAuthedPage(path, token) {
  const dom = await JSDOM.fromURL(BASE + path, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(window) {
      window.fetch = (input, init) => fetch(new URL(input, window.location.href), init);
      window.localStorage.setItem('sr-cnc-token', token);
    },
  });
  await sleep(3000);
  return dom;
}
{
  const token = await registerOrLogin({ displayName: 'Smoke User', username: 'smokeuser1', password: 'SmokePass123', email: 'smokeuser1@example.com' });
  check('SMOKE user registered/logged in', typeof token === 'string' && token.length > 10);
  const dom = await loadAuthedHome(token);
  const doc = dom.window.document;
  check('HOME signed-in dashboard visible', doc.getElementById('signedInHome').hidden === false);
  check('HOME signed-in landing hidden', doc.getElementById('guestLanding').hidden === true);
  check('HOME signed-in footer visible', doc.getElementById('siteFooter').hidden === false);
  const buttons = doc.querySelectorAll('.home-actions .big-btn');
  check('HOME signed-in 5 buttons', buttons.length === 5, `${buttons.length} found`);
  check('HOME signed-in first button (en)', buttons[0]?.querySelector('.t')?.textContent === 'All Designs', buttons[0]?.querySelector('.t')?.textContent);
  check('HOME signed-in nav links visible', [...doc.querySelectorAll('.topbar .nav-link')].every((a) => a.hidden === false), `${doc.querySelectorAll('.topbar .nav-link').length} nav links`);
  check('HOME signed-in lang toggle visible', doc.getElementById('langToggle').hidden === false);
  check('HOME signed-in auth slot shows user', doc.getElementById('srAuthSlot')?.textContent.includes('Smoke User'), doc.getElementById('srAuthSlot')?.textContent);
  check('HOME non-admin has NO admin link', doc.querySelector('.sr-admin-link') === null);
  check('HOME non-admin has NO teach link', doc.querySelector('.sr-teach-link') === null);
  // The 5 home buttons must not all point at the same place: All Designs
  // goes to /library, Categories to /library#categories (the chips row).
  const hrefs = [...buttons].map((b) => b.getAttribute('href'));
  check('HOME 5 buttons not all same href', new Set(hrefs).size > 1, hrefs.join(', '));
  check('HOME categories button -> /library#categories', hrefs[2] === '/library#categories', hrefs[2]);
  // EN -> BN toggle (the real button, now visible after login). After the
  // switch to Bengali the button reads 'English' (tap to go back).
  doc.getElementById('langToggle').click();
  await sleep(400);
  check('HOME toggle flips dashboard to BN', buttons[0]?.querySelector('.t')?.textContent === 'সব ডিজাইন', buttons[0]?.querySelector('.t')?.textContent);
  check('HOME toggle button now', doc.getElementById('langToggle').textContent === 'English', doc.getElementById('langToggle').textContent);
  dom.window.close();
}

// --- Home (/) signed in as ADMIN: Admin entrance link appears ---
// The Admin allowlist is the owner's identity, which other local runs
// may already own with an unknown password — so seed a dedicated Admin
// + session directly in LOCAL D1 (same precedent as verify-phase5.sh's
// direct INSERT for its passwordless user) and load the home with that
// session token. Only on localhost; otherwise SKIP, never FAIL.
{
  let adminToken = null;
  const host = new URL(BASE).hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    try {
      execSync(
        `npx wrangler d1 execute sr-cnc-expert --local --command="INSERT INTO users (id, email, username, display_name, phone, password_hash, is_admin) VALUES ('smoke-admin-1', 'smoke-admin@example.com', 'smokeadmin1', 'Smoke Admin', NULL, NULL, 1) ON CONFLICT(id) DO NOTHING; INSERT INTO sessions (id, user_id, device_label) VALUES ('smoke-admin-session-token', 'smoke-admin-1', 'smoke test') ON CONFLICT(id) DO NOTHING;"`,
        { stdio: 'pipe' },
      );
      adminToken = 'smoke-admin-session-token';
    } catch (e) { /* fall through to SKIP */ }
  }
  if (!adminToken) {
    console.log('SKIP  HOME admin entrance link (no local D1 seed available)');
  } else {
    const dom = await loadAuthedHome(adminToken);
    const doc = dom.window.document;
    check('HOME admin badge shown', doc.getElementById('srAuthSlot')?.textContent.includes('👑 Admin'), doc.getElementById('srAuthSlot')?.textContent);
    const adminLink = doc.querySelector('.sr-admin-link');
    check('HOME admin entrance link present', !!adminLink);
    check('HOME admin entrance link href', adminLink?.getAttribute('href') === '/admin.html', adminLink?.getAttribute('href'));
    check('HOME admin entrance link text (en)', adminLink?.textContent.includes('Admin'), adminLink?.textContent);
    const teachLink = doc.querySelector('.sr-teach-link');
    check('HOME admin teach link present', !!teachLink);
    check('HOME admin teach link href', teachLink?.getAttribute('href') === '/teach.html', teachLink?.getAttribute('href'));
    check('HOME admin teach link text (en)', teachLink?.textContent.includes('Teach'), teachLink?.textContent);
    dom.window.close();
  }
}

// --- Library (/library) ---
{
  const lib = await loadPage('/library');
  const doc = lib.window.document;
  const h1 = doc.querySelector('.page-title');
  check('LIBRARY h1 (en, default)', h1 && h1.textContent === 'Design Library', h1?.textContent);
  check('LIBRARY h1 is not the raw key (auth.js fix)', h1 && h1.textContent !== 'home.title');
  const cards = doc.querySelectorAll('#grid .card');
  check('LIBRARY 18 cards', cards.length === 18, `${cards.length} found`);
  check('LIBRARY count line (en)', doc.getElementById('count').textContent.includes('18 designs'), doc.getElementById('count').textContent);
  check('LIBRARY first card href', cards[0]?.getAttribute('href')?.startsWith('/design?id='), cards[0]?.getAttribute('href'));
  check('LIBRARY chips', doc.querySelectorAll('#categories .chip').length === 8, `${doc.querySelectorAll('#categories .chip').length} chips (All + 7)`);
  check('LIBRARY title (en, default)', lib.window.document.title === 'SR CNC EXPERT — Design Library', lib.window.document.title);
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
  // EN -> BN toggle
  doc.getElementById('langToggle').click();
  await sleep(400);
  check('LIBRARY h1 (bn)', h1.textContent === 'ডিজাইন লাইব্রেরি', h1.textContent);
  check('LIBRARY title (bn)', lib.window.document.title === 'SR CNC EXPERT — ডিজাইন লাইব্রেরি', lib.window.document.title);
  check('LIBRARY count line (bn)', doc.getElementById('count').textContent.includes('১৮টি ডিজাইন'), doc.getElementById('count').textContent);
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
  check('LOGIN h1 (en, default)', h1 && h1.textContent === 'Sign In / Account', h1?.textContent);
  check('LOGIN signin form present', !!doc.getElementById('signinForm'));
  check('LOGIN signup form present', !!doc.getElementById('signupForm'));
  check('LOGIN google button present', !!doc.getElementById('googleLoginBtn'));
  check('LOGIN google button (en)', doc.getElementById('googleLoginBtn')?.textContent.includes('Continue with Google'), doc.getElementById('googleLoginBtn')?.textContent?.trim());
  // Back-link text must match its destination (home, not the library).
  const backLink = doc.querySelector('.back-link');
  check('LOGIN back-link href is home', backLink?.getAttribute('href') === '/', backLink?.getAttribute('href'));
  check('LOGIN back-link text says home', (backLink?.textContent || '').toLowerCase().includes('home'), backLink?.textContent);
  check('LOGIN title (en, default)', login.window.document.title === 'SR CNC EXPERT — Sign In', login.window.document.title);
  login.window.close();
}

// --- Login ?tab=signup preselects the signup tab ---
{
  const login = await loadPage('/login?tab=signup');
  const doc = login.window.document;
  check('LOGIN ?tab=signup shows signup', login.window.document.getElementById('signupForm').hidden === false);
  check('LOGIN ?tab=signup hides signin', login.window.document.getElementById('signinForm').hidden === true);
  login.window.close();
}

// --- Admin (/admin) as guest: denial, no data ---
{
  const adm = await loadPage('/admin');
  const doc = adm.window.document;
  const gate = doc.getElementById('gateNote');
  check('ADMIN guest gate shows sign-in (en)', gate && gate.textContent.includes('Sign in'), gate?.textContent?.trim());
  check('ADMIN guest dashboard hidden', doc.getElementById('dashboard').hidden === true);
  check('ADMIN guest queue empty (no data fetched)', doc.getElementById('queueList').children.length === 0);
  // Regression (Phase 5): the gate link is dynamic — a language toggle
  // (SR_SET_LANG re-render) must NOT wipe it back to the loading text.
  doc.getElementById('langToggle').click();
  await sleep(400);
  check('ADMIN guest gate survives BN toggle', gate && gate.textContent.includes('সাইন ইন'), gate?.textContent?.trim());
  adm.window.close();
}

// --- Teach (/teach) as guest: denial, no form ---
{
  const teach = await loadPage('/teach');
  const doc = teach.window.document;
  check('TEACH guest gate visible', doc.getElementById('adminGate').hidden === false);
  check('TEACH guest main hidden', doc.getElementById('teachMain').hidden === true);
  check('TEACH guest gate text (en)', doc.getElementById('adminGate').textContent.includes('Only the Admin'), doc.getElementById('adminGate').textContent.trim().slice(0, 50));
  teach.window.close();
}

// --- Fix 2026-12-03: header emblem, mobile banner, cache, rounding, Y-flip ---
{
  // SW cache version served to clients.
  const sw = await (await fetch(BASE + '/sw.js')).text();
  check('SW cache is v9', sw.includes('sr-cnc-expert-v9'), sw.match(/sr-cnc-expert-v\d+/)?.[0]);
  check('SW does not reference v8 cache', !sw.includes('sr-cnc-expert-v8'));
  // Header + hero on a fresh home load.
  const home = await loadPage('/');
  const doc = home.window.document;
  const logo = doc.querySelector('header.topbar img.logo');
  check('HEADER logo is final emblem', logo?.getAttribute('src') === '/assets/brand/logo-final.webp', logo?.getAttribute('src'));
  // The owner's original banner is used on all screens, fully visible —
  // no recomposed mobile banner source any more (bc8cf15).
  check('HERO has no mobile banner source', doc.querySelector('.hero picture source') === null);
  const heroImg = doc.querySelector('.hero img');
  check('HERO desktop banner', heroImg?.getAttribute('src') === '/assets/brand/banner-final.webp', heroImg?.getAttribute('src'));
  check('HOME no Explore button', !doc.body.textContent.includes('Explore'), 'no "Explore" text on home');
  check('HOME no ticker', !doc.querySelector('[class*="ticker"], [id*="ticker"]'), 'no ticker element');
  check('HOME no design cards', doc.querySelectorAll('.card').length === 0);
  const css = await (await fetch(BASE + '/css/app.css')).text();
  check('HEADER logo height 56px', css.includes('.topbar .logo { height: 56px'), 'css .logo height');
  // Home title (2026-12-03 refinement): gold Montserrat Bold, 40px
  // desktop / 30px mobile — verified at the CSS-rule level (jsdom does
  // not evaluate media queries, so the mobile size is checked here).
  check('CSS --gold is #C5A15B', css.includes('--gold: #C5A15B'));
  check('CSS home-title Montserrat Bold 40px gold', /\.home-title\s*\{[^}]*font-family:\s*'Montserrat'[^}]*font-weight:\s*700[^}]*font-size:\s*40px[^}]*color:\s*var\(--gold\)/.test(css), '.home-title rule');
  check('CSS home-title 30px mobile', /@media \(max-width: 640px\)\s*\{\s*\.home-title\s*\{\s*font-size:\s*30px/.test(css), 'mobile media query');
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

// --- Final polish (2026-12-03): parity fixes from audit worker P ---
{
  // Viewport meta on every page.
  const pages = ['/', '/library.html', '/design.html', '/login.html', '/admin.html', '/teach.html', '/upload.html', '/projects.html', '/new-design.html'];
  for (const p of pages) {
    const html = await (await fetch(BASE + p)).text();
    check(`VIEWPORT meta on ${p}`, html.includes('name="viewport" content="width=device-width, initial-scale=1"'));
  }
  const css = await (await fetch(BASE + '/css/app.css')).text();
  const teachHtml = await (await fetch(BASE + '/teach.html')).text();
  // Tap targets: min-height 44px (or vertical padding >= 12px) in CSS text.
  function ruleFor(src, selector) {
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = src.match(new RegExp(esc + '\\s*\\{[^}]*\\}'));
    return m ? m[0] : '';
  }
  function hasTapTarget(src, selector) {
    const rule = ruleFor(src, selector);
    if (/min-height:\s*44px/.test(rule)) return true;
    const pad = rule.match(/padding:\s*(\d+)px/);
    return !!pad && Number(pad[1]) >= 12;
  }
  for (const sel of ['.lang-toggle', '.nav-link', '.chip', '.view-tab', '.btn.small']) {
    check(`CSS tap target ${sel} >=44px`, hasTapTarget(css, sel), ruleFor(css, sel).replace(/\s+/g, ' ').slice(0, 120));
  }
  check('CSS tap target .btn-secondary >=44px (teach)', hasTapTarget(teachHtml, '.btn-secondary'));
  // No element matching those selectors is display:none below 640px
  // (only .brand-sub may hide there). Brace-scan each max-width:640px block.
  function mediaBlocks(src, query) {
    const blocks = [];
    let idx = src.indexOf(query);
    while (idx !== -1) {
      const open = src.indexOf('{', idx);
      let depth = 0; let i = open;
      for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}') { depth--; if (depth === 0) break; } }
      blocks.push(src.slice(open + 1, i));
      idx = src.indexOf(query, i);
    }
    return blocks;
  }
  const smallBlocks = mediaBlocks(css, '@media (max-width: 640px)');
  const smallCss = smallBlocks.map((b) => b.replace(/\.brand-sub\s*\{\s*display:\s*none;\s*\}/, '')).join('\n');
  check('CSS no display:none below 640px except .brand-sub', !/display:\s*none/.test(smallCss), smallCss.replace(/\s+/g, ' ').slice(0, 160));
  // .kv dd hash-overflow guard; headings >= 24px.
  check('CSS .kv dd overflow-wrap', /\.kv dd\s*\{[^}]*overflow-wrap:\s*anywhere/.test(css) || /\.kv dd\s*\{[^}]*word-break:/.test(css));
  const h2Size = (sel) => { const m = ruleFor(css, sel).match(/font-size:\s*(\d+)px/); return m ? Number(m[1]) : 0; };
  check('CSS .panel h2 >=24px', h2Size('.panel h2') >= 24, `${h2Size('.panel h2')}px`);
  check('CSS .form-panel h2 >=24px', h2Size('.form-panel h2') >= 24, `${h2Size('.form-panel h2')}px`);
  // No width-gating in client JS (responsive CSS only).
  const jsFiles = ['i18n.js', 'auth.js', 'home.js', 'library.js', 'design.js', 'admin.js', 'teach.js', 'upload.js', 'projects.js', 'new-design.js', 'learn.js'];
  for (const f of jsFiles) {
    const src = await (await fetch(BASE + '/js/' + f)).text();
    check(`JS no width-gating in ${f}`, !/innerWidth|matchMedia/.test(src));
  }
  // Form fields must be 16px (no iOS zoom-on-focus).
  check('CSS input/select.field font-size 16px', /input\.field,\s*select\.field\s*\{[^}]*font-size:\s*16px/.test(css));
  check('CSS textarea.field font-size 16px', /textarea\.field\s*\{[^}]*font-size:\s*16px/.test(css));
}

// --- New design result links to its detail page ---
{
  const token = await registerOrLogin({ displayName: 'Smoke User', username: 'smokeuser1', password: 'SmokePass123', email: 'smokeuser1@example.com' });
  check('NEWDESIGN user signed in', typeof token === 'string' && token.length > 10);
  const dom = await loadAuthedPage('/new-design.html', token);
  const doc = dom.window.document;
  check('NEWDESIGN forms visible when signed in', doc.getElementById('forms').hidden === false);
  doc.getElementById('mWidth').value = '1800';
  doc.getElementById('mHeight').value = '2000';
  doc.getElementById('measureForm').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(3000);
  const link = doc.querySelector('#resultList a[href^="/design.html?id="]');
  check('NEWDESIGN result links to /design.html?id=', !!link, link?.getAttribute('href'));
  const projLink = doc.querySelector('#resultList a[href="/projects.html"]');
  check('NEWDESIGN result links to Projects', !!projLink);
  dom.window.close();
}

console.log(`\nSMOKE: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
