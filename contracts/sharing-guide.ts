// 共有に入ったとき、進め方の案内を読んでいる人のために、1人目の時計を待たせる条件。
// RoomDO の判定と画面が同じ条件を使う。
import type { SharingState } from "./room-protocol";

/** まだ誰も発表しておらず、計時も始まっておらず、待ち終えてもいない間だけ待たせられる。 */
export function canWaitForSharingGuide(
  sharing: SharingState | null | undefined,
): sharing is SharingState {
  return (
    sharing?.status === "active" &&
    sharing.startsAt !== null &&
    sharing.guide !== "done" &&
    sharing.results.every((result) => result === "passed")
  );
}
