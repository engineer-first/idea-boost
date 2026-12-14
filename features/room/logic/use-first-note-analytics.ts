"use client";

import { useEffect, useRef } from "react";
import type { RoomPhase } from "@/contracts/phase";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { roomStepKindOf } from "./room-analytics";

// 端末ごと・ルームごとに 1 回だけ数えた印。ルーム ID はこの端末の保存先の鍵にだけ使い、送らない。
const storageKey = (roomId: string) => `idea-boost:first-note:${roomId}`;

function alreadyCounted(roomId: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(roomId)) === "1";
  } catch {
    return false;
  }
}

function markCounted(roomId: string): void {
  try {
    window.localStorage.setItem(storageKey(roomId), "1");
  } catch {
    // 保存できない端末では、この画面の中でだけ 1 回にする。
  }
}

/** 最初の付箋を出したときに送る値。盤面とステップの種類と番号だけで、本文・名前・ID は入れない。 */
export function firstNoteProperties(
  phase: RoomPhase,
): Record<string, string> | null {
  if (phase.kind === "lobby") return null;
  if (phase.kind === "free") return { board: "free", kind: "free" };
  return {
    board: "step",
    kind: roomStepKindOf(phase),
    phase: String(phase.phase),
    step: String(phase.step),
  };
}

/**
 * 参加者がそのルームで初めて自分の付箋を出したとき（作れたと届いたとき）に 1 回だけ数える。
 * 書いてから離れたのか、書かずに離れたのかを、最後のステップと合わせて見分ける。
 */
export function useFirstNoteAnalytics({
  roomId,
  phase,
  receipt,
}: {
  roomId: string;
  phase: RoomPhase;
  /** 自分が出した付箋が作れたという受け取り。 */
  receipt: { operationId: string; noteId: string } | null;
}): void {
  const countedRoom = useRef<string | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const operationId = receipt?.operationId ?? null;
  useEffect(() => {
    if (operationId === null || countedRoom.current === roomId) return;
    countedRoom.current = roomId;
    if (alreadyCounted(roomId)) return;
    const properties = firstNoteProperties(phaseRef.current);
    if (!properties) return;
    markCounted(roomId);
    void captureAnalyticsEvent("note_first_added", properties);
  }, [operationId, roomId]);
}
