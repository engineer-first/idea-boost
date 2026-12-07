import type { BoardStroke } from "@/contracts/board-stroke";

// 付箋より上に描く。囲む・つなぐ線が付箋に隠れないようにする（押す操作は下の付箋に通す）。
const STROKE_Z_INDEX = 2_147_483_000;

export type BoardStrokeLine = Pick<
  BoardStroke,
  "id" | "color" | "width" | "points"
>;

export function strokePath(points: readonly number[]): string {
  let path = `M${points[0]} ${points[1]}`;
  for (let i = 2; i + 1 < points.length; i += 2)
    path += `L${points[i]} ${points[i + 1]}`;
  return path;
}

// フリーボードのペンの線。盤面（ワールド座標）の層に置き、拡大縮小は盤面と一緒にかかる。
export function BoardStrokes({
  strokes,
}: {
  strokes: readonly BoardStrokeLine[];
}) {
  if (strokes.length === 0) return null;
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      width={1}
      height={1}
      style={{ zIndex: STROKE_Z_INDEX }}
    >
      {strokes.map((stroke) => (
        <path
          key={stroke.id}
          data-testid="board-stroke"
          d={strokePath(stroke.points)}
          fill="none"
          stroke={`var(--ib-color-pen-${stroke.color})`}
          strokeWidth={stroke.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
