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
  const idleTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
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

  // 受信済みのカーソルがあり、共有できる間だけ、止まったカーソルを薄くする時計を回す。
  const syncIdleTimer = useCallback(() => {
    const active =
      store.cursors().length > 0 &&
      connectionStatusRef.current === "open" &&
      isCursorPresenceAllowed(phaseRef.current);
    if (active && idleTimerRef.current === null) {
      idleTimerRef.current = globalThis.setInterval(
        () => store.refreshIdle(Date.now()),
        1_000,
      );
    } else if (!active && idleTimerRef.current !== null) {
      globalThis.clearInterval(idleTimerRef.current);
      idleTimerRef.current = null;
    }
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
        globalThis.clearInterval(idleTimerRef.current);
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
