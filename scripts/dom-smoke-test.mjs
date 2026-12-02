import { JSDOM } from 'jsdom';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// --- Library page ---
const home = await JSDOM.fromURL('http://localhost:8788/', {
  runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
  // jsdom ships no fetch: give the page Node's fetch so the app can call the API.
  beforeParse(window) { window.fetch = (input, init) => fetch(new URL(input, window.location.href), init); },
});
await sleep(2500);
const hdoc = home.window.document;
const cards = hdoc.querySelectorAll('#grid .card');
console.log('LIBRARY cards rendered:', cards.length, '(expect 18)');
console.log('LIBRARY h1 (bn):', hdoc.querySelector('.page-title').textContent);
console.log('LIBRARY count line (bn):', hdoc.querySelector('#count').textContent);
console.log('LIBRARY first card href:', cards[0]?.getAttribute('href'));
console.log('LIBRARY chips:', [...hdoc.querySelectorAll('#chips .chip')].map(c => c.textContent).join(' | '));
// toggle to English
hdoc.getElementById('langToggle').click();
await sleep(300);
console.log('LIBRARY h1 (en):', hdoc.querySelector('.page-title').textContent);
console.log('LIBRARY count line (en):', hdoc.querySelector('#count').textContent);
console.log('LIBRARY toggle button now:', hdoc.getElementById('langToggle').textContent);
// search filter
const search = hdoc.getElementById('search');
search.value = 'খাট';
search.dispatchEvent(new home.window.Event('input', { bubbles: true }));
await sleep(200);
console.log('LIBRARY search "খাট" cards:', hdoc.querySelectorAll('#grid .card').length, '(expect 8)');
home.window.close();

// --- Detail page ---
const det = await JSDOM.fromURL('http://localhost:8788/design?id=khat889', {
  runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
  beforeParse(window) { window.fetch = (input, init) => fetch(new URL(input, window.location.href), init); },
});
await sleep(2500);
const ddoc = det.window.document;
console.log('DETAIL title:', ddoc.getElementById('dName').textContent);
console.log('DETAIL stage img src:', ddoc.querySelector('#stage img')?.getAttribute('src'));
console.log('DETAIL view note:', ddoc.getElementById('viewNote').textContent.slice(0, 60));
console.log('DETAIL bounds:', ddoc.getElementById('dBounds').textContent);
console.log('DETAIL dxf href:', ddoc.getElementById('dlDxf').getAttribute('href'));
console.log('DETAIL stl href:', ddoc.getElementById('dlStl').getAttribute('href'));
// switch to 2.5D tab
const tabs = [...ddoc.querySelectorAll('.view-tab')];
tabs.find(t => t.getAttribute('data-view') === '25d').click();
await sleep(200);
console.log('DETAIL 2.5D stage class:', ddoc.getElementById('stage').className);
console.log('DETAIL 2.5D note starts:', ddoc.getElementById('viewNote').textContent.slice(0, 40));
det.window.close();
