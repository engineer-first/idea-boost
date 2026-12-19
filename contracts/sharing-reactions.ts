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
/** サーバーが1人から受け付ける、ならした間隔。 */
export const SHARING_REACTION_MIN_GAP_MS = 200;
/** 通信が詰まって一度に届いても受け付ける数。画面が送る3秒ぶん。 */
export const SHARING_REACTION_BURST = 10;
/** 混んでいても、1人が3秒の間に新しい絵で出せる数。これを超えた分から場所をゆずる。 */
export const SHARING_REACTION_FAIR_SHARE = 3;
/** 1通にまとめられる押した回数の上限。 */
export const SHARING_REACTION_MAX_COUNT = 6;
export const SharingReactionCountSchema = z
  .int()
  .min(1)
  .max(SHARING_REACTION_MAX_COUNT);

/** 課題・問い・アイデアの共有画面で、その場の反応だけをルーム全員へ届ける。 */
export function canSendSharingReaction(phase: RoomPhase): boolean {
  return isSharingStep(phase);
}
