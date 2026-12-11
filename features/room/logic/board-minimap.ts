import type {
  CanvasBounds,
  CanvasCamera,
  CanvasPoint,
  CanvasViewport,
} from "./canvas-camera";

// 右下の地図（続きのキャンバス）。板の物の広がりを小さく描き、区画へ移る・見る所を動かすのに使う。

/** 地図で名前を出して移れる区画。 */
export const BOARD_AREA_KEYS = ["outcome", "mockup", "ai", "prd"] as const;
export type BoardAreaKey = (typeof BOARD_AREA_KEYS)[number];
/** empty は、まだ物の無い区画（地図では点線で待たせ、押すとそこで最初にすることを出す）。 */
export type BoardArea = {
  key: BoardAreaKey;
  bounds: CanvasBounds;
  empty: boolean;
};

/** 区画を中の物の広がりから少し広げる量（板の座標）。移ったときに端が欄に隠れないようにする。 */
export const BOARD_AREA_PADDING = 40;
/** 空きの区画の幅と、区画どうしの間（板の座標）。 */
export const BOARD_EMPTY_AREA_WIDTH = 960;
export const BOARD_EMPTY_AREA_GAP = 160;
const BOARD_EMPTY_AREA_MIN_HEIGHT = 640;

export function unionBounds(
  rects: readonly CanvasBounds[],
): CanvasBounds | null {
  if (rects.length === 0) return null;
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function padded(bounds: CanvasBounds): CanvasBounds {
  return {
    x: bounds.x - BOARD_AREA_PADDING,
    y: bounds.y - BOARD_AREA_PADDING,
    width: bounds.width + BOARD_AREA_PADDING * 2,
    height: bounds.height + BOARD_AREA_PADDING * 2,
  };
}

/**
 * 区画ごとの範囲。中の物が動けば範囲も付いていく。
 * 物の無い区画は、物のある区画の右に空きの区画として決まった順に並べる。板に何も無ければ出さない。
 */
export function boardAreas(
  groups: Readonly<Record<BoardAreaKey, readonly CanvasBounds[]>>,
): BoardArea[] {
  const filled = new Map<BoardAreaKey, CanvasBounds>();
  for (const key of BOARD_AREA_KEYS) {
    const bounds = unionBounds(groups[key]);
    if (bounds) filled.set(key, padded(bounds));
  }
  const all = unionBounds([...filled.values()]);
  if (!all) return [];
  const anchor = filled.get("outcome") ?? all;
  const height = Math.max(BOARD_EMPTY_AREA_MIN_HEIGHT, anchor.height);
  let nextX = all.x + all.width + BOARD_EMPTY_AREA_GAP;
  return BOARD_AREA_KEYS.map((key) => {
    const bounds = filled.get(key);
    if (bounds) return { key, bounds, empty: false };
    const empty = {
      x: nextX,
      y: anchor.y,
      width: BOARD_EMPTY_AREA_WIDTH,
      height,
    };
    nextX += BOARD_EMPTY_AREA_WIDTH + BOARD_EMPTY_AREA_GAP;
    return { key, bounds: empty, empty: true };
  });
}

/** 板の座標から地図の座標への写し方。 */
export type MinimapFrame = {
  scale: number;
  /** 地図の左上にあたる板の点。 */
  origin: CanvasPoint;
};

/** 地図の内側に残す余白（地図の px）。 */
const MINIMAP_INSET = 6;

/** 板の物すべてを、縦横の比を保って地図の真ん中に収める。物が無ければ null。 */
export function minimapFrame(
  rects: readonly CanvasBounds[],
  size: CanvasViewport,
): MinimapFrame | null {
  const content = unionBounds(rects);
  if (!content) return null;
  const innerWidth = Math.max(1, size.width - MINIMAP_INSET * 2);
  const innerHeight = Math.max(1, size.height - MINIMAP_INSET * 2);
  const scale = Math.min(
    innerWidth / Math.max(1, content.width),
    innerHeight / Math.max(1, content.height),
  );
  return {
    scale,
    origin: {
      x: content.x + content.width / 2 - size.width / 2 / scale,
      y: content.y + content.height / 2 - size.height / 2 / scale,
    },
  };
}

export function worldToMinimap(
  point: CanvasPoint,
  frame: MinimapFrame,
): CanvasPoint {
  return {
    x: (point.x - frame.origin.x) * frame.scale,
    y: (point.y - frame.origin.y) * frame.scale,
  };
}

export function minimapToWorld(
  point: CanvasPoint,
  frame: MinimapFrame,
): CanvasPoint {
  return {
    x: point.x / frame.scale + frame.origin.x,
    y: point.y / frame.scale + frame.origin.y,
  };
}

export function boundsToMinimap(
  bounds: CanvasBounds,
  frame: MinimapFrame,
): CanvasBounds {
  const topLeft = worldToMinimap(bounds, frame);
  return {
    ...topLeft,
    width: bounds.width * frame.scale,
    height: bounds.height * frame.scale,
  };
}

/** 今見えている範囲（板の座標）。 */
export function cameraViewRect(
  camera: CanvasCamera,
  viewport: CanvasViewport,
): CanvasBounds {
  return {
    x: -camera.x / camera.zoom,
    y: -camera.y / camera.zoom,
    width: viewport.width / camera.zoom,
    height: viewport.height / camera.zoom,
  };
}

/** 地図の区画の名前 1 段の高さ（地図の px）。 */
export const MINIMAP_LABEL_HEIGHT = 16;

/** 地図の区画の名前の幅を、文字から見積もる（地図の px、text-xs）。 */
export function minimapLabelWidth(name: string): number {
  let width = 8;
  for (const char of name) width += (char.codePointAt(0) ?? 0) < 0x100 ? 7 : 12;
  return width;
}

/**
 * 区画の名前を何段下げるか。名前は区画の左上に置き、前に置いた名前と重なるときだけ、
 * 重ならない段まで下げる（狭い区画が並んでも名前が読めるようにする）。
 * labels は地図の px で、名前を置き始める左上と幅。返す順は渡した順。
 */
export function minimapLabelRows(
  labels: readonly { x: number; y: number; width: number }[],
): number[] {
  const placed: { x: number; y: number; width: number }[] = [];
  return labels.map((label) => {
    let row = 0;
    for (;;) {
      const y = label.y + row * MINIMAP_LABEL_HEIGHT;
      const hit = placed.some(
        (other) =>
          label.x < other.x + other.width &&
          other.x < label.x + label.width &&
          y < other.y + MINIMAP_LABEL_HEIGHT &&
          other.y < y + MINIMAP_LABEL_HEIGHT,
      );
      if (!hit) {
        placed.push({ x: label.x, y, width: label.width });
        return row;
      }
      row += 1;
    }
  });
}
