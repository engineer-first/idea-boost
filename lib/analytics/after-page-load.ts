/**
 * ページの読み込み（load）が終わってから run を 1 回だけ呼ぶ。終わっていればすぐ呼ぶ。
 * 計測のスクリプトが、最初の表示に要る HTML・CSS・画像と帯域を取り合わないようにするため。
 */
export function afterPageLoad(
  doc: Pick<Document, "readyState">,
  win: Pick<EventTarget, "addEventListener">,
  run: () => void,
): void {
  if (doc.readyState === "complete") {
    run();
    return;
  }
  win.addEventListener("load", () => run(), { once: true });
}
