// ストーリーボードを、端末の中で 1 枚の PNG に描く。サーバーには送らない。
import {
  canvasToBlob,
  drawRoundedRect,
  prepareFont,
  wrapText,
} from "./canvas-drawing";
import { clampLines } from "./follow-through-tools";

const OUTPUT_SCALE = 2;
const PADDING = 32;
const GAP = 16;
const PANEL_WIDTH = 280;
const PANEL_HEIGHT = 220;
const PANEL_PADDING = 16;
const TITLE_FONT_SIZE = 24;
const TITLE_LINE_HEIGHT = 32;
const TITLE_GAP = 20;
const LABEL_FONT_SIZE = 14;
const LABEL_LINE_HEIGHT = 20;
const BODY_FONT_SIZE = 16;
const BODY_LINE_HEIGHT = 24;
const BODY_MAX_LINES = Math.floor(
  (PANEL_HEIGHT - PANEL_PADDING * 2 - LABEL_LINE_HEIGHT - 8) / BODY_LINE_HEIGHT,
);
const BRAND_TEXT = "Idea Boost ideaboost.dev";
const BRAND_FONT_SIZE = 12;
const BRAND_LINE_HEIGHT = 16;
const BRAND_GAP = 16;

/** 6 コマは 3 列 × 2 段、7〜8 コマは 4 列 × 2 段。 */
export function storyboardColumns(count: number): number {
  return count > 6 ? 4 : 3;
}

function token(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

/** 見出しとコマだけを描く。書いた人・ルーム・付箋の ID は受け取らない。 */
export async function createStoryboardPng({
  title,
  panels,
  panelLabel,
}: {
  title: string;
  panels: readonly string[];
  panelLabel: (number: number) => string;
}): Promise<Blob> {
  const fontFamily = await prepareFont();
  const columns = storyboardColumns(panels.length);
  const rows = Math.ceil(panels.length / columns);
  const width = PADDING * 2 + PANEL_WIDTH * columns + GAP * (columns - 1);
  const panelsTop = PADDING + TITLE_LINE_HEIGHT + TITLE_GAP;
  const brandTop =
    panelsTop + PANEL_HEIGHT * rows + GAP * (rows - 1) + BRAND_GAP;
  const height = brandTop + BRAND_LINE_HEIGHT + PADDING / 2;

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * OUTPUT_SCALE);
  canvas.height = Math.ceil(height * OUTPUT_SCALE);
  try {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvasを利用できません。");
    context.scale(OUTPUT_SCALE, OUTPUT_SCALE);
    const body = getComputedStyle(document.body);
    const background =
      body.backgroundColor && body.backgroundColor !== "rgba(0, 0, 0, 0)"
        ? body.backgroundColor
        : "white";
    const foreground = body.color || "black";
    const muted = token("--ib-color-muted") || foreground;
    const line = token("--ib-color-line") || muted;
    const card = token("--ib-color-surface") || "white";

    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.textAlign = "left";
    context.textBaseline = "top";
    context.fillStyle = foreground;
    context.font = `700 ${TITLE_FONT_SIZE}px ${fontFamily}`;
    context.fillText(
      clampLines(
        wrapText(context, title, width - PADDING * 2),
        1,
        width - PADDING * 2,
        (text) => context.measureText(text).width,
      )[0] ?? "",
      PADDING,
      PADDING,
    );

    const textWidth = PANEL_WIDTH - PANEL_PADDING * 2;
    panels.forEach((text, index) => {
      const x = PADDING + (index % columns) * (PANEL_WIDTH + GAP);
      const y = panelsTop + Math.floor(index / columns) * (PANEL_HEIGHT + GAP);
      drawRoundedRect(context, x, y, PANEL_WIDTH, PANEL_HEIGHT, 12);
      context.fillStyle = card;
      context.fill();
      context.strokeStyle = line;
      context.lineWidth = 1;
      context.stroke();

      context.fillStyle = muted;
      context.font = `700 ${LABEL_FONT_SIZE}px ${fontFamily}`;
      context.fillText(
        panelLabel(index + 1),
        x + PANEL_PADDING,
        y + PANEL_PADDING,
      );

      context.fillStyle = foreground;
      context.font = `400 ${BODY_FONT_SIZE}px ${fontFamily}`;
      const lines = clampLines(
        wrapText(context, text, textWidth),
        BODY_MAX_LINES,
        textWidth,
        (value) => context.measureText(value).width,
      );
      lines.forEach((value, lineIndex) => {
        context.fillText(
          value,
          x + PANEL_PADDING,
          y +
            PANEL_PADDING +
            LABEL_LINE_HEIGHT +
            8 +
            lineIndex * BODY_LINE_HEIGHT,
        );
      });
    });

    context.fillStyle = muted;
    context.font = `400 ${BRAND_FONT_SIZE}px ${fontFamily}`;
    context.textAlign = "right";
    context.fillText(BRAND_TEXT, width - PADDING, brandTop);
    return await canvasToBlob(canvas);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
