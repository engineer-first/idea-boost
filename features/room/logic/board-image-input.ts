import { screensFromZip, summarizeHtml } from "./mockup-import";

/** 板に置く前の 1 画面。画像はこの後ブラウザで縮小する。コードは要約の文字だけを持つ。 */
export type BoardImageSource =
  | { kind: "image"; blob: Blob }
  | { kind: "code"; summary: string };

// 画面のコード（Stitch の Code to Clipboard など）と見なす頭。ふつうの文の貼り付けは奪わない。
const HTML_HEAD = /^\s*(<!doctype html|<html[\s>]|<head[\s>]|<body[\s>])/i;

// 受ける画像の形式と拡張子。どれも置く前にブラウザで PNG・JPEG・WebP に描き直す
// （SVG は img として描くのでスクリプトは動かない。HEIC はブラウザが読めるときだけ置ける）。
const IMAGE_TYPES_BY_EXTENSION: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
};
const IMAGE_TYPES = new Set(Object.values(IMAGE_TYPES_BY_EXTENSION));

/** ファイルを選ぶ欄の accept に使う、受ける画像の拡張子と形式。 */
export const BOARD_IMAGE_ACCEPT = [
  ...Object.keys(IMAGE_TYPES_BY_EXTENSION).map((extension) => `.${extension}`),
  ...IMAGE_TYPES,
].join(",");

/** 受ける画像なら、形式を決めた Blob。種類が空のとき（HEIC など）は拡張子で決める。 */
function placeableImage(file: File): Blob | null {
  if (IMAGE_TYPES.has(file.type)) return file;
  if (file.type !== "") return null;
  const extension = file.name.toLowerCase().split(".").pop() ?? "";
  const type = IMAGE_TYPES_BY_EXTENSION[extension];
  return type ? new Blob([file], { type }) : null;
}

function isZip(file: File): boolean {
  return (
    file.type === "application/zip" ||
    file.type === "application/x-zip-compressed" ||
    file.name.toLowerCase().endsWith(".zip")
  );
}

function codeSource(html: string): BoardImageSource {
  const { title, summary } = summarizeHtml(html, "");
  return { kind: "code", summary: summary || title };
}

/**
 * 貼り付けの中身から板に置く画面を作る。画像なら画像、画面の HTML ならコードの画面。
 * どちらでもなければ null（いつもの貼り付けに任せる）。
 */
export function boardImageSourcesFromClipboard(
  data: Pick<DataTransfer, "files" | "getData">,
): BoardImageSource[] | null {
  const images = [...data.files].flatMap((file) => placeableImage(file) ?? []);
  if (images.length > 0) return images.map((blob) => ({ kind: "image", blob }));
  const text = data.getData("text/plain");
  if (HTML_HEAD.test(text)) return [codeSource(text)];
  return null;
}

/**
 * 落とした・選んだファイルから板に置く画面を作る。画像（PNG・JPEG・WebP・GIF・SVG・AVIF・HEIC）と
 * Stitch の zip を受ける。
 * 受けられないファイルがあれば rejected（受けられた分は置く）。
 */
export async function boardImageSourcesFromFiles(
  files: readonly File[],
): Promise<{ sources: BoardImageSource[]; rejected: boolean }> {
  const sources: BoardImageSource[] = [];
  let rejected = false;
  for (const file of files) {
    const image = placeableImage(file);
    if (image) {
      sources.push({ kind: "image", blob: image });
      continue;
    }
    if (!isZip(file)) {
      rejected = true;
      continue;
    }
    try {
      for (const screen of await screensFromZip(await file.arrayBuffer()))
        sources.push(
          screen.image
            ? { kind: "image", blob: screen.image }
            : { kind: "code", summary: screen.summary || screen.title },
        );
    } catch {
      rejected = true;
    }
  }
  return { sources, rejected };
}
