// スマホ縦で 2 軸マップに寄っているとき、マップの外にある軸の名前は画面から外れる。
// 見えているマップ面の上下左右の端に軸の名前を置き、どこへ動かしても向きが分かるようにする（案 B）。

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

// 軸の名前と、見えている範囲の端の間（画面の px）。
const EDGE_LABEL_INSET = 8;

/**
 * 見えている範囲（area）とマップ面（plane）の重なりの、上下左右の端の真ん中を返す。
 * マップ面が全部見えている（軸もそのまま読める）か、まったく見えていないときは null。
 */
export function ideaMapEdgeLabelAnchors(
  plane: ScreenRect,
  area: ScreenArea,
): {
  top: ScreenPoint;
  bottom: ScreenPoint;
  left: ScreenPoint;
  right: ScreenPoint;
} | null {
  const left = Math.max(plane.x, area.left);
  const right = Math.min(plane.x + plane.width, area.right);
  const top = Math.max(plane.y, area.top);
  const bottom = Math.min(plane.y + plane.height, area.bottom);
  if (right <= left || bottom <= top) return null;
  const whollyVisible =
    plane.x >= area.left &&
    plane.x + plane.width <= area.right &&
    plane.y >= area.top &&
    plane.y + plane.height <= area.bottom;
  if (whollyVisible) return null;
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  return {
    top: { x: centerX, y: top + EDGE_LABEL_INSET },
    bottom: { x: centerX, y: bottom - EDGE_LABEL_INSET },
    left: { x: left + EDGE_LABEL_INSET, y: centerY },
    right: { x: right - EDGE_LABEL_INSET, y: centerY },
  };
}
