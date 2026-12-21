// 盤面の見えている範囲（上の帯や下の欄に隠れていない所）と、その中に入っているかの判定。
// 座標は盤面の左上を原点にした画面の px。

export type ScreenRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export type ScreenArea = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};
export type ScreenPoint = { x: number; y: number };

/** 盤面上の範囲を、カメラで画面の範囲へ直す。 */
export function worldRectToScreen(
  rect: ScreenRect,
  camera: { x: number; y: number; zoom: number },
): ScreenRect {
  return {
    x: rect.x * camera.zoom + camera.x,
    y: rect.y * camera.zoom + camera.y,
    width: rect.width * camera.zoom,
    height: rect.height * camera.zoom,
  };
}

/** rect が見えている範囲にすべて入っているか。端の 1px のずれは入っているとみなす。 */
export function rectWhollyVisible(rect: ScreenRect, area: ScreenArea): boolean {
  return (
    rect.x >= area.left - 1 &&
    rect.x + rect.width <= area.right + 1 &&
    rect.y >= area.top - 1 &&
    rect.y + rect.height <= area.bottom + 1
  );
}

/** 付箋が並んでいる範囲（盤面の座標）。付箋が無ければ null。高さは最小の枠で見積もる。 */
export function notesWorldBounds(
  notes: readonly { x: number; y: number }[],
  noteSize: { width: number; height: number },
): ScreenRect | null {
  if (notes.length === 0) return null;
  const left = Math.min(...notes.map((note) => note.x));
  const top = Math.min(...notes.map((note) => note.y));
  const right = Math.max(...notes.map((note) => note.x + noteSize.width));
  const bottom = Math.max(...notes.map((note) => note.y + noteSize.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}
