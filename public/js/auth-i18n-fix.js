// SR CNC EXPERT — auth/i18n coexistence fix (Phase 4).
//
// Problem: public/js/auth.js was written for login.html (standalone) and its
// applyLang() rewrites EVERY [data-i18n] / [data-i18n-ph] element from the
// small auth-only STRINGS table, falling back to the raw key. On pages that
// also load public/js/i18n.js (home, library, design, upload, projects,
// new-design, admin) that clobbers the Phase 1 strings — e.g. the library
// h1 becomes the literal text "home.title".
//
// Fix: this file is loaded AFTER auth.js on those pages. Its
// DOMContentLoaded listener registers after auth.js's (registration order),
// so it runs after applyLang() and re-applies the full i18n.js strings
// (which also re-renders any dynamic content via 'sr-lang-changed').
// auth.js itself is NOT edited (owned by Phase 2).
document.addEventListener('DOMContentLoaded', function () {
  if (window.SR_SET_LANG) window.SR_SET_LANG(window.SR_LANG);
});
