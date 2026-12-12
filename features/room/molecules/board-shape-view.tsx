import { memo } from "react";
import {
  type BoardShapeUpdate,
  isBoxShape,
  isLineShape,
} from "@/contracts/board-shape";
import {
  arrowHeadPoints,
  BOARD_SHAPE_STROKE_WIDTH,
  BOARD_TEXT_LINE_HEIGHT,
  shapeBounds,
  textFontSize,
} from "../logic/board-shape-geometry";

// 塗りの濃さ。下の字や画面が透けて見え、線の色と同じ色みで面だと分かる薄さ。
const LIGHT_FILL_OPACITY = 0.16;
// 押せる幅（板の座標）。塗らない図形の縁・線を、細い線より広く押せるようにする。
const HIT_WIDTH = 14;
// 行の上端から字の並ぶ線までの長さ（字の大きさの倍）。
const TEXT_BASELINE = 1.02;

export type BoardShapeViewProps = {
  shape: BoardShapeUpdate;
  /** 押せるか（選択の道具の間だけ）。 */
  interactive: boolean;
  /** 動かしている途中のずれ（板の座標）。 */
  dx?: number;
  dy?: number;
};

/**
 * 1 つの図形・線・矢印・文字。板の物・置いている途中の物・動かしている途中の物を、同じ形・同じ見た目で描く。
 * data-shape-id は、消しゴムがその場で薄くする・選ぶ目印にする。
 */
export const BoardShapeView = memo(function BoardShapeView({
  shape,
  interactive,
  dx = 0,
  dy = 0,
}: BoardShapeViewProps) {
  const color = `var(--ib-color-pen-${shape.color})`;
  const stroke = {
    stroke: color,
    strokeWidth: BOARD_SHAPE_STROKE_WIDTH,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const hit = {
    fill: "none",
    stroke: "transparent",
    strokeWidth: HIT_WIDTH,
    // 指では細い線を押し当てにくいので、掴める幅を広げる。
    className: "pointer-coarse:[stroke-width:36px]",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    pointerEvents: interactive ? ("stroke" as const) : ("none" as const),
  };
  let body: React.ReactNode;
  if (isLineShape(shape)) {
    const head =
      shape.kind === "arrow"
        ? arrowHeadPoints(shape)
            .map((point) => `${point.x},${point.y}`)
            .join(" ")
        : null;
    body = (
      <>
        <line
          x1={shape.x1}
          y1={shape.y1}
          x2={shape.x2}
          y2={shape.y2}
          {...stroke}
          pointerEvents="none"
        />
        {head ? (
          <polyline
            points={head}
            fill="none"
            {...stroke}
            pointerEvents="none"
          />
        ) : null}
        <line
          x1={shape.x1}
          y1={shape.y1}
          x2={shape.x2}
          y2={shape.y2}
          {...hit}
        />
      </>
    );
  } else if (isBoxShape(shape)) {
    const filled = shape.fill === "light";
    const paint = {
      fill: filled ? color : "none",
      fillOpacity: filled ? LIGHT_FILL_OPACITY : undefined,
      ...stroke,
      // 塗った図形は中を押しても選べる。塗らない図形は縁だけ（中の付箋や下の物を押せる）。
      pointerEvents:
        interactive && filled ? ("visiblePainted" as const) : ("none" as const),
    };
    const { x, y, width, height } = shape;
    const outline = (props: Record<string, unknown>) =>
      shape.kind === "ellipse" ? (
        <ellipse
          cx={x + width / 2}
          cy={y + height / 2}
          rx={width / 2}
          ry={height / 2}
          {...props}
        />
      ) : shape.kind === "triangle" ? (
        <polygon
          points={`${x + width / 2},${y} ${x + width},${y + height} ${x},${y + height}`}
          {...props}
        />
      ) : (
        <rect x={x} y={y} width={width} height={height} rx={4} {...props} />
      );
    body = (
      <>
        {outline(paint)}
        {outline(hit)}
      </>
    );
  } else {
    const fontSize = textFontSize(shape.size);
    const bounds = shapeBounds(shape);
    const lines = shape.text.split("\n");
    body = (
      <>
        <text
          x={shape.x}
          y={shape.y}
          fill={color}
          fontSize={fontSize}
          fontWeight={400}
          xmlSpace="preserve"
          pointerEvents="none"
          style={{ whiteSpace: "pre" }}
        >
          {lines.map((line, index) => (
            <tspan
              // 行は並びが変わらず、同じ文の行が重なっても位置で区別できる。
              // biome-ignore lint/suspicious/noArrayIndexKey: 行の順そのものが行の名前。
              key={index}
              x={shape.x}
              y={
                shape.y +
                fontSize * (index * BOARD_TEXT_LINE_HEIGHT + TEXT_BASELINE)
              }
            >
              {line}
            </tspan>
          ))}
        </text>
        <rect
          x={bounds.x - 4}
          y={bounds.y - 4}
          width={bounds.width + 8}
          height={bounds.height + 8}
          fill="transparent"
          pointerEvents={interactive ? "all" : "none"}
        />
      </>
    );
  }
  return (
    <g
      data-shape-id={shape.id}
      data-shape-kind={shape.kind}
      data-board-shape=""
      opacity={shape.opacity / 100}
      transform={dx !== 0 || dy !== 0 ? `translate(${dx} ${dy})` : undefined}
      style={interactive ? { cursor: "move" } : undefined}
    >
      {body}
    </g>
  );
});
