// 触れる画面案を使ってみるときの、各自の画面だけの状態。ほかの人には送らない。
import type { TouchPage } from "@/contracts/touch-screen";

export type TouchPlay = {
  pageId: string | null;
  /** 部品ごとに、選んだ選択肢・行の id か、書いた文。 */
  picks: ReadonlyMap<string, string>;
};
export const EMPTY_PLAY: TouchPlay = { pageId: null, picks: new Map() };

/** 今見ている画面。消えていたら最初の画面。 */
export function playPage(
  pages: readonly TouchPage[],
  play: TouchPlay,
): TouchPage | undefined {
  return pages.find((page) => page.id === play.pageId) ?? pages[0];
}

/** ボタンや行を押した後の行き先。決めた画面が無ければ次の画面。最後の画面で行き先が無ければ、動かない。 */
export function destinationOf(
  pages: readonly TouchPage[],
  from: string,
  goTo: string | null,
): string {
  if (goTo && pages.some((page) => page.id === goTo)) return goTo;
  const index = pages.findIndex((page) => page.id === from);
  return pages[index + 1]?.id ?? from;
}

/** 画面を進む。前の画面へ戻るボタンは「もう一度」なので、選んだ物を空に戻す。 */
export function goToPage(
  pages: readonly TouchPage[],
  play: TouchPlay,
  goTo: string | null,
): TouchPlay {
  const from = playPage(pages, play)?.id ?? "";
  const pageId = destinationOf(pages, from, goTo);
  const at = (id: string) => pages.findIndex((page) => page.id === id);
  return { pageId, picks: at(pageId) < at(from) ? new Map() : play.picks };
}

/** 選んだ物の今の言葉。選んでいない・その後に消えた物は null。 */
export function pickedText(
  pages: readonly TouchPage[],
  picks: TouchPlay["picks"],
  partId: string,
): string | null {
  const part = pages
    .flatMap((page) => page.parts)
    .find((item) => item.id === partId);
  const pick = picks.get(partId);
  if (!part || !pick) return null;
  if (part.kind === "choice")
    return part.options.find((option) => option.id === pick)?.text || null;
  if (part.kind === "list")
    return part.rows.find((row) => row.id === pick)?.title || null;
  return part.kind === "field" ? pick.trim() || null : null;
}

/** 「選んだ物」に出す言葉。元の部品が決まっていないか消えていれば、前の画面で最後に選んだ物。 */
export function pickedFor(
  pages: readonly TouchPage[],
  picks: TouchPlay["picks"],
  of: string | null,
  pageId: string,
): string | null {
  const before = pages.slice(
    0,
    pages.findIndex((page) => page.id === pageId),
  );
  const known = pages.some((page) => page.parts.some((part) => part.id === of));
  if (of && known) return pickedText(pages, picks, of);
  return (
    before
      .flatMap((page) => page.parts)
      .map((part) => pickedText(pages, picks, part.id))
      .findLast((text) => text !== null) ?? null
  );
}

/** 前の画面で選んだ言葉のうち、この画面の「選んだ物」に出ていない物。次の画面の頭に出す。 */
export function carriedPicks(
  pages: readonly TouchPage[],
  picks: TouchPlay["picks"],
  page: TouchPage,
): string[] {
  const shown = new Set(
    page.parts.flatMap((part) =>
      part.kind === "picked" ? [pickedFor(pages, picks, part.of, page.id)] : [],
    ),
  );
  return pages
    .slice(0, pages.indexOf(page))
    .flatMap((item) => item.parts)
    .flatMap((part) => pickedText(pages, picks, part.id) ?? [])
    .filter((text) => !shown.has(text));
}

/** 最後の画面でないのに、次へ進むボタンも行も無い。 */
export function isDeadEnd(
  pages: readonly TouchPage[],
  page: TouchPage,
): boolean {
  return (
    page !== pages.at(-1) &&
    !page.parts.some((part) => part.kind === "action" || part.kind === "list")
  );
}
