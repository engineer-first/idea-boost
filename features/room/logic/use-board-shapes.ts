"use client";

// フリーボードの図形・線・矢印・文字（ADR 0060）。置く・選ぶ・直す・前後・消す・取り消し・やり直しを束ねる。
// 板にある物の真実は RoomDO で、ここはその畳み込み（shapes）に対する操作と、自分の操作の履歴を持つ。
// 送った操作は届くまで手元の板に重ねて見せ（離した直後に元の形へ戻って見えない）、続けた操作はその上に重ねる。
// 取り消しは RoomDO の控えと書き換えで戻すので、ほかの人が先に消した物に届いても何も起きない（落ちない）。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BOARD_SHAPE_LIMIT,
  type BoardShape,
  type BoardShapeDraft,
  type BoardShapeUpdate,
  type BoardTextSize,
  sortBoardShapes,
  toBoardShapeUpdate,
} from "@/contracts/board-shape";
import type { BoardStrokeColor } from "@/contracts/board-stroke";
import type { ClientMessage } from "@/contracts/room-protocol";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";

type ShapeMessage = Extract<
  ClientMessage,
  { type: "shape:update" | "shape:delete" | "shape:restore" }
>;
// 1 回の操作。戻すときと、やり直すときに送るもの。
type HistoryEntry = { undo: ShapeMessage; redo: ShapeMessage; at: number };

// 覚えておく操作の数。取り消しを押し続けても、古い操作まで遡りすぎない。
const HISTORY_LIMIT = 50;
// 送った操作が届かない（受け付けられなかった）ときに、手元に重ねた形を捨てるまでの時間。
const PENDING_TTL_MS = 5000;
// 届く前の置いた物に仮に付ける置いた人（画面には出さない。届いた物で置き換わる）。
const PENDING_AUTHOR = "00000000-0000-4000-8000-000000000000";

// 届くまで手元に重ねる形。null は消した物。base は送った時の板の物で、板の物が変わるたびに 1 回届いたとみなす。
type Pending = {
  shape: BoardShape | null;
  base: BoardShape | undefined;
  count: number;
  seq: number;
};

export type UseBoardShapesOptions = {
  shapes: readonly BoardShape[];
  send: (message: ClientMessage) => unknown;
  connected: boolean;
  /** フリーボードで、描く道具を使えるときだけ true。 */
  enabled: boolean;
  now?: () => number;
};

export type NewTextAt = {
  x: number;
  y: number;
  size: BoardTextSize;
  color: BoardStrokeColor;
};

function isReady(current: { connected: boolean; enabled: boolean }): boolean {
  return current.connected && current.enabled;
}

function sameShape(a: BoardShapeUpdate, b: BoardShapeUpdate): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// 位置は届くときに小数 1 桁へ丸まるので、その差は同じとみなす。
function sameValue(a: unknown, b: unknown): boolean {
  return typeof a === "number" && typeof b === "number"
    ? Math.abs(a - b) < 0.1
    : a === b;
}

// 自分の操作（from から to へ）が変えた所だけを、今の形に当てる。ほかの人がその後に変えた所は残す。
// 自分の変えた所がどれも残っていなければ null。今がもう to と同じなのは、返事がまだ届いていないだけの
// ことがあるので、残っているとみなして送る。
// 重なり順は、ほかの物を足しただけでもサーバーが振り直すので、見比べずに当てる。
function replay(
  current: BoardShapeUpdate,
  from: BoardShapeUpdate,
  to: BoardShapeUpdate,
): BoardShapeUpdate | null {
  const now = new Map<string, unknown>(Object.entries(current));
  const before = new Map<string, unknown>(Object.entries(from));
  const own = Object.entries(to).filter(
    ([key, value]) =>
      before.get(key) !== value &&
      (key === "z" ||
        sameValue(now.get(key), before.get(key)) ||
        sameValue(now.get(key), value)),
  );
  return own.length === 0
    ? null
    : ({ ...current, ...Object.fromEntries(own) } as BoardShapeUpdate);
}

function idsOf(message: ShapeMessage): string[] {
  return message.type === "shape:update"
    ? message.shapes.map((shape) => shape.id)
    : message.shapeIds;
}

// 板の物に、届く前の自分の操作を重ねる。重ねる物が無ければ板の物をそのまま返す。
function overlay(
  shapes: readonly BoardShape[],
  pending: ReadonlyMap<string, Pending>,
): readonly BoardShape[] {
  if (pending.size === 0) return shapes;
  const present = new Set<string>();
  const shown: BoardShape[] = [];
  for (const shape of shapes) {
    present.add(shape.id);
    const mine = pending.get(shape.id);
    if (!mine) shown.push(shape);
    else if (mine.shape) shown.push(mine.shape);
  }
  for (const [id, mine] of pending)
    if (!present.has(id) && mine.base === undefined && mine.shape)
      shown.push(mine.shape);
  return sortBoardShapes(shown);
}

export function useBoardShapes({
  shapes,
  send,
  connected,
  enabled,
  now = Date.now,
}: UseBoardShapesOptions) {
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(new Set());
  const [undoStack, setUndoStack] = useState<readonly HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<
    readonly (HistoryEntry & { undoneAt: number })[]
  >([]);
  const [pending, setPending] = useState<ReadonlyMap<string, Pending>>(
    new Map(),
  );
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const removedRef = useRef(new Map<string, BoardShape>());
  const seqRef = useRef(0);
  const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);
  const view = useMemo(() => overlay(shapes, pending), [shapes, pending]);
  const latest = useRef({
    shapes: view,
    server: shapes,
    send,
    connected,
    enabled,
    now,
  });
  latest.current = {
    shapes: view,
    server: shapes,
    send,
    connected,
    enabled,
    now,
  };

  // 板の物が変わったら、その物への自分の操作が 1 つ届いたとみなし、全部届いたら重ねるのをやめる。
  useEffect(() => {
    const current = pendingRef.current;
    if (current.size === 0) return;
    const byId = new Map(shapes.map((shape) => [shape.id, shape]));
    let changed = false;
    const next = new Map(current);
    for (const [id, mine] of current) {
      const now = byId.get(id);
      if (now === mine.base) continue;
      changed = true;
      if (mine.count <= 1) next.delete(id);
      else next.set(id, { ...mine, base: now, count: mine.count - 1 });
    }
    if (changed) setPending(next);
  }, [shapes]);

  // 送った操作を、届くまで手元に重ねる。届かなければしばらくして捨てる。
  const hold = useCallback(
    (changes: readonly { id: string; shape: BoardShape | null }[]) => {
      if (changes.length === 0) return;
      const seq = ++seqRef.current;
      const server = new Map(
        latest.current.server.map((shape) => [shape.id, shape]),
      );
      setPending((current) => {
        const next = new Map(current);
        for (const { id, shape } of changes) {
          const mine = current.get(id);
          next.set(id, {
            shape,
            base: mine ? mine.base : server.get(id),
            count: (mine?.count ?? 0) + 1,
            seq,
          });
        }
        return next;
      });
      const timer = setTimeout(() => {
        timersRef.current.delete(timer);
        setPending((current) => {
          if (!changes.some(({ id }) => current.get(id)?.seq === seq))
            return current;
          const next = new Map(current);
          for (const { id } of changes)
            if (next.get(id)?.seq === seq) next.delete(id);
          return next;
        });
      }, PENDING_TTL_MS);
      timersRef.current.add(timer);
    },
    [],
  );

  // 送る操作を手元にも重ねる。続けて戻したときに見比べられるよう、消した物の形を控えておき、戻す（restore）ときに出す。
  const sendAndHold = useCallback(
    (message: ShapeMessage) => {
      latest.current.send(message);
      const byId = new Map(
        latest.current.shapes.map((shape) => [shape.id, shape]),
      );
      if (message.type === "shape:delete") {
        for (const id of message.shapeIds) {
          const shape = byId.get(id);
          if (shape) removedRef.current.set(id, shape);
        }
        hold(message.shapeIds.map((id) => ({ id, shape: null })));
      }
      if (message.type === "shape:restore")
        hold(
          message.shapeIds.flatMap((id) => {
            const shape = removedRef.current.get(id);
            return shape && !byId.has(id) ? [{ id, shape }] : [];
          }),
        );
      if (message.type === "shape:update") {
        hold(
          message.shapes.flatMap((shape) => {
            const current = byId.get(shape.id);
            return current
              ? [
                  {
                    id: shape.id,
                    shape: {
                      ...shape,
                      authorId: current.authorId,
                    } as BoardShape,
                  },
                ]
              : [];
          }),
        );
      }
    },
    [hold],
  );

  // 板から消えた物（ほかの人が消した等）は選びから外す。
  const selectedIds = useMemo<ReadonlySet<string>>(() => {
    const present = new Set(view.map((shape) => shape.id));
    const kept = [...chosenIds].filter((id) => present.has(id));
    return kept.length === chosenIds.size ? chosenIds : new Set(kept);
  }, [view, chosenIds]);

  const record = useCallback((undo: ShapeMessage, redo: ShapeMessage) => {
    const entry = { undo, redo, at: latest.current.now() };
    setUndoStack((current) => [...current.slice(1 - HISTORY_LIMIT), entry]);
    setRedoStack([]);
  }, []);

  const add = useCallback(
    (draft: BoardShapeDraft) => {
      if (!isReady(latest.current)) return;
      latest.current.send({ type: "shape:add", shape: draft });
      // 板がいっぱいなら置かれない（サーバーが知らせる）。手元にも履歴にも残さない。
      if (latest.current.shapes.length >= BOARD_SHAPE_LIMIT) return;
      // 置いた物の種類だけを数える。色・位置・文字は送らない。
      void captureAnalyticsEvent("free_board_shape_added", {
        kind: draft.kind,
      });
      const front = latest.current.shapes.reduce(
        (max, shape) => Math.max(max, shape.z),
        0,
      );
      hold([
        {
          id: draft.id,
          shape: { ...draft, z: front + 1, authorId: PENDING_AUTHOR },
        },
      ]);
      record(
        { type: "shape:delete", shapeIds: [draft.id] },
        { type: "shape:restore", shapeIds: [draft.id] },
      );
      // 置いた物を選び、続けてすぐ動かせるようにする。
      setChosenIds(new Set([draft.id]));
    },
    [hold, record],
  );

  /** 板にある物だけを、形が変わったときだけ書き換える。 */
  const update = useCallback(
    (next: readonly BoardShapeUpdate[]) => {
      if (!isReady(latest.current)) return;
      const byId = new Map(
        latest.current.shapes.map((shape) => [shape.id, shape]),
      );
      const before: BoardShapeUpdate[] = [];
      const after: BoardShapeUpdate[] = [];
      for (const shape of next) {
        const current = byId.get(shape.id);
        if (!current || current.kind !== shape.kind) continue;
        const was = toBoardShapeUpdate(current);
        if (sameShape(was, shape)) continue;
        before.push(was);
        after.push(shape);
      }
      if (after.length === 0) return;
      sendAndHold({ type: "shape:update", shapes: after });
      record(
        { type: "shape:update", shapes: before },
        { type: "shape:update", shapes: after },
      );
    },
    [record, sendAndHold],
  );

  // 渡した物を消す。渡さなければ、選んでいる物を消す。
  const remove = useCallback(
    (shapeIds?: readonly string[]) => {
      if (!isReady(latest.current)) return;
      const present = new Set(latest.current.shapes.map((shape) => shape.id));
      const ids = [...(shapeIds ?? selectedIds)].filter((id) =>
        present.has(id),
      );
      if (ids.length === 0) return;
      sendAndHold({ type: "shape:delete", shapeIds: ids });
      record(
        { type: "shape:restore", shapeIds: ids },
        { type: "shape:delete", shapeIds: ids },
      );
      setChosenIds(new Set());
    },
    [record, selectedIds, sendAndHold],
  );

  // 選んだ物を、今の重なりの順を保ったまま、いちばん前（後ろ）へ移す。
  const reorder = useCallback(
    (to: "front" | "back", shapeIds?: readonly string[]) => {
      const ids = new Set(shapeIds ?? selectedIds);
      const all = latest.current.shapes;
      const moving = all.filter((shape) => ids.has(shape.id));
      if (moving.length === 0) return;
      const zs = all.map((shape) => shape.z);
      const base =
        to === "front" ? Math.max(...zs) + 1 : Math.min(...zs) - moving.length;
      update(
        moving.map((shape, index) => ({
          ...toBoardShapeUpdate(shape),
          z: base + index,
        })),
      );
    },
    [selectedIds, update],
  );

  /** 置いてある文字を直す。空にしたら消す。 */
  const commitText = useCallback(
    (shapeId: string, text: string) => {
      const shape = latest.current.shapes.find((item) => item.id === shapeId);
      if (shape?.kind !== "text") return;
      if (text.trim() === "") {
        remove([shapeId]);
        return;
      }
      update([{ ...toBoardShapeUpdate(shape), text } as BoardShapeUpdate]);
    },
    [remove, update],
  );

  /** 新しい文字を置く。空のままなら何も置かない。置いた物の id を返す。 */
  const commitNewText = useCallback(
    (at: NewTextAt, text: string): string | null => {
      if (text.trim() === "" || !isReady(latest.current)) return null;
      const id = crypto.randomUUID();
      add({
        id,
        kind: "text",
        color: at.color,
        opacity: 100,
        x: Math.round(at.x),
        y: Math.round(at.y),
        text,
        size: at.size,
      });
      return id;
    },
    [add],
  );

  // 履歴の操作を送る。書き換えは、板の今の形と見比べて自分が変えた所だけを戻す。
  const replayEntry = useCallback(
    (message: ShapeMessage, from: ShapeMessage) => {
      if (message.type !== "shape:update" || from.type !== "shape:update") {
        sendAndHold(message);
        return;
      }
      const byId = new Map(
        latest.current.shapes.map((shape) => [shape.id, shape]),
      );
      const before = new Map(from.shapes.map((shape) => [shape.id, shape]));
      const shapes = message.shapes.flatMap((shape) => {
        const shown = byId.get(shape.id);
        const was = before.get(shape.id);
        // 板に無い物は見比べられない。そのまま送り、消えていればサーバーが飛ばす。
        if (!shown || !was) return [shape];
        return replay(toBoardShapeUpdate(shown), was, shape) ?? [];
      });
      if (shapes.length > 0) sendAndHold({ type: "shape:update", shapes });
    },
    [sendAndHold],
  );

  const undo = useCallback(() => {
    const entry = undoStack.at(-1);
    if (!entry || !isReady(latest.current)) return;
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack([...redoStack, { ...entry, undoneAt: latest.current.now() }]);
    replayEntry(entry.undo, entry.redo);
    setChosenIds(new Set());
  }, [undoStack, redoStack, replayEntry]);

  const redo = useCallback(() => {
    const entry = redoStack.at(-1);
    if (!entry || !isReady(latest.current)) return;
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack([
      ...undoStack,
      { undo: entry.undo, redo: entry.redo, at: entry.at },
    ]);
    replayEntry(entry.redo, entry.undo);
  }, [undoStack, redoStack, replayEntry]);

  const active = enabled && connected;
  return {
    /** 板の物に、届く前の自分の操作を重ねたもの。盤面はこれを描く。 */
    shapes: view,
    /** 操作を送れるとき（つながっていて、使える板）だけ true。 */
    ready: active,
    /** 選んだ物（届く前の物も含む）。 */
    chosenIds,
    /** 選んだ物のうち、板にある物。 */
    selectedIds,
    select: useCallback((shapeId: string, additive: boolean) => {
      setChosenIds((current) => {
        if (!additive) return new Set([shapeId]);
        const next = new Set(current);
        if (next.has(shapeId)) next.delete(shapeId);
        else next.add(shapeId);
        return next;
      });
    }, []),
    clearSelection: useCallback(() => setChosenIds(new Set()), []),
    /** 選びを ids にする（範囲選択で、ほかの物と一緒に選ぶ）。 */
    replaceSelection: useCallback(
      (ids: readonly string[]) => setChosenIds(new Set(ids)),
      [],
    ),
    add,
    update,
    remove,
    bringToFront: useCallback(
      (shapeIds?: readonly string[]) => reorder("front", shapeIds),
      [reorder],
    ),
    sendToBack: useCallback(
      (shapeIds?: readonly string[]) => reorder("back", shapeIds),
      [reorder],
    ),
    commitText,
    commitNewText,
    /**
     * 消しゴムで消す・ペンの取り消しで戻す。履歴はペンの側に積むので、ここには残さない。
     * 消した物についての図形の履歴は外す（戻すとペンの履歴と食い違う）。
     */
    erase: useCallback(
      (shapeIds: readonly string[]) => {
        if (shapeIds.length === 0 || !isReady(latest.current)) return;
        sendAndHold({ type: "shape:delete", shapeIds: [...shapeIds] });
        const erased = new Set(shapeIds);
        const untouched = (entry: HistoryEntry) =>
          ![...idsOf(entry.undo), ...idsOf(entry.redo)].some((id) =>
            erased.has(id),
          );
        setUndoStack((current) => current.filter(untouched));
        setRedoStack((current) => current.filter(untouched));
        setChosenIds((current) =>
          [...current].some((id) => erased.has(id))
            ? new Set([...current].filter((id) => !erased.has(id)))
            : current,
        );
      },
      [sendAndHold],
    ),
    restore: useCallback((shapeIds: readonly string[]) => {
      if (shapeIds.length === 0 || !isReady(latest.current)) return;
      latest.current.send({ type: "shape:restore", shapeIds: [...shapeIds] });
    }, []),
    canUndo: active && undoStack.length > 0,
    canRedo: active && redoStack.length > 0,
    /** 次の元に戻すで戻る自分の操作の時刻。戻せなければ null（付箋や画面の操作と、どちらを先に戻すかに使う）。 */
    undoAt: active ? (undoStack.at(-1)?.at ?? null) : null,
    /** 次のやり直しで戻る操作を取り消した時刻。やり直せなければ null。 */
    redoAt: active ? (redoStack.at(-1)?.undoneAt ?? null) : null,
    undo,
    redo,
  };
}

export type BoardShapesController = ReturnType<typeof useBoardShapes>;
