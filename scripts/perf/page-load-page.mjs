// page-load.mts がページの中で動かす関数。scripts の tsconfig には DOM の型がないので JS で置く。

export function installLoadProbe() {
  const state = { lcp: 0, interactions: [] };
  window.__load = state;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) state.lcp = entry.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      state.interactions.push(entry.duration);
  }).observe({ type: "event", buffered: true, durationThreshold: 16 });
}

export function readLoadMetrics() {
  const state = window.__load;
  const resources = performance.getEntriesByType("resource");
  const js = resources.filter((r) => r.initiatorType === "script");
  const fcp =
    performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
  const kb = (list) =>
    Math.round(
      list.reduce((sum, r) => sum + (r.encodedBodySize || 0), 0) / 1024,
    );
  return {
    lcpMs: Math.round(state.lcp),
    fcpMs: Math.round(fcp),
    jsKb: kb(js),
    totalKb: kb(resources),
    scripts: js.length,
    firstClickMs: state.interactions.length
      ? Math.round(Math.max(...state.interactions))
      : null,
  };
}
