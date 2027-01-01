import type { Locator } from "playwright";

/**
 * 中身（content）が描かれ、その文字の Web フォントが届くまで待つ。行数や位置を測る前に呼ぶ。
 *
 * Web フォントは文字が描かれてから取りに行く。story を開いた直後の `document.fonts.ready` は、
 * 要求が 1 本も無いまま終わり、測っている途中に字の形が替わって行数と位置が動く（#2323）。
 */
export async function drawnWithFonts(content: Locator): Promise<void> {
  await content.waitFor();
  await content.evaluate(async (element) => {
    // 描いた文字のフォントの要求は、次の描画までに始まる。始まる前に「全部届いた」と読まない。
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    await element.ownerDocument.fonts.ready;
  });
}
