// フェーズの変わり目の動き（PhaseTransitionStage）の間は、本物の盤面を縮めて横に動かしている。
// 盤面の外にある HUD と比べる計測（全体表示の余白など）は、動き終えたときの箱で行う。
// 動きは拡大と平行移動だけで、動き終えると盤面は舞台の箱にぴったり戻るので、
// 動いている層の今の箱から逆算できる。
export function getSettledRect(element: Element): DOMRect {
  const rect = element.getBoundingClientRect();
  const layer = element.closest<HTMLElement>(
    '[data-phase-transition-layer="active"]',
  );
  const stage = layer?.closest<HTMLElement>(
    '[data-phase-transition-stage="active"]',
  );
  if (!layer || !stage || layer.offsetWidth <= 0) return rect;
  const now = layer.getBoundingClientRect();
  const scale = now.width / layer.offsetWidth;
  if (!(scale > 0)) return rect;
  const home = stage.getBoundingClientRect();
  return DOMRect.fromRect({
    x: home.x + (rect.x - now.x) / scale,
    y: home.y + (rect.y - now.y) / scale,
    width: rect.width / scale,
    height: rect.height / scale,
  });
}
