import { placeBoardImageRow, placeBoardImages } from "./board-image-layout";
import {
  BOARD_AREA_PADDING,
  BOARD_EMPTY_AREA_GAP,
  unionBounds,
} from "./board-minimap";
import type { CanvasBounds } from "./canvas-camera";
import {
  PRD_CARD_DEFAULT_HEIGHT,
  PRD_CARD_DEFAULT_WIDTH,
  PRD_CARD_PLACED_HEIGHT,
} from "./prd-card-size";

// 続きの盤面で、成果の物の下に敷く台紙と、そのそばに置く次の道の札の置き場所。
// 台紙は中の物に合わせて伸び縮みし、人は動かさない。札は盤面の物として台紙のすぐ下に横 1 段に並ぶ。

/** 次の道。持って帰る（保存・共有）、モックアップを考える、PRD を作る。 */
export const NEXT_PATH_KEYS = ["take", "mockup", "prd"] as const;
export type NextPathKey = (typeof NEXT_PATH_KEYS)[number];
export type NextPathTag = { key: NextPathKey; bounds: CanvasBounds };

/** 札の大きさ・間・台紙からの離れ（板の座標）。 */
export const NEXT_PATH_MAX_WIDTH = 280;
export const NEXT_PATH_HEIGHT = 72;
export const NEXT_PATH_GAP = 8;
export const NEXT_PATH_OFFSET = 12;
// 札の段をよけて置いたカードと段の間（板の座標）。
const BESIDE_TAGS_GAP = 40;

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

function contains(outer: CanvasBounds, inner: CanvasBounds): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/**
 * 台紙のすぐ下に、決めた札の幅で横 1 段に並べる札。使い始めた道の札も消さず、3 つとも残す。
 * 盤面に何が置かれても場所を変えず、後から置く物のほうがよける（nextPathClearArea・besideTagsX）。
 */
export function nextPathTags(
  rim: CanvasBounds,
  decisionRects: readonly CanvasBounds[],
): NextPathTag[] {
  const over = outcomeRimBounds(decisionRects) ?? rim;
  const gaps = NEXT_PATH_GAP * (NEXT_PATH_KEYS.length - 1);
  const width = Math.min(
    NEXT_PATH_MAX_WIDTH,
    (over.width - gaps) / NEXT_PATH_KEYS.length,
  );
  return NEXT_PATH_KEYS.map((key, index) => ({
    key,
    bounds: {
      x: over.x + index * (width + NEXT_PATH_GAP),
      y: rim.y + rim.height + NEXT_PATH_OFFSET,
      width,
      height: NEXT_PATH_HEIGHT,
    },
  }));
}

/** 頼んだカードの置き場所が札の段にかかるなら、段の右へずらした x。かからなければそのまま。 */
export function besideTagsX(
  spot: { x: number; y: number },
  size: { width: number; height: number },
  tags: readonly CanvasBounds[],
): number {
  const row = unionBounds(tags);
  if (!row || !overlaps({ ...spot, ...size }, row)) return spot.x;
  return Math.round(row.x + row.width + BESIDE_TAGS_GAP);
}

/**
 * 新しいふきだしを置く範囲。見えている所（area）から、台紙と札の段を除いた四方のうち、空きのある広い所を返す。
 * どこにも入らなければ札の段だけを除き、それでも入らなければ見えている所のまま。
 */
export function nextPathClearArea(
  area: CanvasBounds,
  rim: CanvasBounds | null,
  tags: readonly CanvasBounds[],
  note: { width: number; height: number },
  taken: readonly CanvasBounds[],
): CanvasBounds {
  const row = unionBounds(tags);
  if (!rim || !row) return area;
  for (const block of [unionBounds([rim, row]) ?? row, row]) {
    if (!overlaps(area, block)) return area;
    const right = block.x + block.width;
    const bottom = block.y + block.height;
    const sides = [
      { ...area, width: block.x - area.x },
      { ...area, x: right, width: area.x + area.width - right },
      { ...area, height: block.y - area.y },
      { ...area, y: bottom, height: area.y + area.height - bottom },
    ]
      .filter((side) => side.width >= note.width && side.height >= note.height)
      .sort((a, b) => b.width * b.height - a.width * a.height);
    const roomy = sides.find((side) => {
      const [spot] = placeBoardImages([note], side, taken);
      return spot && !taken.some((other) => overlaps(spot, other));
    });
    const side = roomy ?? (block === row ? sides[0] : undefined);
    if (side) return side;
  }
  return area;
}

/**
 * 成果を見ているまま貼った画面の置き場所。見えている所（area）に空きがあればそこ、無ければ成果のとなり。
 * PC は画面案の並びの右（まだ無ければ成果の右）、スマホ縦は指で送れば続きが見えるよう下に置く。
 */
export function outcomeImageArea(
  sizes: readonly { width: number; height: number }[],
  area: CanvasBounds,
  outcome: readonly CanvasBounds[],
  mockups: readonly CanvasBounds[],
  obstacles: readonly CanvasBounds[],
  below: boolean,
): CanvasBounds {
  const block = unionBounds(outcome);
  const row = unionBounds(placeBoardImageRow(sizes, area, obstacles));
  if (!block || !row || !overlaps(area, block) || contains(area, row))
    return area;
  const beside = unionBounds(mockups);
  const spot = {
    x: beside
      ? beside.x + beside.width + BESIDE_TAGS_GAP
      : block.x + block.width + BOARD_EMPTY_AREA_GAP,
    y: beside?.y ?? block.y,
    width: row.width,
    height: row.height,
  };
  if (below) {
    spot.x = block.x + (block.width - row.width) / 2;
    spot.y = block.y + block.height + BESIDE_TAGS_GAP;
  }
  for (;;) {
    const hit = obstacles.find((other) => overlaps(spot, other));
    if (!hit) return spot;
    if (below) spot.y = hit.y + hit.height + BESIDE_TAGS_GAP;
    else spot.x = hit.x + hit.width + BESIDE_TAGS_GAP;
  }
}

/**
 * 企画書の札を置く所。渡した範囲を順に見て、札の頭が入り、下へ伸びてもほかの物に重ならない所を返す。
 * どの範囲にも空きが無ければ、最後の範囲から、重ならない所まで右へずらす（重ねて隠さない）。
 */
export function prdCardSpot(
  areas: readonly CanvasBounds[],
  obstacles: readonly CanvasBounds[],
): { x: number; y: number } | null {
  const size = {
    width: PRD_CARD_DEFAULT_WIDTH,
    height: PRD_CARD_DEFAULT_HEIGHT,
  };
  // 札が頭より下へ伸びる分だけ、避ける物を上へ広げて探す。
  const growth = PRD_CARD_PLACED_HEIGHT - PRD_CARD_DEFAULT_HEIGHT;
  const taken = obstacles.map((rect) => ({
    ...rect,
    y: rect.y - growth,
    height: rect.height + growth,
  }));
  const hitOf = (spot: CanvasBounds) =>
    taken.find((other) => overlaps(spot, other));
  const spots = areas.flatMap((area) => placeBoardImages([size], area, taken));
  const free = spots.find((spot) => !hitOf(spot));
  if (free) return free;
  const last = spots.at(-1);
  if (!last) return null;
  const spot = { ...last };
  for (;;) {
    const hit = hitOf(spot);
    if (!hit) return spot;
    spot.x = hit.x + hit.width + BESIDE_TAGS_GAP;
  }
}

/** スマホ縦で成果を開いた直後に、幅いっぱいに合わせる範囲。決めた札の台紙と、その下の道の札。 */
export function phoneOutcomeFitBounds(
  decisionRects: readonly CanvasBounds[],
  tags: readonly NextPathTag[],
): CanvasBounds | null {
  const rim = outcomeRimBounds(decisionRects);
  return rim && unionBounds([rim, ...tags.map((tag) => tag.bounds)]);
}
