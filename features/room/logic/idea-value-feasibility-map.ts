import {
  getIdeaMapDimensions,
  getNoteHeight,
  IDEA_MAP_BASE_DIMENSIONS,
  IDEA_MAP_SIZE_LEVEL_RANGE,
  IDEA_VALUE_FEASIBILITY_MAP_RANGE,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_HEIGHT,
  NOTE_WIDTH,
} from "@/contracts/board";
import {
  isIdeaMappingStep,
  isPersonalWritingStep,
  type RoomPhase,
} from "@/contracts/phase";

export { IDEA_VALUE_FEASIBILITY_MAP_RANGE } from "@/contracts/board";

export const IDEA_VALUE_FEASIBILITY_MAP_WIDTH = 1600;
export const IDEA_VALUE_FEASIBILITY_MAP_HEIGHT = 900;
// 平面外の軸欄64px、grid gap12px、平面border両端2px。
export const IDEA_MAP_AXIS_SIZE = 64;
export const IDEA_MAP_GRID_GAP = 12;
const IDEA_MAP_PLANE_INSET = IDEA_MAP_AXIS_SIZE + IDEA_MAP_GRID_GAP + 2;
export const IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT = 220;
// 全体表示で縮小しても付箋の本文を読めるよう、画面上で保つ最小の文字の大きさ。
const IDEA_MAP_NOTE_MIN_SCREEN_FONT_SIZE = 12;
// 最小の枠（NOTE_HEIGHT）から上8px・下48pxを除いた高さに、本文が1行は収まる上限。
// これより強く縮小したときは、枠からはみ出さないよう画面上12pxを下回ってよい。
const IDEA_MAP_NOTE_MAX_BODY_FONT_SIZE = Math.floor((NOTE_HEIGHT - 56) / 1.5);
const AXIS_LABEL_BASE_FONT_SIZE = 48;
const AXIS_LABEL_MIN_FONT_SIZE = 42;
const AXIS_LABEL_MAX_FONT_SIZE = 87;

// freeBoardRoom: フリーボードで始めた部屋。投票・決定へ進んでも2軸マップは使わない。
export function isIdeaMapViewportStep(
  phase: RoomPhase,
  freeBoardRoom = false,
): boolean {
  // 並べ替えたルーム（ADR 0045）では、アイデアの外のフェーズに置いた2軸評価でも出す。
  return (
    !freeBoardRoom &&
    phase.kind === "step" &&
    ((phase.phase === 3 && !isPersonalWritingStep(phase)) ||
      isIdeaMappingStep(phase))
  );
}

export function getIdeaValueFeasibilityMapDimensions(level: number): {
  width: number;
  height: number;
} {
  return getIdeaMapDimensions(level);
}

// ボード上のマップ面は、広さの段階0で1000×563。PC 幅で以前の固定マップと
// 付箋とマップの比率が同じになる大きさにし、段階ごとにマップ面だけを広げる。
export const IDEA_MAP_WORLD_SCALE = 0.625;
// マップ面の左に置く縦軸の欄と、下に置く横軸の欄（ボード上の px）。
export const IDEA_MAP_WORLD_Y_AXIS_WIDTH = 72;
export const IDEA_MAP_WORLD_X_AXIS_HEIGHT = 64;

export type IdeaMapWorldRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type IdeaMapWorldLayout = {
  // 付箋を置くマップ面。中心をボードの原点に固定する。
  plane: IdeaMapWorldRect;
  // 全体表示で画面に収める範囲。軸と軸の名前を含む。
  bounds: IdeaMapWorldRect;
};

export function getIdeaMapWorldLayout(sizeLevel: number): IdeaMapWorldLayout {
  const dimensions = getIdeaMapDimensions(sizeLevel);
  const width = Math.round(dimensions.width * IDEA_MAP_WORLD_SCALE);
  const height = Math.round(dimensions.height * IDEA_MAP_WORLD_SCALE);
  const plane = { x: -width / 2, y: -height / 2, width, height };
  return {
    plane,
    bounds: {
      x: plane.x - IDEA_MAP_WORLD_Y_AXIS_WIDTH,
      y: plane.y,
      width: width + IDEA_MAP_WORLD_Y_AXIS_WIDTH,
      height: height + IDEA_MAP_WORLD_X_AXIS_HEIGHT,
    },
  };
}

// マップ面の端と角のつまみ。n・s・e・w は上・下・右・左。
export type IdeaMapResizeHandle =
  | "n"
  | "s"
  | "e"
  | "w"
  | "ne"
  | "nw"
  | "se"
  | "sw";

/**
 * つまみを引いた位置（マップ面の中心を原点にしたボード上の px）から、
 * 全員で共有する広さの段階を返す。マップは中心から広がるので、端は中心からの距離で読む。
 * 段階の間では近いほうへ合わせ、角は横と縦のうち広くなるほうに合わせる。
 */
export function getIdeaMapSizeLevelFromResizePointer(
  handle: IdeaMapResizeHandle,
  point: { x: number; y: number },
): number {
  const nearestLevel = (halfExtent: number, axis: "width" | "height") => {
    if (!Number.isFinite(halfExtent)) return IDEA_MAP_SIZE_LEVEL_RANGE.min;
    let best: number = IDEA_MAP_SIZE_LEVEL_RANGE.min;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (
      let level = IDEA_MAP_SIZE_LEVEL_RANGE.min;
      level <= IDEA_MAP_SIZE_LEVEL_RANGE.max;
      level += 1
    ) {
      const distance = Math.abs(
        getIdeaMapWorldLayout(level).plane[axis] / 2 - halfExtent,
      );
      if (distance < bestDistance) {
        best = level;
        bestDistance = distance;
      }
    }
    return best;
  };
  const levels: number[] = [];
  if (handle.includes("e")) levels.push(nearestLevel(point.x, "width"));
  if (handle.includes("w")) levels.push(nearestLevel(-point.x, "width"));
  if (handle.includes("n")) levels.push(nearestLevel(-point.y, "height"));
  if (handle.includes("s")) levels.push(nearestLevel(point.y, "height"));
  return Math.max(...levels);
}

/**
 * ボード上のマップ面に置く付箋の左上（マップ面の左上からの px）。
 * 評価値を付箋の中心とし、付箋全体がマップ面に収まるよう端で止める。
 */
export function getIdeaMapWorldNotePosition(
  point: IdeaValueFeasibilityPoint,
  noteHeight: number,
  plane: { width: number; height: number },
): { left: number; top: number } {
  const height = Math.min(
    IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
    Math.max(0, noteHeight),
  );
  const feasibility = clampIdeaValueFeasibilityMapCoordinate(point.feasibility);
  const value = clampIdeaValueFeasibilityMapCoordinate(point.value);
  const clamp = (position: number, max: number) =>
    Math.min(Math.max(position, 0), Math.max(0, max));
  return {
    left: clamp(
      (feasibility / 100) * plane.width - NOTE_WIDTH / 2,
      plane.width - NOTE_WIDTH,
    ),
    top: clamp(
      plane.height - (value / 100) * plane.height - height / 2,
      plane.height - height,
    ),
  };
}

export function getIdeaMapAxisLabelFontSize(sizeLevel: number): number {
  const dimensions = getIdeaValueFeasibilityMapDimensions(sizeLevel);
  const mapScale = dimensions.width / IDEA_MAP_BASE_DIMENSIONS.width;
  return Math.round(
    Math.min(
      AXIS_LABEL_MAX_FONT_SIZE,
      Math.max(AXIS_LABEL_MIN_FONT_SIZE, AXIS_LABEL_BASE_FONT_SIZE * mapScale),
    ),
  );
}

/**
 * 固定マップ内の付箋表示倍率。付箋ごとの表示中心を保ったまま大きさを変える。
 */
export function getIdeaMapNoteDisplayScale(sizeLevel: number): number {
  return IDEA_MAP_BASE_DIMENSIONS.width / getIdeaMapDimensions(sizeLevel).width;
}

export type IdeaMapNoteDisplayMetrics = {
  displayHeight: number;
  displayWidth: number;
  // マップの広さに応じた倍率。レスポンシブ倍率は含まない。
  displayScale: number;
  unscaledHeight: number;
};

export function getIdeaMapNoteDisplayMetrics(
  note: { content: string; fontSize: number },
  sizeLevel: number,
  responsiveScale = 1,
  // 広さによる倍率。ボード上のマップでは付箋の大きさを変えないので 1 を渡す。
  sizeScale = getIdeaMapNoteDisplayScale(sizeLevel),
): IdeaMapNoteDisplayMetrics {
  const safeResponsiveScale =
    Number.isFinite(responsiveScale) && responsiveScale > 0
      ? responsiveScale
      : 1;
  const noteHeight = Math.min(
    IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
    getNoteHeight(note.content, note.fontSize),
  );
  const scale = sizeScale;
  const visibleScale = scale * safeResponsiveScale;
  return {
    displayHeight: noteHeight * visibleScale,
    displayWidth: NOTE_WIDTH * visibleScale,
    displayScale: scale,
    unscaledHeight: noteHeight,
  };
}

// アイデアを価値と実現のしやすさで位置付ける2軸マップの固定表示内容。
// 文言をコンポーネントから分離し、ガイドやラベルの変更箇所を一つに保つ。
export const IDEA_VALUE_FEASIBILITY_MAP_LABELS = {
  ariaLabel: "価値と実現のしやすさの2軸マップ",
  title: "解決策の位置付け",
  value: "価値",
  feasibility: "実現のしやすさ",
  low: "低",
  high: "高",
  // 横軸は「しやすさ」の高低だと向きを読み替える必要があるため、端を言葉で示す。
  feasibilityLow: "しにくい",
  feasibilityHigh: "しやすい",
  valueScaleAriaLabel: "価値: 低から高",
  feasibilityScaleAriaLabel: "実現のしやすさ: 左ほどしにくく、右ほどしやすい",
} as const;

export const IDEA_MAP_SIZE_HELP = {
  scope:
    "表示範囲は全員に反映されますが、付箋の配置位置と評価値は変わりません。",
  camera:
    "個人用ズームは表示範囲と独立しており、自分だけの見え方を調整します。",
  direction:
    "＋で表示範囲を広げると付箋は小さく、－で狭めると大きく見えます。付箋の中心位置は変わりません。上ほど価値が高く、右ほど実現しやすいアイデアです。",
} as const;

export type IdeaValueFeasibilityPoint = {
  value: number;
  feasibility: number;
};

export type IdeaValueFeasibilityMapPosition = {
  bottom: string;
  left: string;
};

export type IdeaValueFeasibilityMapBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type IdeaMapViewportNoteSize = {
  width: number;
  height: number;
};

export type IdeaMapViewportNoteGrabOffset = {
  x: number;
  y: number;
};

export type IdeaMapViewportNotePositionOptions = {
  displayScale?: number;
  responsiveScale?: number;
  transformOriginX?: number;
  transformOriginY?: number;
};

export function clampIdeaValueFeasibilityMapCoordinate(
  coordinate: number,
): number {
  if (!Number.isFinite(coordinate)) return IDEA_VALUE_FEASIBILITY_MAP_RANGE.min;
  return Math.min(
    IDEA_VALUE_FEASIBILITY_MAP_RANGE.max,
    Math.max(IDEA_VALUE_FEASIBILITY_MAP_RANGE.min, coordinate),
  );
}

// 将来マップ内の子要素を absolute 配置するときに使う変換。
// 左下を (0, 0)、右上を (100, 100) とし、カテゴリには分割しない。
export function getIdeaValueFeasibilityMapPosition({
  value,
  feasibility,
}: IdeaValueFeasibilityPoint): IdeaValueFeasibilityMapPosition {
  return {
    bottom: `${clampIdeaValueFeasibilityMapCoordinate(value)}%`,
    left: `${clampIdeaValueFeasibilityMapCoordinate(feasibility)}%`,
  };
}

/**
 * 付箋をワールド座標へ配置する。拡縮は親のカメラ変換へまとめる。
 */
export type IdeaMapNoteGeometry = {
  width: number;
  height: number;
  maxNoteHeight: number;
  noteHeightLimit: number;
};
export function getIdeaMapNoteGeometry(
  level: number,
  heights: readonly number[],
): IdeaMapNoteGeometry {
  const dimensions = getIdeaMapDimensions(level);
  const width = dimensions.width - IDEA_MAP_PLANE_INSET;
  const height = dimensions.height - IDEA_MAP_PLANE_INSET;
  // 長文1枚で他の付箋を操作不能にしない。本文を保持し表示のみ75%までにする。
  const noteHeightLimit = height * 0.75;
  return {
    width,
    height,
    noteHeightLimit,
    maxNoteHeight: Math.min(noteHeightLimit, Math.max(NOTE_HEIGHT, ...heights)),
  };
}
export function getIdeaValueFeasibilityMapNotePosition(
  point: IdeaValueFeasibilityPoint,
  noteHeight = NOTE_HEIGHT,
  geometry: IdeaMapNoteGeometry = getIdeaMapNoteGeometry(0, [noteHeight]),
): IdeaValueFeasibilityMapPosition {
  const feasibility = clampIdeaValueFeasibilityMapCoordinate(point.feasibility);
  const value = clampIdeaValueFeasibilityMapCoordinate(point.value);
  // 全noteの中心を同じ線形有効域へ置く。端で1枚だけclampの傾きが変わらない。
  const width = Math.max(0, geometry.width - NOTE_WIDTH);
  const height = Math.max(0, geometry.height - geometry.maxNoteHeight);
  return {
    left: `${(feasibility * width) / 100}px`,
    bottom: `${(value * height) / 100 + (geometry.maxNoteHeight - Math.min(noteHeight, geometry.noteHeightLimit)) / 2}px`,
  };
}

/**
 * 評価値はマップ全体に対する付箋の中心座標として描画する。
 * 表示寸法だけを使って外周で補正し、縮小前の寸法による内側余白を作らない。
 */
export function getIdeaMapViewportNotePosition(
  point: IdeaValueFeasibilityPoint,
  noteHeight: number,
  {
    displayScale = 1,
    responsiveScale = 1,
    transformOriginX = 0.5,
    transformOriginY = 0.5,
  }: IdeaMapViewportNotePositionOptions = {},
): IdeaValueFeasibilityMapPosition {
  const feasibility = clampIdeaValueFeasibilityMapCoordinate(point.feasibility);
  const value = clampIdeaValueFeasibilityMapCoordinate(point.value);
  const safeDisplayScale =
    Number.isFinite(displayScale) && displayScale > 0 ? displayScale : 1;
  const safeResponsiveScale =
    Number.isFinite(responsiveScale) && responsiveScale > 0
      ? responsiveScale
      : 1;
  const safeTransformOriginX = clampScaleFraction(transformOriginX, 0.5);
  const safeTransformOriginY = clampScaleFraction(transformOriginY, 0.5);
  const displayedHeight = Math.min(
    IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
    Math.max(0, noteHeight),
  );
  const visibleWidth = NOTE_WIDTH * safeResponsiveScale * safeDisplayScale;
  const visibleHeight =
    displayedHeight * safeResponsiveScale * safeDisplayScale;
  const transformLeft =
    NOTE_WIDTH * safeTransformOriginX * (1 - safeDisplayScale);
  const transformBottom =
    displayedHeight * (1 - safeTransformOriginY) * (1 - safeDisplayScale);
  return {
    left: getContainedNotePositionFromCenter(
      feasibility,
      visibleWidth,
      transformLeft,
    ),
    bottom: getContainedNotePositionFromCenter(
      value,
      visibleHeight,
      transformBottom,
    ),
  };
}

function getContainedNotePositionFromCenter(
  coordinate: number,
  visibleSize: number,
  transformOffset: number,
): string {
  const min = getPercentWithPixelOffset(0, transformOffset);
  const max = getPercentWithPixelOffset(100, visibleSize + transformOffset);
  if (coordinate === 0) return min;
  if (coordinate === 100) return max;
  const center = getPercentWithPixelOffset(
    coordinate,
    visibleSize / 2 + transformOffset,
  );
  return `clamp(${min}, ${center}, ${max})`;
}

/**
 * レンダリング済みの付箋寸法とつかみ位置を使い、付箋全体がマップ内に収まる座標を返す。
 */
export function getIdeaMapViewportNotePointFromClientPosition(
  clientX: number,
  clientY: number,
  bounds: IdeaValueFeasibilityMapBounds,
  noteSize: IdeaMapViewportNoteSize,
  grabOffset: IdeaMapViewportNoteGrabOffset,
): IdeaValueFeasibilityPoint | null {
  const mapWidth = bounds.right - bounds.left;
  const mapHeight = bounds.bottom - bounds.top;
  if (
    mapWidth <= 0 ||
    mapHeight <= 0 ||
    noteSize.width > mapWidth ||
    noteSize.height > mapHeight ||
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY) ||
    !Number.isFinite(noteSize.width) ||
    !Number.isFinite(noteSize.height)
  ) {
    return null;
  }

  const left = Math.min(
    bounds.right - noteSize.width,
    Math.max(bounds.left, clientX - grabOffset.x),
  );
  const top = Math.min(
    bounds.bottom - noteSize.height,
    Math.max(bounds.top, clientY - grabOffset.y),
  );

  return {
    feasibility: clampIdeaValueFeasibilityMapCoordinate(
      ((left + noteSize.width / 2 - bounds.left) / mapWidth) * 100,
    ),
    value: clampIdeaValueFeasibilityMapCoordinate(
      ((bounds.bottom - top - noteSize.height / 2) / mapHeight) * 100,
    ),
  };
}

function clampScaleFraction(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function getPercentWithPixelOffset(percent: number, offset: number): string {
  if (offset === 0) return `${percent}%`;
  return `calc(${percent}% ${offset > 0 ? "-" : "+"} ${Math.abs(offset)}px)`;
}
export function getIdeaMapNotePointFromClientPosition(
  clientX: number,
  clientY: number,
  bounds: IdeaValueFeasibilityMapBounds,
  geometry: IdeaMapNoteGeometry,
): IdeaValueFeasibilityPoint | null {
  const scaleX = (bounds.right - bounds.left) / geometry.width;
  const scaleY = (bounds.bottom - bounds.top) / geometry.height;
  const width = (geometry.width - NOTE_WIDTH) * scaleX;
  const height = (geometry.height - geometry.maxNoteHeight) * scaleY;
  if (
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  )
    return null;
  return {
    feasibility:
      ((clientX - bounds.left - (NOTE_WIDTH * scaleX) / 2) * 100) / width,
    value:
      ((bounds.bottom - clientY - (geometry.maxNoteHeight * scaleY) / 2) *
        100) /
      height,
  };
}

// マップ平面のクライアント座標を、永続化・配信に使う連続座標へ変換する。
// x は実現のしやすさ（左=0、右=100）、y は価値（下=0、上=100）として反転する。
export function getIdeaValueFeasibilityMapPointFromClientPosition(
  clientX: number,
  clientY: number,
  bounds: IdeaValueFeasibilityMapBounds,
  clamp = true,
): IdeaValueFeasibilityPoint | null {
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  if (width <= 0 || height <= 0) return null;

  const feasibility = ((clientX - bounds.left) / width) * 100;
  const value = ((bounds.bottom - clientY) / height) * 100;
  return {
    feasibility: clamp
      ? clampIdeaValueFeasibilityMapCoordinate(feasibility)
      : feasibility,
    value: clamp ? clampIdeaValueFeasibilityMapCoordinate(value) : value,
  };
}

/**
 * 2軸マップの付箋の本文の文字の大きさ（ボード上の px）。
 * 縮小しても画面上12px以上を保つ（倍率が約0.19未満では1行が枠に収まる大きさで止める）。
 * どの付箋も同じ大きさにそろえ、大きい字の付箋だけが目立たないようにする。
 */
export function getIdeaMapNoteBodyFontSize(cameraZoom: number): number {
  if (!Number.isFinite(cameraZoom) || cameraZoom <= 0) {
    return NOTE_DEFAULT_FONT_SIZE;
  }
  return Math.min(
    IDEA_MAP_NOTE_MAX_BODY_FONT_SIZE,
    Math.max(
      NOTE_DEFAULT_FONT_SIZE,
      IDEA_MAP_NOTE_MIN_SCREEN_FONT_SIZE / cameraZoom,
    ),
  );
}
