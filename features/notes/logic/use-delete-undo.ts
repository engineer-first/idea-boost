"use client";

// フリーボードで自分が消した付箋を、元に戻す（Ctrl/⌘+Z・消した直後の「元に戻す」）で戻す。
// 戻すのは RoomDO が控えた付箋で、位置・色・グループ・枝・票は RoomDO がそろえて全員へ配る。
// 範囲で選んでまとめて消した付箋は、1 回の元に戻すでまとめて戻す。
import { useCallback, useRef, useState } from "react";
import { NOTE_UNDELETE_WINDOW_MS } from "@/contracts/note-undelete";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";

// 範囲で選んで消すと、消した知らせが続けて届く。この間に届いた分を 1 回の消しにまとめる。
const BATCH_MS = 600;

type Entry = { id: number; noteIds: string[]; at: number };

export type UseDeleteUndoOptions = {
  send: (message: ClientMessage) => unknown;
  /** フリーボードのときだけ true。ほかの板では消しても元に戻すに入れない。 */
  enabled: boolean;
  connected: boolean;
  /** 自分の消しが板に反映されたとき。まとめて消した枚数と、その消しを戻すときに undo へ渡す id を渡す。 */
  onDeleted?: (count: number, entryId: number) => void;
  now?: () => number;
};

export function useDeleteUndo({
  send,
  enabled,
  connected,
  onDeleted,
  now = Date.now,
}: UseDeleteUndoOptions) {
  const pending = useRef(new Set<string>());
  const entries = useRef<Entry[]>([]);
  const nextId = useRef(1);
  const [, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const options = useRef({ enabled, connected, onDeleted, now });
  options.current = { enabled, connected, onDeleted, now };

  const live = useCallback(() => {
    const limit = options.current.now() - NOTE_UNDELETE_WINDOW_MS;
    entries.current = entries.current.filter((entry) => entry.at >= limit);
    return entries.current;
  }, []);

  const clear = useCallback(() => {
    pending.current.clear();
    entries.current = [];
    refresh();
  }, [refresh]);

  const observeOutgoing = useCallback((message: ClientMessage) => {
    if (message.type === "note:delete" && options.current.enabled)
      pending.current.add(message.noteId);
  }, []);

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      if (message.type === "snapshot" || message.type === "phase:updated") {
        clear();
        return;
      }
      if (message.type === "note:inserted") {
        const id = message.note.id;
        if (!entries.current.some((entry) => entry.noteIds.includes(id)))
          return;
        entries.current = entries.current
          .map((entry) => ({
            ...entry,
            noteIds: entry.noteIds.filter((noteId) => noteId !== id),
          }))
          .filter((entry) => entry.noteIds.length > 0);
        refresh();
        return;
      }
      if (message.type !== "note:deleted") return;
      if (!pending.current.delete(message.noteId)) return;
      const at = options.current.now();
      const last = entries.current.at(-1);
      if (last && at - last.at <= BATCH_MS) {
        last.noteIds.push(message.noteId);
        last.at = at;
      } else
        entries.current.push({
          id: nextId.current++,
          noteIds: [message.noteId],
          at,
        });
      const entry = entries.current.at(-1);
      if (entry) options.current.onDeleted?.(entry.noteIds.length, entry.id);
      refresh();
    },
    [clear, refresh],
  );

  /**
   * 消した付箋を戻す。id を渡すと、その消しだけを戻す（通知のボタン。もう戻っていれば何もしない）。
   * 渡さなければ、いちばん新しい消しを戻す（Ctrl/⌘+Z・道具欄）。戻した枚数を返す。
   */
  const undo = useCallback(
    (entryId?: number): number => {
      if (!options.current.connected || !options.current.enabled) return 0;
      const current = live();
      const index =
        entryId === undefined
          ? current.length - 1
          : current.findIndex((entry) => entry.id === entryId);
      const entry = current[index];
      if (!entry) return 0;
      entries.current = current.filter((_, i) => i !== index);
      refresh();
      for (const noteId of entry.noteIds)
        send({ type: "note:undelete", noteId });
      return entry.noteIds.length;
    },
    [live, refresh, send],
  );

  const count = enabled && connected ? (live().at(-1)?.noteIds.length ?? 0) : 0;
  const latest = enabled && connected ? live().at(-1) : undefined;
  return {
    canUndo: count > 0,
    /** 次の元に戻すで戻る消しの時刻。戻せる消しが無ければ null。 */
    latestAt: latest?.at ?? null,
    /** 次の元に戻すで戻る枚数。 */
    count,
    undo,
    observeOutgoing,
    applyMessage,
    clear,
  };
}
