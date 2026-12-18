import {
  BOARD_IMAGE_MAX_BYTES,
  BOARD_IMAGE_MAX_SIDE,
  BOARD_IMAGE_TYPES,
} from "@/contracts/board-image";

// 縮めるときに試す形式と画質。WebP で収まらなければ JPEG でも試す。
const ENCODINGS: readonly [type: string, quality: number][] = [
  ["image/webp", 0.9],
  ["image/webp", 0.8],
  ["image/webp", 0.65],
  ["image/jpeg", 0.8],
  ["image/jpeg", 0.6],
  ["image/jpeg", 0.45],
];

function encode(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// 大きさを持たない SVG を描くときの辺。
const SVG_FALLBACK_SIDE = 800;

type Decoded = {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
};

/**
 * img として読む。SVG はいつもこちら（img の SVG はスクリプトを動かさない。描き直すので SVG そのものは送らない）。
 * HEIC は ImageBitmap にできないブラウザ（Safari など）でも img なら読めることがある。
 */
async function decodeWithImage(image: Blob): Promise<Decoded | null> {
  const url = URL.createObjectURL(image);
  try {
    const element = new Image();
    await new Promise<void>((resolve, reject) => {
      element.onload = () => resolve();
      element.onerror = () => reject(new Error("unreadable image"));
      element.src = url;
    });
    // 大きさを持たない SVG は、決まった大きさで描く。
    const sized = element.naturalWidth > 0 && element.naturalHeight > 0;
    return {
      source: element,
      width: sized ? element.naturalWidth : SVG_FALLBACK_SIDE,
      height: sized ? element.naturalHeight : SVG_FALLBACK_SIDE,
      close: () => {},
    };
  } catch {
    return null;
  } finally {
    // 描き終わる前に外さないよう、少し待ってから外す。
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

const DECODED_WITH_IMAGE_TOO = new Set(["image/heic", "image/heif"]);

async function decode(image: Blob): Promise<Decoded | null> {
  if (image.type === "image/svg+xml") return decodeWithImage(image);
  try {
    const bitmap = await createImageBitmap(image);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  } catch {
    return DECODED_WITH_IMAGE_TOO.has(image.type)
      ? decodeWithImage(image)
      : null;
  }
}

/**
 * 板に置く画像をブラウザで縮める（長い辺 1600・1.5MB まで）。収まっていればそのまま送る。
 * PNG・JPEG・WebP 以外（GIF・SVG・AVIF・HEIC）は小さくても描き直す。GIF は最初の 1 コマになる。
 * 読めない・収まらない画像は null（HEIC はブラウザが読めないことがある）。
 */
export async function shrinkBoardImage(
  image: Blob,
): Promise<{ blob: Blob; width: number; height: number } | null> {
  const bitmap = await decode(image);
  if (!bitmap) return null;
  try {
    const scale = Math.min(
      1,
      BOARD_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height),
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    if (
      scale === 1 &&
      image.size <= BOARD_IMAGE_MAX_BYTES &&
      (BOARD_IMAGE_TYPES as readonly string[]).includes(image.type)
    )
      return { blob: image, width, height };
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    // 透ける画像を JPEG にしても黒くならないよう、白を敷いてから描く。
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap.source, 0, 0, width, height);
    for (const [type, quality] of ENCODINGS) {
      const blob = await encode(canvas, type, quality);
      // WebP に対応しないブラウザは PNG を返す。上限に収まれば、それでもよい。
      if (blob && blob.size <= BOARD_IMAGE_MAX_BYTES)
        return { blob, width, height };
    }
    return null;
  } catch {
    // 描いた画像を書き出せない（ブラウザが汚れた canvas と見なした）ときは置けない形式と同じ扱い。
    return null;
  } finally {
    bitmap.close();
  }
}
