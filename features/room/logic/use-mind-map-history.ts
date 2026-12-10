"use client";

// マインドマップの部屋で、自分の枝の操作と書き換えを元に戻す・やり直す。
// 戻すのは、逆の操作を RoomDO へ送ること（つないだ枝は外す、つなぎ直しは元の親の元の位置へ、
// 書き足した付箋は消し、やり直すで消した付箋を戻す、書き換えは元の本文へ）。
// 付箋を消した操作は useDeleteUndo が戻すので、ここでは扱わない。
import { useCallback, useRef, useState } from "react";
import type { BoardBranch } from "@/contracts/board-branch";
import type {
  ClientMessage,
  ProtocolNote,
  ServerMessage,
} from "@/contracts/room-protocol";

export type MindMapHistoryState = {
  branches: readonly BoardBranch[];
  notes: readonly ProtocolNote[];
  phaseRevision: number;
};

type Step = (state: MindMapHistoryState) => ClientMessage | null;
type Entry = { at: number; undo: Step; redo: Step };

export type UseMindMapHistoryOptions = {
  /** 送った操作を履歴へ映さない送り方（戻す・やり直すの送信を積み直さないため）。 */
  send: (message: ClientMessage) => unknown;
  /** マインドマップの部屋で、接続しているときだけ true。 */
  enabled: boolean;
  /** 送る直前の枝・付箋・進行の版。 */
  read: () => MindMapHistoryState;
  now?: () => number;
};

/** 子のいまの親と、兄弟の中で次にいる子（最後なら null）。親が無ければ null。 */
function placeOf(
  branches: readonly BoardBranch[],
  childId: string,
): { parentId: string; beforeChildId: string | null } | null {
  const branch = branches.find((b) => b.childId === childId);
  if (!branch) return null;
  const siblings = branches
    .filter((b) => b.parentId === branch.parentId)
    .map((b) => b.childId);
  return {
    parentId: branch.parentId,
    beforeChildId: siblings[siblings.indexOf(childId) + 1] ?? null,
  };
}

function backTo(
  childId: string,
  place: { parentId: string; beforeChildId: string | null } | null,
): ClientMessage {
  return place
    ? { type: "branch:connect", childId, ...place }
    : { type: "branch:disconnect", childId };
}

function rewrite(noteId: string, content: string): Step {
  return (state) => {
    const note = state.notes.find((n) => n.id === noteId);
    if (!note) return null;
    return {
      type: "note:update-content",
      noteId,
      content,
      operationId: crypto.randomUUID(),
      expectedContentRevision: note.contentRevision,
      expectedPhaseRevision: state.phaseRevision,
    };
  };
}

export function useMindMapHistory({
  send,
  enabled,
  read,
  now = Date.now,
}: UseMindMapHistoryOptions) {
  const done = useRef<Entry[]>([]);
  const undone = useRef<Entry[]>([]);
  // 返事を待っている書き足し（operationId）と書き換え（operationId → 前後の本文）。
  const growing = useRef(new Set<string>());
  const rewriting = useRef(
    new Map<string, { noteId: string; before: string; after: string }>(),
  );
  // 戻す・やり直すで送った書き換えの operationId。返事が来ても履歴に積まない。
  const replaying = useRef(new Set<string>());
  const [, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const options = useRef({ send, enabled, read, now });
  options.current = { send, enabled, read, now };

  const push = useCallback(
    (undo: Step, redo: Step) => {
      done.current.push({ at: options.current.now(), undo, redo });
      undone.current = [];
      refresh();
    },
    [refresh],
  );

  const clear = useCallback(() => {
    done.current = [];
    undone.current = [];
    growing.current.clear();
    rewriting.current.clear();
    refresh();
  }, [refresh]);

  const observeOutgoing = useCallback(
    (message: ClientMessage) => {
      if (!options.current.enabled) return;
      const state = options.current.read();
      switch (message.type) {
        case "branch:connect": {
          const before = placeOf(state.branches, message.childId);
          const unchanged =
            before?.parentId === message.parentId &&
            (message.beforeChildId === undefined ||
              message.beforeChildId === before.beforeChildId ||
              message.beforeChildId === message.childId);
          if (unchanged) return;
          push(
            () => backTo(message.childId, before),
            () => message,
          );
          return;
        }
        case "branch:disconnect": {
          const before = placeOf(state.branches, message.childId);
          if (!before) return;
          push(
            () => backTo(message.childId, before),
            () => message,
          );
          return;
        }
        case "branch:grow":
          growing.current.add(message.operationId);
          return;
        case "note:create":
          if (message.operationId) growing.current.add(message.operationId);
          return;
        case "note:update-content": {
          if (replaying.current.delete(message.operationId)) return;
          const note = state.notes.find((n) => n.id === message.noteId);
          if (!note || note.content === message.content) return;
          rewriting.current.set(message.operationId, {
            noteId: message.noteId,
            before: note.content,
            after: message.content,
          });
          return;
        }
      }
    },
    [push],
  );

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      if (message.type === "snapshot" || message.type === "phase:updated") {
        clear();
        return;
      }
      if (message.type === "error" && message.operationId !== undefined) {
        growing.current.delete(message.operationId);
        rewriting.current.delete(message.operationId);
        return;
      }
      if (message.type === "note:inserted" && message.operationId) {
        if (!growing.current.delete(message.operationId)) return;
        const noteId = message.note.id;
        push(
          () => ({ type: "note:delete", noteId }),
          () => ({ type: "note:undelete", noteId }),
        );
        return;
      }
      if (message.type === "note:content-saved") {
        const change = rewriting.current.get(message.operationId);
        if (!change) return;
        rewriting.current.delete(message.operationId);
        push(
          rewrite(change.noteId, change.before),
          rewrite(change.noteId, change.after),
        );
      }
    },
    [clear, push],
  );

  const replay = useCallback(
    (direction: "undo" | "redo") => {
      if (!options.current.enabled) return;
      const from = direction === "undo" ? done : undone;
      const to = direction === "undo" ? undone : done;
      const entry = from.current.pop();
      if (!entry) return;
      to.current.push(entry);
      refresh();
      const message = entry[direction](options.current.read());
      if (!message) return;
      if (message.type === "note:update-content")
        replaying.current.add(message.operationId);
      options.current.send(message);
    },
    [refresh],
  );
  const undo = useCallback(() => replay("undo"), [replay]);
  const redo = useCallback(() => replay("redo"), [replay]);

  const latest = enabled ? done.current.at(-1) : undefined;
  return {
    canUndo: latest !== undefined,
    canRedo: enabled && undone.current.length > 0,
    /** 次の元に戻すで戻る操作の時刻。戻せる操作が無ければ null。 */
    undoAt: latest?.at ?? null,
    undo,
    redo,
    observeOutgoing,
    applyMessage,
    clear,
  };
}
