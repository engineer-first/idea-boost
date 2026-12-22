import {
  CANVAS_COORDINATE_LIMIT,
  NOTE_HEIGHT,
  NOTE_SPAWN_X_MIN,
  NOTE_SPAWN_Y_MIN,
  NOTE_WIDTH,
} from "@/contracts/board";

export const MIN_CANVAS_ZOOM = 0.01;
export const MAX_CANVAS_ZOOM = 4;
// 通常ボードの100%は従来の75%。共有座標・付箋サイズは変えない。
export const DEFAULT_CANVAS_ZOOM = 0.75;
export const CANVAS_GRID_BASE_STEP = 40;
export const CANVAS_FIT_PADDING = 64;

export type CanvasPoint = { x: number; y: number };

export type CanvasCamera = CanvasPoint & {
  zoom: number;
};

export type CanvasBounds = CanvasPoint & {
  width: number;
  height: number;
};

export type CanvasFitInsets = Readonly<{
  top: number;
  right: number;
  bottom: number;
  left: number;
}>;

export type CanvasViewport = {
  width: number;
  height: number;
};

export const DEFAULT_CANVAS_CENTER: CanvasPoint = {
  x: NOTE_SPAWN_X_MIN + NOTE_WIDTH / 2,
  y: NOTE_SPAWN_Y_MIN + NOTE_HEIGHT / 2,
};

export function clampCanvasZoom(zoom: number, baseZoom = 1): number {
  return Math.min(
    Math.max(zoom, MIN_CANVAS_ZOOM * baseZoom),
    MAX_CANVAS_ZOOM * baseZoom,
  );
}

// ＋／−で止まる表示の倍率（百分率）。どれも 5 の倍数で、隣とおよそ 1.25 倍離す。
const CANVAS_ZOOM_STEPS_PERCENT = [
  5, 10, 15, 20, 25, 30, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 400,
] as const;

/**
 * 表示の倍率（1 が 100%）から、＋／−で次に止まるきりのいい倍率を返す。
 * 段の比較は表示と同じく丸めた百分率で行い、表示が同じ数字の段は飛ばす。
 */
export function steppedCanvasZoom(
  displayZoom: number,
  direction: "in" | "out",
): number {
  const percent = Math.round(displayZoom * 100);
  const step =
    direction === "in"
      ? CANVAS_ZOOM_STEPS_PERCENT.find((value) => value > percent)
      : CANVAS_ZOOM_STEPS_PERCENT.findLast((value) => value < percent);
  if (step === undefined)
    return direction === "in" ? MAX_CANVAS_ZOOM : MIN_CANVAS_ZOOM;
  return step / 100;
}

export function clampCanvasCoordinate(value: number): number {
  return Math.min(
    Math.max(value, -CANVAS_COORDINATE_LIMIT),
    CANVAS_COORDINATE_LIMIT,
  );
}

export function worldToScreen(
  point: CanvasPoint,
  camera: CanvasCamera,
): CanvasPoint {
  return {
    x: point.x * camera.zoom + camera.x,
    y: point.y * camera.zoom + camera.y,
  };
}

export function screenToWorld(
  point: CanvasPoint,
  camera: CanvasCamera,
): CanvasPoint {
  return {
    x: (point.x - camera.x) / camera.zoom,
    y: (point.y - camera.y) / camera.zoom,
  };
}

export function zoomAtScreenPoint(
  camera: CanvasCamera,
  requestedZoom: number,
  point: CanvasPoint,
  baseZoom = 1,
): CanvasCamera {
  const zoom = clampCanvasZoom(requestedZoom, baseZoom);
  const worldPoint = screenToWorld(point, camera);
  return {
    x: point.x - worldPoint.x * zoom,
    y: point.y - worldPoint.y * zoom,
    zoom,
  };
}

/**
 * 滑らかに寄せる先。倍率だけを変えるとき（ボタン・キー）は画面上の点 anchor を動かさず、
 * 全体表示のように位置も変えるときはカメラそのものを目指す。
 */
export type CanvasCameraGoal =
  { zoom: number; anchor: CanvasPoint } | { camera: CanvasCamera };

// 倍率の差（対数）と位置の差がこれより小さくなったら、目標に着いたとみなす。
const GOAL_ZOOM_EPSILON = 0.004;
const GOAL_POSITION_EPSILON = 0.5;

/**
 * 目標までの残りのうち progress（0〜1）の割合だけ近づける。毎フレーム呼ぶと、
 * 動き出しがいちばん速く、目標の手前でゆっくり止まる。倍率は対数で寄せ、見た目の速さをそろえる。
 */
export function stepCameraToward(
  current: CanvasCamera,
  goal: CanvasCameraGoal,
  progress: number,
  baseZoom = 1,
): { camera: CanvasCamera; done: boolean } {
  if ("anchor" in goal) {
    const target = clampCanvasZoom(goal.zoom, baseZoom);
    const remaining = Math.log(target / current.zoom);
    if (Math.abs(remaining) < GOAL_ZOOM_EPSILON)
      return {
        camera: zoomAtScreenPoint(current, target, goal.anchor, baseZoom),
        done: true,
      };
    return {
      camera: zoomAtScreenPoint(
        current,
        current.zoom * Math.exp(remaining * progress),
        goal.anchor,
        baseZoom,
      ),
      done: false,
    };
  }
  const target = goal.camera;
  const remainingZoom = Math.log(target.zoom / current.zoom);
  if (
    Math.abs(remainingZoom) < GOAL_ZOOM_EPSILON &&
    Math.abs(target.x - current.x) < GOAL_POSITION_EPSILON &&
    Math.abs(target.y - current.y) < GOAL_POSITION_EPSILON
  )
    return { camera: target, done: true };
  return {
    camera: {
      x: current.x + (target.x - current.x) * progress,
      y: current.y + (target.y - current.y) * progress,
      zoom: current.zoom * Math.exp(remainingZoom * progress),
    },
    done: false,
  };
}

export function fitCanvasCamera(
  bounds: CanvasBounds,
  viewport: CanvasViewport,
  padding?: number,
): CanvasCamera;
export function fitCanvasCamera(
  bounds: CanvasBounds,
  viewport: CanvasViewport,
  padding: number | undefined,
  insets: CanvasFitInsets | undefined,
  maxZoom?: number,
  baseZoom?: number,
): CanvasCamera | null;
export function fitCanvasCamera(
  bounds: CanvasBounds,
  viewport: CanvasViewport,
  padding = CANVAS_FIT_PADDING,
  insets?: CanvasFitInsets,
  maxZoom = 1,
  baseZoom = 1,
): CanvasCamera | null {
  const left = insets?.left ?? 0;
  const top = insets?.top ?? 0;
  const safeWidth = viewport.width - left - (insets?.right ?? 0);
  const safeHeight = viewport.height - top - (insets?.bottom ?? 0);
  if (
    insets &&
    (![left, top, safeWidth, safeHeight].every(Number.isFinite) ||
      safeWidth <= padding * 2 ||
      safeHeight <= padding * 2)
  )
    return null;
  const availableWidth = Math.max(safeWidth - padding * 2, 1);
  const availableHeight = Math.max(safeHeight - padding * 2, 1);
  const width = Math.max(bounds.width, 1);
  const height = Math.max(bounds.height, 1);
  const requestedZoom = Math.min(
    availableWidth / width,
    availableHeight / height,
    maxZoom,
  );
  if (insets && requestedZoom < MIN_CANVAS_ZOOM * baseZoom) return null;
  const zoom = clampCanvasZoom(requestedZoom, baseZoom);
  return {
    x: left + (safeWidth - width * zoom) / 2 - bounds.x * zoom,
    y: top + (safeHeight - height * zoom) / 2 - bounds.y * zoom,
    zoom,
  };
}

export function getCanvasGridStep(zoom: number): number {
  const exponent = Math.round(
    Math.log2(32 / (CANVAS_GRID_BASE_STEP * Math.max(zoom, MIN_CANVAS_ZOOM))),
  );
  return CANVAS_GRID_BASE_STEP * 2 ** exponent;
}

export function getDefaultCanvasCamera(viewport: CanvasViewport): CanvasCamera {
  return {
    x: viewport.width / 2 - DEFAULT_CANVAS_CENTER.x * DEFAULT_CANVAS_ZOOM,
    y: viewport.height / 2 - DEFAULT_CANVAS_CENTER.y * DEFAULT_CANVAS_ZOOM,
    zoom: DEFAULT_CANVAS_ZOOM,
  };
}

// 盤面の範囲が、道具や書く欄に隠れない所にすべて入っているか。
export function isCanvasBoundsVisible(
  bounds: CanvasBounds,
  camera: CanvasCamera,
  viewport: CanvasViewport,
  insets: CanvasFitInsets = { top: 0, right: 0, bottom: 0, left: 0 },
): boolean {
  const left = camera.x + bounds.x * camera.zoom;
  const top = camera.y + bounds.y * camera.zoom;
  const right = left + bounds.width * camera.zoom;
  const bottom = top + bounds.height * camera.zoom;
  return (
    left >= insets.left &&
    top >= insets.top &&
    right <= viewport.width - insets.right &&
    bottom <= viewport.height - insets.bottom
  );
}

// 周りも一緒に見せるために引いてよい限り（付箋の幅が画面で 100px）。横に 3 枚並ぶグループまで
// スマホ縦に入る。これより引くと付箋の字が読めない。
const SURROUNDINGS_MIN_ZOOM = 0.5;

/**
 * 範囲を見える所へ入れるカメラ。倍率は変えず、はみ出した向きにだけ最小限寄せる
 * （margin は画面の端との余白）。もう見えていれば null。見える所より大きい範囲は左上を合わせる。
 * surroundings を渡すと、それも一緒に見せる。入りきらなければ引き、引きすぎるなら範囲だけを見せる。
 */
export function cameraRevealingBounds(
  bounds: CanvasBounds,
  camera: CanvasCamera,
  viewport: CanvasViewport,
  insets: CanvasFitInsets = { top: 0, right: 0, bottom: 0, left: 0 },
  margin = 0,
  surroundings?: CanvasBounds,
): CanvasCamera | null {
  if (surroundings) {
    const x = Math.min(bounds.x, surroundings.x);
    const y = Math.min(bounds.y, surroundings.y);
    const union = {
      x,
      y,
      width:
        Math.max(bounds.x + bounds.width, surroundings.x + surroundings.width) -
        x,
      height:
        Math.max(
          bounds.y + bounds.height,
          surroundings.y + surroundings.height,
        ) - y,
    };
    const width = viewport.width - insets.left - insets.right - margin * 2;
    const height = viewport.height - insets.top - insets.bottom - margin * 2;
    const zoom = Math.min(
      camera.zoom,
      width / union.width,
      height / union.height,
    );
    if (zoom >= Math.min(camera.zoom, SURROUNDINGS_MIN_ZOOM)) {
      const zoomed =
        zoom === camera.zoom
          ? camera
          : zoomAtScreenPoint(camera, zoom, {
              x: insets.left + margin + width / 2,
              y: insets.top + margin + height / 2,
            });
      return (
        cameraRevealingBounds(union, zoomed, viewport, insets, margin) ??
        (zoomed === camera ? null : zoomed)
      );
    }
  }
  const shift = (start: number, size: number, low: number, high: number) => {
    if (start < low) return low - start;
    if (start + size > high)
      return Math.max(high - (start + size), low - start);
    return 0;
  };
  const dx = shift(
    camera.x + bounds.x * camera.zoom,
    bounds.width * camera.zoom,
    insets.left + margin,
    viewport.width - insets.right - margin,
  );
  const dy = shift(
    camera.y + bounds.y * camera.zoom,
    bounds.height * camera.zoom,
    insets.top + margin,
    viewport.height - insets.bottom - margin,
  );
  if (dx === 0 && dy === 0) return null;
  return { ...camera, x: camera.x + dx, y: camera.y + dy };
}

/** 盤面の方眼（点）の位置と間隔。カメラに合わせて背景を動かす。 */
export function getCanvasGridStyle(camera: CanvasCamera): {
  backgroundImage: string;
  backgroundPosition: string;
  backgroundSize: string;
} {
  const step = getCanvasGridStep(camera.zoom);
  const screenStep = step * camera.zoom;
  const positionX = ((camera.x % screenStep) + screenStep) % screenStep;
  const positionY = ((camera.y % screenStep) + screenStep) % screenStep;
  const dotOffset = 1;
  return {
    backgroundImage:
      "radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--foreground) 30%, transparent) 1px, transparent 1.5px)",
    backgroundPosition: `${positionX - dotOffset}px ${positionY - dotOffset}px`,
    backgroundSize: `${screenStep}px ${screenStep}px`,
  };
}
