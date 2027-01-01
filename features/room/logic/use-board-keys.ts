"use client";

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
} from "react";
import type { useBoardPointer } from "./use-board-pointer";
import {
  type CanvasTool,
  isDrawingTool,
  type useCanvasSelection,
} from "./use-canvas-selection";
import type { RoomBoardInteractions } from "./use-room-board-interactions";
import type { useRootPress } from "./use-root-press";
import type { useVoteStickers } from "./use-vote-stickers";

type MoveHistory = {
  undo: { disabled: boolean };
  redo: { disabled: boolean };
  pending: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

// 文字を書く欄と、開いている案内・メニュー。ここで押したキーは盤面の操作にしない。
// 選んだ付箋の打ち始めを待つ欄（data-note-key-target）は、付箋の表面と同じに扱う。
const KEEPS_KEYS =
  "input, textarea:not([data-note-key-target]), select, [contenteditable='true'], [role='dialog'], [role='menu']";
// 元に戻すは、メニューの中でも受け、読むだけの文字の欄では受けない。上と対象が違うので、まとめない。
const KEEPS_HISTORY_KEYS =
  'input, textarea:not([data-note-key-target]), select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]:not([data-note-key-target]), [role="dialog"], [role="alertdialog"], dialog';
const OPEN_DIALOG = '[role="dialog"], [role="alertdialog"], dialog[open]';

const isConverting = (event: KeyboardEvent) =>
  event.isComposing || event.keyCode === 229;

// 盤面のキー操作。Escape で 1 段ずつやめる、道具の持ち替え、元に戻す・やり直す、
// マイ付箋を足す、操作の途中に付箋で押したキーを止める。
export function useBoardKeys({
  votes,
  selection,
  interactions,
  rootPress,
  pointer,
  tool,
  drawingAvailable,
  onToolChange,
  onLeaveMode,
  leavesModeFromBody,
  moveHistory,
  composingRef,
  canAddPrivateNote,
  onAddPrivateNote,
}: {
  votes: ReturnType<typeof useVoteStickers>;
  selection: ReturnType<typeof useCanvasSelection>;
  interactions: RoomBoardInteractions;
  rootPress: ReturnType<typeof useRootPress>;
  pointer: Pick<
    ReturnType<typeof useBoardPointer>,
    "hasActiveGesture" | "setKeyClickCancelled"
  >;
  tool: CanvasTool;
  drawingAvailable: boolean;
  onToolChange: (tool: CanvasTool) => void;
  // コメントを書く・決定する・除外するモードに入っている間だけ渡す。Escape で呼ぶ。
  onLeaveMode: (() => void) | undefined;
  // フォーカスが body にあるときの Escape でも onLeaveMode を呼ぶ。
  leavesModeFromBody: boolean;
  moveHistory: MoveHistory | undefined;
  composingRef: RefObject<boolean>;
  canAddPrivateNote: boolean;
  onAddPrivateNote: () => void;
}) {
  // 元に戻す・やり直すのキーとして受けられるか。
  const isHistoryKey = (event: KeyboardEvent) =>
    moveHistory !== undefined &&
    !votes.isHeld &&
    !votes.hasDrag() &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.key.toLowerCase() === "z" &&
    !isConverting(event) &&
    !event.repeat &&
    !document.querySelector(OPEN_DIALOG) &&
    !pointer.hasActiveGesture();
  // 元に戻す・やり直す。今はできないときは false。
  const runHistory = (redo: boolean): boolean => {
    if (!moveHistory || moveHistory.pending) return false;
    if ((redo ? moveHistory.redo : moveHistory.undo).disabled) return false;
    if (redo) moveHistory.onRedo();
    else moveHistory.onUndo();
    return true;
  };

  // 選んでいた付箋が元に戻す・ほかの人の操作で板から消えると、フォーカスが body に落ちて
  // 板の Ctrl/⌘+Z が届かなくなる。body に落ちたキーだけ、板と同じ条件で元に戻す・やり直すへ渡す。
  const bodyKeyRef = useRef<(event: KeyboardEvent) => void>(() => {});
  bodyKeyRef.current = (event) => {
    if (event.target !== document.body || !isHistoryKey(event)) return;
    if (runHistory(event.shiftKey)) event.preventDefault();
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => bodyKeyRef.current(event);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    // private placeholderでsurfaceが外れてbodyへfocusが移る場合も、
    // 所有中gestureの取消をtoolbarの選択解除より先に1段だけ扱う。
    function cancelOwnedGesture(event: KeyboardEvent): void {
      if (event.key !== "Escape" || isConverting(event)) return;
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.closest(KEEPS_KEYS))
        return;
      const root = interactions.boardRootRef.current;
      if (target !== document.body && !root?.contains(target)) return;
      if (target.closest("details[open]")) return;
      if (event.defaultPrevented) {
        if (rootPress.pressRef.current?.owner === target) rootPress.cancel();
        return;
      }
      if (selection.cancel()) {
        // 開始前の選択を復元する。
      } else if (interactions.isNoteDragging) {
        interactions.cancelCurrentNoteDrag(true);
      } else if (interactions.hasPan?.()) {
        interactions.cancelPan?.();
      } else if (!votes.cancelDrag() && !rootPress.cancel()) return;
      rootPress.cancel();
      rootPress.suppressClickRef.current = true;
      event.preventDefault();
      event.stopPropagation();
      if (!root?.contains(target))
        interactions.boardScrollerRef.current?.focus({ preventScroll: true });
    }
    // Escape は、シール → モード → 押下 → 選択 → 道具 の順に、1 回で 1 つだけやめる。
    function leaveOne(): boolean {
      if (votes.selectedKind !== null) votes.release();
      else if (onLeaveMode) onLeaveMode();
      else if (rootPress.cancel()) return true;
      else if (selection.selectionRef.current.length > 0)
        selection.selectNote(null);
      else if (tool === "hand" || isDrawingTool(tool)) onToolChange("select");
      else return false;
      return true;
    }
    function handleKey(event: KeyboardEvent): void {
      if (event.defaultPrevented || isConverting(event)) return;
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.closest(KEEPS_KEYS))
        return;
      // 投票後にコントロールがフォーカスを失っても、bodyからシール選択を解除できる。
      // フリーボードの欄の「決定する」も、押すと欄ごと消えてフォーカスが body に落ちる。
      const canLeaveFromBody =
        target === document.body &&
        event.key === "Escape" &&
        (votes.selectedKind !== null || leavesModeFromBody);
      if (
        !interactions.boardRootRef.current?.contains(target) &&
        !canLeaveFromBody
      )
        return;
      if (event.key === "Escape") {
        if (leaveOne()) event.preventDefault();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (
        target !== interactions.boardScrollerRef.current &&
        target.dataset.canvasBackground !== "true"
      )
        return;
      const key = event.key.toLowerCase();
      const next: CanvasTool | null =
        key === "h"
          ? "hand"
          : key === "v"
            ? "select"
            : key === "p" && drawingAvailable
              ? "pen"
              : key === "t" && drawingAvailable && !event.shiftKey
                ? "text"
                : null;
      if (next === null) return;
      onToolChange(next);
      event.preventDefault();
    }
    window.addEventListener("keydown", cancelOwnedGesture, true);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", cancelOwnedGesture, true);
      window.removeEventListener("keydown", handleKey);
    };
  });

  // マイ付箋の欄で Ctrl/⌘+Enter を押した。個人作業で付箋を作れる場所はマイ付箋エリアだけで、
  // 書く欄（自分で受ける）と背景は起点にしない。
  const isAddPrivateNoteKey = (event: KeyboardEvent, target: HTMLElement) => {
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
    if (
      event.key !== "Enter" ||
      !(isMac
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey) ||
      event.altKey ||
      event.shiftKey ||
      event.defaultPrevented ||
      isConverting(event) ||
      composingRef.current ||
      !target.closest('[data-testid="private-notes-toolbar"]') ||
      target.closest('[data-private-note-composer="true"]') ||
      target.closest(
        '[data-board-native-control], [role="menu"], [role="dialog"]',
      )
    )
      return false;
    return (
      target.dataset.canvasNoteSurface === "true" ||
      (target instanceof HTMLTextAreaElement && !target.readOnly) ||
      interactions.privateToolbarRef.current?.dataset.presentation ===
        "workspace"
    );
  };

  /** 盤面全体の onKeyDownCapture に付ける。付箋や欄より先に受ける。 */
  return (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const stop = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (isAddPrivateNoteKey(event.nativeEvent, target)) {
      // 追加できない間も、同じキーでsurfaceのclickや本文の改行を合成しない。
      stop();
      if (
        !event.repeat &&
        canAddPrivateNote &&
        !pointer.hasActiveGesture() &&
        !document.querySelector(`${OPEN_DIALOG}, [role="menu"], details[open]`)
      )
        onAddPrivateNote();
      return;
    }
    if (
      !target.closest(KEEPS_HISTORY_KEYS) &&
      isHistoryKey(event.nativeEvent)
    ) {
      if (runHistory(event.shiftKey)) stop();
      return;
    }
    const noteKeyTarget =
      target.dataset.canvasNoteSurface === "true" ||
      target.dataset.noteKeyTarget !== undefined;
    if (
      (!noteKeyTarget && target.dataset.adoptTarget !== "true") ||
      isConverting(event.nativeEvent) ||
      event.key === "Escape" ||
      event.key === "Tab"
    )
      return;
    const activeGesture = pointer.hasActiveGesture();
    const pressesNote = event.key === "Enter" || event.key === " ";
    if (pressesNote && (activeGesture || !event.repeat))
      pointer.setKeyClickCancelled(target, activeGesture);
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // 操作の途中は、付箋のキー（開く・消す・メニュー・打ち始め）を受けない。
    if (
      activeGesture &&
      (pressesNote ||
        (noteKeyTarget &&
          (event.key === "Delete" ||
            event.key === "Backspace" ||
            (event.shiftKey && event.key === "F10") ||
            event.code === "Space" ||
            event.key.length === 1)))
    )
      stop();
  };
}
