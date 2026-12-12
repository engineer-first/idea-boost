"use client";

// フリーボードの図形・線・矢印・文字（ADR 0060）。置く・選ぶ・直す・前後・消す・取り消し・やり直しを束ねる。
// 板にある物の真実は RoomDO で、ここはその畳み込み（shapes）に対する操作と、自分の操作の履歴だけを持つ。
// 取り消しは RoomDO の控えと書き換えで戻すので、ほかの人が先に消した物に届いても何も起きない（落ちない）。
import { useCallback, useMemo, useRef, useState } from "react";
import {
  type BoardShape,
  type BoardShapeDraft,
  type BoardShapeUpdate,
  type BoardTextSize,
  toBoardShapeUpdate,
} from "@/contracts/board-shape";
import type { BoardStrokeColor } from "@/contracts/board-stroke";
import type { ClientMessage } from "@/contracts/room-protocol";

type ShapeMessage = Extract<
  ClientMessage,
  { type: "shape:update" | "shape:delete" | "shape:restore" }
>;
// 1 回の操作。戻すときと、やり直すときに送るもの。
type HistoryEntry = { undo: ShapeMessage; redo: ShapeMessage; at: number };

// 覚えておく操作の数。取り消しを押し続けても、古い操作まで遡りすぎない。
const HISTORY_LIMIT = 50;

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
  const latest = useRef({ shapes, send, connected, enabled, now });
  latest.current = { shapes, send, connected, enabled, now };

  // 板から消えた物（ほかの人が消した等）は選びから外す。
  const selectedIds = useMemo<ReadonlySet<string>>(() => {
    const present = new Set(shapes.map((shape) => shape.id));
    const kept = [...chosenIds].filter((id) => present.has(id));
    return kept.length === chosenIds.size ? chosenIds : new Set(kept);
  }, [shapes, chosenIds]);

  const record = useCallback((undo: ShapeMessage, redo: ShapeMessage) => {
    const entry = { undo, redo, at: latest.current.now() };
    setUndoStack((current) => [...current.slice(1 - HISTORY_LIMIT), entry]);
    setRedoStack([]);
  }, []);

  const add = useCallback(
    (draft: BoardShapeDraft) => {
      if (!isReady(latest.current)) return;
      latest.current.send({ type: "shape:add", shape: draft });
      record(
        { type: "shape:delete", shapeIds: [draft.id] },
        { type: "shape:restore", shapeIds: [draft.id] },
      );
      // 置いた物を選び、続けてすぐ動かせるようにする（届く前は選びに数えない）。
      setChosenIds(new Set([draft.id]));
    },
    [record],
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
      latest.current.send({ type: "shape:update", shapes: after });
      record(
        { type: "shape:update", shapes: before },
        { type: "shape:update", shapes: after },
      );
    },
    [record],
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
      latest.current.send({ type: "shape:delete", shapeIds: ids });
      record(
        { type: "shape:restore", shapeIds: ids },
        { type: "shape:delete", shapeIds: ids },
      );
      setChosenIds(new Set());
    },
    [record, selectedIds],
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

  const undo = useCallback(() => {
    const entry = undoStack.at(-1);
    if (!entry || !isReady(latest.current)) return;
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack([...redoStack, { ...entry, undoneAt: latest.current.now() }]);
    latest.current.send(entry.undo);
    setChosenIds(new Set());
  }, [undoStack, redoStack]);

  const redo = useCallback(() => {
    const entry = redoStack.at(-1);
    if (!entry || !isReady(latest.current)) return;
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack([
      ...undoStack,
      { undo: entry.undo, redo: entry.redo, at: entry.at },
    ]);
    latest.current.send(entry.redo);
  }, [undoStack, redoStack]);

  const active = enabled && connected;
  return {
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
    /** 消しゴムで消す・ペンの取り消しで戻す。履歴はペンの側に積むので、ここには残さない。 */
    erase: useCallback((shapeIds: readonly string[]) => {
      if (shapeIds.length === 0 || !isReady(latest.current)) return;
      latest.current.send({ type: "shape:delete", shapeIds: [...shapeIds] });
    }, []),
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
