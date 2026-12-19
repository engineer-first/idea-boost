import { z } from "zod";
import { isSharingStep, type RoomPhase } from "./phase";

export const SHARING_REACTION_KINDS = [
  "like",
  "clap",
  "surprised",
  "insight",
  "question",
] as const;
export const SharingReactionKindSchema = z.enum(SHARING_REACTION_KINDS);
export type SharingReactionKind = z.infer<typeof SharingReactionKindSchema>;
export const SHARING_REACTION_DURATION_MS = 3_000;
/** 1人が送る間隔。この間の連打は1通にまとめ、押した回数を count で送る。 */
export const SHARING_REACTION_INTERVAL_MS = 300;
/** サーバーが受け付ける最短の間隔。通信の揺れで詰まって届いた分は捨てない。 */
export const SHARING_REACTION_MIN_GAP_MS = 200;
/** 1通にまとめられる押した回数の上限。 */
export const SHARING_REACTION_MAX_COUNT = 6;
export const SharingReactionCountSchema = z
  .int()
  .min(1)
  .max(SHARING_REACTION_MAX_COUNT);
/** 同じ種類がこの間に続いたら、1つのかたまりに合わせる。 */
export const SHARING_REACTION_MERGE_MS = 1_500;
/** 1つのかたまりに合わせ続ける長さの上限。押し続けても画面に居座らせない。 */
export const SHARING_REACTION_MERGE_LIMIT_MS = 8_000;
export const SHARING_REACTION_MAX_VISIBLE = 6;

/** 課題・問い・アイデアの共有画面で、その場の反応だけをルーム全員へ届ける。 */
export function canSendSharingReaction(phase: RoomPhase): boolean {
  return isSharingStep(phase);
}
