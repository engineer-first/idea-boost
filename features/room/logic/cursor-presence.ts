import {
  isCursorSharingAllowed,
  isSharingStep,
  type RoomPhase,
} from "@/contracts/phase";
import type { CursorPresence, ServerMessage } from "@/contracts/room-protocol";

// 付箋の途中位置と同じ間隔で送り、他者の画面でカーソルと付箋をずらさない。
export const CURSOR_SEND_INTERVAL_MS = 40;
export const CURSOR_IDLE_AFTER_MS = 3_000;

export type RemoteCursorPresence = CursorPresence & {
  // サーバー時計との差を持ち込まず、受信したクライアントの時計で idle を判定する。
  lastSeenAt: number;
};

export type RenderedRemoteCursorPresence = RemoteCursorPresence & {
  isIdle: boolean;
};

export function isCursorPresenceAllowed(phase: RoomPhase): boolean {
  return isCursorSharingAllowed(phase);
}

export function isRemoteCursorIdle(
  cursor: Pick<RemoteCursorPresence, "lastSeenAt">,
  now = Date.now(),
): boolean {
  return now - cursor.lastSeenAt >= CURSOR_IDLE_AFTER_MS;
}

export function applyCursorPresenceMessage(
  cursors: RemoteCursorPresence[],
  message: ServerMessage,
  currentUserId: string,
  currentPhase: RoomPhase,
  receivedAt = Date.now(),
): RemoteCursorPresence[] {
  if (message.type === "snapshot") {
    // presence は snapshot に含めず、再接続時に古い位置を復元しない。
    return [];
  }
  if (message.type === "phase:updated") {
    // 共有では付箋を動かしている人のカーソルだけを見せるので、前のステップの位置を残さない。
    return isCursorSharingAllowed(message.phase) &&
      !isSharingStep(message.phase)
      ? cursors.map((cursor) => ({ ...cursor, draggingNoteId: null }))
      : [];
  }
  if (message.type === "cursor:drag-ended") {
    if (isSharingStep(currentPhase))
      return cursors.filter((cursor) => cursor.userId !== message.userId);
    return cursors.map((cursor) =>
      cursor.userId === message.userId
        ? { ...cursor, draggingNoteId: null }
        : cursor,
    );
  }
  if (message.type === "cursor:left" || message.type === "member_left") {
    return cursors.filter((cursor) => cursor.userId !== message.userId);
  }
  if (message.type === "member:renamed")
    return cursors.map((cursor) =>
      cursor.userId === message.member.userId
        ? { ...cursor, name: message.member.name }
        : cursor,
    );
  if (message.type !== "cursor:updated") return cursors;
  if (
    message.cursor.userId === currentUserId ||
    !isCursorSharingAllowed(currentPhase)
  ) {
    return cursors;
  }

  const next: RemoteCursorPresence = {
    ...message.cursor,
    lastSeenAt: receivedAt,
  };
  const index = cursors.findIndex(
    (cursor) => cursor.userId === message.cursor.userId,
  );
  if (index === -1) return [...cursors, next];
  return cursors.map((cursor, cursorIndex) =>
    cursorIndex === index ? next : cursor,
  );
}
