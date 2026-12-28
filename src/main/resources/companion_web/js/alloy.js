// Alloys from whole ingots. Plain functions, so they can be tested without a page.

/** Whole ingots of each part that make exactly n and keep every share in range, or null. Uses no more than own, if given. */
function fit(parts, n, own) {
  const low = parts.map(p => Math.ceil(p.min * n - 1e-9)), high = parts.map((p, i) => Math.min(Math.floor(p.max * n + 1e-9), own ? own[i] : Infinity));
  let left = n - low.reduce((a, b) => a + b, 0);
  if (low.some((l, i) => l > high[i]) || left < 0 || high.reduce((a, b) => a + b, 0) < n) return null;
  // Put the rest where the range is widest, which is the base metal and usually the cheapest.
  const counts = [...low];
  for (const i of parts.map((_, i) => i).sort((a, b) => high[b] - low[b] - (high[a] - low[a]))) { const add = Math.min(left, high[i] - low[i]); counts[i] += add; left -= add; }
  return counts;
}

/** The mix for a total closest to the wish, from what you own if that is enough. Returns null if impossible. */
export function mix(parts, total, own) {
  for (let n = total; n <= total * 2 + 40; n++) {
    const counts = own && fit(parts, n, own) || fit(parts, n);
    if (counts) return counts;
  }
  return null;
}

/** The largest mix that what you own allows, or null. */
export function most(parts, own) {
  for (let n = own.reduce((a, b) => a + b, 0); n > 0; n--) { const counts = fit(parts, n, own); if (counts) return counts; }
  return null;
}
