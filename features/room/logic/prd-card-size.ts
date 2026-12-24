import {
  PRD_CARD_HEIGHT,
  PRD_CARD_MAX_WIDTH,
  PRD_CARD_MIN_WIDTH,
  PRD_CARD_WIDTH,
  type PrdCard,
} from "@/contracts/canvas-continuation";

// 続きのキャンバスの PRD の札の大きさ。幅は人が角を引いて決め、高さは中身が決める。
// 文書はいつも PRD_CARD_WIDTH で組み、幅の比で文字ごと拡大する（折り返しは幅を変えても変わらない）。

/**
 * 幅を変えていない札を出す幅。置いた直後に盤面の 100% で文字が読める大きさにするため、
 * 文書を組む幅（PRD_CARD_WIDTH）の 1.4 倍で出す。人は角を引いて下限（PRD_CARD_MIN_WIDTH）まで小さくできる。
 */
export const PRD_CARD_DEFAULT_WIDTH = PRD_CARD_WIDTH * 1.4;

/** 測る前の高さの見込み（置き場所を探す・避けるときに使う）。幅を変えていない札の大きさ。 */
export const PRD_CARD_DEFAULT_HEIGHT =
  (PRD_CARD_HEIGHT * PRD_CARD_DEFAULT_WIDTH) / PRD_CARD_WIDTH;

/**
 * 置いた直後の札が下へ伸びる高さの見込み。空の節まで並ぶので、札の頭（PRD_CARD_DEFAULT_HEIGHT）より長い。
 * 見えている所には頭が入ればよいが、ほかの物とはこの高さまで重ねない（本文が長い札は、これを超えることがある）。
 */
export const PRD_CARD_PLACED_HEIGHT = 960;

/** 画面が持つ札。位置と、角を引いて変えた幅（変えていなければ無い）。境界では位置と幅を別の項目で受け取る。 */
export type SizedPrdCard = PrdCard & { width?: number };

export type PrdCardRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** 角のつまみ。n・s は上下、w・e は左右。 */
export type PrdCardCorner = "nw" | "ne" | "sw" | "se";
export const PRD_CARD_CORNERS = ["nw", "ne", "sw", "se"] as const;

/** 札の拡大率（決まった幅に対する今の幅の比）。 */
export function prdCardScale(width: number | undefined): number {
  return (width ?? PRD_CARD_DEFAULT_WIDTH) / PRD_CARD_WIDTH;
}

export function clampPrdCardWidth(width: number): number {
  return Math.min(PRD_CARD_MAX_WIDTH, Math.max(PRD_CARD_MIN_WIDTH, width));
}

/**
 * 札が盤面に占める枠（板の座標）。contentHeight は、決まった幅で組んだ中身の高さ（画面が測る）。
 * まだ測っていなければ、見込みの高さを使う。
 */
export function prdCardRect(
  card: SizedPrdCard,
  contentHeight: number | null,
): PrdCardRect {
  const scale = prdCardScale(card.width);
  return {
    x: card.x,
    y: card.y,
    width: card.width ?? PRD_CARD_DEFAULT_WIDTH,
    height: (contentHeight ?? PRD_CARD_HEIGHT) * scale,
  };
}

/**
 * 札の頭の枠。札へ寄るときは、縦に長い札を丸ごと入れずにここへ寄る
 * （丸ごと入れると文字が読めない倍率まで引いてしまう）。
 */
export function prdCardHeadRect(rect: PrdCardRect): PrdCardRect {
  return {
    ...rect,
    height: Math.min(
      rect.height,
      (rect.width * PRD_CARD_HEIGHT) / PRD_CARD_WIDTH,
    ),
  };
}

/**
 * 札へ寄るときに画面へ入れる枠。札の上で読み書きする画面では頭へ寄り、
 * 札の上では読まない画面（スマホ縦。札は全画面で開く）では丸ごと入れて、周りの盤面を指で動かせるようにする。
 */
export function prdCardRevealRect(
  rect: PrdCardRect,
  readsOnCard: boolean,
): PrdCardRect {
  return readsOnCard ? prdCardHeadRect(rect) : rect;
}

/**
 * 角を引いた量（板の座標）から、新しい枠を決める。向かいの角を止め、縦横の比を保つ。
 * 横と縦で引いた量が違うときは、大きく引いたほうに合わせる（横だけ・縦だけ引いても、外なら大きく内なら小さくなる）。
 */
export function resizePrdCard(
  rect: PrdCardRect,
  corner: PrdCardCorner,
  dx: number,
  dy: number,
): PrdCardRect {
  const west = corner.endsWith("w");
  const north = corner.startsWith("n");
  const byWidth = (rect.width + (west ? -dx : dx)) / rect.width;
  // 高さをまだ測れていない札は、横に引いた量だけで決める。
  const byHeight =
    rect.height > 0 ? (rect.height + (north ? -dy : dy)) / rect.height : 1;
  const ratio =
    Math.abs(byWidth - 1) >= Math.abs(byHeight - 1) ? byWidth : byHeight;
  const width = clampPrdCardWidth(rect.width * ratio);
  const height = (rect.height * width) / rect.width;
  return {
    x: west ? rect.x + rect.width - width : rect.x,
    y: north ? rect.y + rect.height - height : rect.y,
    width,
    height,
  };
}
