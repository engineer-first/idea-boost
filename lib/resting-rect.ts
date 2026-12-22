/**
 * 押して沈んでいる間も、元の大きさ（scale を掛ける前）の画面上の箱を返す。
 * 沈んだ箱で掴んだ位置を測ると、置く場所と見本の大きさがその分ずれる。
 */
export function restingRect(element: HTMLElement): DOMRect {
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const scale = Number.parseFloat(style.scale ?? "");
  if (!(scale > 0) || scale === 1) return rect;
  const width = rect.width / scale;
  const height = rect.height / scale;
  const [originX = 0, originY = 0] = style.transformOrigin
    .split(" ")
    .map(Number.parseFloat);
  // 起点は付箋の座標の px で返るので、盤面の倍率をかけて画面の px にする。
  const x = element.offsetWidth ? originX / element.offsetWidth : 0;
  const y = element.offsetHeight ? originY / element.offsetHeight : 0;
  return new DOMRect(
    rect.left - width * x * (1 - scale),
    rect.top - height * y * (1 - scale),
    width,
    height,
  );
}
