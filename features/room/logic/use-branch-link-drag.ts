"use client";

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import type { BoardBranch, BoardBranchSide } from "@/contracts/board-branch";
import { type CanvasCamera, screenToWorld } from "./canvas-camera";
import type { LiveCamera } from "./live-camera";
import {
  type DropBox,
  type MindMapDropIntent,
  mindMapLinkTarget,
} from "./mind-map-drop";

// 付箋の＋をこれより動かしたら、押すのではなく線を引いてつなぐ操作にする。
const DRAG_THRESHOLD_PX = 4;

export type BranchLinkDrag = ReturnType<typeof useBranchLinkDrag>;

// 付箋の＋を押したまま引くと、離した先の付箋を子としてつなぐ（線と輪で先に見せる）。
export function useBranchLinkDrag({
  notes,
  branches,
  boardScrollerRef,
  liveCamera,
  camera,
  onConnect,
}: {
  // 盤面に見えている共有の付箋の、位置と大きさ。
  notes: readonly DropBox[];
  branches: readonly BoardBranch[];
  boardScrollerRef: RefObject<HTMLDivElement | null>;
  liveCamera: LiveCamera | undefined;
  camera: CanvasCamera;
  onConnect:
    | ((parentId: string, childId: string, side?: "left") => void)
    | undefined;
}) {
  const [drag, setDrag] = useState<{
    sourceId: string;
    point: { x: number; y: number };
  } | null>(null);
  const draggedRef = useRef(false);
  // 引いている途中で盤面が外れたら（フェーズが変わるなど）、付けた後片付けを外す。
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);
  const contextRef = useRef({ boxes: notes, branches });
  contextRef.current = { boxes: notes, branches };
  function start(
    sourceId: string,
    event: ReactPointerEvent<HTMLButtonElement>,
    side: BoardBranchSide,
  ): void {
    draggedRef.current = false;
    if (event.button !== 0 || !onConnect) return;
    const { pointerId, clientX: startX, clientY: startY } = event;
    let moved = false;
    const toWorld = (clientX: number, clientY: number) => {
      const rect = boardScrollerRef.current?.getBoundingClientRect();
      if (!rect) return null;
      return screenToWorld(
        { x: clientX - rect.left, y: clientY - rect.top },
        liveCamera ? liveCamera.get() : camera,
      );
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      stopRef.current = null;
      setDrag(null);
    };
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      if (
        !moved &&
        Math.hypot(move.clientX - startX, move.clientY - startY) <
          DRAG_THRESHOLD_PX
      )
        return;
      moved = true;
      const point = toWorld(move.clientX, move.clientY);
      if (point) setDrag({ sourceId, point });
    };
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return;
      stop();
      if (!moved) return;
      // 離した後に＋へ届く click だけを飲み込む（届かなかったときは次のこまで戻し、後の Enter を止めない）。
      draggedRef.current = true;
      setTimeout(() => {
        draggedRef.current = false;
      }, 0);
      const point = toWorld(up.clientX, up.clientY);
      const targetId = point
        ? mindMapLinkTarget({
            ...contextRef.current,
            sourceId,
            point,
          })
        : null;
      if (!targetId) return;
      // 根の左の＋から引いたら、つないだ付箋は根の左へ伸ばす。
      const isChild = branches.some(({ childId }) => childId === sourceId);
      onConnect(
        sourceId,
        targetId,
        side === "left" && !isChild ? "left" : undefined,
      );
    };
    const onCancel = (cancel: PointerEvent) => {
      if (cancel.pointerId === pointerId) stop();
    };
    const onKey = (key: KeyboardEvent) => {
      if (key.key === "Escape") stop();
    };
    stopRef.current?.();
    stopRef.current = stop;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  }
  const dropTargetId = drag
    ? mindMapLinkTarget({
        boxes: notes,
        branches,
        sourceId: drag.sourceId,
        point: drag.point,
      })
    : null;
  const source = drag
    ? notes.find((note) => note.id === drag.sourceId)
    : undefined;
  const target = dropTargetId
    ? (notes.find((note) => note.id === dropTargetId) ?? null)
    : null;
  const intent: MindMapDropIntent | null =
    drag && source
      ? {
          kind: "connect",
          parentId: drag.sourceId,
          childId: dropTargetId ?? drag.sourceId,
          from: {
            x: source.x + source.width,
            y: source.y + source.height / 2,
          },
          to: target
            ? { x: target.x, y: target.y + target.height / 2 }
            : drag.point,
        }
      : null;

  return {
    start,
    // 引いている間に見せる線。引いていなければ null。
    intent,
    // 今離したらつなぐ付箋。無ければ null。
    target,
    // 線を引いた直後に＋へ届く click なら、消費して true を返す。
    consumeClick(): boolean {
      const dragged = draggedRef.current;
      draggedRef.current = false;
      return dragged;
    },
  };
}
