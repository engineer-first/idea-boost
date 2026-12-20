import { useEffect, useState } from "react";
import type { SharingState, TimerState } from "@/contracts/room-protocol";
import {
  canReclaimSharingTurn,
  SHARING_RECLAIM_MS,
} from "@/contracts/sharing-reclaim";

// 押してから RoomDO に届くまでに期限が過ぎないよう、画面では少し早くしまう。
const CLOSE_EARLY_MS = 1000;

/** 「次の人へ」を押した直後の本人に、「自分の番に戻す」を出しておくか。 */
export function useSharingReclaim({
  sharing,
  timer,
  serverOffsetMs,
  userId,
}: {
  sharing: SharingState | null;
  timer: TimerState;
  serverOffsetMs: number;
  userId: string;
}): boolean {
  // しまう時刻に描き直すための印。出すかどうかは描画のたびに今の時刻から決める。
  const [, redraw] = useState(0);
  const open =
    sharing !== null &&
    canReclaimSharingTurn({
      sharing,
      timer,
      userId,
      now: Date.now() + serverOffsetMs + CLOSE_EARLY_MS,
    });
  const closesAt =
    open && sharing.startsAt === null && timer.status === "running"
      ? timer.endsAt -
        timer.durationMs +
        SHARING_RECLAIM_MS -
        CLOSE_EARLY_MS -
        serverOffsetMs
      : null;
  useEffect(() => {
    if (closesAt === null) return;
    const id = window.setTimeout(
      () => redraw((count) => count + 1),
      Math.max(0, closesAt - Date.now()),
    );
    return () => window.clearTimeout(id);
  }, [closesAt]);
  return open;
}
