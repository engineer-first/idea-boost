import { GRAPH_MOCKUP_IMAGE_MAX } from "@/contracts/outcome-graph";

// 画面の縮小画像の幅。カードと画面の段で見分けられる大きさにし、送る量を抑える。
const WIDTH = 480;

/**
 * 画面の画像をブラウザで縮小し、JPEG の data URL にする。上限に収まるまで画質を下げる。
 * 読めない画像なら null（画像なしの画面として入れる）。
 */
export async function shrinkMockupImage(image: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(image);
    const scale = Math.min(1, WIDTH / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const quality of [0.8, 0.6, 0.4]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= GRAPH_MOCKUP_IMAGE_MAX) return url;
    }
    return null;
  } catch {
    return null;
  }
}
