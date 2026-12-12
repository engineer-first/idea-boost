import {
  type BoardStroke,
  boardStrokeDrawnWidth,
} from "@/contracts/board-stroke";

type Point = { x: number; y: number };

export function distanceToSegment(
  point: Point,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t =
    length === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((point.x - ax) * dx + (point.y - ay) * dy) / length),
        );
  return Math.hypot(point.x - (ax + t * dx), point.y - (ay + t * dy));
}

type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

// 線の外接の四角（線の太さの半分を足す）。線は届いたら変わらないので、線ごとに 1 度だけ求める。
const boundsCache = new WeakMap<BoardStroke, Bounds>();
function strokeBounds(stroke: BoardStroke): Bounds {
  const cached = boundsCache.get(stroke);
  if (cached) return cached;
  const { points } = stroke;
  const half = boardStrokeDrawnWidth(stroke) / 2;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i + 1 < points.length; i += 2) {
    minX = Math.min(minX, points[i]);
    maxX = Math.max(maxX, points[i]);
    minY = Math.min(minY, points[i + 1]);
    maxY = Math.max(maxY, points[i + 1]);
  }
  const bounds = {
    minX: minX - half,
    minY: minY - half,
    maxX: maxX + half,
    maxY: maxY + half,
  };
  boundsCache.set(stroke, bounds);
  return bounds;
}

function cross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

// 2 つの区間の間のいちばん短い長さ。交わっていれば 0。図形の消しゴムの当たり（board-shape-geometry.ts）でも使う。
export function distanceBetweenSegments(
  a: Point,
  b: Point,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): number {
  const d1 = cross(a.x, a.y, b.x, b.y, cx, cy);
  const d2 = cross(a.x, a.y, b.x, b.y, dx, dy);
  const d3 = cross(cx, cy, dx, dy, a.x, a.y);
  const d4 = cross(cx, cy, dx, dy, b.x, b.y);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(
    distanceToSegment(a, cx, cy, dx, dy),
    distanceToSegment(b, cx, cy, dx, dy),
    distanceToSegment({ x: cx, y: cy }, a.x, a.y, b.x, b.y),
    distanceToSegment({ x: dx, y: dy }, a.x, a.y, b.x, b.y),
  );
}

// 消しゴムを前の位置 a から今の位置 b へ動かした区間に当たる線（描いた順）。
// 点で調べると速くなぞったときに間の線を取りこぼすので、区間と線の各区間の近さで見る。
// まず外接の四角で絞り、四角が区間から遠い線は点を調べない（線が数百本でもなぞりを重くしない）。
// tolerance は盤面の座標での当たりの幅で、線の太さの半分を足して判定する。
export function findStrokesAlongSegment(
  strokes: readonly BoardStroke[],
  a: Point,
  b: Point,
  tolerance: number,
): BoardStroke[] {
  const segMinX = Math.min(a.x, b.x) - tolerance;
  const segMaxX = Math.max(a.x, b.x) + tolerance;
  const segMinY = Math.min(a.y, b.y) - tolerance;
  const segMaxY = Math.max(a.y, b.y) + tolerance;
  const hits: BoardStroke[] = [];
  for (const stroke of strokes) {
    const bounds = strokeBounds(stroke);
    if (
      bounds.maxX < segMinX ||
      bounds.minX > segMaxX ||
      bounds.maxY < segMinY ||
      bounds.minY > segMaxY
    )
      continue;
    const reach = tolerance + boardStrokeDrawnWidth(stroke) / 2;
    const { points } = stroke;
    for (let i = 0; i + 3 < points.length; i += 2) {
      if (
        distanceBetweenSegments(
          a,
          b,
          points[i],
          points[i + 1],
          points[i + 2],
          points[i + 3],
        ) <= reach
      ) {
        hits.push(stroke);
        break;
      }
    }
  }
  return hits;
}

// 消しゴムが当たる線。重なっているときは上（後から描いた線）を優先する。
// tolerance は盤面の座標での当たりの幅で、線の太さの半分を足して判定する。
export function findStrokeAt(
  strokes: readonly BoardStroke[],
  point: Point,
  tolerance: number,
): BoardStroke | null {
  for (let s = strokes.length - 1; s >= 0; s--) {
    const stroke = strokes[s];
    const reach = tolerance + boardStrokeDrawnWidth(stroke) / 2;
    const { points } = stroke;
    for (let i = 0; i + 3 < points.length; i += 2) {
      if (
        distanceToSegment(
          point,
          points[i],
          points[i + 1],
          points[i + 2],
          points[i + 3],
        ) <= reach
      )
        return stroke;
    }
  }
  return null;
}

// 取り消すのは、自分が最後に描いてまだ板に残っている線。
export function findLatestStrokeBy(
  strokes: readonly BoardStroke[],
  userId: string,
): BoardStroke | null {
  for (let s = strokes.length - 1; s >= 0; s--)
    if (strokes[s].authorId === userId) return strokes[s];
  return null;
}
