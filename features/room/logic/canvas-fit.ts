import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { Note } from "@/features/notes";
import {
  CANVAS_FIT_PADDING,
  type CanvasBounds,
  type CanvasCamera,
  type CanvasFitInsets,
  type CanvasViewport,
  fitCanvasCamera,
} from "./canvas-camera";
import { getIdeaMapWorldLayout } from "./idea-value-feasibility-map";

// 盤面に入ったとき・全体表示のときに、どこからどこまでを、どれだけの余白で見せるか。

// スマホ縦で読める倍率から見せるときの、付箋・マップ面と画面の端の間（画面の px）。
export const CANVAS_READABLE_MARGIN = 8;

// 読める倍率で付箋の左上から見せるとき、一番上の付箋の上に残す、グループの名前の分の間（画面の px）。
const GROUP_NAME_SPACE = 40;

// 付箋のほかに、全体表示で見せたい板の上の物（成果から続けたルームの札など）。
/** 全体表示に入れる範囲。幅を省くと付箋の幅とみなす。 */
export type CanvasFitArea = {
  x: number;
  y: number;
  height: number;
  width?: number;
};
export const NO_FIT_AREAS: readonly CanvasFitArea[] = [];

// 最初の表示と全体表示だけの余白。共通の CANVAS_FIT_PADDING を付箋の外と画面の端に 2 つ重ねると
// 付箋が小さくなるので、ここだけ狭くする。選んだ物へ寄る表示などは CANVAS_FIT_PADDING のまま。
/** 付箋の外に残す余白（盤面の座標）。上は、グループの名前（2 行で 76 出る）が上の帯に掛からない広さにする。 */
const OVERVIEW_BOARD_PADDING = { top: 56, side: 40 };
/** 操作欄・画面の端との余白（画面の px）。 */
const OVERVIEW_SCREEN_PADDING = 16;

/** 最初の表示と全体表示で見せる範囲。 */
function overviewBounds(content: CanvasBounds): CanvasBounds {
  const { top, side } = OVERVIEW_BOARD_PADDING;
  return {
    x: content.x - side,
    y: content.y - top,
    width: content.width + side * 2,
    height: content.height + top + side,
  };
}

/** 付箋と札の全部が、操作欄を除いた範囲に入るカメラ。拡大は表示の 100% まで。 */
export function overviewCamera(
  content: CanvasBounds,
  size: CanvasViewport,
  insets: CanvasFitInsets | undefined,
  baseZoom: number,
): CanvasCamera | null {
  return fitCanvasCamera(
    overviewBounds(content),
    size,
    OVERVIEW_SCREEN_PADDING,
    insets,
    baseZoom,
    baseZoom,
  );
}

/** 付箋と札を囲む範囲。1 つも無ければ null。 */
export function notesBounds(
  notes: Note[],
  extra: readonly CanvasFitArea[] = [],
  padding = CANVAS_FIT_PADDING,
): CanvasBounds | null {
  const areas = [
    ...notes.map((note) => ({
      x: note.x,
      y: note.y,
      height: getNoteHeight(note.content, note.fontSize),
      width: NOTE_WIDTH,
    })),
    ...extra,
  ];
  if (areas.length === 0) return null;
  const minX = Math.min(...areas.map((area) => area.x));
  const minY = Math.min(...areas.map((area) => area.y));
  const maxX = Math.max(
    ...areas.map((area) => area.x + (area.width ?? NOTE_WIDTH)),
  );
  const maxY = Math.max(...areas.map((area) => area.y + area.height));
  return {
    x: minX - padding,
    y: minY - padding,
    width: maxX - minX + padding * 2,
    height: maxY - minY + padding * 2,
  };
}

// 幅いっぱいに合わせるときに、画面の端との間に残す余白（画面の px）。
const WIDTH_FIT_PADDING = 8;

/** 入った直後のカメラ。toWidth なら幅を優先し、縦は入る分だけを上端から見せる。 */
export function initialFitCamera(
  notes: Note[],
  areas: readonly CanvasFitArea[],
  toWidth: boolean,
  size: CanvasViewport,
  insets: CanvasFitInsets | undefined,
  baseZoom: number,
  readableZoom?: number,
): CanvasCamera | null {
  const content = notesBounds(notes, areas, 0);
  if (!content) return null;
  if (!toWidth) {
    const fit = overviewCamera(content, size, insets, baseZoom);
    if (!fit || readableZoom === undefined || fit.zoom >= readableZoom)
      return fit;
    // 全体を入れると付箋が読めない（スマホ縦）。読める倍率で、付箋の左上から見せる。
    return {
      zoom: readableZoom,
      x:
        (insets?.left ?? 0) + CANVAS_READABLE_MARGIN - content.x * readableZoom,
      y:
        (insets?.top ?? 0) +
        CANVAS_READABLE_MARGIN +
        GROUP_NAME_SPACE -
        content.y * readableZoom,
    };
  }
  const margin = WIDTH_FIT_PADDING * 2;
  const { width, height } = content;
  const freeWidth =
    size.width - (insets?.left ?? 0) - (insets?.right ?? 0) - margin;
  const freeHeight =
    size.height - (insets?.top ?? 0) - (insets?.bottom ?? 0) - margin;
  const zoom = Math.min(freeWidth / width, baseZoom);
  return fitCanvasCamera(
    {
      x: content.x,
      y: content.y,
      width,
      height: Math.min(height, freeHeight / zoom),
    },
    size,
    WIDTH_FIT_PADDING,
    insets,
    baseZoom,
    baseZoom,
  );
}

// 2軸マップの全体表示で、軸の外側に残す余白。周りの操作欄は insets で避ける。
export const IDEA_MAP_FIT_PADDING = 24;
// 2軸マップはボード上の決まった位置にあるので、画面の大きさに関係なく
// 軸まで含めたマップ全体を、周りの操作欄を除いた範囲へ収める。
export function fitIdeaMapCamera(
  viewport: {
    width: number;
    height: number;
  },
  sizeLevel: number,
  insets?: CanvasFitInsets,
): CanvasCamera | null {
  return fitCanvasCamera(
    getIdeaMapWorldLayout(sizeLevel).bounds,
    viewport,
    IDEA_MAP_FIT_PADDING,
    insets,
  );
}

/** 盤面の箱の大きさ。まだ画面に出ていなければ null。 */
export function viewportSize(element: HTMLDivElement): {
  width: number;
  height: number;
} | null {
  const rect = element.getBoundingClientRect();
  const width = rect.width || element.clientWidth;
  const height = rect.height || element.clientHeight;
  return width > 0 && height > 0 ? { width, height } : null;
}
