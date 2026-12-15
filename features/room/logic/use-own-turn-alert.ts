"use client";

import { useEffect, useRef, useState } from "react";
import type { SharingState } from "@/contracts/room-protocol";
import { TIMER_ALERT_VISIBLE_MS } from "./use-timer-alert";

/** 最後に知らせた番の記録先（localStorage）。再読み込み・入り直しで同じ番を出し直さない。 */
export const OWN_TURN_ALERT_STORAGE_KEY = "sharing-own-turn-alerted";

export type UseOwnTurnAlertOptions = {
  sharing: SharingState | null;
  currentUserId: string;
  /** 共有のステップにいて、つながっている間だけ知らせる。 */
  active?: boolean;
};

/**
 * 自分の番を見分ける鍵。番が替わるたびに RoomDO が振り直す revision を使う。
 * 発表の開始（開始待ちの解除）や名前の変更では変わらないので、同じ番を 2 度数えない。
 * 順番に自分しかいないときは、知らせる相手のいる「番」ではないので null。
 */
function ownTurnKeyOf(
  sharing: SharingState | null,
  currentUserId: string,
): string | null {
  if (sharing?.status !== "active" || sharing.currentIndex === null)
    return null;
  if (sharing.order.length < 2) return null;
  return sharing.order[sharing.currentIndex]?.userId === currentUserId
    ? sharing.revision
    : null;
}

function readAlertedTurn(): string | null {
  try {
    return window.localStorage.getItem(OWN_TURN_ALERT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeAlertedTurn(turnKey: string): void {
  try {
    window.localStorage.setItem(OWN_TURN_ALERT_STORAGE_KEY, turnKey);
  } catch {
    // 記録できない端末でも、この画面の間は同じ番を出し直さない。
  }
}

/**
 * 共有のステップで発表の番が自分に回ってきたときに、1 つの番につき 1 度だけ知らせる。
 * 出しておく長さはタイマーの知らせ（残り1分・時間切れ）と同じ。
 */
export function useOwnTurnAlert({
  sharing,
  currentUserId,
  active = true,
}: UseOwnTurnAlertOptions): boolean {
  const [shownTurn, setShownTurn] = useState<string | null>(null);
  const alertedTurns = useRef(new Set<string>());
  // 端末の記録は開いた時に 1 度だけ読む。同じ人が並べて開いた別のタブの知らせは止めない。
  const storedTurn = useRef<string | null | undefined>(undefined);
  const turnKey = active ? ownTurnKeyOf(sharing, currentUserId) : null;

  useEffect(() => {
    if (turnKey === null) {
      setShownTurn(null);
      return;
    }
    if (storedTurn.current === undefined)
      storedTurn.current = readAlertedTurn();
    if (alertedTurns.current.has(turnKey)) return;
    alertedTurns.current.add(turnKey);
    if (storedTurn.current === turnKey) return;
    writeAlertedTurn(turnKey);
    setShownTurn(turnKey);
  }, [turnKey]);

  useEffect(() => {
    if (shownTurn === null) return;
    const timeout = window.setTimeout(
      () => setShownTurn(null),
      TIMER_ALERT_VISIBLE_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [shownTurn]);

  return shownTurn !== null && shownTurn === turnKey;
}
