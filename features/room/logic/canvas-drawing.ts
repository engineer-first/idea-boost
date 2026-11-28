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

/**
 * 実際の文字幅を計測して折り返す。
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

    let line = "";

    for (const segment of getTextSegments(paragraph)) {
      const candidate = line + segment;

      if (line.length > 0 && context.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = segment;
      } else {
        line = candidate;
      }
    }

    if (line.length > 0) {
      lines.push(line);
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
