// フリーボードを見たままの PDF・画像に書き出すときの、範囲と解像度の決め方。
// 重い描画は利用者のブラウザでするので、端末のキャンバスの上限に収める。

export type BoardExportFormat = "pdf" | "png";

export type BoardExportRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** 盤面の物のまわりに足す余白（板の座標）。影や枠が切れないようにする。 */
export const BOARD_EXPORT_PADDING = 40;

/** 画面で見るのと同じくらいくっきり読める倍率。 */
const PREFERRED_SCALE = 2;

/** iOS Safari のキャンバスの面積の上限（約 1,670 万画素）より少し下。 */
export const PNG_MAX_PIXELS = 16_000_000;
/** ブラウザのキャンバスの 1 辺の上限。 */
export const PNG_MAX_SIDE = 16_384;

/** PDF は区画に分けて描くので 1 枚の上限は受けないが、端末の記憶を使いすぎない総画素数にする。 */
export const PDF_MAX_PIXELS = 120_000_000;
/** PDF の区画 1 枚の 1 辺（画素）。どの端末のキャンバスにも収まる大きさ。 */
const PDF_TILE_PIXELS = 4_096;
/** 板の 1px を、画面と同じ 96dpi の大きさで用紙に置く（1px = 0.75pt）。 */
const PDF_POINTS_PER_PIXEL = 0.75;
/** PDF の閲覧ソフトが扱えるページの 1 辺の上限（pt）。 */
const PDF_MAX_PAGE_POINTS = 14_400;

/** 盤面に置いた物の外接矩形に、まわりの余白を足す。何も無ければ null。 */
export function boardExportBounds(
  rects: readonly BoardExportRect[],
): BoardExportRect | null {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    if (rect.width <= 0 || rect.height <= 0) continue;
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  if (!Number.isFinite(left)) return null;
  return {
    x: Math.floor(left - BOARD_EXPORT_PADDING),
    y: Math.floor(top - BOARD_EXPORT_PADDING),
    width: Math.ceil(right - left + BOARD_EXPORT_PADDING * 2),
    height: Math.ceil(bottom - top + BOARD_EXPORT_PADDING * 2),
  };
}

type Size = { width: number; height: number };

/** 画像 1 枚にする倍率。大きい盤面は端末のキャンバスに収まるまで下げる。 */
export function planPngExport(size: Size): { scale: number } {
  return {
    scale: Math.min(
      PREFERRED_SCALE,
      Math.sqrt(PNG_MAX_PIXELS / (size.width * size.height)),
      PNG_MAX_SIDE / Math.max(size.width, size.height),
    ),
  };
}

export type PdfExportPlan = {
  scale: number;
  /** 盤面の左上を原点にした区画（板の座標）。重ならず、隙間なく盤面を覆う。 */
  tiles: BoardExportRect[];
  /** 用紙の大きさ（pt）。盤面全体を 1 ページにする。 */
  page: Size;
};

/** PDF は区画ごとに描いて 1 ページに並べるので、画像 1 枚より細かく描ける。 */
export function planPdfExport(size: Size): PdfExportPlan {
  const scale = Math.min(
    PREFERRED_SCALE,
    Math.sqrt(PDF_MAX_PIXELS / (size.width * size.height)),
  );
  const tileSide = Math.floor(PDF_TILE_PIXELS / scale);
  const tiles: BoardExportRect[] = [];
  for (let y = 0; y < size.height; y += tileSide) {
    for (let x = 0; x < size.width; x += tileSide) {
      tiles.push({
        x,
        y,
        width: Math.min(tileSide, size.width - x),
        height: Math.min(tileSide, size.height - y),
      });
    }
  }
  const pointsPerPixel = Math.min(
    PDF_POINTS_PER_PIXEL,
    PDF_MAX_PAGE_POINTS / Math.max(size.width, size.height),
  );
  return {
    scale,
    tiles,
    page: {
      width: round2(size.width * pointsPerPixel),
      height: round2(size.height * pointsPerPixel),
    },
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
