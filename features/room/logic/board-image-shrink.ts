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

/**
 * 板に置く画像をブラウザで縮める（長い辺 1600・1.5MB まで）。収まっていればそのまま送る。
 * 読めない・収まらない画像は null。
 */
export async function shrinkBoardImage(
  image: Blob,
): Promise<{ blob: Blob; width: number; height: number } | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(image);
  } catch {
    return null;
  }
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
    context.drawImage(bitmap, 0, 0, width, height);
    for (const [type, quality] of ENCODINGS) {
      const blob = await encode(canvas, type, quality);
      // WebP に対応しないブラウザは PNG を返す。上限に収まれば、それでもよい。
      if (blob && blob.size <= BOARD_IMAGE_MAX_BYTES)
        return { blob, width, height };
    }
    return null;
  } finally {
    bitmap.close();
  }
}
