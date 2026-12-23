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
  /** 決めた付箋の色（#RRGGBB）。カードの紙の色にする。 */
  color: string;
  /** はんこの文字。 */
  stamp: string;
};

/** landscape：PC・タブレット / portrait：スマホ縦。画面に出すカードと外へ出す画像は同じ絵にする。 */
export type DecidedCardShape = "landscape" | "portrait";

type CardGeometry = {
  width: number;
  height: number;
  /** 外へ出す画像の大きさと、その中のカードの倍率。 */
  image: { width: number; height: number; scale: number };
};

export const DECIDED_CARD_GEOMETRY: Record<DecidedCardShape, CardGeometry> = {
  landscape: {
    width: 460,
    height: 310,
    image: { width: 1200, height: 675, scale: 1.75 },
  },
  portrait: {
    width: 310,
    height: 340,
    image: { width: 1080, height: 1350, scale: 2.8 },
  },
};

// 画像はページの見た目に左右されないよう、DESIGN.md の値を直接使う。
const COLORS = {
  ink: "#121D2F",
  stamp: "#035EDE",
  stampDeep: "#1E3A8A",
  backdropTop: "#F1F7FF",
  backdropBottom: "#D7E7FD",
  shadow: "rgba(18, 29, 47, 0.28)",
};
const PADDING = 28;
const CORNER = 4;
const SITE_LABEL = "ideaboost.dev";

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** はんこの色。青が紙に沈む色（明るさの差が 3 倍に届かない色）では、濃い紺にする。 */
export function stampColor(paper: string): string {
  const contrast = (luminance(paper) + 0.05) / (luminance(COLORS.stamp) + 0.05);
  return contrast < 3 ? COLORS.stampDeep : COLORS.stamp;
}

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
  let size = 52;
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
  for (const [index, line] of lines.entries())
    context.fillText(line, PADDING, box.top + themeHeight + index * lineHeight);
  context.globalAlpha = 0.85;
  context.font = `500 14px ${fontFamily}`;
  for (const [index, line] of theme.entries())
    context.fillText(line, PADDING, box.top + index * 21);
  context.globalAlpha = 1;
}

// はんこの中心（カードの右下の角から）と、いちばん外の輪の半径。
const STAMP = { right: PADDING + 34, bottom: 60, radius: 38 };
// 人数・枚数・日付の行の上端（カードの下の端から）と、はんこの輪との間。
const META_BOTTOM = 40;
const META_STAMP_GAP = 4;
const META_FONT_SIZE = 13;
const META_MIN_FONT_SIZE = 9;

/** 人数・枚数・日付の字の大きさ。はんこの輪の手前（maxWidth）に入らないとき（英語）だけ縮める。 */
export function metaFontSize(
  context: Pick<CanvasRenderingContext2D, "font" | "measureText">,
  text: string,
  maxWidth: number,
  fontFamily: string,
): number {
  for (let size = META_FONT_SIZE; size > META_MIN_FONT_SIZE; size -= 0.5) {
    context.font = `500 ${size}px ${fontFamily}`;
    if (context.measureText(text).width <= maxWidth) return size;
  }
  return META_MIN_FONT_SIZE;
}

function drawStamp(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  label: string,
  color: string,
  x: number,
  y: number,
): void {
  context.save();
  context.translate(x, y);
  context.rotate(-0.21);
  context.scale(1.25, 1.25);
  context.strokeStyle = color;
  context.lineWidth = 2.5;
  context.beginPath();
  context.arc(0, 0, 29, 0, Math.PI * 2);
  context.stroke();
  context.lineWidth = 1.2;
  context.beginPath();
  context.arc(0, 0, 24, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = color;
  context.textAlign = "center";
  context.textBaseline = "middle";
  let size = 17;
  do context.font = `900 ${size}px ${fontFamily}`;
  while (context.measureText(label).width > 40 && --size > 8);
  context.fillText(label, 0, 1);
  context.restore();
}

/** 決めた付箋を (0, 0) から等倍で描く。倍率は呼び出し側が scale で決める。 */
export function drawDecidedCard(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  content: DecidedCardContent,
  shape: DecidedCardShape,
): void {
  const { width, height } = DECIDED_CARD_GEOMETRY[shape];
  context.save();
  context.fillStyle = content.color;
  drawRoundedRect(context, 0, 0, width, height, CORNER);
  context.fill();
  // 紙の反り。下の端だけ少し暗くする。
  const curl = context.createLinearGradient(0, height * 0.6, 0, height);
  curl.addColorStop(0, "rgba(18, 29, 47, 0)");
  curl.addColorStop(1, "rgba(18, 29, 47, 0.07)");
  context.fillStyle = curl;
  context.fill();

  context.textAlign = "left";
  context.textBaseline = "top";
  context.fillStyle = COLORS.ink;
  drawIdea(context, fontFamily, content, {
    width: width - PADDING * 2,
    top: 30,
    bottom: height - 100,
  });
  drawStamp(
    context,
    fontFamily,
    content.stamp,
    stampColor(content.color),
    width - STAMP.right,
    height - STAMP.bottom,
  );
  context.font = `900 14px ${fontFamily}`;
  context.fillText(SITE_LABEL, PADDING, height - 62);
  context.globalAlpha = 0.85;
  const meta = content.meta.join("   ");
  // 行の高さで輪がいちばん左に張り出す所まで。
  const stampLeft =
    width -
    STAMP.right -
    Math.sqrt(STAMP.radius ** 2 - (STAMP.bottom - META_BOTTOM) ** 2);
  const room = stampLeft - META_STAMP_GAP - PADDING;
  context.font = `500 ${metaFontSize(context, meta, room, fontFamily)}px ${fontFamily}`;
  context.fillText(meta, PADDING, height - META_BOTTOM);
  context.restore();
}

/** 画面に出すカードを、渡されたキャンバスへ描く。 */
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
 * 外へ出す画像（PNG）を端末の中で作る。画面に出ているカードと同じ絵に、淡い地を敷く。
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
