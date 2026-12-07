// スマホ縦の 3-3 で、手元のカードを指で動かして 2 軸マップへ置く（案 B）。
// 指の動きと盤面の影の位置の対応、下へはらう判定、象限の判定をここに置き、画面から切り離して確かめる。

export type ScreenRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type ScreenPoint = { x: number; y: number };

/** マップの点（左右＝実現のしやすさ、上下＝価値。どちらも 0〜100）。 */
export type MapPoint = { feasibility: number; value: number };

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/** マップの点が、画面上のどこに見えているか。マップ面の外の点は端に寄せる。 */
export function mapPointToScreen(
  point: MapPoint,
  plane: ScreenRect,
): ScreenPoint {
  const width = plane.right - plane.left;
  const height = plane.bottom - plane.top;
  return {
    x: plane.left + (clamp(point.feasibility, 0, 100) / 100) * width,
    y: plane.bottom - (clamp(point.value, 0, 100) / 100) * height,
  };
}

/**
 * 指を動かした分だけ、盤面の影を同じ向き・同じ距離だけ動かす。
 * 影はマップ面の中に留める。
 */
export function moveGhost(
  start: ScreenPoint,
  delta: { dx: number; dy: number },
  plane: ScreenRect,
): ScreenPoint {
  return {
    x: clamp(start.x + delta.dx, plane.left, plane.right),
    y: clamp(start.y + delta.dy, plane.top, plane.bottom),
  };
}

/** 影がマップのどの 4 分の 1 にあるか。境目は右・上に数える。 */
export function quadrantOf(
  point: ScreenPoint,
  plane: ScreenRect,
): "high-easy" | "high-hard" | "low-easy" | "low-hard" {
  const centerX = (plane.left + plane.right) / 2;
  const centerY = (plane.top + plane.bottom) / 2;
  const easy = point.x >= centerX;
  const high = point.y <= centerY;
  if (high) return easy ? "high-easy" : "high-hard";
  return easy ? "low-easy" : "low-hard";
}

export type PointerSample = { y: number; time: number };

// 下へはらったとみなす速さ（px/ms）と、最低限動かした距離（px）。
// ゆっくり下へ動かしたときは「価値を下げる」操作として扱い、置く。
export const FLICK_DOWN_MIN_SPEED = 0.8;
export const FLICK_DOWN_MIN_DISTANCE = 40;
const FLICK_WINDOW_MS = 120;

/**
 * 離す直前の動きが、下へ素早くはらう動きか。
 * samples は押してからの指の位置（古い順）。直近 120ms の平均の速さで見る。
 */
export function isFlickDown(
  samples: readonly PointerSample[],
  startY: number,
): boolean {
  const last = samples.at(-1);
  if (!last || last.y - startY < FLICK_DOWN_MIN_DISTANCE) return false;
  const from =
    samples.find((sample) => last.time - sample.time <= FLICK_WINDOW_MS) ??
    last;
  const elapsed = last.time - from.time;
  if (elapsed <= 0) return false;
  return (last.y - from.y) / elapsed >= FLICK_DOWN_MIN_SPEED;
}

/** 今のカードの次に見せるカード。最後の次は最初へ戻る。無ければ null。 */
export function nextCardId(
  ids: readonly string[],
  currentId: string | null,
): string | null {
  if (ids.length === 0) return null;
  const index = currentId === null ? -1 : ids.indexOf(currentId);
  return ids[(index + 1) % ids.length] ?? null;
}
