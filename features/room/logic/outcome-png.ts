import type { AppLocale } from "@/contracts/app-locale";
import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_HEIGHT,
  NOTE_WIDTH,
} from "@/contracts/board";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  canvasToBlob,
  drawRoundedRect,
  prepareFont,
  wrapText,
} from "./canvas-drawing";
import { outcomeLabels, type RoomOutcome } from "./outcome-text";

const OUTPUT_SCALE = 2;

const PADDING = 32;
const NOTE_GAP = 16;
const NOTE_PADDING = 8;
const CONTENT_WIDTH = NOTE_WIDTH - NOTE_PADDING * 2;

const TITLE_FONT_SIZE = 24;
const TITLE_LINE_HEIGHT = 32;
const TITLE_TO_NOTES_GAP = 20;

const NOTE_LINE_HEIGHT = Math.ceil(NOTE_DEFAULT_FONT_SIZE * 1.5);

// 共有された画像からアプリへたどれるよう、下端に小さく名前とURLを入れる。
// 本文の邪魔をしないよう、DESIGN.md の最小サイズ（12px）と補足色（muted）にする。
const BRAND_TEXT = "Idea Boost ideaboost.dev";
const BRAND_FONT_SIZE = 12;
const BRAND_LINE_HEIGHT = 16;
// 付箋の影（下方向に最大14px程度）と重ならない間隔。
const NOTES_TO_BRAND_GAP = 20;
const BRAND_BOTTOM_PADDING = 16;
const BRAND_FALLBACK_COLOR = "#516079";
const NOTE_VERTICAL_RESERVE = 56;

const MAX_CANVAS_DIMENSION = 16_384;
const MAX_CANVAS_PIXELS = 16_000_000;

const NOTE_KEYS = ["issue", "hmw", "idea"] as const;

type RenderedNote = {
  title: string;
  titleLines: string[];
  bodyLines: string[];
  height: number;
};

/**
 * 1枚分の付箋の文字折り返しと高さを計算する。
 */
function prepareNote(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  title: string,
  content: string,
): RenderedNote {
  context.font = `700 ${NOTE_DEFAULT_FONT_SIZE}px ${fontFamily}`;
  const titleLines = wrapText(context, title, CONTENT_WIDTH);

  context.font = `400 ${NOTE_DEFAULT_FONT_SIZE}px ${fontFamily}`;
  const bodyLines = wrapText(context, content, CONTENT_WIDTH);

  // 既存StickyNoteの高さ計算を下限として利用する。
  // 実測幅による折り返しのほうが多い場合は、そちらを優先する。
  const existingHeight = getNoteHeight(
    `${title}\n${content}`,
    NOTE_DEFAULT_FONT_SIZE,
  );

  const measuredHeight =
    NOTE_VERTICAL_RESERVE +
    (titleLines.length + bodyLines.length) * NOTE_LINE_HEIGHT;

  return {
    title,
    titleLines,
    bodyLines,
    height: Math.max(NOTE_HEIGHT, existingHeight, measuredHeight),
  };
}

/**
 * 1枚の付箋をCanvasに描画する。
 */
function drawNote(
  context: CanvasRenderingContext2D,
  note: RenderedNote,
  fontFamily: string,
  x: number,
  y: number,
  height: number,
): void {
  const colors = NOTE_COLOR_STYLES.yellow;

  context.save();

  // 既存付箋を参考に、下方向へ落ちる紙の影を付ける。
  context.shadowColor = "rgba(15, 23, 31, 0.30)";
  context.shadowBlur = 8;
  context.shadowOffsetX = 0;
  context.shadowOffsetY = 6;

  context.fillStyle = colors.backgroundColor;
  drawRoundedRect(context, x, y, NOTE_WIDTH, height, 2);
  context.fill();

  context.restore();

  context.fillStyle = colors.foregroundColor;
  context.textAlign = "left";
  context.textBaseline = "top";

  // 付箋の見出し。
  context.font = `700 ${NOTE_DEFAULT_FONT_SIZE}px ${fontFamily}`;

  note.titleLines.forEach((line, index) => {
    context.fillText(
      line,
      x + NOTE_PADDING,
      y + NOTE_PADDING + index * NOTE_LINE_HEIGHT,
    );
  });

  // 付箋の本文。
  context.font = `400 ${NOTE_DEFAULT_FONT_SIZE}px ${fontFamily}`;

  const bodyTop = y + NOTE_PADDING + note.titleLines.length * NOTE_LINE_HEIGHT;

  note.bodyLines.forEach((line, index) => {
    context.fillText(
      line,
      x + NOTE_PADDING,
      bodyTop + index * NOTE_LINE_HEIGHT,
    );
  });
}

/**
 * 成果3件を横並びの付箋画像に変換する。
 *
 * 参加者情報や未共有メモは受け取らず、
 * RoomOutcomeの3項目だけを画像化する。見出しは表示言語（locale）に合わせる。
 */
export async function createOutcomePng(
  outcome: RoomOutcome,
  locale: AppLocale,
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("ブラウザでのみPNGを生成できます。");
  }

  const fontFamily = await prepareFont();

  // Canvasを作成し、文字幅を計測する。
  const measureCanvas = document.createElement("canvas");
  const measureContext = measureCanvas.getContext("2d");

  if (!measureContext) {
    throw new Error("Canvasを利用できません。");
  }

  const labels = outcomeLabels(locale, outcome.solo === true);
  // 決めていない課題・問い（フリーボードから決めた部屋）の付箋は描かない。
  const renderedNotes = NOTE_KEYS.flatMap((key) => {
    const content = outcome[key];
    return content === null
      ? []
      : [prepareNote(measureContext, fontFamily, labels[key], content)];
  });

  const canvasWidth =
    PADDING * 2 +
    NOTE_WIDTH * renderedNotes.length +
    NOTE_GAP * (renderedNotes.length - 1);

  const notesTop = PADDING + TITLE_LINE_HEIGHT + TITLE_TO_NOTES_GAP;
  const notesHeight = Math.max(...renderedNotes.map((note) => note.height));
  const brandTop = notesTop + notesHeight + NOTES_TO_BRAND_GAP;
  const canvasHeight = brandTop + BRAND_LINE_HEIGHT + BRAND_BOTTOM_PADDING;

  const pixelWidth = Math.ceil(canvasWidth * OUTPUT_SCALE);
  const pixelHeight = Math.ceil(canvasHeight * OUTPUT_SCALE);
  const totalPixels = pixelWidth * pixelHeight;

  // ブラウザのCanvas容量を超える画像は生成しない。
  if (
    pixelWidth > MAX_CANVAS_DIMENSION ||
    pixelHeight > MAX_CANVAS_DIMENSION ||
    totalPixels > MAX_CANVAS_PIXELS
  ) {
    throw new Error(
      "画像が大きすぎてPNGを生成できません。テキスト保存をご利用ください。",
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;

  try {
    const context = canvas.getContext("2d", { alpha: false });

    if (!context) {
      throw new Error("Canvasを利用できません。");
    }

    context.scale(OUTPUT_SCALE, OUTPUT_SCALE);

    const bodyStyle = getComputedStyle(document.body);
    const backgroundColor =
      bodyStyle.backgroundColor === "rgba(0, 0, 0, 0)"
        ? "#F8F7F2"
        : bodyStyle.backgroundColor;
    const foregroundColor = bodyStyle.color || "#0F172A";
    const brandColor =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--ib-color-muted")
        .trim() || BRAND_FALLBACK_COLOR;

    // 不透明な背景。
    context.fillStyle = backgroundColor;
    context.fillRect(0, 0, canvasWidth, canvasHeight);

    // タイトル。
    context.fillStyle = foregroundColor;
    context.font = `700 ${TITLE_FONT_SIZE}px ${fontFamily}`;
    context.textAlign = "left";
    context.textBaseline = "top";
    context.fillText(labels.title, PADDING, PADDING);

    // 3枚の付箋を横並びに描画する。本文の行数が違っても、一番高い付箋に
    // 高さをそろえて下端を一直線にする（英語の見出しは短く、1枚だけ低くなっていた）。
    renderedNotes.forEach((note, index) => {
      const x = PADDING + index * (NOTE_WIDTH + NOTE_GAP);
      drawNote(context, note, fontFamily, x, notesTop, notesHeight);
    });

    // 下端右寄せにアプリ名とURL。
    context.fillStyle = brandColor;
    context.font = `400 ${BRAND_FONT_SIZE}px ${fontFamily}`;
    context.textAlign = "right";
    context.textBaseline = "top";
    context.fillText(
      BRAND_TEXT,
      canvasWidth - PADDING,
      brandTop + (BRAND_LINE_HEIGHT - BRAND_FONT_SIZE) / 2,
    );

    const blob = await canvasToBlob(canvas);

    return blob;
  } finally {
    // 大きなCanvasのメモリを解放する。
    canvas.width = 0;
    canvas.height = 0;
  }
}
