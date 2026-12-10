"use client";

import { useCallback, useState } from "react";
import type {
  ClientMessage,
  ProtocolNote,
  ServerMessage,
} from "@/contracts/room-protocol";

type Pending = { operationId: string; content: string };

/**
 * フリーボードで、板に出した付箋・吹き出しを直したときの確定。
 * 打っている間は送らず、確定（Enter・外を押す）したときに 1 回だけ送る。共同で編む板なので、
 * 後から確定したほうが勝つ（サーバーは見ていた版が古くても受ける）。返事が来るまでは
 * 直した本文を画面に出しておき、保存か断りが届いたら板の本文に戻す（断りは画面に出さない）。
 */
export function useFreeBoardRewrite({
  send,
  phaseRevision,
  noteOf,
}: {
  send: (message: ClientMessage) => boolean;
  phaseRevision: number;
  noteOf: (noteId: string) => ProtocolNote | undefined;
}) {
  const [pending, setPending] = useState<ReadonlyMap<string, Pending>>(
    () => new Map(),
  );
  // 進行が変わったら、返事を待っていた本文は板の本文に任せる（返事が来ないまま残さない）。
  const [pendingPhaseRevision, setPendingPhaseRevision] =
    useState(phaseRevision);
  if (pendingPhaseRevision !== phaseRevision) {
    setPendingPhaseRevision(phaseRevision);
    if (pending.size > 0) setPending(new Map());
  }

  const commit = useCallback(
    (noteId: string, content: string) => {
      const note = noteOf(noteId);
      // 返事を待っている本文があれば、それと比べる（元の本文へ書き戻した確定も送る）。
      const shown = pending.get(noteId)?.content ?? note?.content;
      if (!note || shown === content) return;
      const operationId = crypto.randomUUID();
      const sent = send({
        type: "note:update-content",
        noteId,
        content,
        operationId,
        expectedContentRevision: note.contentRevision,
        expectedPhaseRevision: phaseRevision,
      });
      if (!sent) return;
      setPending((current) =>
        new Map(current).set(noteId, { operationId, content }),
      );
    },
    [noteOf, pending, phaseRevision, send],
  );

  const settle = useCallback((operationId: string) => {
    setPending((current) => {
      const entry = [...current].find(
        ([, value]) => value.operationId === operationId,
      );
      if (!entry) return current;
      const next = new Map(current);
      next.delete(entry[0]);
      return next;
    });
  }, []);

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      if (message.type === "note:content-saved") settle(message.operationId);
      else if (message.type === "error" && message.operationId !== undefined)
        settle(message.operationId);
      else if (message.type === "snapshot")
        setPending((current) => (current.size === 0 ? current : new Map()));
    },
    [settle],
  );

  const draftValue = useCallback(
    (noteId: string) => pending.get(noteId)?.content,
    [pending],
  );

  return { commit, applyMessage, draftValue };
}
