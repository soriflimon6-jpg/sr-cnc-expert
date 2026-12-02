// SR CNC EXPERT — Phase 1 strings. Bengali first, English toggle.
// Every Phase 1 screen string lives here; no mixed-language random UI.
window.SR_I18N = {
  bn: {
    'nav.library': 'ডিজাইন লাইব্রেরি',
    'nav.about': 'সম্পর্কে',
    'nav.home': 'হোম',
    'lang.toggle': 'English',
    'hero.caption': 'AI-Powered Furniture Design & CNC Engineering — Founded by SR Limon Sharif',
    'home.title': 'ডিজাইন লাইব্রেরি',
    'home.sub': 'মালিকের আসল CNC ডিজাইন — আসল জ্যামিতি থেকে তৈরি প্রিভিউ ও ফাইল।',
    'home.search.ph': 'ডিজাইন খুঁজুন… (যেমন: খাট, আলমারি)',
    'home.all': 'সবগুলো',
    'home.count': '{n}টি ডিজাইন',
    'home.loading': 'ডিজাইন লোড হচ্ছে…',
    'home.empty': 'এই খোঁজে কোনো ডিজাইন পাওয়া যায়নি।',
    'home.error': 'লাইব্রেরি লোড করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।',
    'units.unknown': 'একক অজানা',
    'units.note': 'এই ডিজাইনের আসল ফাইলে মাপের একক লেখা নেই (unitless)। তাই মাপের সংখ্যা দেওয়া হলেও সেটি মিমি নাকি ইঞ্চি — তা নিশ্চিত নয়। মেশিনে চালানোর আগে মালিকের কাছে একক জেনে নিন।',
    'card.bounds': 'মাপ: {w} × {h}',
    'card.polylines': '{n}টি লাইন',
    'detail.back': '← লাইব্রেরিতে ফিরুন',
    'detail.view2d': '2D',
    'detail.view25d': '2.5D (ধারণা)',
    'detail.view3d': '3D (ধারণা)',
    'detail.view2d.note': 'আসল 2D জ্যামিতি — সংরক্ষিত DXF ডেটা থেকে আঁকা।',
    'detail.view25d.note': '2.5D ধারণা: একই 2D আউটলাইনে সোনালি ছায়া দিয়ে গভীরতার ধারণা দেওয়া হয়েছে। আসল খোদাইয়ের গভীরতা এতে মাপা হয়নি।',
    'detail.view3d.note': '3D ধারণা: 2D আউটলাইনকে উল্টিয়ে দেখানো হয়েছে — এটি আসল 3D মডেল নয়। আসল 3D ডেটা পেতে নিচের STL ডাউনলোড করুন (সেটিও 2D আউটলাইনের এক্সট্রুশন)।',
    'detail.png.note': 'মালিকের আসল রেন্ডার ছবি (রেফারেন্স হিসেবে)।',
    'detail.show.png': 'আসল রেন্ডার ছবি দেখুন',
    'detail.show.svg': 'জ্যামিতি প্রিভিউ দেখুন',
    'detail.info': 'ডিজাইনের তথ্য',
    'detail.category': 'ক্যাটাগরি',
    'detail.bounds': 'সীমানা (W × H)',
    'detail.entities': 'মূল ফাইলের এনটিটি',
    'detail.polylines': 'পলিলাইন',
    'detail.closed': 'বন্ধ কনট্যুর',
    'detail.open': 'খোলা লাইন',
    'detail.source': 'মূল ফাইল',
    'detail.hash': 'ফাইল হ্যাশ',
    'detail.export': 'CAD ফাইল ডাউনলোড',
    'detail.export.note': 'সব ফাইল সংরক্ষিত আসল জ্যামিতি থেকে তৈরি। STL হলো বন্ধ আউটলাইনের এক্সট্রুশন — খোদাই করা রিলিফ নয়।',
    'detail.thickness': 'STL পুরুত্ব (একক অজানা)',
    'detail.download.dxf': 'DXF ডাউনলোড',
    'detail.download.svg': 'SVG ডাউনলোড',
    'detail.download.stl': 'STL ডাউনলোড',
    'detail.error': 'ডিজাইনটি লোড করা যায়নি।',
    'detail.loading': 'ডিজাইন লোড হচ্ছে…',
    'about.title': 'SR CNC EXPERT সম্পর্কে',
    'about.body': 'SR CNC EXPERT — AI-Powered Furniture Design & CNC Engineering। প্রতিষ্ঠাতা: SR Limon Sharif। এই সংস্করণে (Phase 1) শুধুমাত্র পাবলিক ডিজাইন লাইব্রেরি ও আসল CAD এক্সপোর্ট আছে। লগইন, অ্যাডমিন প্যানেল, শেখার ব্যবস্থা, আপলোড ও অফলাইন নিয়ম পরের ধাপে আসবে।',
    'about.notyet': 'এখনো আসেনি: লগইন / অ্যাডমিন প্যানেল, ছবি থেকে ডিজাইন, শেখার ব্যবস্থা, আপলোড, ব্যাকআপ।',
    'footer.note': 'সব ডিজাইন মালিকের নিজস্ব। একক অজানা ফাইলের মাপ যাচাই না করে CNC মেশিনে চালাবেন না।',
    'footer.phase': 'Phase 1 — পাবলিক লাইব্রেরি',
    'pwa.offline': 'আপনি অফলাইনে আছেন — সংরক্ষিত পাতা দেখা যাবে, নতুন ডেটা লোড হবে না।',
  },
  en: {
    'nav.library': 'Design Library',
    'nav.about': 'About',
    'nav.home': 'Home',
    'lang.toggle': 'বাংলা',
    'hero.caption': 'AI-Powered Furniture Design & CNC Engineering — Founded by SR Limon Sharif',
    'home.title': 'Design Library',
    'home.sub': 'The owner’s real CNC designs — previews and files built from real geometry.',
    'home.search.ph': 'Search designs… (e.g. bed, almari)',
    'home.all': 'All',
    'home.count': '{n} designs',
    'home.loading': 'Loading designs…',
    'home.empty': 'No design matches this search.',
    'home.error': 'Could not load the library. Check your connection and try again.',
    'units.unknown': 'Units unknown',
    'units.note': 'The original file has no measurement unit written in it (unitless). Numbers are shown, but whether they are mm or inch is not confirmed. Ask the owner for the unit before running it on a machine.',
    'card.bounds': 'Size: {w} × {h}',
    'card.polylines': '{n} polylines',
    'detail.back': '← Back to library',
    'detail.view2d': '2D',
    'detail.view25d': '2.5D (illustrative)',
    'detail.view3d': '3D (illustrative)',
    'detail.view2d.note': 'Real 2D geometry — drawn from the stored DXF data.',
    'detail.view25d.note': '2.5D impression: the same 2D outline with gold shading to suggest depth. Real carving depth is not measured here.',
    'detail.view3d.note': '3D impression: the 2D outline tilted — not a real 3D model. For real 3D data, download the STL below (which is also an extrusion of the 2D outline).',
    'detail.png.note': 'The owner’s original render image (for reference).',
    'detail.show.png': 'Show original render image',
    'detail.show.svg': 'Show geometry preview',
    'detail.info': 'Design information',
    'detail.category': 'Category',
    'detail.bounds': 'Bounds (W × H)',
    'detail.entities': 'Source file entities',
    'detail.polylines': 'Polylines',
    'detail.closed': 'Closed contours',
    'detail.open': 'Open lines',
    'detail.source': 'Source file',
    'detail.hash': 'File hash',
    'detail.export': 'Download CAD files',
    'detail.export.note': 'Every file is generated from the stored real geometry. STL is an extrusion of the closed outlines — not a carved relief.',
    'detail.thickness': 'STL thickness (units unknown)',
    'detail.download.dxf': 'Download DXF',
    'detail.download.svg': 'Download SVG',
    'detail.download.stl': 'Download STL',
    'detail.error': 'Could not load this design.',
    'detail.loading': 'Loading design…',
    'about.title': 'About SR CNC EXPERT',
    'about.body': 'SR CNC EXPERT — AI-Powered Furniture Design & CNC Engineering. Founder: SR Limon Sharif. This version (Phase 1) contains only the public design library and real CAD export. Login, Admin panel, learning system, uploads and offline rules arrive in later phases.',
    'about.notyet': 'Not yet available: login / Admin panel, photo-to-design, learning system, uploads, backup.',
    'footer.note': 'All designs belong to the owner. Do not run a file on a CNC machine until its units are verified.',
    'footer.phase': 'Phase 1 — Public library',
    'pwa.offline': 'You are offline — saved pages will still open, new data will not load.',
  },
};

// Current language: 'bn' default (Bengali-first), stored in localStorage.
window.SR_LANG = localStorage.getItem('sr-cnc-lang') || 'bn';
if (!['bn', 'en'].includes(window.SR_LANG)) window.SR_LANG = 'bn';

window.SR_T = function (key, vars) {
  const table = window.SR_I18N[window.SR_LANG] || window.SR_I18N.bn;
  let s = table[key] ?? window.SR_I18N.bn[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
};

window.SR_SET_LANG = function (lang) {
  window.SR_LANG = ['bn', 'en'].includes(lang) ? lang : 'bn';
  localStorage.setItem('sr-cnc-lang', window.SR_LANG);
  document.documentElement.lang = window.SR_LANG === 'bn' ? 'bn' : 'en';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = window.SR_T(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    el.setAttribute('placeholder', window.SR_T(el.getAttribute('data-i18n-ph')));
  });
  document.dispatchEvent(new CustomEvent('sr-lang-changed', { detail: { lang: window.SR_LANG } }));
};
