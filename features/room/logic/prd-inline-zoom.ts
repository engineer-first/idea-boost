import { prdCardScale } from "./prd-card-size";

/**
 * PRD の札の上でその場で書ける拡大率（幅を変えていない札での、盤面の実際の倍率）の下限。表示の 100% がおよそ 0.75 で、
 * これより小さいと文字が読めず、打つ位置も合わせにくいので、札は読むだけにする。
 */
export const PRD_INLINE_MIN_ZOOM = 0.7;

/**
 * 札の上でその場で書けるか。札の文字の大きさは、盤面の拡大率と札の拡大率（角を引いて決めた幅の比）の積で決まる。
 */
export function prdInlineReadable(
  boardZoom: number,
  cardWidth: number | undefined,
): boolean {
  // 掛け算の端数（0.35 × 2 が 0.7 に届かない）で境目が揺れないようにする。
  return boardZoom * prdCardScale(cardWidth) >= PRD_INLINE_MIN_ZOOM - 1e-9;
}
