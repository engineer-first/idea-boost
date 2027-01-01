"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClientMessage,
  ProtocolNote,
  ServerMessage,
} from "@/contracts/room-protocol";
import type { RecoveryItem, RecoveryReason } from "@/features/notes";

type Pending = {
  operationId: string;
  content: string;
  contentRevision: number;
  phaseRevision: number;
  /** サーバーへ送ったか。切れて送れなかった本文は、つなぎ直すまで false。 */
  sent: boolean;
  /** 切断をまたいだか。本人はもう編集していないので、断られたら黙って捨てずに返す。 */
  held: boolean;
  /** 切れたときに変換の途中だったか。途中の文字は自動で送らない。 */
  composing: boolean;
  /** 返事を待っていた、ひとつ前の本文。これが届いていても、ほかの人の直しとは数えない。 */
  previous?: string;
};
type PendingNotes = ReadonlyMap<string, Pending>;

/**
 * フリーボードで、板に出した付箋・吹き出しを直したときの確定。
 * 打っている間は送らず、確定（Enter・外を押す）したときに 1 回だけ送る。共同で編む板なので、
 * 後から確定したほうが勝つ（サーバーは見ていた版が古くても受ける）。返事が来るまでは
 * 直した本文を画面に出しておき、保存か断りが届いたら板の本文に戻す（断りは画面に出さない）。
 *
 * 打っている間・返事を待つ間に切れたら、本文を付箋に出したまま持ち、つなぎ直したら送る。
 * 切れている間にほかの人が直していたら上書きせず、「未反映の文章」として本人に返す。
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
  const [pending, setPending] = useState<PendingNotes>(() => new Map());
  const [recoveries, setRecoveries] = useState<readonly RecoveryItem[]>([]);
  const pendingRef = useRef(pending);
  // 打っている途中の本文。start は打ち始めの本文で、そこへ戻したら（取り消したら）控えない。
  const typingRef = useRef(new Map<string, { start: string; text: string }>());
  const composingRef = useRef(new Set<string>());
  const phaseRevisionRef = useRef(phaseRevision);
  useEffect(() => {
    phaseRevisionRef.current = phaseRevision;
  }, [phaseRevision]);

  const put = useCallback((noteId: string, entry: Pending | null) => {
    const next = new Map(pendingRef.current);
    if (entry) next.set(noteId, entry);
    else next.delete(noteId);
    pendingRef.current = next;
    setPending(next);
  }, []);

  const recover = useCallback(
    (noteId: string, text: string, reason: RecoveryReason) => {
      put(noteId, null);
      setRecoveries((current) => [
        ...current.filter((item) => item.noteId !== noteId),
        { noteId, text, reason },
      ]);
    },
    [put],
  );

  const transmit = useCallback(
    (noteId: string, entry: Pending) => {
      const sent = send({
        type: "note:update-content",
        noteId,
        content: entry.content,
        operationId: entry.operationId,
        expectedContentRevision: entry.contentRevision,
        expectedPhaseRevision: entry.phaseRevision,
      });
      put(noteId, { ...entry, sent, held: entry.held || !sent });
    },
    [put, send],
  );

  const commit = useCallback(
    (noteId: string, content: string) => {
      typingRef.current.delete(noteId);
      composingRef.current.delete(noteId);
      const note = noteOf(noteId);
      // 返事を待っている本文があれば、それと比べる（元の本文へ書き戻した確定も送る）。
      const shown = pendingRef.current.get(noteId)?.content ?? note?.content;
      if (!note || shown === content) return;
      setRecoveries((current) =>
        current.some((item) => item.noteId === noteId)
          ? current.filter((item) => item.noteId !== noteId)
          : current,
      );
      transmit(noteId, {
        operationId: crypto.randomUUID(),
        content,
        contentRevision: note.contentRevision,
        phaseRevision,
        sent: false,
        held: false,
        composing: false,
        previous: pendingRef.current.get(noteId)?.content,
      });
    },
    [noteOf, phaseRevision, transmit],
  );

  const change = useCallback(
    (noteId: string, text: string) => {
      const start =
        typingRef.current.get(noteId)?.start ??
        pendingRef.current.get(noteId)?.content ??
        noteOf(noteId)?.content;
      if (start === undefined || start === text)
        typingRef.current.delete(noteId);
      else typingRef.current.set(noteId, { start, text });
    },
    [noteOf],
  );
  /** 確定せずに編集が終わった。控えていた本文を、後で切れたときに送らない。 */
  const discard = useCallback((noteId: string) => {
    typingRef.current.delete(noteId);
    composingRef.current.delete(noteId);
  }, []);
  const compositionStart = useCallback((noteId: string) => {
    composingRef.current.add(noteId);
  }, []);
  const compositionEnd = useCallback(
    (noteId: string, text: string) => {
      composingRef.current.delete(noteId);
      change(noteId, text);
    },
    [change],
  );

  /** 切れた。打っていた本文も、返事を待つ本文と同じように持つ。 */
  const suspend = useCallback(() => {
    for (const [noteId, entry] of pendingRef.current)
      if (!entry.held) put(noteId, { ...entry, held: true });
    for (const [noteId, { text }] of typingRef.current) {
      const note = noteOf(noteId);
      const waiting = pendingRef.current.get(noteId);
      if (!note || text === (waiting?.content ?? note.content)) continue;
      put(noteId, {
        operationId: crypto.randomUUID(),
        content: text,
        contentRevision: note.contentRevision,
        phaseRevision: phaseRevisionRef.current,
        sent: false,
        held: true,
        composing: composingRef.current.has(noteId),
        previous: waiting?.content,
      });
    }
    typingRef.current.clear();
    composingRef.current.clear();
  }, [noteOf, put]);

  /** もうつなぎ直せない。持っている本文を本人に返す。 */
  const recoverDisconnected = useCallback(() => {
    suspend();
    for (const [noteId, entry] of pendingRef.current)
      recover(
        noteId,
        entry.content,
        entry.sent ? "result-unknown" : "not-editable",
      );
  }, [recover, suspend]);

  // 届いていなかった本文を、つなぎ直した板の上で送る。重ねて届いても、同じ操作は 1 回だけ保存される。
  const resume = useCallback(
    (noteId: string, entry: Pending, note: ProtocolNote | undefined) => {
      if (!note) recover(noteId, entry.content, "missing");
      else if (note.content === entry.content) put(noteId, null);
      else if (entry.composing)
        recover(noteId, entry.content, "interrupted-composition");
      else if (
        note.contentRevision !== entry.contentRevision &&
        note.content !== entry.previous
      )
        recover(noteId, entry.content, "conflict");
      else transmit(noteId, entry);
    },
    [put, recover, transmit],
  );

  const applySnapshot = useCallback(
    (message: Extract<ServerMessage, { type: "snapshot" }>) => {
      for (const [noteId, entry] of pendingRef.current) {
        const note = message.notes.find(({ id }) => id === noteId);
        // 前のステップへ戻したら、戻す前の本文は本流の下書きと同じく捨てる。
        if (entry.phaseRevision < (message.rollbackRevision ?? 0))
          put(noteId, null);
        else if (
          message.phase.kind !== "free" ||
          message.phaseRevision !== entry.phaseRevision
        ) {
          if (note?.content === entry.content) put(noteId, null);
          else recover(noteId, entry.content, "not-editable");
        }
        // 届いていたかは板の本文だけでは分からない（後からほかの人が直したかもしれない）ので、先に聞く。
        else if (entry.sent)
          send({ type: "note:content-status", operationId: entry.operationId });
        // 受け取った板を画面に当て終えるまで送れない。
        else
          queueMicrotask(() => {
            if (pendingRef.current.get(noteId) === entry)
              resume(noteId, entry, note);
          });
      }
    },
    [put, recover, resume, send],
  );

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      if (message.type === "snapshot") {
        applySnapshot(message);
        return;
      }
      if (
        message.type !== "note:content-saved" &&
        message.type !== "note:content-status-result" &&
        message.type !== "error"
      )
        return;
      const found = [...pendingRef.current].find(
        ([, { operationId }]) => operationId === message.operationId,
      );
      if (!found) return;
      const [noteId, entry] = found;
      if (
        message.type === "note:content-status-result" &&
        message.status !== "accepted"
      )
        resume(noteId, entry, noteOf(noteId));
      else if (message.type === "error" && entry.held)
        recover(noteId, entry.content, "not-editable");
      else put(noteId, null);
    },
    [applySnapshot, noteOf, put, recover, resume],
  );

  // 進行が変わったら、返事を待っていた本文は板の本文に任せる（返事が来ないまま残さない）。
  const draftValue = useCallback(
    (noteId: string) => {
      const entry = pending.get(noteId);
      return entry?.phaseRevision === phaseRevision ? entry.content : undefined;
    },
    [pending, phaseRevision],
  );

  return {
    change,
    commit,
    discard,
    compositionStart,
    compositionEnd,
    suspend,
    recoverDisconnected,
    applyMessage,
    draftValue,
    recoveries,
  };
}
