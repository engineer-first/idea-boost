// flow.mts がページの中で動かす関数。scripts の tsconfig には DOM の型がないので JS で置く。

// 開くページすべてに入れる観測。長いタスク・レイアウトのずれ・LCP・押した時刻を、
// 時計の時刻（ms）に直して Node 側へ送る。ページを読み直しても入れ直される。
export function installFlowProbe() {
  // ヘッドレスの Chromium には端末内の音声認識の受け口が無く、盤面を開くとタブが落ちる。
  // 計測では音声入力を使わないので、対応していないブラウザと同じ見え方にする。
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;

  const origin = performance.timeOrigin;
  const queue = [];
  const send = (entry) => {
    queue.push(entry);
    if (typeof window.__perfFlowSink !== "function") return;
    for (const item of queue.splice(0)) window.__perfFlowSink(item);
  };
  const describe = (node) => {
    if (!node) return "（消えた要素）";
    const element = node.nodeType === 1 ? node : node.parentElement;
    if (!element) return "（文字）";
    const label =
      element.getAttribute("data-testid") ??
      element.getAttribute("aria-label") ??
      element.getAttribute("role") ??
      String(element.className?.baseVal ?? element.className ?? "")
        .split(" ")
        .slice(0, 2)
        .join(".");
    return `${element.tagName.toLowerCase()}${label ? `[${label}]` : ""}`;
  };
  const rect = (r) => [
    Math.round(r.x),
    Math.round(r.y),
    Math.round(r.width),
    Math.round(r.height),
  ];
  const observe = (type, handle) => {
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) handle(entry);
      }).observe({ type, buffered: true });
    } catch {
      // 対応していない種類は数えない。
    }
  };
  observe("longtask", (entry) =>
    send({
      kind: "longtask",
      at: origin + entry.startTime,
      ms: Math.round(entry.duration),
    }),
  );
  observe("layout-shift", (entry) =>
    send({
      kind: "shift",
      at: origin + entry.startTime,
      value: entry.value,
      // 押した直後（500ms 以内）のずれは CLS に数えないが、見た目の飛びとしては拾う。
      afterInput: entry.hadRecentInput,
      sources: (entry.sources ?? []).slice(0, 4).map((source) => ({
        node: describe(source.node),
        from: rect(source.previousRect),
        to: rect(source.currentRect),
      })),
    }),
  );
  observe("largest-contentful-paint", (entry) =>
    send({
      kind: "lcp",
      at: origin + entry.startTime,
      ms: Math.round(entry.startTime),
      node: describe(entry.element),
    }),
  );
  observe("paint", (entry) => {
    if (entry.name === "first-contentful-paint")
      send({
        kind: "fcp",
        at: origin + entry.startTime,
        ms: Math.round(entry.startTime),
      });
  });
  observe("event", (entry) => {
    if (entry.duration >= 40 && entry.interactionId)
      send({
        kind: "interaction",
        at: origin + entry.startTime,
        ms: Math.round(entry.duration),
        name: entry.name,
      });
  });
  addEventListener(
    "pointerdown",
    () => send({ kind: "press", at: Date.now() }),
    true,
  );
}

// 録ったコマ（JPEG の base64）を粗い明るさの格子に直す。Node に画像を読む依存を足さないため、
// 空のページで <canvas> に描いて数える。返すのは 1 コマにつき cols × rows 個の 0〜255。
export async function decodeFrames({ frames, cols, rows }) {
  const canvas = new OffscreenCanvas(cols, rows);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const grids = [];
  for (const data of frames) {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: "image/jpeg" }),
    );
    context.drawImage(bitmap, 0, 0, cols, rows);
    bitmap.close();
    const pixels = context.getImageData(0, 0, cols, rows).data;
    const grid = new Array(cols * rows);
    for (let i = 0; i < grid.length; i++)
      grid[i] = Math.round(
        pixels[i * 4] * 0.299 +
          pixels[i * 4 + 1] * 0.587 +
          pixels[i * 4 + 2] * 0.114,
      );
    grids.push(grid);
  }
  return grids;
}
