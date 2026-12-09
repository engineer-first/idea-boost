import {
  type BoardStroke,
  boardStrokeDrawnWidth,
} from "@/contracts/board-stroke";

type Point = { x: number; y: number };

function distanceToSegment(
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
