import {
  type BoardStroke,
  boardStrokeDrawnWidth,
} from "@/contracts/board-stroke";
import { strokePath } from "../logic/stroke-path";

// 付箋より上に描く。囲む・つなぐ線が付箋に隠れないようにする（押す操作は下の付箋に通す）。
const STROKE_Z_INDEX = 2_147_483_000;
// 蛍光ペンの濃さ。付箋の字やふきだしの上に引いても、下の字が読める。
const HIGHLIGHTER_OPACITY = 0.4;

export type BoardStrokeLine = Pick<
  BoardStroke,
  "id" | "kind" | "color" | "width" | "points"
>;

// 1 本の線。板の線・描いている途中の線・送って届く前の線を、同じ形・同じ見た目で描く。
// 板の線には strokeId を付け、消しゴムがその場で薄くする・隠す目印にする。
export function BoardStrokePath({
  stroke,
  testId,
  strokeId,
}: {
  stroke: Omit<BoardStrokeLine, "id">;
  testId?: string;
  strokeId?: string;
}) {
  const highlighter = stroke.kind === "highlighter";
  return (
    <path
      data-testid={testId}
      data-stroke-id={strokeId}
      data-stroke-kind={stroke.kind}
      d={strokePath(stroke.points)}
      fill="none"
      stroke={`var(--ib-color-pen-${stroke.color})`}
      strokeOpacity={highlighter ? HIGHLIGHTER_OPACITY : undefined}
      strokeWidth={boardStrokeDrawnWidth(stroke)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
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
        <BoardStrokePath
          key={stroke.id}
          stroke={stroke}
          testId="board-stroke"
          strokeId={stroke.id}
        />
      ))}
    </svg>
  );
}
