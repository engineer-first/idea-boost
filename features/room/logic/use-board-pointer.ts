"use client";

import { type MouseEvent, type PointerEvent, useEffect, useRef } from "react";
import { DRAG_THRESHOLD_PX } from "@/contracts/board";
import type { useCanvasSelection } from "./use-canvas-selection";
import type { useNoteLongPress } from "./use-note-long-press";
import { useReleaseWait } from "./use-release-wait";
import type { RoomBoardInteractions } from "./use-room-board-interactions";
import type { useRootPress } from "./use-root-press";
import type { useSelectedNoteSheet } from "./use-selected-note-sheet";
import { isVoteSticker, type useVoteStickers } from "./use-vote-stickers";

const TEXT_FIELD_OR_CONTROL =
  "input, textarea, select, [contenteditable='true'], [data-board-native-control]";

// 押した所のボタン。ボタンの中でなければ、押した要素。
function pressedElementOf(event: { target: EventTarget }) {
  const element = event.target instanceof Element ? event.target : null;
  const target =
    element?.closest<HTMLElement>("button") ??
    (element instanceof HTMLElement ? element : null);
  return { element, target };
}

// 盤面のポインターの交通整理。付箋の移動・範囲選択・パン・投票のシール・スマホ縦のシートは
// それぞれ自分の操作を持ち、ここは、押した指をどれに渡すか・いつやめさせるかだけを決める。
export function useBoardPointer({
  rootPress,
  votes,
  selection,
  interactions,
  hasOtherGesture,
  longPress,
  noteSheet,
  blocked,
  handTool,
  additionalWriting,
  canSelectByMarquee,
}: {
  rootPress: ReturnType<typeof useRootPress>;
  votes: ReturnType<typeof useVoteStickers>;
  selection: ReturnType<typeof useCanvasSelection>;
  interactions: RoomBoardInteractions;
  // 付箋の移動・範囲選択・パンの途中。
  hasOtherGesture: () => boolean;
  longPress: Pick<
    ReturnType<typeof useNoteLongPress>,
    "onPointerDown" | "onPointerMove" | "onPointerEnd"
  >;
  noteSheet: Pick<
    ReturnType<typeof useSelectedNoteSheet>,
    "onPointerDown" | "placeByTap"
  >;
  blocked: boolean;
  handTool: boolean;
  additionalWriting: boolean;
  // 背景を引いて囲むと付箋を選べる。
  canSelectByMarquee: boolean;
}) {
  const { pressRef, cancelledPointerRef, suppressClickRef } = rootPress;
  // 操作の途中で Enter・Space を押した付箋。続く click を受けない。
  const cancelledKeyClicksRef = useRef(new Set<HTMLElement>());

  // 速く振りながら離すと、捕捉を失い、ボタンが離れた移動が離す合図より先に届く。
  // 範囲選択・投票シール・押下は、離す合図を待つ間は取り消さず、待っても届かなければ取り消す。
  // 付箋の掴み（移動中）の待ちは、盤面の操作（interactions）が持つ。
  const releaseWait = useReleaseWait((pointerId) => {
    if (votes.hasPointer(pointerId)) votes.cancelDrag();
    if (selection.hasPointer(pointerId)) selection.cancel();
    if (pressRef.current?.pointerId === pointerId) rootPress.cancel();
  });

  useEffect(() => {
    function blur(): void {
      selection.cancel();
      interactions.cancelCurrentNoteDrag(true);
      votes.cancelDrag();
      rootPress.cancel();
    }
    function cancelOutsidePointer(event: globalThis.PointerEvent): void {
      if (
        event.target instanceof Node &&
        interactions.boardRootRef.current?.contains(event.target)
      )
        return;
      // root外へ終端が抜けても、終了したpointerの所有だけを解放する。
      const ownsPress = pressRef.current?.pointerId === event.pointerId;
      if (votes.hasPointer(event.pointerId)) votes.cancelDrag();
      if (!ownsPress) return;
      rootPress.cancel();
      selection.cancel();
      interactions.cancelCurrentNoteDrag(true);
      interactions.cancelPan?.();
    }
    window.addEventListener("blur", blur);
    window.addEventListener("pointerup", cancelOutsidePointer, true);
    window.addEventListener("pointercancel", cancelOutsidePointer, true);
    return () => {
      window.removeEventListener("blur", blur);
      window.removeEventListener("pointerup", cancelOutsidePointer, true);
      window.removeEventListener("pointercancel", cancelOutsidePointer, true);
    };
  });

  const isOnBoard = (target: EventTarget | null) =>
    target instanceof Node &&
    interactions.boardScrollerRef.current?.contains(target) === true;
  // 付箋・シール・範囲・盤面のどれかを動かしている。付箋とシールは動かし始めてから、
  // 範囲選択とパンは背景を押した時点から true になる。
  const hasActiveGesture = () =>
    pressRef.current?.didDrag === true ||
    votes.hasMovedDrag() ||
    hasOtherGesture() ||
    interactions.isPanning;

  const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    const { target } = pressedElementOf(event);
    const pointerId =
      "pointerId" in event.nativeEvent &&
      typeof event.nativeEvent.pointerId === "number"
        ? event.nativeEvent.pointerId
        : null;
    const rejectedPointerClick =
      event.detail !== 0 && votes.isRejectedClick(pointerId, target);
    const competingVoteClick =
      isVoteSticker(target) &&
      (pressRef.current || votes.hasDrag() || hasOtherGesture());
    const competingCanvasClick =
      (target?.dataset.canvasNoteSurface === "true" ||
        target?.dataset.adoptTarget === "true") &&
      hasActiveGesture();
    const cancelledKeyClick =
      event.detail === 0 && target && cancelledKeyClicksRef.current.has(target);
    if (
      rejectedPointerClick ||
      competingVoteClick ||
      competingCanvasClick ||
      cancelledKeyClick
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const inCanvas =
      target &&
      (isOnBoard(target) ||
        interactions.privateToolbarRef.current?.contains(target)) &&
      !target.closest(TEXT_FIELD_OR_CONTROL);
    const panned = interactions.consumePanClick?.() ?? false;
    // スマホ縦の 2 軸マップで付箋を選んでいれば、マップの背景のタップをその付箋の置き先にする（E1）。
    // 指のタップはパンの開始としてクリックを抑えられるので、押した位置から動かさずに離したかで見分ける。
    if (
      noteSheet.placeByTap(event, target, {
        suppressed: handTool || suppressClickRef.current,
        panned,
      })
    )
      return;
    const nativeCanvasActivation =
      target?.closest("button, summary") &&
      target.dataset.canvasNoteSurface !== "true";
    if (
      inCanvas &&
      ((handTool && !additionalWriting && !nativeCanvasActivation) ||
        (event.detail !== 0 && (suppressClickRef.current || panned)))
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    votes.stampByClick(event);
  };

  const handlePointerDownCapture = (event: PointerEvent<HTMLDivElement>) => {
    longPress.onPointerDown(event);
    // 次の押下が届いたら、待っていた離す合図はもう届かない。
    releaseWait.giveUpNow();
    noteSheet.onPointerDown(event);
    const { element, target } = pressedElementOf(event);
    if (votes.onPointerDown(event, element, target)) return;
    const { pointerId } = event;
    if (!pressRef.current && cancelledPointerRef.current === pointerId)
      cancelledPointerRef.current = null;
    const privateSurface =
      target?.dataset.canvasNoteSurface === "true" &&
      !!target.closest("[data-testid='private-notes-toolbar']");
    // 名前入力・本文editor・HUDのnative操作はgesture所有にしない。
    if (
      target?.closest(TEXT_FIELD_OR_CONTROL) ||
      (target?.closest("button, summary") &&
        !isOnBoard(target) &&
        !privateSurface)
    ) {
      votes.acceptPointer(pointerId);
      suppressClickRef.current = false;
      return;
    }
    // 背景を指でパンしている間の盤面の中の2本目の指は、盤面に渡して拡大縮小にする。
    // 盤面の外（マイ付箋の欄など）の押下は、この下で止める。
    if (
      event.pointerType === "touch" &&
      interactions.hasPan?.() &&
      isOnBoard(event.target) &&
      !votes.hasDrag() &&
      !selection.hasGesture() &&
      !interactions.isNoteDragging
    )
      return;
    if (pressRef.current || votes.hasDrag() || hasOtherGesture()) {
      event.stopPropagation();
      return;
    }
    votes.acceptPointer(pointerId);
    suppressClickRef.current = false;
    votes.acceptPaletteSelect();
    const canvas =
      event.target instanceof HTMLElement &&
      isOnBoard(event.target) &&
      !event.target.closest(TEXT_FIELD_OR_CONTROL);
    if (cancelledPointerRef.current === pointerId)
      cancelledPointerRef.current = null;
    const owned = canvas || privateSurface;
    rootPress.setPressed(owned);
    pressRef.current = owned
      ? {
          owner: target ?? event.currentTarget,
          pointerId,
          x: event.clientX,
          y: event.clientY,
          didDrag: false,
        }
      : null;
  };

  const handlePointerUpCapture = (event: PointerEvent<HTMLDivElement>) => {
    longPress.onPointerEnd(event);
    if (
      cancelledPointerRef.current === event.pointerId ||
      votes.isRejected(event.pointerId)
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const waited = releaseWait.isWaiting(event.pointerId);
    releaseWait.stop(event.pointerId);
    const press = pressRef.current;
    if (
      !waited ||
      press?.pointerId !== event.pointerId ||
      press.owner.dataset.canvasNoteSurface !== "true" ||
      !press.owner.isConnected ||
      !(event.target instanceof Node) ||
      press.owner.contains(event.target) ||
      interactions.hasActiveNoteDrag?.(event.pointerId)
    )
      return;
    // 捕捉を失った後の離す合図は、カーソルの下の要素へ届く。押した付箋へ届け直し、
    // 選択・移動の開始と、離した位置での確定を、捕捉があるときと同じ経路で行う。
    event.stopPropagation();
    press.owner.dispatchEvent(
      new globalThis.PointerEvent("pointerup", {
        bubbles: true,
        cancelable: true,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        isPrimary: event.isPrimary,
        button: event.button,
        buttons: event.buttons,
        clientX: event.clientX,
        clientY: event.clientY,
        shiftKey: event.shiftKey,
      }),
    );
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (blocked && votes.hasDrag()) {
      votes.cancelDrag();
      return;
    }

    const press = pressRef.current;
    if (event.buttons === 0 && press?.pointerId === event.pointerId) {
      if (interactions.hasActiveNoteDrag?.(event.pointerId)) {
        // 付箋を掴んでいる間は、離す合図を待つか取り消すかを盤面の操作が決める。
        // 速く振りながら離すと、ボタンが離れた移動が離す合図より先に届く。
        interactions.onPointerMove(event);
        if (interactions.hasActiveNoteDrag(event.pointerId)) {
          interactions.onPresencePointerMove(event);
          return;
        }
        rootPress.cancel();
        return;
      }
      if (interactions.isNoteDragging) {
        rootPress.cancel();
        interactions.cancelCurrentNoteDrag(true);
      } else {
        // 押下・範囲選択も、離す合図を待つ。待っても届かなければ取り消す。
        releaseWait.wait(event.pointerId);
      }
    }
    if (event.buttons === 0 && votes.hasPointer(event.pointerId)) {
      // シールは進める。離す合図が続けて届けば、その位置で貼る。
      releaseWait.wait(event.pointerId);
    }
    // 捕捉を失った範囲選択の移動は、カーソルが盤面の外の上にあると盤面を通らない。
    if (selection.hasPointer(event.pointerId) && !isOnBoard(event.target))
      selection.onPointerMove(event);
    if (
      press?.pointerId === event.pointerId &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) >=
        DRAG_THRESHOLD_PX
    ) {
      press.didDrag = true;
      suppressClickRef.current = true;
    }
    if (selection.hasGesture() || interactions.hasPan?.()) return;
    if (votes.followPointer(event)) return;
    interactions.onPointerMove(event);
    if (interactions.isNoteDragging) interactions.onPresencePointerMove(event);
  };

  return {
    hasActiveGesture,
    /** 付箋で押した Enter・Space に続く click を、受けるかどうか。 */
    setKeyClickCancelled: (target: HTMLElement, cancelled: boolean) => {
      if (cancelled) cancelledKeyClicksRef.current.add(target);
      else cancelledKeyClicksRef.current.delete(target);
    },
    /** 盤面全体（いちばん外の要素）に付ける。 */
    rootHandlers: {
      onPointerDownCapture: handlePointerDownCapture,
      onPointerMoveCapture: (event: PointerEvent<HTMLDivElement>) => {
        longPress.onPointerMove(event);
        if (
          event.buttons !== 0 &&
          (cancelledPointerRef.current === event.pointerId ||
            votes.isRejected(event.pointerId))
        )
          event.stopPropagation();
      },
      onPointerUpCapture: handlePointerUpCapture,
      // 指の合図が取り消されたら、離したときと同じく長押しの待ちをやめる。
      onPointerCancelCapture: longPress.onPointerEnd,
      onLostPointerCaptureCapture: (event: PointerEvent<HTMLDivElement>) => {
        // 捕捉を失っても、すぐには取り消さない。続いて届く離す合図で、離した位置を確定する。
        if (votes.hasPointer(event.pointerId, event.target))
          releaseWait.wait(event.pointerId);
        const press = pressRef.current;
        if (
          press?.pointerId === event.pointerId &&
          press.owner === event.target &&
          !interactions.hasActiveNoteDrag?.(event.pointerId) &&
          !interactions.boardScrollerRef.current?.hasPointerCapture?.(
            event.pointerId,
          )
        )
          releaseWait.wait(event.pointerId);
      },
      onClickCapture: handleClickCapture,
      onPointerMove: handlePointerMove,
      onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
        if (pressRef.current?.pointerId === event.pointerId) {
          pressRef.current = null;
          rootPress.setPressed(false);
        }
        // 捕捉を失った範囲選択の離す合図は、カーソルが盤面の外の上にあると盤面を通らない。
        if (selection.hasPointer(event.pointerId) && !isOnBoard(event.target))
          selection.onPointerEnd(event);
        if (!votes.drop(event)) interactions.onPointerEnd(event);
      },
      onPointerCancel: (event: PointerEvent<HTMLDivElement>) => {
        releaseWait.stop(event.pointerId);
        // 捕捉を失った範囲選択の取り消しは、カーソルが盤面の外の上にあると盤面を通らない。
        if (selection.hasPointer(event.pointerId)) selection.cancel();
        if (pressRef.current?.pointerId === event.pointerId) rootPress.cancel();
        if (votes.hasPointer(event.pointerId)) {
          votes.cancelDrag();
          return;
        }
        if (interactions.isNoteDragging)
          interactions.onPresencePointerLeave(event);
        interactions.onPointerCancel(event);
      },
      onPointerLeave: votes.hideStamp,
    },
    /** 板（付箋の下の背景）に付ける。背景を引くと、範囲選択かパンになる。 */
    canvasHandlers: {
      onCanvasPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        interactions.onCanvasPointerDown(event);
        if (
          canSelectByMarquee &&
          !interactions.hasPan?.() &&
          !interactions.isNoteDragging &&
          !votes.hasDrag() &&
          votes.selectedKind === null &&
          selection.onPointerDown(event)
        )
          interactions.onGestureBlockedChange?.(true);
      },
      onCanvasPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        if (event.buttons === 0 && selection.hasPointer(event.pointerId))
          releaseWait.wait(event.pointerId);
        if (!selection.onPointerMove(event))
          interactions.onCanvasPointerMove(event);
      },
      onCanvasPointerEnd: (event: PointerEvent<HTMLDivElement>) => {
        if (event.type === "pointercancel") {
          if (selection.hasPointer(event.pointerId)) selection.cancel();
        } else if (event.type === "lostpointercapture") {
          // 範囲選択は取り消さず、続いて届く離す合図で確定する。
          if (selection.hasPointer(event.pointerId))
            releaseWait.wait(event.pointerId);
        } else selection.onPointerEnd(event);
        interactions.onCanvasPointerEnd(event);
      },
    },
  };
}
