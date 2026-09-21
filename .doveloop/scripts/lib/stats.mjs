// Nearest-rank statistics used by phase-2 baseline scripts.
export function nearestRank(sortedAsc, percentile) {
  if (sortedAsc.length === 0) return null;
  const rank = Math.ceil((percentile / 100) * sortedAsc.length);
  return sortedAsc[Math.min(Math.max(rank, 1), sortedAsc.length) - 1];
}

export function summarize(samples) {
  const valid = samples.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const sorted = [...valid].sort((a, b) => a - b);
  const round = (v) => (v === null ? null : Math.round(v * 10) / 10);
  return {
    count: sorted.length,
    min: round(sorted[0] ?? null),
    p50: round(nearestRank(sorted, 50)),
    p95: round(nearestRank(sorted, 95)),
    max: round(sorted[sorted.length - 1] ?? null),
  };
}

// Deterministic PRNG (mulberry32) so synthetic datasets are identical across runs.
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
