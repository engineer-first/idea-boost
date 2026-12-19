import {
  canvasToBlob,
  drawRoundedRect,
  prepareFont,
  wrapText,
} from "./canvas-drawing";

/** 決まったアイデアのカードの中身。人の名前は受け取らない。 */
export type DecidedCardContent = {
  idea: string;
  /** ルームのテーマ。決めていなければ null。 */
  theme: string | null;
  /** 日付・人数・付箋の枚数の短い文。 */
  meta: readonly string[];
  /** 盤面にあった付箋の色。決めた 1 枚だけ光らせる。 */
  notes: readonly { color: string; decided: boolean }[];
  /** はんこの文字。 */
  stamp: string;
};

/** landscape：PC・タブレット / portrait：スマホ縦。画面に出す券と外へ出す画像は同じ絵にする。 */
export type DecidedCardShape = "landscape" | "portrait";

const NOTCH = 13;

type CardGeometry = {
  width: number;
  height: number;
  /** 切り取り線の位置（landscape は左から、portrait は上から）。 */
  split: number;
  /** 切り取り線の両端を抜く半円の半径。 */
  notch: number;
  /** 外へ出す画像の大きさと、その中の券の倍率。 */
  image: { width: number; height: number; scale: number };
};

export const DECIDED_CARD_GEOMETRY: Record<DecidedCardShape, CardGeometry> = {
  landscape: {
    width: 560,
    height: 304,
    split: 381,
    notch: NOTCH,
    image: { width: 1200, height: 675, scale: 1.75 },
  },
  portrait: {
    width: 300,
    height: 430,
    split: 290,
    notch: NOTCH,
    image: { width: 1080, height: 1350, scale: 2.7 },
  },
};

// 画像はページの見た目に左右されないよう、DESIGN.md の値を直接使う。
const COLORS = {
  blueTop: "#1C6FF0",
  blue: "#035EDE",
  blueBottom: "#0049B4",
  white: "#FFFFFF",
  backdropTop: "#F1F7FF",
  backdropBottom: "#D7E7FD",
  shadow: "rgba(18, 29, 47, 0.28)",
  win: "#FFCF4A",
};
const PADDING = 28;
const CORNER = 18;
const SITE_LABEL = "ideaboost.dev";

const GRID = { columns: 6, rows: 5, width: 18, height: 14, gap: 5 };
const GRID_WIDTH = GRID.columns * (GRID.width + GRID.gap) - GRID.gap;
const GRID_HEIGHT = GRID.rows * (GRID.height + GRID.gap) - GRID.gap;
const GRID_LIMIT = GRID.columns * GRID.rows;

// 行の頭に置かない文字（句読点・閉じ括弧・小書き・長音）と、前の語に付くひらがな（助詞など）。
const NO_LINE_START =
  /^[、。，．・：；！？!?,.:;)\]）］」』】〉》ー〜…ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/;
const PARTICLE =
  /^(?:(?![おご])[ぁ-ん]|から|まで|より|だけ|など|する|した|して|しない|ない|んで)$/;
// 行の終わりに残さない文字（開き括弧）。次の語に付ける。
const NO_LINE_END = /[「『（(［[【〈《]$/;

function splitWords(text: string, fits: (phrase: string) => boolean): string[] {
  if (typeof Intl.Segmenter !== "function") return Array.from(text);
  const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
  const words: string[] = [];
  // 「…」は名前のことが多いので、1 行に入るならひとまとまりのまま送る。
  for (const part of text.split(/(「[^「」]*」)/)) {
    const segments =
      part.startsWith("「") && fits(part)
        ? [part]
        : Array.from(segmenter.segment(part), ({ segment }) => segment);
    for (const segment of segments) {
      if (
        words.length > 0 &&
        (NO_LINE_START.test(segment) ||
          PARTICLE.test(segment) ||
          NO_LINE_END.test(words[words.length - 1]))
      )
        words[words.length - 1] += segment;
      else words.push(segment);
    }
  }
  return words;
}

/** 言葉の途中で切らずに折り返す。1 語が幅より長いときだけ字で折る。 */
export function wrapWords(
  context: Pick<CanvasRenderingContext2D, "measureText">,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  const words = splitWords(
    text.replace(/\s+/g, " ").trim(),
    (phrase) => context.measureText(phrase).width <= maxWidth,
  );
  for (const word of words) {
    if (context.measureText(line + word).width <= maxWidth) {
      line += word;
      continue;
    }
    if (line.trim() !== "") lines.push(line.trim());
    const pieces = wrapText(
      context as CanvasRenderingContext2D,
      word.trimStart(),
      maxWidth,
    );
    line = pieces.pop() ?? "";
    lines.push(...pieces);
  }
  if (line.trim() !== "") lines.push(line.trim());
  return lines;
}

function clamp(
  context: Pick<CanvasRenderingContext2D, "measureText">,
  lines: string[],
  maxLines: number,
  maxWidth: number,
): string[] {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last !== "" && context.measureText(`${last}…`).width > maxWidth)
    last = Array.from(last).slice(0, -1).join("");
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

/** モザイクに並べる付箋。入りきらない枚数でも、決めた 1 枚は必ず残す。 */
export function pickMosaicNotes(
  notes: DecidedCardContent["notes"],
): DecidedCardContent["notes"] {
  if (notes.length <= GRID_LIMIT) return notes;
  const decided = notes.findIndex((note) => note.decided);
  const kept = notes.slice(0, GRID_LIMIT);
  return decided >= GRID_LIMIT ? [...kept.slice(0, -1), notes[decided]] : kept;
}

function drawIdea(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  content: DecidedCardContent,
  box: { width: number; top: number; bottom: number },
): void {
  // 長いアイデアは字を小さくし、それでも入らない分だけ省く。
  context.font = `500 14px ${fontFamily}`;
  const theme =
    content.theme === null
      ? []
      : clamp(
          context,
          wrapWords(context, content.theme, box.width),
          2,
          box.width,
        );
  const themeHeight = theme.length === 0 ? 0 : theme.length * 21 + 8;
  const room = box.bottom - box.top - themeHeight;
  let size = 32;
  let lines: string[] = [];
  for (; size >= 16; size -= 2) {
    context.font = `900 ${size}px ${fontFamily}`;
    lines = wrapWords(context, content.idea, box.width);
    if (lines.length * size * 1.36 <= room) break;
  }
  size = Math.max(size, 16);
  const lineHeight = size * 1.36;
  lines = clamp(
    context,
    lines,
    Math.max(1, Math.floor(room / lineHeight)),
    box.width,
  );
  let y = box.bottom - lines.length * lineHeight;
  context.fillStyle = COLORS.white;
  for (const [index, line] of lines.entries())
    context.fillText(line, PADDING, y + index * lineHeight);
  y -= themeHeight;
  context.globalAlpha = 0.85;
  context.font = `500 14px ${fontFamily}`;
  for (const [index, line] of theme.entries())
    context.fillText(line, PADDING, y + index * 21);
  context.globalAlpha = 1;
}

function drawMosaic(
  context: CanvasRenderingContext2D,
  content: DecidedCardContent,
  left: number,
  top: number,
): void {
  const notes = pickMosaicNotes(content.notes);
  const cell = (index: number) => ({
    x: left + (index % GRID.columns) * (GRID.width + GRID.gap),
    y: top + Math.floor(index / GRID.columns) * (GRID.height + GRID.gap),
  });
  for (const [index, note] of notes.entries()) {
    if (note.decided) continue;
    const { x, y } = cell(index);
    context.globalAlpha = 0.85;
    context.fillStyle = note.color;
    drawRoundedRect(context, x, y, GRID.width, GRID.height, 1.5);
    context.fill();
  }
  context.globalAlpha = 1;
  const decided = notes.findIndex((note) => note.decided);
  if (decided < 0) return;
  // 決めた 1 枚だけ、ひと回り大きく光らせる。
  const { x, y } = cell(decided);
  context.save();
  context.shadowColor = COLORS.win;
  context.shadowBlur = 16;
  context.fillStyle = COLORS.white;
  drawRoundedRect(context, x - 4, y - 4, GRID.width + 8, GRID.height + 8, 4);
  context.fill();
  context.fill();
  context.restore();
  context.fillStyle = COLORS.win;
  drawRoundedRect(
    context,
    x - 1.5,
    y - 1.5,
    GRID.width + 3,
    GRID.height + 3,
    2,
  );
  context.fill();
}

function drawStamp(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  label: string,
  x: number,
  y: number,
): void {
  context.save();
  context.translate(x, y);
  context.rotate(-0.21);
  context.strokeStyle = COLORS.white;
  context.lineWidth = 2.5;
  context.beginPath();
  context.arc(0, 0, 29, 0, Math.PI * 2);
  context.stroke();
  context.lineWidth = 1.2;
  context.beginPath();
  context.arc(0, 0, 24, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = COLORS.white;
  context.textAlign = "center";
  context.textBaseline = "middle";
  let size = 17;
  do context.font = `900 ${size}px ${fontFamily}`;
  while (context.measureText(label).width > 40 && --size > 8);
  context.fillText(label, 0, 1);
  context.restore();
}

/** 券を (0, 0) から等倍で描く。倍率は呼び出し側が scale で決める。 */
export function drawDecidedCard(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  content: DecidedCardContent,
  shape: DecidedCardShape,
): void {
  const { width, height, split } = DECIDED_CARD_GEOMETRY[shape];
  const landscape = shape === "landscape";
  context.save();
  const fill = context.createLinearGradient(0, 0, width, height);
  fill.addColorStop(0, COLORS.blueTop);
  fill.addColorStop(0.45, COLORS.blue);
  fill.addColorStop(1, COLORS.blueBottom);
  context.fillStyle = fill;
  drawRoundedRect(context, 0, 0, width, height, CORNER);
  context.fill();

  context.strokeStyle = "rgba(255, 255, 255, 0.55)";
  context.lineWidth = 3;
  context.lineCap = "round";
  context.setLineDash([0, 8]);
  context.beginPath();
  if (landscape) {
    context.moveTo(split, NOTCH + 10);
    context.lineTo(split, height - NOTCH - 6);
  } else {
    context.moveTo(NOTCH + 10, split);
    context.lineTo(width - NOTCH - 6, split);
  }
  context.stroke();
  context.setLineDash([]);

  context.textAlign = "left";
  context.textBaseline = "top";
  context.fillStyle = COLORS.white;
  context.font = `900 16px ${fontFamily}`;
  context.fillText("Idea Boost", PADDING, 26);

  const main = landscape
    ? { width: split - PADDING * 2, bottom: height }
    : { width: width - PADDING * 2, bottom: split };
  context.globalAlpha = 0.9;
  context.font = `700 13px ${fontFamily}`;
  context.fillText(content.meta.join("   "), PADDING, main.bottom - 40);
  context.globalAlpha = 1;
  drawIdea(context, fontFamily, content, {
    width: main.width,
    top: 58,
    bottom: main.bottom - 54,
  });

  const stub = landscape
    ? { x: split + (width - split - GRID_WIDTH) / 2, y: 30 }
    : { x: PADDING, y: split + 18 };
  drawMosaic(context, content, stub.x, stub.y);
  if (landscape)
    drawStamp(
      context,
      fontFamily,
      content.stamp,
      split + (width - split) / 2,
      stub.y + GRID_HEIGHT + 60,
    );
  else
    drawStamp(
      context,
      fontFamily,
      content.stamp,
      width - PADDING - 34,
      stub.y + GRID_HEIGHT / 2,
    );
  context.globalAlpha = 0.9;
  context.font = `700 13px ${fontFamily}`;
  context.fillStyle = COLORS.white;
  context.fillText(SITE_LABEL, stub.x, height - (landscape ? 40 : 25));
  context.globalAlpha = 1;

  // 切り取り線の両端を半円に抜く。
  context.globalCompositeOperation = "destination-out";
  for (const [x, y] of landscape
    ? [
        [split, 0],
        [split, height],
      ]
    : [
        [0, split],
        [width, split],
      ]) {
    context.beginPath();
    context.arc(x, y, NOTCH, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

/** 画面に出す券を、渡されたキャンバスへ描く。 */
export async function paintDecidedCard(
  canvas: HTMLCanvasElement,
  content: DecidedCardContent,
  shape: DecidedCardShape,
  scale: number,
): Promise<void> {
  const fontFamily = await prepareFont();
  const { width, height } = DECIDED_CARD_GEOMETRY[shape];
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvasを利用できません。");
  context.scale(scale, scale);
  drawDecidedCard(context, fontFamily, content, shape);
}

/**
 * 外へ出す画像（PNG）を端末の中で作る。画面に出ている券と同じ絵に、淡い地を敷く。
 * サーバーへは何も送らない。
 */
export async function createDecidedCardPng(
  content: DecidedCardContent,
  shape: DecidedCardShape,
): Promise<Blob> {
  const geometry = DECIDED_CARD_GEOMETRY[shape];
  const { image } = geometry;
  const card = document.createElement("canvas");
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  try {
    await paintDecidedCard(card, content, shape, image.scale);
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvasを利用できません。");
    const backdrop = context.createLinearGradient(0, 0, 0, image.height);
    backdrop.addColorStop(0, COLORS.backdropTop);
    backdrop.addColorStop(1, COLORS.backdropBottom);
    context.fillStyle = backdrop;
    context.fillRect(0, 0, image.width, image.height);
    context.shadowColor = COLORS.shadow;
    context.shadowBlur = 48;
    context.shadowOffsetY = 24;
    context.drawImage(
      card,
      (image.width - card.width) / 2,
      (image.height - card.height) / 2,
    );
    return await canvasToBlob(canvas);
  } finally {
    card.width = 0;
    card.height = 0;
    canvas.width = 0;
    canvas.height = 0;
  }
}
