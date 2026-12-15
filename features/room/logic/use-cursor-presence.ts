"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { RoomPhase } from "@/contracts/phase";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { createThrottled, type Throttled } from "@/lib/throttle";
import type { CanvasPoint } from "./canvas-camera";
import type { RoomScreenConnectionStatus } from "./connection-status";
import {
  applyCursorPresenceMessage,
  CURSOR_SEND_INTERVAL_MS,
  isCursorPresenceAllowed,
} from "./cursor-presence";
import {
  createRemoteCursorStore,
  type RemoteCursorStore,
} from "./remote-cursor-store";

export type UseCursorPresenceResult = {
  // ほかの人のカーソル。React の状態に置かず、購読した小さな部品だけが描き直す
  // （カーソルは約 25 回/秒届くので、ルームの画面全体を描き直さないため）。
  remoteCursorStore: RemoteCursorStore;
  applyMessage: (message: ServerMessage, receivedAt?: number) => void;
  updateCursor: (point: CanvasPoint, draggingNoteId: string | null) => void;
  leaveCanvas: () => void;
};

export function useCursorPresence({
  currentUserId,
  phase,
  connectionStatus,
  send,
}: {
  currentUserId: string;
  phase: RoomPhase;
  connectionStatus: RoomScreenConnectionStatus;
  send: (message: ClientMessage) => void;
}): UseCursorPresenceResult {
  const storeRef = useRef<ReturnType<typeof createRemoteCursorStore> | null>(
    null,
  );
  storeRef.current ??= createRemoteCursorStore();
  const store = storeRef.current;
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendRef = useRef(send);
  const phaseRef = useRef(phase);
  const connectionStatusRef = useRef(connectionStatus);
  const isPublishedRef = useRef(false);
  const throttledRef = useRef<Throttled<[ClientMessage]> | null>(null);
  sendRef.current = send;
  phaseRef.current = phase;

  useLayoutEffect(() => {
    connectionStatusRef.current = connectionStatus;
  }, [connectionStatus]);

  if (throttledRef.current === null) {
    throttledRef.current = createThrottled(
      (message: ClientMessage) => sendRef.current(message),
      CURSOR_SEND_INTERVAL_MS,
    );
  }

  const leaveCanvas = useCallback(() => {
    throttledRef.current?.cancel();
    if (isPublishedRef.current && connectionStatusRef.current === "open") {
      sendRef.current({ type: "cursor:leave" });
    }
    isPublishedRef.current = false;
  }, []);

  const updateCursor = useCallback(
    (point: CanvasPoint, draggingNoteId: string | null) => {
      if (
        connectionStatusRef.current !== "open" ||
        !isCursorPresenceAllowed(phaseRef.current)
      ) {
        return;
      }
      isPublishedRef.current = true;
      throttledRef.current?.({
        type: "cursor:update",
        x: point.x,
        y: point.y,
        draggingNoteId,
      });
    },
    [],
  );

  // 止まった表示へ変わる時刻にだけ起きる。動いている間に毎コマ確かめず、
  // 全員が止まった後と共有できない間は時計を持たない。
  const syncIdleTimer = useCallback(() => {
    const active =
      connectionStatusRef.current === "open" &&
      isCursorPresenceAllowed(phaseRef.current);
    const nextIdleAt = active ? store.nextIdleAt() : null;
    if (nextIdleAt === null) {
      if (idleTimerRef.current !== null) {
        globalThis.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return;
    }
    // 予約済みなら掛け直さない。その後に動いた分は、起きたときに次の時刻へ掛け直す。
    if (idleTimerRef.current !== null) return;
    idleTimerRef.current = globalThis.setTimeout(
      () => {
        idleTimerRef.current = null;
        store.refreshIdle(Date.now());
        syncIdleTimer();
      },
      Math.max(0, nextIdleAt - Date.now()),
    );
  }, [store]);

  const applyMessage = useCallback(
    (message: ServerMessage, receivedAt = Date.now()) => {
      if (message.type === "phase:updated" || message.type === "snapshot") {
        phaseRef.current = message.phase;
      }
      store.set(
        applyCursorPresenceMessage(
          store.cursors(),
          message,
          currentUserId,
          phaseRef.current,
          receivedAt,
        ),
        receivedAt,
      );
      syncIdleTimer();
    },
    [currentUserId, store, syncIdleTimer],
  );

  useEffect(() => {
    if (connectionStatus !== "open" || !isCursorPresenceAllowed(phase)) {
      leaveCanvas();
      store.set([], Date.now());
    }
    syncIdleTimer();
  }, [connectionStatus, leaveCanvas, phase, store, syncIdleTimer]);

  useEffect(
    () => () => {
      throttledRef.current?.cancel();
      if (idleTimerRef.current !== null)
        globalThis.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    },
    [],
  );

  return {
    remoteCursorStore: store,
    applyMessage,
    updateCursor,
    leaveCanvas,
  };
}
