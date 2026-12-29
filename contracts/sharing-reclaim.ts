// 共有で「次の人へ」を押し間違えた発表者が、自分の番に戻せる条件。
// RoomDO の判定と画面の出し分けが同じ条件を使う。
import type { SharingState, TimerState } from "./room-protocol";

/** 次の人の発表が始まってから、前の発表者が自分の番に戻せる長さ。話し始めた人の番を奪わない短さにする。 */
export const SHARING_RECLAIM_MS = 8000;

/** 直前に自分の番を終えた本人だけが、次の人の予告中と、始まってすぐの間だけ戻せる。 */
export function canReclaimSharingTurn({
  sharing,
  timer,
  userId,
  now,
}: {
  sharing: Pick<
    SharingState,
    "status" | "currentIndex" | "results" | "startsAt"
  > & { order: readonly { userId: string }[] };
  timer: TimerState;
  userId: string;
  /** RoomDO の時計の今。 */
  now: number;
}): boolean {
  const { status, currentIndex, order, results, startsAt } = sharing;
  if (status !== "active" || currentIndex === null || currentIndex === 0)
    return false;
  if (
    results.length !== currentIndex ||
    results[currentIndex - 1] !== "done" ||
    order[currentIndex - 1]?.userId !== userId
  )
    return false;
  if (startsAt !== null) return true;
  // 延長するとタイマーが始まり直し、下の計算では延長した時刻が発表の始まりに見える。
  return (
    timer.status === "running" &&
    !timer.extensionUsed &&
    now - (timer.endsAt - timer.durationMs) < SHARING_RECLAIM_MS
  );
}
