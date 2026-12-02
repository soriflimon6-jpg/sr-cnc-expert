// SR CNC EXPERT — Phase 3 learning client helper.
// Tiny helper for the new-design form (a later phase wires it into that
// form): fetches the public learned ratios — per-design W:H ratios and
// per-category mean ratios — from GET /api/learn/ratios. No geometry is
// transferred. Results are cached in memory for the page lifetime.

'use strict';

var SR_LEARN = (function () {
  var cache = null;
  var inflight = null;

  function ratios() {
    if (cache) return Promise.resolve(cache);
    if (inflight) return inflight;
    inflight = fetch('/api/learn/ratios')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        cache = data;
        inflight = null;
        return data;
      })
      .catch(function (err) {
        inflight = null;
        throw err;
      });
    return inflight;
  }

  /** Mean W:H ratio for a category (e.g. 'khat'), or null when unknown. */
  function categoryRatio(data, category) {
    if (!data || !Array.isArray(data.categoryRatios)) return null;
    var row = data.categoryRatios.find(function (r) { return r.category === category; });
    return row ? row.ratio : null;
  }

  /** Per-design ratio record for a design id, or null when unknown. */
  function designRatio(data, designId) {
    if (!data || !Array.isArray(data.perDesign)) return null;
    return data.perDesign.find(function (r) { return r.designId === designId; }) || null;
  }

  return { ratios: ratios, categoryRatio: categoryRatio, designRatio: designRatio };
})();

window.SR_LEARN = SR_LEARN;
