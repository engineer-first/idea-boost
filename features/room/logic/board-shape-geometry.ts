// フリーボードの図形・線・矢印・文字の形の計算。描く・選ぶ・動かす・大きさを変える・消しゴムの当たりを、
// 板の座標（ワールド座標）で同じ形から求める。
import {
  BOARD_SHAPE_MAX_SIZE,
  BOARD_TEXT_FONT_SIZE,
  type BoardBoxShapeKind,
  type BoardShape,
  type BoardShapeUpdate,
  type BoardTextSize,
  isBoxShape,
  isLineShape,
} from "@/contracts/board-shape";
import { distanceBetweenSegments } from "./board-strokes";

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };

/** 図形・線の線の太さ（板の座標）。太さは選ばせない。 */
export const BOARD_SHAPE_STROKE_WIDTH = 3;
/** 文字の行の高さ（字の大きさの倍）。 */
export const BOARD_TEXT_LINE_HEIGHT = 1.3;
/** 押しただけで置く図形の大きさ（板の座標）。 */
export const DEFAULT_BOX_SIZE: Record<
  BoardBoxShapeKind,
  { width: number; height: number }
> = {
  rect: { width: 160, height: 100 },
  ellipse: { width: 120, height: 120 },
  triangle: { width: 120, height: 104 },
};
export const DEFAULT_LINE_LENGTH = 160;
/** これより小さいドラッグ（画面の px）は、押しただけとみなす。 */
export const SHAPE_DRAG_THRESHOLD_PX = 6;
/** 大きさを変えたときの、いちばん小さい幅・高さ（板の座標）。 */
export const MIN_BOX_SIZE = 8;

// 字の幅。ブラウザでは実際の字で測り、測れない所（テスト）は全角 1 字・半角 0.55 字で見積もる。
let measureContext: OffscreenCanvasRenderingContext2D | null | undefined;
let measureFont = "";
const widthCache = new Map<string, number>();

function fontFamily(): string {
  if (typeof document === "undefined") return "sans-serif";
  return getComputedStyle(document.body).fontFamily || "sans-serif";
}

function estimateWidth(line: string, fontSize: number): number {
  let width = 0;
  for (const char of line) {
    const code = char.codePointAt(0) ?? 0;
    width += code < 0x2e80 ? (char === " " ? 0.3 : 0.55) : 1;
  }
  return width * fontSize;
}

function lineWidth(line: string, fontSize: number): number {
  if (measureContext === undefined) {
    measureContext =
      typeof OffscreenCanvas === "undefined"
        ? null
        : new OffscreenCanvas(1, 1).getContext("2d");
    measureFont = fontFamily();
  }
  if (!measureContext) return estimateWidth(line, fontSize);
  const key = `${fontSize}\u0000${line}`;
  const cached = widthCache.get(key);
  if (cached !== undefined) return cached;
  measureContext.font = `400 ${fontSize}px ${measureFont}`;
  const width = measureContext.measureText(line).width;
  if (widthCache.size > 2000) widthCache.clear();
  widthCache.set(key, width);
  return width;
}

export function textFontSize(size: BoardTextSize): number {
  return BOARD_TEXT_FONT_SIZE[size];
}

/** 文字の物の大きさ。折り返さず、行ごとの幅のいちばん大きい所で決まる。 */
export function textBoxSize(text: string, size: BoardTextSize): Rect {
  const fontSize = textFontSize(size);
  const lines = text.split("\n");
  const width = Math.max(
    fontSize * 0.5,
    ...lines.map((line) => lineWidth(line, fontSize)),
  );
  return {
    x: 0,
    y: 0,
    width: Math.ceil(width),
    height: Math.ceil(lines.length * fontSize * BOARD_TEXT_LINE_HEIGHT),
  };
}

/** 物の外接の四角（線の太さは含めない）。 */
export function shapeBounds(shape: BoardShapeUpdate | BoardShape): Rect {
  if (isLineShape(shape)) {
    const x = Math.min(shape.x1, shape.x2);
    const y = Math.min(shape.y1, shape.y2);
    return {
      x,
      y,
      width: Math.abs(shape.x2 - shape.x1),
      height: Math.abs(shape.y2 - shape.y1),
    };
  }
  if (shape.kind === "text") {
    const size = textBoxSize(shape.text, shape.size);
    return { x: shape.x, y: shape.y, width: size.width, height: size.height };
  }
  return { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
}

const ELLIPSE_SEGMENTS = 32;

/** 図形の縁をなぞる点（閉じた形は始点に戻る）。消しゴムの当たりに使う。 */
export function shapeOutline(shape: BoardShapeUpdate | BoardShape): Point[] {
  if (isLineShape(shape))
    return [
      { x: shape.x1, y: shape.y1 },
      { x: shape.x2, y: shape.y2 },
    ];
  const { x, y, width, height } = shapeBounds(shape);
  if (shape.kind === "ellipse") {
    const cx = x + width / 2;
    const cy = y + height / 2;
    return Array.from({ length: ELLIPSE_SEGMENTS + 1 }, (_, i) => {
      const angle = (i / ELLIPSE_SEGMENTS) * Math.PI * 2;
      return {
        x: cx + (Math.cos(angle) * width) / 2,
        y: cy + (Math.sin(angle) * height) / 2,
      };
    });
  }
  if (shape.kind === "triangle")
    return [
      { x: x + width / 2, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
      { x: x + width / 2, y },
    ];
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
    { x, y },
  ];
}

function insidePolygon(point: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

// 面で当たる物か（塗った図形と文字は中でも当たる。塗らない図形と線は縁だけ）。
function hitsByArea(shape: BoardShapeUpdate | BoardShape): boolean {
  return shape.kind === "text" || (isBoxShape(shape) && shape.fill !== "none");
}

const boundsCache = new WeakMap<object, Rect>();
function cachedBounds(shape: BoardShape): Rect {
  const cached = boundsCache.get(shape);
  if (cached) return cached;
  const bounds = shapeBounds(shape);
  boundsCache.set(shape, bounds);
  return bounds;
}

function segmentHitsShape(
  shape: BoardShape,
  a: Point,
  b: Point,
  tolerance: number,
): boolean {
  const reach = tolerance + BOARD_SHAPE_STROKE_WIDTH / 2;
  const outline = shapeOutline(shape);
  if (hitsByArea(shape)) {
    if (insidePolygon(a, outline) || insidePolygon(b, outline)) return true;
  }
  for (let i = 0; i + 1 < outline.length; i++) {
    const p = outline[i];
    const q = outline[i + 1];
    if (distanceBetweenSegments(a, b, p.x, p.y, q.x, q.y) <= reach) return true;
  }
  return false;
}

/**
 * 消しゴムを a から b へ動かした区間に当たる物（重なり順）。外接の四角で先に絞り、数百個でもなぞりを重くしない。
 * tolerance は板の座標での当たりの幅。
 */
export function findShapesAlongSegment(
  shapes: readonly BoardShape[],
  a: Point,
  b: Point,
  tolerance: number,
): BoardShape[] {
  const minX = Math.min(a.x, b.x) - tolerance;
  const maxX = Math.max(a.x, b.x) + tolerance;
  const minY = Math.min(a.y, b.y) - tolerance;
  const maxY = Math.max(a.y, b.y) + tolerance;
  return shapes.filter((shape) => {
    const box = cachedBounds(shape);
    const pad = BOARD_SHAPE_STROKE_WIDTH;
    if (
      box.x + box.width + pad < minX ||
      box.x - pad > maxX ||
      box.y + box.height + pad < minY ||
      box.y - pad > maxY
    )
      return false;
    return segmentHitsShape(shape, a, b, tolerance);
  });
}

/** 押した所に当たる、いちばん前の物。 */
export function findShapeAt(
  shapes: readonly BoardShape[],
  point: Point,
  tolerance: number,
): BoardShape | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const shape = shapes[i];
    if (segmentHitsShape(shape, point, point, tolerance)) return shape;
  }
  return null;
}

/** ドラッグ（板の座標）から置く図形の形。押しただけ（dragged=false）なら、押した所を中心に既定の大きさで置く。 */
export function boxFromDrag(
  kind: BoardBoxShapeKind,
  start: Point,
  end: Point,
  dragged: boolean,
): Rect {
  if (!dragged) {
    const size = DEFAULT_BOX_SIZE[kind];
    return {
      x: Math.round(start.x - size.width / 2),
      y: Math.round(start.y - size.height / 2),
      ...size,
    };
  }
  // 縮小表示で大きく引いても、置ける大きさの上限で止める（押した所を動かさない）。
  const width = clampSize(Math.abs(end.x - start.x), 1);
  const height = clampSize(Math.abs(end.y - start.y), 1);
  return {
    x: end.x < start.x ? start.x - width : start.x,
    y: end.y < start.y ? start.y - height : start.y,
    width,
    height,
  };
}

function clampSize(size: number, min: number): number {
  return Math.min(BOARD_SHAPE_MAX_SIZE, Math.max(min, size));
}

/** ドラッグから置く線の端。押しただけなら、押した所から右へ既定の長さで引く。 */
export function lineFromDrag(
  start: Point,
  end: Point,
  dragged: boolean,
): { x1: number; y1: number; x2: number; y2: number } {
  if (!dragged)
    return {
      x1: start.x,
      y1: start.y,
      x2: start.x + DEFAULT_LINE_LENGTH,
      y2: start.y,
    };
  return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
}

/** 物を dx, dy だけ動かす。 */
export function moveShape(
  shape: BoardShapeUpdate,
  dx: number,
  dy: number,
): BoardShapeUpdate {
  if (isLineShape(shape))
    return {
      ...shape,
      x1: shape.x1 + dx,
      y1: shape.y1 + dy,
      x2: shape.x2 + dx,
      y2: shape.y2 + dy,
    };
  return { ...shape, x: shape.x + dx, y: shape.y + dy };
}

export type BoxHandle = "nw" | "ne" | "sw" | "se";
export const BOX_HANDLES: readonly BoxHandle[] = ["nw", "ne", "sw", "se"];

/** 角の位置（板の座標）。 */
export function boxHandlePoint(rect: Rect, handle: BoxHandle): Point {
  return {
    x: handle.endsWith("w") ? rect.x : rect.x + rect.width,
    y: handle.startsWith("n") ? rect.y : rect.y + rect.height,
  };
}

/** 角を dx, dy だけ動かした枠。反対の角は動かさず、いちばん小さい大きさより縮めない。 */
export function resizeBox(
  rect: Rect,
  handle: BoxHandle,
  dx: number,
  dy: number,
): Rect {
  const left = handle.endsWith("w");
  const top = handle.startsWith("n");
  const fixedX = left ? rect.x + rect.width : rect.x;
  const fixedY = top ? rect.y + rect.height : rect.y;
  const movedX = (left ? rect.x : rect.x + rect.width) + dx;
  const movedY = (top ? rect.y : rect.y + rect.height) + dy;
  const width = clampSize(Math.abs(movedX - fixedX), MIN_BOX_SIZE);
  const height = clampSize(Math.abs(movedY - fixedY), MIN_BOX_SIZE);
  return {
    x: movedX < fixedX ? fixedX - width : fixedX,
    y: movedY < fixedY ? fixedY - height : fixedY,
    width,
    height,
  };
}

/** 矢印の先の三角（板の座標）。線の終わり（x2, y2）に付ける。 */
export function arrowHeadPoints(shape: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}): Point[] {
  const angle = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1);
  const length = Math.min(
    16,
    Math.max(8, Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) / 3),
  );
  const spread = Math.PI / 7;
  return [
    {
      x: shape.x2 - length * Math.cos(angle - spread),
      y: shape.y2 - length * Math.sin(angle - spread),
    },
    { x: shape.x2, y: shape.y2 },
    {
      x: shape.x2 - length * Math.cos(angle + spread),
      y: shape.y2 - length * Math.sin(angle + spread),
    },
  ];
}
