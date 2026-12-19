/** シェアの行き先。sheet は端末の共有シート。 */
export type DecidedCardShareTarget = "sheet" | "x" | "copy" | "save";

const SITE = "https://ideaboost.dev";

/** 貼るリンク。どこから来たかを utm で分ける（docs/operations/analytics.md）。 */
export function decidedCardLink(
  source: "x" | "share-sheet",
  locale: string,
): string {
  const url = new URL(locale === "en" ? "/en" : "/", SITE);
  url.searchParams.set("utm_source", source);
  url.searchParams.set("utm_medium", "social");
  url.searchParams.set("utm_campaign", "decided-card");
  return url.toString();
}

/** X の投稿画面。画像は URL では渡せないので、コピーした画像を本人が貼る。 */
export function xPostUrl(text: string, link: string): string {
  const url = new URL("https://x.com/intent/post");
  url.searchParams.set("text", text);
  url.searchParams.set("url", link);
  return url.toString();
}

/**
 * 画像つきで共有シートを開けるスマホ・タブレットか。PC の共有シートには X などの行き先が出ないことが
 * 多いので、マウスの端末では開けても使わず、保存・コピー・X を並べる。
 */
export function canUseShareSheet(): boolean {
  if (
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function" ||
    !window.matchMedia?.("(pointer: coarse)").matches
  )
    return false;
  return navigator.canShare({
    files: [new File([""], "card.png", { type: "image/png" })],
  });
}

export function canCopyImage(): boolean {
  return (
    typeof ClipboardItem === "function" &&
    typeof navigator.clipboard?.write === "function"
  );
}

export async function copyImage(blob: Blob): Promise<boolean> {
  if (!canCopyImage()) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

export function downloadImage(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
