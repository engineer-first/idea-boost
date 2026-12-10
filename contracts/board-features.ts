// フリーボードで使う機能のオン・オフ。開始待ちでもその場でも、中の参加者なら誰でも切り替えられる。
// 切った機能は道具の列から外す。機能を足すときは、既定で使う（true）かを決めてここに足す。
import { z } from "zod";

export const BoardFeaturesSchema = z.strictObject({
  pen: z.boolean(),
  // 書いた付箋をいったん手元（書く欄のすぐ上）に置き、触れば人が置き、触らなければアプリが置く。
  // 既定で使う。ペンしか知らない古い画面が知らない名前で止まらないよう、サーバーは切ったときだけ
  // false を送る（無い＝使う）。画面から送らないときは、今の設定を変えない。
  hold: z.boolean().optional(),
  // 付箋から付箋へ枝を伸ばす・つなぐ・たたむ道具。既定で使う。hold と同じく、古い画面が止まらないよう
  // サーバーは切ったときだけ false を送る（無い＝使う）。
  branch: z.boolean().optional(),
  // グループ分け（グループの枠・名前・グループにする操作・AI でグループ分け）。既定で使う。
  // 切ってもグループは消さず、入れ直すと同じ形で出す。hold と同じく、切ったときだけ false を送る。
  // 道具の「…」ではなく、右上の「タイマー・投票・決定」の欄で切り替える。
  grouping: z.boolean().optional(),
  // 付箋を枝の形で自動に並べる（親は子の並びの真ん中、子は親の右）。画面からはマインドマップで作るときだけ
  // 入れ（サーバーは作り方を区別しない）、前からあるルームは自由に置くまま。ほかと逆に既定で使わないので、サーバーは入れたときだけ true を送る
  // （無い＝使わない）。画面から送らないときは、今の設定を変えない。
  autoLayout: z.boolean().optional(),
  // グループを変えられるか。false は「このグループで確定」した状態で、枠と名前は見えるが、作る・解く・名前を変える・
  // 枠への出し入れ・AI のグループ分けを受けない（付箋は動かせる）。grouping を切っても確定は残る。
  // 既定は変えられる。grouping と同じく、確定したときだけ false を送り、送らない画面は今の設定を変えない。
  groupingEditable: z.boolean().optional(),
});
export type BoardFeatures = z.infer<typeof BoardFeaturesSchema>;

// サーバーから届く機能。後から足した名前を知らない画面でも部屋を読めるよう、知らない名前は捨てて読む
// （送る側の BoardFeaturesSchema は知らない名前を受けない）。
export const BoardFeaturesStateSchema = z.object(BoardFeaturesSchema.shape);
export type BoardFeature = keyof BoardFeatures;

export const BOARD_FEATURE_NAMES = [
  "pen",
  "hold",
  "branch",
] as const satisfies readonly BoardFeature[];

export const DEFAULT_BOARD_FEATURES: BoardFeatures = { pen: true };

// 欠落（旧サーバー・送らない既定の機能）は既定のとおりに使える。
export function isBoardFeatureOn(
  features: BoardFeatures | undefined,
  feature: Exclude<BoardFeature, "autoLayout">,
): boolean {
  return (features ?? DEFAULT_BOARD_FEATURES)[feature] ?? true;
}

// 枝の形で自動に並べるのは、入れたときだけ（欠落は使わない）。
export function isAutoLayoutOn(features: BoardFeatures | undefined): boolean {
  return features?.autoLayout === true;
}
