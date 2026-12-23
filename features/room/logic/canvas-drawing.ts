// 成果の画像（PNG保存・共有カード）を端末の中で描くための共通処理。

type TextSegmenter = new (
  locales?: string | string[],
  options?: { granularity: "grapheme" },
) => {
  segment(text: string): Iterable<{ segment: string }>;
};

/**
 * 絵文字や結合文字を途中で分割しないよう、
 * 可能なら書記素単位で文字列を分割する。
 */
function getTextSegments(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: TextSegmenter })
    .Segmenter;

  if (Segmenter) {
    return Array.from(
      new Segmenter("ja", { granularity: "grapheme" }).segment(text),
      (item) => item.segment,
    );
  }

  // 古いブラウザ向けのフォールバック。
  return Array.from(text);
}

// 空白で語を区切る文字（英数字・半角記号・アクセント付きラテン文字）。
const LATIN_WORD_CHAR = /^[!-~\u00C0-\u024F’]/;
// 行の終わりに残さない開き括弧。後ろの語とひとまとまりにする。
const OPENING_BRACKET = /^[「『（(［[【〈《“‘]/;

/** 行末の英単語（前の開き括弧を含む）が始まる位置。語の途中で終わっていなければ行の長さを返す。 */
function lastWordStart(segments: string[]): number {
  let start = segments.length;
  while (start > 0 && LATIN_WORD_CHAR.test(segments[start - 1])) start -= 1;
  while (start > 0 && OPENING_BRACKET.test(segments[start - 1])) start -= 1;
  return start;
}

/**
 * 実際の文字幅を計測して折り返す。
 * 英単語は途中で切らず次の行へ送り、1 行に入らない長い語だけ文字で折る。
 * 明示的な改行も維持する。
 */
export function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.replace(/\r\n?/g, "\n").split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) {
      lines.push("");
      continue;
    }

    const firstLine = lines.length;
    let line: string[] = [];

    for (const segment of getTextSegments(paragraph)) {
      while (
        line.length > 0 &&
        context.measureText(line.join("") + segment).width > maxWidth
      ) {
        const wordStart = LATIN_WORD_CHAR.test(segment)
          ? lastWordStart(line)
          : line.length;
        const head = line.slice(0, wordStart).join("").trimEnd();
        // 語の前に何も無ければ、その語は 1 行に入らないので文字で折る。
        const breakAt = head === "" ? line.length : wordStart;
        lines.push(head === "" ? line.join("") : head);
        line = line.slice(breakAt);
      }
      // 折り返した空白で次の行を始めない。
      if (segment === " " && line.length === 0 && lines.length > firstLine)
        continue;
      line.push(segment);
    }

    if (line.length > 0) {
      lines.push(line.join(""));
    }
  }

  return lines;
}

/**
 * Canvasに角丸の矩形を描く。
 */
export function drawRoundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);

  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

/**
 * HTML側で使用しているフォントの読み込みを待つ。
 */
export async function prepareFont(): Promise<string> {
  const fontFamily = getComputedStyle(document.body).fontFamily;

  try {
    // ページ側で読み込まれているフォントの準備を待つ。
    // ここでは新たなフォントのネットワーク読み込みを要求しない。
    await document.fonts.ready;
  } catch (error) {
    console.warn(
      "[PNG生成] フォント準備に失敗。代替フォントを使用します。",
      error,
    );
    return "sans-serif";
  }

  return fontFamily?.trim() || "sans-serif";
}

/**
 * CanvasをPNG Blobに変換する。
 */
export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("PNG画像を生成できませんでした。"));
        return;
      }

      resolve(blob);
    }, "image/png");
  });
}
