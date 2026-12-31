"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  type ClientMessage,
  NEAR_NOTE_QUERY_MAX_LENGTH,
  type ServerMessage,
} from "@/contracts/room-protocol";

// RoomDO は 3 秒で切り上げて返す。接続が切れるなどで返らないときは、ここで待つのをやめる。
const GIVE_UP_MS = 4_000;
const NOTHING: readonly string[] = [];

/** 意味の近い付箋を RoomDO に頼む。見つからない・遅い・失敗は、どれも空の結果にする。 */
export function useNearNoteSearch({
  send,
}: {
  send: (message: ClientMessage) => boolean;
}) {
  const waitingRef = useRef(
    new Map<string, (noteIds: readonly string[]) => void>(),
  );
  useEffect(() => {
    const waiting = waitingRef.current;
    return () => {
      for (const finish of [...waiting.values()]) finish(NOTHING);
    };
  }, []);

  const find = useCallback(
    (text: string) =>
      new Promise<readonly string[]>((resolve) => {
        const query = text.trim();
        const requestId = crypto.randomUUID();
        if (
          query === "" ||
          query.length > NEAR_NOTE_QUERY_MAX_LENGTH ||
          !send({ type: "note:search-near", requestId, query })
        ) {
          resolve(NOTHING);
          return;
        }
        const finish = (noteIds: readonly string[]) => {
          clearTimeout(timer);
          waitingRef.current.delete(requestId);
          resolve(noteIds);
        };
        const timer = setTimeout(() => finish(NOTHING), GIVE_UP_MS);
        waitingRef.current.set(requestId, finish);
      }),
    [send],
  );

  const applyMessage = useCallback((message: ServerMessage): boolean => {
    if (message.type !== "note:search-near:result") return false;
    waitingRef.current.get(message.requestId)?.(message.noteIds);
    return true;
  }, []);

  return { find, applyMessage };
}
