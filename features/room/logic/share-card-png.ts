import { NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  canvasToBlob,
  drawRoundedRect,
  prepareFont,
  wrapText,
} from "./canvas-drawing";

/** SNS・チャットのリンクカードで切れにくい横長の大きさ（OGP の推奨と同じ）。 */
export const SHARE_CARD_WIDTH = 1200;
export const SHARE_CARD_HEIGHT = 630;

export type ShareCardEntry = { label: string; text: string };

export type ShareCardContent = {
  /** 中身を載せなくても伝わる、前向きな一文。 */
  headline: string;
  /** アプリの紹介の一文。下端のアプリ名に添える。 */
  tagline: string;
  /** 本人が選んだ項目だけ。空ならルームの中身を何も載せない。 */
  entries: ShareCardEntry[];
};

// 画像はページの見た目に左右されないよう、DESIGN.md の値を直接使う。
const COLORS = {
  canvas: "#F8FBFE",
  ink: "#121D2F",
  muted: "#516079",
  primary: "#035EDE",
  line: "#DDE5F1",
};
const SITE_LABEL = "ideaboost.dev";

const PADDING = 64;
const CONTENT_WIDTH = SHARE_CARD_WIDTH - PADDING * 2;
const FOOTER_TOP = 548;
const NOTE_GAP = 24;
const NOTE_PADDING = 24;

/** 入りきらない行を省き、最後の行の末尾を「…」にする。 */
function clampLines(
  context: CanvasRenderingContext2D,
  lines: string[],
  maxLines: number,
  maxWidth: number,
): string[] {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 0 && context.measureText(`${last}…`).width > maxWidth) {
    last = Array.from(last).slice(0, -1).join("");
  }
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

function drawLines(
  context: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
): void {
  lines.forEach((line, index) => {
    context.fillText(line, x, y + index * lineHeight);
  });
}

function drawPaperNote(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  angle = 0,
): void {
  context.save();
  context.translate(x + width / 2, y + height / 2);
  context.rotate(angle);
  context.shadowColor = "rgba(15, 23, 31, 0.25)";
  context.shadowBlur = 12;
  context.shadowOffsetY = 8;
  context.fillStyle = color;
  drawRoundedRect(context, -width / 2, -height / 2, width, height, 4);
  context.fill();
  context.restore();
}

/** 中身を載せないとき：見出しを大きく置き、右に白紙の付箋を重ねて飾る。 */
function drawHeadlineOnly(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  content: ShareCardContent,
): void {
  const textWidth = 640;
  context.fillStyle = COLORS.ink;
  context.font = `800 64px ${fontFamily}`;
  const headlineLines = clampLines(
    context,
    wrapText(context, content.headline, textWidth),
    3,
    textWidth,
  );
  const headlineHeight = headlineLines.length * 84;
  const top = (FOOTER_TOP - headlineHeight) / 2 + 8;
  drawLines(context, headlineLines, PADDING, top, 84);

  const notes = [
    { color: NOTE_COLOR_STYLES.blue.backgroundColor, x: 780, y: 120, a: -0.1 },
    { color: NOTE_COLOR_STYLES.pink.backgroundColor, x: 900, y: 250, a: 0.08 },
    {
      color: NOTE_COLOR_STYLES.yellow.backgroundColor,
      x: 790,
      y: 300,
      a: -0.04,
    },
  ];
  for (const note of notes) {
    drawPaperNote(context, note.x, note.y, 220, 180, note.color, note.a);
  }
}

/** 選んだ項目を、付箋として横に並べる。 */
function drawEntries(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  content: ShareCardContent,
): void {
  context.fillStyle = COLORS.ink;
  context.font = `800 44px ${fontFamily}`;
  const [headline] = clampLines(
    context,
    wrapText(context, content.headline, CONTENT_WIDTH),
    1,
    CONTENT_WIDTH,
  );
  context.fillText(headline, PADDING, PADDING);

  const count = content.entries.length;
  const noteTop = 152;
  const noteHeight = FOOTER_TOP - noteTop - 40;
  const noteWidth = (CONTENT_WIDTH - NOTE_GAP * (count - 1)) / count;
  const bodySize = count === 1 ? 40 : count === 2 ? 32 : 26;
  const bodyLineHeight = Math.round(bodySize * 1.45);
  const labelSize = 22;
  const labelLineHeight = 32;
  const textWidth = noteWidth - NOTE_PADDING * 2;
  const colors = NOTE_COLOR_STYLES.yellow;

  content.entries.forEach((entry, index) => {
    const x = PADDING + index * (noteWidth + NOTE_GAP);
    drawPaperNote(
      context,
      x,
      noteTop,
      noteWidth,
      noteHeight,
      colors.backgroundColor,
    );

    context.fillStyle = colors.foregroundColor;
    context.font = `700 ${labelSize}px ${fontFamily}`;
    const [label] = clampLines(
      context,
      wrapText(context, entry.label, textWidth),
      1,
      textWidth,
    );
    context.fillText(label, x + NOTE_PADDING, noteTop + NOTE_PADDING);

    context.font = `700 ${bodySize}px ${fontFamily}`;
    const bodyTop = noteTop + NOTE_PADDING + labelLineHeight + 12;
    const maxLines = Math.max(
      1,
      Math.floor(
        (noteTop + noteHeight - NOTE_PADDING - bodyTop) / bodyLineHeight,
      ),
    );
    const bodyLines = clampLines(
      context,
      wrapText(context, entry.text, textWidth),
      maxLines,
      textWidth,
    );
    drawLines(context, bodyLines, x + NOTE_PADDING, bodyTop, bodyLineHeight);
  });
}

/**
 * SNS・チャットに貼る共有カード（1200×630）を端末の中で描く。
 *
 * サーバーへは何も送らない。参加者の名前・ルーム名・票は受け取らず、
 * 本人が選んだ項目（entries）だけを載せる。
 */
export async function createShareCardPng(
  content: ShareCardContent,
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("ブラウザでのみ共有カードを作れます。");
  }

  const fontFamily = await prepareFont();
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;

  try {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvasを利用できません。");

    context.fillStyle = COLORS.canvas;
    context.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
    context.textAlign = "left";
    context.textBaseline = "top";

    if (content.entries.length === 0) {
      drawHeadlineOnly(context, fontFamily, content);
    } else {
      drawEntries(context, fontFamily, content);
    }

    // 下端：アプリ名と紹介の一文、右に URL。
    context.fillStyle = COLORS.line;
    context.fillRect(PADDING, FOOTER_TOP, CONTENT_WIDTH, 2);
    const footerTextTop = FOOTER_TOP + 24;
    context.fillStyle = COLORS.primary;
    context.font = `800 30px ${fontFamily}`;
    context.fillText("Idea Boost", PADDING, footerTextTop);
    const brandWidth = context.measureText("Idea Boost").width;
    context.fillStyle = COLORS.muted;
    context.font = `400 24px ${fontFamily}`;
    context.fillText(
      content.tagline,
      PADDING + brandWidth + 20,
      footerTextTop + 4,
    );
    context.textAlign = "right";
    context.fillText(SITE_LABEL, SHARE_CARD_WIDTH - PADDING, footerTextTop + 4);

    return await canvasToBlob(canvas);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
