import { BOARD_IMAGE_TYPES } from "@/contracts/board-image";
import { screensFromZip, summarizeHtml } from "./mockup-import";

/** 板に置く前の 1 画面。画像はこの後ブラウザで縮小する。コードは要約の文字だけを持つ。 */
export type BoardImageSource =
  | { kind: "image"; blob: Blob }
  | { kind: "code"; summary: string };

// 画面のコード（Stitch の Code to Clipboard など）と見なす頭。ふつうの文の貼り付けは奪わない。
const HTML_HEAD = /^\s*(<!doctype html|<html[\s>]|<head[\s>]|<body[\s>])/i;

function isBoardImageType(type: string): boolean {
  return (BOARD_IMAGE_TYPES as readonly string[]).includes(type);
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
  const images = [...data.files].filter((file) => isBoardImageType(file.type));
  if (images.length > 0) return images.map((blob) => ({ kind: "image", blob }));
  const text = data.getData("text/plain");
  if (HTML_HEAD.test(text)) return [codeSource(text)];
  return null;
}

/**
 * 落とした・選んだファイルから板に置く画面を作る。PNG・JPEG・WebP と Stitch の zip を受ける。
 * 受けられないファイルがあれば rejected（受けられた分は置く）。
 */
export async function boardImageSourcesFromFiles(
  files: readonly File[],
): Promise<{ sources: BoardImageSource[]; rejected: boolean }> {
  const sources: BoardImageSource[] = [];
  let rejected = false;
  for (const file of files) {
    if (isBoardImageType(file.type)) {
      sources.push({ kind: "image", blob: file });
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
