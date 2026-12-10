// フリーボードを見たままの PDF・画像（PNG）にして保存する。描くのは利用者のブラウザだけで、サーバーは使わない。
// 盤面の DOM を 1 回だけ SVG に写し（modern-screenshot）、その SVG を区画ごとに細かく描く。
// 画面に映っていない部分も DOM にあるので入る。カメラ（移動・拡大）は外して、板の座標のまま描く。

import { buildImagePdf } from "./board-export-pdf";
import {
  type BoardExportFormat,
  type BoardExportRect,
  boardExportBounds,
  PDF_TILE_OVERLAP,
  planPdfExport,
  planPngExport,
  removeXmlInvalidCharacters,
} from "./board-export-plan";

/** 書き出しに入れない物（開閉の印・書きかけ・引きずり中の影など、操作のための物）に付ける。 */
export const BOARD_EXPORT_SKIP_ATTRIBUTE = "data-board-export";
const SKIP_SELECTOR = `[${BOARD_EXPORT_SKIP_ATTRIBUTE}="skip"]`;

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

function shouldSkip(element: Element): boolean {
  return element.closest(SKIP_SELECTOR) !== null;
}

/** 盤面の物の外接矩形（板の座標）。カメラの拡大は割り戻す。 */
function measureBoard(root: HTMLElement): BoardExportRect | null {
  const rootRect = root.getBoundingClientRect();
  const zoom = root.offsetWidth > 0 ? rootRect.width / root.offsetWidth : 1;
  if (!(zoom > 0)) return null;
  const rects: BoardExportRect[] = [];
  for (const element of root.querySelectorAll("*")) {
    if (shouldSkip(element)) continue;
    // 線・枝の svg は 1px の箱で中身をはみ出させているので、箱ではなく中の線で測る。
    if (element.namespaceURI === SVG_NAMESPACE && element.localName === "svg")
      continue;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    rects.push({
      x: (rect.left - rootRect.left) / zoom,
      y: (rect.top - rootRect.top) / zoom,
      width: rect.width / zoom,
      height: rect.height / zoom,
    });
  }
  return boardExportBounds(rects);
}

/** 盤面をカメラなしで写した SVG。返す文字列は、先頭の <svg> の属性を区画ごとに差し替えて使う。 */
async function captureBoardSvg(
  root: HTMLElement,
  bounds: BoardExportRect,
): Promise<{ open: string; body: string }> {
  const { domToForeignObjectSvg } = await import("modern-screenshot");
  const svg = await domToForeignObjectSvg(root, {
    width: bounds.width,
    height: bounds.height,
    style: {
      transform: `translate(${-bounds.x}px, ${-bounds.y}px)`,
      willChange: "auto",
      backgroundColor: "transparent",
    },
    filter: (node) => !(node instanceof Element && shouldSkip(node)),
    // 線・枝の svg は 1px の箱から中身をはみ出させて描く。写すと既定の overflow: hidden に戻るので、はみ出しを戻す。
    onCloneEachNode: (cloned) => {
      if (
        cloned instanceof SVGSVGElement &&
        cloned.classList.contains("overflow-visible")
      )
        cloned.style.overflow = "visible";
    },
    fetch: {
      requestInit: { cache: "force-cache", credentials: "same-origin" },
    },
  });
  // 中身の箱は「100%」で作られ、区画の viewBox に縮むと先が切れるので、盤面の実寸にしておく。
  const foreignObject = svg.querySelector("foreignObject");
  foreignObject?.setAttribute("width", String(bounds.width));
  foreignObject?.setAttribute("height", String(bounds.height));
  const xml = removeXmlInvalidCharacters(
    new XMLSerializer().serializeToString(svg),
  );
  const openEnd = xml.indexOf(">");
  // 本体は区画ごとに同じなので、先に 1 回だけ符号化しておく。
  return {
    open: xml
      .slice(0, openEnd)
      .replace(/\s(width|height|viewBox)="[^"]*"/g, ""),
    body: encodeURIComponent(xml.slice(openEnd)),
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "sync";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("board export image failed"));
    image.src = src;
  });
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** SVG の一部（板の座標の region）を、scale 倍の画素でキャンバスに描く。 */
async function drawRegion(
  svg: { open: string; body: string },
  region: BoardExportRect,
  scale: number,
  background: string,
): Promise<HTMLCanvasElement> {
  const pixelWidth = Math.max(1, Math.round(region.width * scale));
  const pixelHeight = Math.max(1, Math.round(region.height * scale));
  const open = `${svg.open} width="${pixelWidth}" height="${pixelHeight}" viewBox="${region.x} ${region.y} ${region.width} ${region.height}"`;
  const image = await loadImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(open)}${svg.body}`,
  );
  const canvas = document.createElement("canvas");
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("board export canvas unavailable");
  const draw = () => {
    // 盤面の背景は半透明のことがある。JPEG は透明を黒にするので、先に白を敷く。
    context.fillStyle = "#fff";
    context.fillRect(0, 0, pixelWidth, pixelHeight);
    context.fillStyle = background;
    context.fillRect(0, 0, pixelWidth, pixelHeight);
    context.drawImage(image, 0, 0, pixelWidth, pixelHeight);
  };
  draw();
  // Safari は SVG の中の画像を、最初の描画ではまだ読み終えていないことがあるので、少し待って描き直す。
  await wait(100);
  draw();
  return canvas;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("board export blob failed")),
      type,
      quality,
    );
  });
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function exportFileName(format: BoardExportFormat, now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `idea-boost-board-${date}.${format}`;
}

/**
 * 盤面（カメラで動く板の層）を、見たままの PDF・PNG にして保存する。
 * 付箋・ふきだし・線・画像・枝・グループなど板の層に描いた物はすべて入り、
 * ほかの人のカーソルや道具の列は板の層の外にあるので入らない。
 */
export async function exportBoard(
  root: HTMLElement,
  format: BoardExportFormat,
  background: string,
): Promise<void> {
  const bounds = measureBoard(root);
  if (!bounds) throw new Error("board export has nothing to draw");
  const svg = await captureBoardSvg(root, bounds);
  const fileName = exportFileName(format, new Date());

  if (format === "png") {
    const { scale } = planPngExport(bounds);
    const canvas = await drawRegion(
      svg,
      { x: 0, y: 0, width: bounds.width, height: bounds.height },
      scale,
      background,
    );
    downloadBlob(await canvasToBlob(canvas, "image/png"), fileName);
    return;
  }

  const plan = planPdfExport(bounds);
  const pointsPerUnit = plan.page.width / bounds.width;
  const images = [];
  for (const planned of plan.tiles) {
    // 区画の継ぎ目に閲覧ソフトで細い線が出ないよう、右と下へ少し重ねて描く。
    const tile = {
      ...planned,
      width: Math.min(
        planned.width + PDF_TILE_OVERLAP,
        bounds.width - planned.x,
      ),
      height: Math.min(
        planned.height + PDF_TILE_OVERLAP,
        bounds.height - planned.y,
      ),
    };
    const canvas = await drawRegion(svg, tile, plan.scale, background);
    const jpeg = new Uint8Array(
      await (await canvasToBlob(canvas, "image/jpeg", 0.92)).arrayBuffer(),
    );
    images.push({
      jpeg,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      x: tile.x * pointsPerUnit,
      y: tile.y * pointsPerUnit,
      width: tile.width * pointsPerUnit,
      height: tile.height * pointsPerUnit,
    });
    canvas.width = 0;
    canvas.height = 0;
  }
  const pdf = buildImagePdf({ page: plan.page, images });
  downloadBlob(
    new Blob([pdf as Uint8Array<ArrayBuffer>], { type: "application/pdf" }),
    fileName,
  );
}
