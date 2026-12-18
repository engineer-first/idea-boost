"use client";

// マインドマップの部屋で、自分の枝の操作と書き換えを元に戻す・やり直す。
// 戻すのは、逆の操作を RoomDO へ送ること（つないだ枝は外す、つなぎ直しは元の親の元の位置へ、
// 書き足した付箋は消し、やり直すで消した付箋を戻す、書き換えは元の本文へ）。
// 付箋を消した操作は useDeleteUndo が戻すので、ここでは扱わない。
// 戻す時点の板が自分の操作の直後と違う（ほかの人が後から変えた）とき、票が入った・決めた付箋に
// 触れるときは、送らずにその履歴を捨てる。ほかの人の変更と、投票・決定の結果を黙って変えないため。
import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardBranch, BoardBranchSide } from "@/contracts/board-branch";
import type {
  ClientMessage,
  ProtocolNote,
  ServerMessage,
} from "@/contracts/room-protocol";

export type MindMapHistoryState = {
  branches: readonly BoardBranch[];
  /** 根の左へ伸ばした枝の子。 */
  leftBranches?: ReadonlySet<string>;
  notes: readonly ProtocolNote[];
  phaseRevision: number;
};

/** 今の板で送れるなら送る操作、送れない（板が変わった・直せない付箋）なら null。 */
type Step = (state: MindMapHistoryState) => ClientMessage | null;
type Entry = { at: number; undo: Step; redo: Step };

// 戻した結果が届かないときに、次の元に戻すを待たせ続けない上限。
const PENDING_LIMIT_MS = 3_000;

// 履歴に映さない送信（状態の問い合わせ・カーソルなど）。これ以外を送ったら、やり直しを捨てる。
export function changesBoard(message: ClientMessage): boolean {
  return (
    /^(note|branch|group|image):/.test(message.type) &&
    !/status$/.test(message.type) &&
    message.type !== "note:move:inverse" &&
    message.type !== "note:undelete" &&
    message.type !== "image:undelete"
  );
}

export type UseMindMapHistoryOptions = {
  /** 送った操作を履歴へ映さない送り方（戻す・やり直すの送信を積み直さないため）。 */
  send: (message: ClientMessage) => unknown;
  /** マインドマップの部屋で、接続しているときだけ true。 */
  enabled: boolean;
  /** 送る直前の枝・付箋・進行の版。 */
  read: () => MindMapHistoryState;
  now?: () => number;
};

type Place = {
  parentId: string;
  beforeChildId: string | null;
  side: BoardBranchSide;
} | null;

/** 子のいまの親と、兄弟の中で次にいる子（最後なら null）と、根の左右。親が無ければ null。 */
function placeOf(state: MindMapHistoryState, childId: string): Place {
  const { branches } = state;
  const branch = branches.find((b) => b.childId === childId);
  if (!branch) return null;
  const siblings = branches
    .filter((b) => b.parentId === branch.parentId)
    .map((b) => b.childId);
  return {
    parentId: branch.parentId,
    beforeChildId: siblings[siblings.indexOf(childId) + 1] ?? null,
    side: state.leftBranches?.has(childId) ? "left" : "right",
  };
}

function locked(state: MindMapHistoryState, ...ids: (string | undefined)[]) {
  return ids.some(
    (id) =>
      id !== undefined &&
      state.notes.find((note) => note.id === id)?.contentLocked === true,
  );
}

/** 子が親 from の下にいるときだけ、to の所へ動かす。 */
function moveBranch(childId: string, from: Place, to: Place): Step {
  return (state) => {
    const now = placeOf(state, childId);
    if (now?.parentId !== from?.parentId) return null;
    if (locked(state, childId, from?.parentId, to?.parentId)) return null;
    if (!to) return { type: "branch:disconnect", childId };
    const { side, ...place } = to;
    // 向きは、RoomDO が決める向き（同じ親なら今の向き、別の親なら右）と違うときだけ送る。
    const settled = now?.parentId === to.parentId ? now.side : "right";
    return {
      type: "branch:connect",
      childId,
      ...place,
      ...(side === settled ? {} : { side }),
    };
  };
}

/** 本文が from のままのときだけ、to へ書き換える。 */
function rewrite(noteId: string, from: string, to: string): Step {
  return (state) => {
    const note = state.notes.find((n) => n.id === noteId);
    if (!note || note.content !== from || note.contentLocked) return null;
    return {
      type: "note:update-content",
      noteId,
      content: to,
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
  // 返事を待っている書き足し（operationId → 送った時刻）と書き換え（operationId → 前後の本文）。
  const growing = useRef(new Map<string, number>());
  const rewriting = useRef(
    new Map<
      string,
      { at: number; noteId: string; before: string; after: string }
    >(),
  );
  // 戻す・やり直すで送った操作の結果を待っている間は、次を送らない。
  const [pendingUntil, setPendingUntil] = useState<number | null>(null);
  const [, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const options = useRef({ send, enabled, read, now });
  options.current = { send, enabled, read, now };

  const push = useCallback(
    (at: number, undo: Step, redo: Step) => {
      // 返事を待つ間にほかの操作をしても、送った順に並べる。
      const index = done.current.findIndex((entry) => entry.at > at);
      const entry = { at, undo, redo };
      if (index === -1) done.current.push(entry);
      else done.current.splice(index, 0, entry);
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
    setPendingUntil(null);
    refresh();
  }, [refresh]);

  // 切ったら捨てる（入れ直したときに、前の操作を戻せるようにしない）。
  useEffect(() => {
    if (!enabled) clear();
  }, [enabled, clear]);

  const observeOutgoing = useCallback(
    (message: ClientMessage) => {
      if (!options.current.enabled) return;
      const state = options.current.read();
      const at = options.current.now();
      switch (message.type) {
        case "branch:connect": {
          const before = placeOf(state, message.childId);
          const sameParent = before?.parentId === message.parentId;
          const side = message.side ?? (sameParent ? before.side : "right");
          const unchanged =
            sameParent &&
            side === before.side &&
            (message.beforeChildId === undefined ||
              message.beforeChildId === before.beforeChildId ||
              message.beforeChildId === message.childId);
          if (unchanged) return;
          const after: Place = {
            parentId: message.parentId,
            beforeChildId: message.beforeChildId ?? null,
            side,
          };
          push(
            at,
            moveBranch(message.childId, after, before),
            moveBranch(message.childId, before, after),
          );
          return;
        }
        case "branch:disconnect": {
          const before = placeOf(state, message.childId);
          if (!before) return;
          push(
            at,
            moveBranch(message.childId, null, before),
            moveBranch(message.childId, before, null),
          );
          return;
        }
        case "branch:grow":
          growing.current.set(message.operationId, at);
          return;
        case "note:create":
          if (message.operationId) growing.current.set(message.operationId, at);
          return;
        case "note:update-content": {
          // 保存を待っている書き換えがあれば、その本文が「前」。
          const waiting = [...rewriting.current.values()]
            .filter((change) => change.noteId === message.noteId)
            .at(-1);
          const before =
            waiting?.after ??
            state.notes.find((n) => n.id === message.noteId)?.content;
          if (before === undefined || before === message.content) return;
          rewriting.current.set(message.operationId, {
            at,
            noteId: message.noteId,
            before,
            after: message.content,
          });
          return;
        }
        default:
          if (changesBoard(message) && undone.current.length > 0) {
            undone.current = [];
            refresh();
          }
      }
    },
    [push, refresh],
  );

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      switch (message.type) {
        case "snapshot":
        case "phase:updated":
        // 決めた・成果を出した後は、結果の形を戻さない。
        case "decision:updated":
        case "outcome:published":
          clear();
          return;
        case "error":
          if (message.operationId !== undefined) {
            growing.current.delete(message.operationId);
            rewriting.current.delete(message.operationId);
          }
          setPendingUntil(null);
          return;
        case "note:inserted": {
          setPendingUntil(null);
          const at =
            message.operationId === undefined
              ? undefined
              : growing.current.get(message.operationId);
          if (at === undefined || message.operationId === undefined) return;
          growing.current.delete(message.operationId);
          const noteId = message.note.id;
          push(
            at,
            (state) =>
              // 後から子がついていたら、消すとその枝も消えるので戻さない。
              state.notes.some((n) => n.id === noteId) &&
              !locked(state, noteId) &&
              !state.branches.some((b) => b.parentId === noteId)
                ? { type: "note:delete", noteId }
                : null,
            (state) =>
              state.notes.some((n) => n.id === noteId)
                ? null
                : { type: "note:undelete", noteId },
          );
          return;
        }
        case "note:content-saved": {
          setPendingUntil(null);
          const change = rewriting.current.get(message.operationId);
          if (!change) return;
          rewriting.current.delete(message.operationId);
          push(
            change.at,
            rewrite(change.noteId, change.after, change.before),
            rewrite(change.noteId, change.before, change.after),
          );
          return;
        }
        case "branch:added":
        case "branch:reordered":
        case "branch:sided":
        case "branch:deleted":
        case "note:deleted":
          setPendingUntil(null);
          return;
      }
    },
    [clear, push],
  );

  const pending = pendingUntil !== null && options.current.now() < pendingUntil;
  // 結果が届かないまま時間が過ぎたら、待つのをやめる（押せないまま残さない）。
  useEffect(() => {
    if (pendingUntil === null) return;
    const timer = setTimeout(
      () => setPendingUntil(null),
      Math.max(0, pendingUntil - options.current.now()),
    );
    return () => clearTimeout(timer);
  }, [pendingUntil]);

  const replay = useCallback(
    /** 送った（sent）・板が変わって捨てた（dropped）・戻せるものが無い（none）。 */
    (direction: "undo" | "redo"): "sent" | "dropped" | "none" => {
      if (!options.current.enabled || pending) return "none";
      const from = direction === "undo" ? done : undone;
      const to = direction === "undo" ? undone : done;
      const entry = from.current.pop();
      if (!entry) return "none";
      const message = entry[direction](options.current.read());
      // 板が変わって送れない操作は、捨てる（何も起きない一押しを残さない）。
      if (message) {
        to.current.push(entry);
        if (options.current.send(message) !== false)
          setPendingUntil(options.current.now() + PENDING_LIMIT_MS);
      }
      refresh();
      return message === null ? "dropped" : "sent";
    },
    [pending, refresh],
  );
  const undo = useCallback(() => replay("undo"), [replay]);
  const redo = useCallback(() => replay("redo"), [replay]);

  const latest = enabled ? done.current.at(-1) : undefined;
  return {
    canUndo: latest !== undefined,
    canRedo: enabled && undone.current.length > 0,
    /** 戻した・やり直した結果を待っている間。 */
    pending,
    /** 次の元に戻すで戻る操作の時刻。戻せる操作が無ければ null。 */
    undoAt: latest?.at ?? null,
    undo,
    redo,
    observeOutgoing,
    applyMessage,
    clear,
  };
}
