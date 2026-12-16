import { BOARD_AREA_PADDING, unionBounds } from "./board-minimap";
import type { CanvasBounds } from "./canvas-camera";

// 続きの盤面で、成果の物の下に敷く台紙と、そのそばに置く次の道の札の置き場所。
// 台紙は中の物に合わせて伸び縮みし、人は動かさない。札は盤面の物として台紙の右に縦に並ぶ。

/** 次の道。持って帰る（保存・共有）、モックアップを考える、PRD を作る。 */
export const NEXT_PATH_KEYS = ["take", "mockup", "prd"] as const;
export type NextPathKey = (typeof NEXT_PATH_KEYS)[number];
export type NextPathTag = { key: NextPathKey; bounds: CanvasBounds };

/** 札の大きさ・間・台紙からの離れ（板の座標）。 */
export const NEXT_PATH_WIDTH = 280;
export const NEXT_PATH_HEIGHT = 72;
export const NEXT_PATH_GAP = 16;
export const NEXT_PATH_OFFSET = 32;

/** 台紙の範囲。地図の「成果」の区画と同じだけ広げる。成果の物が無ければ null。 */
export function outcomeRimBounds(
  rects: readonly CanvasBounds[],
): CanvasBounds | null {
  const bounds = unionBounds(rects);
  if (!bounds) return null;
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
 * 台紙のそばに並べる札。使い始めた道の札も消さず、3 つとも残す（もう 1 つ画面を考える・PRD へ戻る入口）。
 * ふだんは台紙の右に縦に並べ、右に画面などの物が置かれていたら左へ、左右ともふさがっていたら下に横に並べる。
 * 札が物の下に隠れて押せなくならないようにする。
 */
export function nextPathTags(
  rim: CanvasBounds,
  obstacles: readonly CanvasBounds[] = [],
): NextPathTag[] {
  const step = (index: number) => index * (NEXT_PATH_HEIGHT + NEXT_PATH_GAP);
  const column = (x: number) =>
    NEXT_PATH_KEYS.map((key, index) => ({
      key,
      bounds: {
        x,
        y: rim.y + step(index),
        width: NEXT_PATH_WIDTH,
        height: NEXT_PATH_HEIGHT,
      },
    }));
  const row = NEXT_PATH_KEYS.map((key, index) => ({
    key,
    bounds: {
      x: rim.x + index * (NEXT_PATH_WIDTH + NEXT_PATH_GAP),
      y: rim.y + rim.height + NEXT_PATH_OFFSET,
      width: NEXT_PATH_WIDTH,
      height: NEXT_PATH_HEIGHT,
    },
  }));
  const candidates = [
    column(rim.x + rim.width + NEXT_PATH_OFFSET),
    column(rim.x - NEXT_PATH_OFFSET - NEXT_PATH_WIDTH),
  ];
  return (
    candidates.find((tags) =>
      tags.every(
        (tag) => !obstacles.some((obstacle) => overlaps(tag.bounds, obstacle)),
      ),
    ) ?? row
  );
}

// 札の列と区画がこれより近ければ、隣どうしとみなす（板の座標）。
const TAG_NEIGHBOR_GAP = 400;

/**
 * 地図の区画へ寄せる範囲。区画のすぐ左に次の道の札が並んでいれば札も含め、
 * 札を画面の端（左の道具の列の下）で半分に切らない。離れていれば区画だけ。
 */
export function areaFitBounds(
  area: CanvasBounds,
  tags: readonly NextPathTag[],
): CanvasBounds {
  const column = unionBounds(tags.map((tag) => tag.bounds));
  if (!column) return area;
  const gap = area.x - (column.x + column.width);
  const overlapsVertically =
    column.y < area.y + area.height && area.y < column.y + column.height;
  if (gap < 0 || gap > TAG_NEIGHBOR_GAP || !overlapsVertically) return area;
  return unionBounds([area, column]) ?? area;
}
