"use client";

// フリーボードの発表（ADR 0048）。届いた状態を持ち、始める・終える・次へ送る・並べ替える・やめるを送る。
// 状態の真実は RoomDO にあり、ここでは楽観的に変えず、返ってきた状態で描き直す。
import { useCallback, useRef, useState } from "react";
import type {
  FreePresentationResult,
  FreePresentationState,
} from "@/contracts/free-presentation";
import type { RoomPhase } from "@/contracts/phase";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import {
  applyFreePresentationServerMessage,
  freePresenterIdOf,
  moveWaitingPresenter,
} from "./free-presentation";

export type UseFreePresentationResult = {
  /** フリーボードの発表。フリーボード以外と、発表していなければ null。 */
  presentation: FreePresentationState | null;
  /** 自分が今の発表者か。 */
  isPresenter: boolean;
  start: () => void;
  advance: (outcome: FreePresentationResult) => void;
  /** まだの人を順番の toIndex の所へ動かす。 */
  move: (userId: string, toIndex: number) => void;
  stop: () => void;
  /** 発表のメッセージなら畳み込んで true。 */
  applyMessage: (message: ServerMessage) => boolean;
};

export function useFreePresentation({
  phase,
  connected,
  send,
  currentUserId,
}: {
  phase: RoomPhase;
  connected: boolean;
  send: (message: ClientMessage) => void;
  currentUserId: string;
}): UseFreePresentationResult {
  const [received, setReceived] = useState<FreePresentationState | null>(null);
  const presentation = phase.kind === "free" ? received : null;
  const latest = useRef(presentation);
  latest.current = presentation;
  const sendIfConnected = useCallback(
    (message: ClientMessage) => {
      if (connected) send(message);
    },
    [connected, send],
  );

  const applyMessage = useCallback((message: ServerMessage) => {
    setReceived((current) =>
      applyFreePresentationServerMessage(current, message),
    );
    return message.type === "free-presentation:updated";
  }, []);

  const start = useCallback(
    () => sendIfConnected({ type: "free-presentation:start" }),
    [sendIfConnected],
  );
  const advance = useCallback(
    (outcome: FreePresentationResult) => {
      const current = latest.current;
      if (current?.status !== "active") return;
      sendIfConnected({
        type: "free-presentation:advance",
        revision: current.revision,
        outcome,
      });
    },
    [sendIfConnected],
  );
  const move = useCallback(
    (userId: string, toIndex: number) => {
      const current = latest.current;
      if (current?.status !== "active") return;
      const order = moveWaitingPresenter(current, userId, toIndex);
      if (!order) return;
      sendIfConnected({
        type: "free-presentation:reorder",
        revision: current.revision,
        order,
      });
    },
    [sendIfConnected],
  );
  const stop = useCallback(() => {
    const current = latest.current;
    if (!current) return;
    sendIfConnected({
      type: "free-presentation:stop",
      presentationId: current.id,
    });
  }, [sendIfConnected]);

  return {
    presentation,
    isPresenter: freePresenterIdOf(presentation) === currentUserId,
    start,
    advance,
    move,
    stop,
    applyMessage,
  };
}
