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
export type BoardArea = { key: BoardAreaKey; bounds: CanvasBounds };

/** 区画を中の物の広がりから少し広げる量（板の座標）。移ったときに端が欄に隠れないようにする。 */
export const BOARD_AREA_PADDING = 40;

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

/** 区画ごとの範囲。中の物が動けば範囲も付いていく。中の物が無い区画は出さない。 */
export function boardAreas(
  groups: Readonly<Record<BoardAreaKey, readonly CanvasBounds[]>>,
): BoardArea[] {
  return BOARD_AREA_KEYS.flatMap((key) => {
    const bounds = unionBounds(groups[key]);
    if (!bounds) return [];
    return [
      {
        key,
        bounds: {
          x: bounds.x - BOARD_AREA_PADDING,
          y: bounds.y - BOARD_AREA_PADDING,
          width: bounds.width + BOARD_AREA_PADDING * 2,
          height: bounds.height + BOARD_AREA_PADDING * 2,
        },
      },
    ];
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
