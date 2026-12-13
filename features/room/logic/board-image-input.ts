import {
  BOARD_CODE_SUMMARY_MAX,
  BOARD_HTML_SCREENS_MAX,
} from "@/contracts/board-image";
import { screensFromZip } from "./mockup-import";

/**
 * 板に置く前の 1 画面。画像はこの後ブラウザで縮小する。html は画面の HTML をそのまま描く（ADR 0066）。
 * code は文字だけの文脈（デザインの Markdown）。
 */
export type BoardImageSource =
  | { kind: "image"; blob: Blob }
  | { kind: "html"; html: string }
  | { kind: "code"; summary: string };

// 画面のコード（Stitch の Code to Clipboard など）と見なす頭。ふつうの文の貼り付けは奪わない。
const DOCUMENT_HEAD = /^(<!doctype html|<html[\s>]|<head[\s>]|<body[\s>])/i;

/** 画面のコードの頭か。前に注記（<!-- 1. 画面名 -->）が付いていてもよい。後戻りの無い読み方にする。 */
function startsAsDocument(text: string): boolean {
  let rest = text.trimStart();
  while (rest.startsWith("<!--")) {
    const close = rest.indexOf("-->", 4);
    if (close < 0) return false;
    rest = rest.slice(close + 3).trimStart();
  }
  return DOCUMENT_HEAD.test(rest.slice(0, 16));
}

// 文書の後ろに続く注記（次の画面の名前）を外す。正規表現の後戻りを使わず、後ろから切る。
function stripTrailingComments(part: string): string {
  let rest = part.trimEnd();
  while (rest.endsWith("-->")) {
    const start = rest.lastIndexOf("<!--");
    if (start < 0) break;
    rest = rest.slice(0, start).trimEnd();
  }
  return rest;
}

// Figma へ貼るためのコピー（Stitch の Export → Figma など）。Figma の中でしか読めない形。
const FIGMA_CLIPBOARD = /\(figma(meta)?\)/;

/**
 * 貼った文を画面ごとの HTML に分ける。Stitch の Code to Clipboard は、画面ごとの完全な HTML を
 * 注記をはさんで続けて書くので、文書の頭（<!DOCTYPE html>）で切る。
 */
export function splitScreenHtml(text: string): string[] {
  const parts = text
    .split(/(?=<!doctype html)/i)
    .map((part) => stripTrailingComments(part).trim())
    .filter((part) => /<(html|body)[\s>]/i.test(part));
  return (parts.length > 0 ? parts : [text.trim()]).slice(
    0,
    BOARD_HTML_SCREENS_MAX,
  );
}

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

/**
 * 貼り付けの中身から板に置く画面を作る。画像なら画像、画面の HTML なら画面ごとに描く画面。
 * Figma 用のコピーなら "figma"（置けないことを知らせる）。どれでもなければ null（いつもの貼り付けに任せる）。
 */
export function boardImageSourcesFromClipboard(
  data: Pick<DataTransfer, "files" | "getData">,
): BoardImageSource[] | "figma" | null {
  const images = [...data.files].flatMap((file) => placeableImage(file) ?? []);
  if (images.length > 0) return images.map((blob) => ({ kind: "image", blob }));
  const text = data.getData("text/plain");
  if (startsAsDocument(text))
    return splitScreenHtml(text).map((html) => ({ kind: "html", html }));
  if (FIGMA_CLIPBOARD.test(data.getData("text/html"))) return "figma";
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
      const screens = await screensFromZip(await file.arrayBuffer());
      let htmlCount = 0;
      for (const screen of screens) {
        // HTML のある画面は、画像があっても HTML を描く（拡大しても粗くならない）。
        if (screen.html) {
          if (htmlCount >= BOARD_HTML_SCREENS_MAX) continue;
          htmlCount += 1;
          sources.push({ kind: "html", html: screen.html });
        } else if (screen.image)
          sources.push({ kind: "image", blob: screen.image });
        else
          sources.push({
            kind: "code",
            summary: (screen.document || screen.summary || screen.title).slice(
              0,
              BOARD_CODE_SUMMARY_MAX,
            ),
          });
      }
    } catch {
      rejected = true;
    }
  }
  return { sources, rejected };
}
