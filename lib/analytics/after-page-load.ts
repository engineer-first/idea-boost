/**
 * ページの読み込み（load）が終わってから run を 1 回だけ呼ぶ。終わっていればすぐ呼ぶ。
 * 返す関数を呼ぶと、まだ呼んでいなければ取りやめる。
 * 計測のスクリプトが、最初の表示に要る HTML・CSS・画像と帯域を取り合わないようにするため。
 */
export function afterPageLoad(
  doc: Pick<Document, "readyState">,
  win: Pick<EventTarget, "addEventListener" | "removeEventListener">,
  run: () => void,
): () => void {
  if (doc.readyState === "complete") {
    run();
    return () => {};
  }
  const onLoad = () => run();
  win.addEventListener("load", onLoad, { once: true });
  return () => win.removeEventListener("load", onLoad);
}
