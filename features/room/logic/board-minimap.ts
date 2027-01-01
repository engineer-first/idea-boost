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
/** 空いていれば、最初にすることを出す区画。 */
export type BoardStartArea = Exclude<BoardAreaKey, "outcome">;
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

function overlaps(a: CanvasBounds, b: CanvasBounds): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/**
 * 区画ごとの範囲。中の物が動けば範囲も付いていく。
 * 物の無い区画は、成果の区画の右に決まった順の待つ所を持ち、ほかの区画に物が置かれても動かない
 * （次の道の札や地図から移った先に、そのまま物が置かれる）。人が置いた物が待つ所にかかるときだけ、
 * 重ならない所まで右へずらす。板に何も無ければ出さない。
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
  const taken = [...filled.values()];
  let previousRight = Number.NEGATIVE_INFINITY;
  return BOARD_AREA_KEYS.map((key, index) => {
    const bounds = filled.get(key);
    if (bounds) return { key, bounds, empty: false };
    // 成果の右の、その区画の順番の所。前の空きの区画より右に置き、順を保つ。
    const slot = Math.max(0, index - 1);
    const empty = {
      x: Math.max(
        anchor.x +
          anchor.width +
          BOARD_EMPTY_AREA_GAP +
          slot * (BOARD_EMPTY_AREA_WIDTH + BOARD_EMPTY_AREA_GAP),
        previousRight + BOARD_EMPTY_AREA_GAP,
      ),
      y: anchor.y,
      width: BOARD_EMPTY_AREA_WIDTH,
      height,
    };
    for (;;) {
      const hit = taken.find((other) => overlaps(empty, other));
      if (!hit) break;
      empty.x = hit.x + hit.width + BOARD_EMPTY_AREA_GAP;
    }
    taken.push(empty);
    previousRight = empty.x + empty.width;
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
/** 名前の代わりに出す印の大きさ（地図の px）。 */
export const MINIMAP_LABEL_ICON_SIZE = 12;
/** 印と名前を並べるときの間（地図の px）。 */
export const MINIMAP_LABEL_GAP = 2;
/** 区画のボタンの枠と内側の余白の合計（片側、地図の px）。 */
const MINIMAP_AREA_INSET = 3;

/**
 * 地図の区画の名前の幅を、文字から見積もる（地図の px、text-xs の太字）。
 * 英字の大文字は 1 文字 8px を超えるので、切れないよう半角は広めに見る。
 */
export function minimapLabelWidth(name: string): number {
  // 名前の札の左右の余白（px-0.5）。
  let width = 4;
  for (const char of name)
    width += (char.codePointAt(0) ?? 0) < 0x100 ? 8.5 : 12;
  return width;
}

/**
 * 区画の名前を、区画の中に収まる形で出す。印と名前が並んで入れば両方、名前だけ入れば文字、
 * 入らなければ印、印も入らなければ出さない
 * （読み上げの名前はボタンに残る）。名前を区画の外へはみ出させず、隣の区画と重ねない。
 * box は地図の px での区画の大きさ。
 */
export function minimapLabelFit(
  name: string,
  box: { width: number; height: number },
): "both" | "text" | "icon" | "none" {
  const width = box.width - MINIMAP_AREA_INSET * 2;
  const height = box.height - MINIMAP_AREA_INSET * 2;
  if (
    height >= MINIMAP_LABEL_HEIGHT &&
    width >=
      MINIMAP_LABEL_ICON_SIZE + MINIMAP_LABEL_GAP + minimapLabelWidth(name)
  )
    return "both";
  if (height >= MINIMAP_LABEL_HEIGHT && width >= minimapLabelWidth(name))
    return "text";
  if (height >= MINIMAP_LABEL_ICON_SIZE && width >= MINIMAP_LABEL_ICON_SIZE)
    return "icon";
  return "none";
}
