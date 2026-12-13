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

// 画面の HTML を描く幅。Stitch のスマホの枠（390）と PC の枠（1280）。
const PHONE_WIDTH = 390;
const DESKTOP_WIDTH = 1280;
const PHONE_HEIGHT = 884;
const DESKTOP_HEIGHT = 1024;
// 板の上での画面の HTML の長い辺。画像より大きくし、文字が読める大きさにする。
const HTML_DISPLAY_LONG_SIDE = 640;
// 狭い枠に収める書き方（max-w-md など）。スマホの画面の手がかり。
const NARROW_FRAME = /\bmax-w-(xs|sm|md|lg|\[(\d{3})px\])(?![\w-])/;
// 幅で組み方を変える書き方（lg:grid-cols-3 など）。PC の画面の手がかり。
const WIDE_BREAKPOINT = /\b(lg|xl|2xl):[a-z]/;

/**
 * 画面の HTML を描く大きさ（ブラウザの窓の幅と高さ）。Stitch が書く `data-stitch-vh` の高さを使い、
 * 狭い枠に収めていて幅の切り替えが無ければスマホ、そうでなければ PC の幅にする。
 */
export function htmlScreenViewport(html: string): {
  width: number;
  height: number;
} {
  // 見るのは <body> から。焼き固めると <head> に Tailwind が書いた CSS（.max-w-md など）が入り、
  // 焼き固める前と違う手がかりを拾ってしまうため。
  const bodyAt = html.search(/<body[\s>]/i);
  const scope = (bodyAt < 0 ? html : html.slice(bodyAt)).slice(0, 200_000);
  // Stitch の枠のタグ（data-stitch-vh を持つ）。正規表現の後戻りを使わず、前後の < と > で切る。
  const mark = scope.indexOf("data-stitch-vh=");
  const frame =
    mark < 0
      ? ""
      : scope
          .slice(
            Math.max(0, scope.lastIndexOf("<", mark)),
            scope.indexOf(">", mark) + 1 || scope.length,
          )
          .slice(0, 2000);
  const declared = /min-h-\[(\d{3,4})px\]/.exec(frame)?.[1];
  const narrow = NARROW_FRAME.exec(frame || scope);
  const narrowPx = narrow?.[2] ? Number(narrow[2]) : null;
  const phone =
    (narrow !== null && (narrowPx === null || narrowPx <= 600)) ||
    !WIDE_BREAKPOINT.test(scope);
  const fallback = phone ? PHONE_HEIGHT : DESKTOP_HEIGHT;
  const height = declared
    ? Math.min(2000, Math.max(480, Number(declared)))
    : fallback;
  return { width: phone ? PHONE_WIDTH : DESKTOP_WIDTH, height };
}

/** 画面の HTML の、板の上での大きさ（縦横の比を保つ）。 */
export function htmlScreenDisplaySize(viewport: {
  width: number;
  height: number;
}): { width: number; height: number } {
  const scale =
    HTML_DISPLAY_LONG_SIDE / Math.max(1, viewport.width, viewport.height);
  return {
    width: clampSize(viewport.width * scale),
    height: clampSize(viewport.height * scale),
  };
}

/**
 * 板に置いた画面の HTML のカードから、描く窓の大きさを戻す。幅は HTML から決めた物（htmlScreenViewport）を使い、
 * 分からないときだけ、縦長ならスマホ、横長なら PC の幅にする。高さはカードの縦横の比から決める。
 */
export function viewportOfHtmlCard(
  card: { width: number; height: number },
  viewportWidth?: number,
): {
  width: number;
  height: number;
} {
  const width =
    viewportWidth ?? (card.width < card.height ? PHONE_WIDTH : DESKTOP_WIDTH);
  return { width, height: Math.round((width * card.height) / card.width) };
}

/**
 * 一度に貼った画面を、横 1 列にまとめて置く。まず見えている所の真ん中を試し、
 * ふさがっていれば列を 1 つの塊として空きを探す（placeBoardImages と同じ探し方）。
 */
export function placeBoardImageRow(
  sizes: readonly { width: number; height: number }[],
  area: BoardRect,
  obstacles: readonly BoardRect[],
): BoardRect[] {
  if (sizes.length === 0) return [];
  const rowWidth =
    sizes.reduce((sum, size) => sum + size.width, 0) +
    ROW_GAP * (sizes.length - 1);
  const rowHeight = Math.max(...sizes.map((size) => size.height));
  const centered = {
    x: Math.round(area.x + (area.width - rowWidth) / 2),
    y: Math.round(area.y + (area.height - rowHeight) / 2),
    width: rowWidth,
    height: rowHeight,
  };
  const free = (rect: BoardRect) =>
    !obstacles.some((other) => overlaps(rect, other));
  let start: BoardRect = centered;
  if (!free(centered)) {
    const [found] = placeBoardImages(
      [{ width: rowWidth, height: rowHeight }],
      area,
      obstacles,
    );
    if (found && free(found)) start = found;
    // 見えている所に空きが無ければ、重ならない所まで列ごと下へずらす（重ねて隠さない）。
    else
      for (let i = 1; i <= ARRANGE_SEARCH_LIMIT; i++) {
        const lower = { ...centered, y: centered.y + i * STEP };
        if (free(lower)) {
          start = lower;
          break;
        }
      }
  }
  let x = start.x;
  return sizes.map((size) => {
    const rect = { x, y: start.y, ...size };
    x += size.width + ROW_GAP;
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
