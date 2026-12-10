import {
  BOARD_IMAGE_MAX_SIZE,
  BOARD_IMAGE_MIN_SIZE,
  type BoardImage,
  type BoardImagePlacement,
} from "@/contracts/board-image";

export type BoardRect = { x: number; y: number; width: number; height: number };

// 置いたときの長い辺（盤面の座標）。付箋 2 枚ほどの幅にして、板の上で見分けられる大きさにする。
const DISPLAY_LONG_SIDE = 480;
// 見えている所の縁と、ほかの物との間に空ける幅。
const MARGIN = 24;
// 「横に並べる」の画面どうしの間。
const ROW_GAP = 32;
// 空きを探す刻み。
const STEP = 24;

function clampSize(value: number): number {
  return Math.min(
    BOARD_IMAGE_MAX_SIZE,
    Math.max(BOARD_IMAGE_MIN_SIZE, Math.round(value)),
  );
}

/** 画像の元の大きさから、板の上での大きさを決める（縦横の比を保つ）。 */
export function boardImageDisplaySize(
  naturalWidth: number,
  naturalHeight: number,
): { width: number; height: number } {
  const scale = DISPLAY_LONG_SIDE / Math.max(1, naturalWidth, naturalHeight);
  return {
    width: clampSize(naturalWidth * scale),
    height: clampSize(naturalHeight * scale),
  };
}

function overlaps(a: BoardRect, b: BoardRect): boolean {
  return (
    a.x < b.x + b.width + MARGIN &&
    b.x < a.x + a.width + MARGIN &&
    a.y < b.y + b.height + MARGIN &&
    b.y < a.y + a.height + MARGIN
  );
}

/**
 * 貼った人の見えている所の中で、付箋・画面と重ならない所へ、渡した順に置く。
 * 上の行から左詰めに空きを探し、空きが無ければ見えている所の真ん中に置く（重なってもよい）。
 */
export function placeBoardImages(
  sizes: readonly { width: number; height: number }[],
  area: BoardRect,
  obstacles: readonly BoardRect[],
): BoardRect[] {
  const taken = [...obstacles];
  return sizes.map((size) => {
    const maxX = area.x + area.width - size.width - MARGIN;
    const maxY = area.y + area.height - size.height - MARGIN;
    let found: BoardRect | null = null;
    for (let y = area.y + MARGIN; y <= maxY && !found; y += STEP)
      for (let x = area.x + MARGIN; x <= maxX; x += STEP) {
        const rect = { x, y, ...size };
        if (!taken.some((other) => overlaps(rect, other))) {
          found = rect;
          break;
        }
      }
    const rect = found ?? {
      x: Math.round(area.x + Math.max(0, (area.width - size.width) / 2)),
      y: Math.round(area.y + Math.max(0, (area.height - size.height) / 2)),
      ...size,
    };
    taken.push(rect);
    return rect;
  });
}

// 並べた列を下へずらして空きを探す回数の上限。見つからなければ元の高さのまま並べる。
const ARRANGE_SEARCH_LIMIT = 200;

/**
 * 選んだ画面を、左にある順に横 1 列へ並べる。高さはいちばん左の画面にそろえ（縦横の比は保つ）、
 * 間を同じにする。位置の基準もいちばん左の画面。
 * 並べた列が決めた札・付箋・ほかの画面（obstacles）に重なるなら、重ならない所まで列ごと下へずらす。
 */
export function arrangeBoardImagesInRow(
  images: readonly BoardImage[],
  obstacles: readonly (BoardRect & { id?: string })[] = [],
): BoardImagePlacement[] {
  const ordered = [...images].sort((a, b) => a.x - b.x || a.y - b.y);
  const first = ordered[0];
  if (!first) return [];
  const height = first.height;
  let x = first.x;
  const row = ordered.map((image) => {
    const width = clampSize((image.width / image.height) * height);
    const placement = { imageId: image.id, x, y: first.y, width, height };
    x += width + ROW_GAP;
    return placement;
  });
  const chosen = new Set(ordered.map((image) => image.id));
  const others = obstacles.filter(
    (other) => other.id === undefined || !chosen.has(other.id),
  );
  const hits = (dy: number) =>
    row.some((placement) =>
      others.some((other) =>
        overlaps({ ...placement, y: placement.y + dy }, other),
      ),
    );
  for (let i = 0; i < ARRANGE_SEARCH_LIMIT; i++) {
    const dy = i * STEP;
    if (!hits(dy))
      return row.map((placement) => ({ ...placement, y: placement.y + dy }));
  }
  return row;
}
