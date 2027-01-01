"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { WordSwapPart } from "@/contracts/word-swaps";

// RoomDO は 10 秒で切り上げて返す。接続が切れるなどで返らないときは、ここで待つのをやめる。
const GIVE_UP_MS = 12_000;

export type WordSwapsState =
  | { status: "loading" }
  | { status: "ready"; parts: readonly WordSwapPart[] }
  | { status: "failed"; retryable: boolean };

/** 「言葉をつまむ」の言葉を RoomDO に頼み、課題の文ごとに持つ。頼むのは人が開いた・もう一度を押したときだけ。 */
export function useWordSwaps({
  problem,
  send,
}: {
  problem: string | null;
  send: (message: ClientMessage) => boolean;
}) {
  const [states, setStates] = useState<Record<string, WordSwapsState>>({});
  const waitingRef = useRef(
    new Map<
      string,
      { problem: string; timer: ReturnType<typeof setTimeout> }
    >(),
  );
  useEffect(() => {
    const waiting = waitingRef.current;
    return () => {
      for (const { timer } of waiting.values()) clearTimeout(timer);
      waiting.clear();
    };
  }, []);

  const settle = useCallback((requestId: string, state: WordSwapsState) => {
    const waiting = waitingRef.current.get(requestId);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    waitingRef.current.delete(requestId);
    setStates((current) => ({ ...current, [waiting.problem]: state }));
  }, []);

  const state = problem === null ? undefined : states[problem];
  const open = () => {
    if (problem === null || state?.status === "ready") return;
    if ([...waitingRef.current.values()].some((w) => w.problem === problem))
      return;
    const requestId = crypto.randomUUID();
    const timer = setTimeout(
      () => settle(requestId, { status: "failed", retryable: true }),
      GIVE_UP_MS,
    );
    waitingRef.current.set(requestId, { problem, timer });
    setStates((current) => ({ ...current, [problem]: { status: "loading" } }));
    if (!send({ type: "word-swaps:open", requestId }))
      settle(requestId, { status: "failed", retryable: true });
  };

  const applyMessage = useCallback(
    (message: ServerMessage): boolean => {
      if (message.type !== "word-swaps:result") return false;
      settle(
        message.requestId,
        message.status === "ready"
          ? { status: "ready", parts: message.parts }
          : { status: "failed", retryable: message.retryable },
      );
      return true;
    },
    [settle],
  );

  return { state, open, applyMessage };
}
