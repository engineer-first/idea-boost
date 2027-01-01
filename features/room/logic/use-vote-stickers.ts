"use client";

import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { DRAG_THRESHOLD_PX } from "@/contracts/board";
import { isVotingStep, type RoomPhase } from "@/contracts/phase";
import { DOT_VOTE_LIMITS, type DotVoteKind } from "@/contracts/room-protocol";
import type { Note } from "@/features/notes";

type StickerDrag = {
  owner: HTMLButtonElement;
  // 貼ってあるシールを運んでいるときの id。置き場から引き出したときは null。
  stickerId: string | null;
  kind: DotVoteKind;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  clientX: number;
  clientY: number;
  didDrag: boolean;
};

const PALETTE = "[data-vote-palette]";

/** 投票のシール（置き場か、付箋に貼った自分のシール）か。 */
export const isVoteSticker = (element: Element | null) =>
  element?.closest(`${PALETTE}, [data-vote-own-badge]`) != null;

// 押した所を、付箋の中の割合（0〜1）に直す。大きさの無い付箋には貼らない。
function pointOnNote(
  note: HTMLElement,
  { clientX, clientY }: { clientX: number; clientY: number },
) {
  const rect = note.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const ratio = (value: number) => Math.min(1, Math.max(0, value));
  return {
    x: ratio((clientX - rect.left) / rect.width),
    y: ratio((clientY - rect.top) / rect.height),
  };
}

const isOverPalette = (clientX: number, clientY: number) =>
  document.elementFromPoint(clientX, clientY)?.closest(PALETTE) != null;

// 投票のシール。置き場で選んで付箋を押すか、引いて付箋に落とすと貼れる。
// 貼ったシールは引いて動かし、置き場へ戻すと外れる。盤面のほかの操作（付箋の移動・範囲選択・
// パン・別の指の押下）とは同時に受けない。
export function useVoteStickers({
  phase,
  stepKey,
  isVoting,
  isPhoneBoard,
  handTool,
  blocked,
  disconnected,
  notes,
  confirmedNotes,
  renderedNotes,
  rootPressRef,
  setRootPointerPressed,
  suppressCanvasClickRef,
  hasOtherGesture,
  onDeselectNotes,
  onNoteVote,
  onNoteVoteStickerMove,
  onNoteVoteStickerRemove,
}: {
  phase: RoomPhase;
  // ステップに入り直すたびに変わる値。
  stepKey: string;
  isVoting: boolean;
  isPhoneBoard: boolean;
  handTool: boolean;
  blocked: boolean;
  disconnected: boolean;
  notes: readonly Note[];
  confirmedNotes: readonly Note[];
  renderedNotes: readonly Note[];
  // 盤面を押している指。シールの操作と同じ指なら、一緒に手放す。
  rootPressRef: RefObject<{ pointerId: number; owner: HTMLElement } | null>;
  setRootPointerPressed: (pressed: boolean) => void;
  suppressCanvasClickRef: RefObject<boolean>;
  // 付箋の移動・範囲選択・パンの途中。
  hasOtherGesture: () => boolean;
  onDeselectNotes: () => void;
  onNoteVote: (noteId: string, kind: DotVoteKind, x: number, y: number) => void;
  onNoteVoteStickerMove: (
    stickerId: string,
    noteId: string,
    x: number,
    y: number,
  ) => void;
  onNoteVoteStickerRemove: (stickerId: string) => void;
}) {
  const [drag, setDrag] = useState<StickerDrag | null>(null);
  const dragRef = useRef<StickerDrag | null>(null);
  const [isReturnDropTarget, setIsReturnDropTarget] = useState(false);
  const [selectedKind, setSelectedKind] = useState<DotVoteKind | null>(null);
  const [stampPointer, setStampPointer] = useState<{
    clientX: number;
    clientY: number;
  } | null>(null);
  // シールを持つ・引く間に、カーソルの下で票を受ける付箋（貼るときと同じ hit test）。
  const [hoverNoteId, setHoverNoteId] = useState<string | null>(null);
  const suppressPaletteSelectRef = useRef(false);
  // 直前の押下が指かどうか。指で貼ったあとは、指の位置にシールの影を残さない。
  const lastPointerTypeRef = useRef<string | null>(null);
  const rejectedPointersRef = useRef(new Set<number>());
  const rejectedClickOwnersRef = useRef(new Set<HTMLElement>());

  const remainingOf = (kind: DotVoteKind) =>
    Math.max(
      0,
      DOT_VOTE_LIMITS[kind] -
        notes.reduce((used, note) => used + note.dotVotes[kind].ownCount, 0),
    );
  const remaining = {
    subjective: remainingOf("subjective"),
    objective: remainingOf("objective"),
  };

  const release = useCallback(() => {
    setSelectedKind(null);
    setStampPointer(null);
  }, []);
  const clearDrag = useCallback(() => {
    dragRef.current = null;
    setDrag(null);
    setIsReturnDropTarget(false);
  }, []);
  const reset = useCallback(() => {
    clearDrag();
    release();
  }, [clearDrag, release]);
  const cancelDrag = useCallback((): boolean => {
    const current = dragRef.current;
    if (!current) return false;
    clearDrag();
    if (rootPressRef.current?.pointerId === current.pointerId) {
      rootPressRef.current = null;
      setRootPointerPressed(false);
    }
    suppressCanvasClickRef.current = true;
    if (current.stickerId === null) suppressPaletteSelectRef.current = true;
    if (current.owner.hasPointerCapture?.(current.pointerId))
      current.owner.releasePointerCapture(current.pointerId);
    return true;
  }, [clearDrag, rootPressRef, setRootPointerPressed, suppressCanvasClickRef]);

  useEffect(() => {
    if (!blocked) return;
    cancelDrag();
    release();
  }, [blocked, cancelDrag, release]);

  // スマホ縦の投票は、ステップに入った時点で「イチオシ！」を持っておく（案 B）。
  // 使い切ると「需要ありそう」へ自動で持ち替えるので、4 票なら 4 回押すだけで終わる。
  // 自分で手放した後は、同じステップの間は持ち直さない。
  const autoHoldKeyRef = useRef<string | null>(null);
  const autoHoldKind: DotVoteKind | null =
    remaining.subjective > 0
      ? "subjective"
      : remaining.objective > 0
        ? "objective"
        : null;
  const autoHoldKey =
    isPhoneBoard && isVotingStep(phase) && !blocked ? stepKey : null;
  useEffect(() => {
    if (autoHoldKey === null || autoHoldKeyRef.current === autoHoldKey) return;
    autoHoldKeyRef.current = autoHoldKey;
    if (autoHoldKind !== null)
      setSelectedKind((current) => current ?? autoHoldKind);
  }, [autoHoldKey, autoHoldKind]);

  const selectedRemaining =
    selectedKind === null ? null : remaining[selectedKind];
  useEffect(() => {
    if (selectedRemaining === null || (!disconnected && selectedRemaining > 0))
      return;
    release();
  }, [disconnected, selectedRemaining, release]);

  const isExcluded = (note: HTMLElement) =>
    confirmedNotes.some(
      ({ id, excluded }) => id === note.dataset.noteId && excluded,
    );
  // 除外した付箋には貼らない。
  const noteAt = (clientX: number, clientY: number): HTMLElement | null => {
    const note =
      document
        .elementFromPoint(clientX, clientY)
        ?.closest<HTMLElement>("[data-note-id]") ?? null;
    return note &&
      renderedNotes.some(({ id }) => id === note.dataset.noteId) &&
      !isExcluded(note)
      ? note
      : null;
  };

  const conflicts = (pointerId: number, owner: HTMLElement) =>
    [rootPressRef.current, dragRef.current].some(
      (own) =>
        own !== null && (own.pointerId !== pointerId || own.owner !== owner),
    ) || hasOtherGesture();
  const reject = (pointerId: number, owner: HTMLElement) => {
    rejectedPointersRef.current.add(pointerId);
    rejectedClickOwnersRef.current.add(owner);
    // touchの暗黙captureも、棄却したgestureの所有として残さない。
    if (owner.hasPointerCapture?.(pointerId))
      owner.releasePointerCapture(pointerId);
  };
  const startDrag = (
    stickerId: string | null,
    kind: DotVoteKind,
    event: PointerEvent<HTMLButtonElement>,
  ) => {
    const { currentTarget, pointerId, clientX, clientY } = event;
    if (conflicts(pointerId, currentTarget)) {
      reject(pointerId, currentTarget);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const fromPalette = stickerId === null;
    if (
      disconnected ||
      !isVoting ||
      (fromPalette ? remaining[kind] <= 0 : handTool) ||
      dragRef.current
    )
      return;
    if (fromPalette) {
      suppressPaletteSelectRef.current = false;
      suppressCanvasClickRef.current = false;
      event.preventDefault();
    } else event.stopPropagation();
    currentTarget.setPointerCapture?.(pointerId);
    const next: StickerDrag = {
      owner: currentTarget,
      stickerId,
      kind,
      pointerId,
      startClientX: clientX,
      startClientY: clientY,
      clientX,
      clientY,
      didDrag: false,
    };
    dragRef.current = next;
    setDrag(next);
  };

  const canStamp = isVoting && !disconnected && !blocked;
  const stampPreview =
    selectedKind !== null && stampPointer !== null
      ? { kind: selectedKind, ...stampPointer }
      : null;

  return {
    remaining,
    /** 手に持っているシール。付箋を押すと貼る。 */
    selectedKind,
    /** シールを持つか引いている。付箋の移動を止める。 */
    isHeld: selectedKind !== null || drag !== null,
    /** シールを引いている（押しただけも含む）。 */
    isDragging: drag !== null,
    /** カーソルに付けて見せるシール。 */
    cursor: drag ?? stampPreview,
    /** 引いているシールではなく、持っているシールを見せている。 */
    isStampCursor: drag === null,
    /** 票が入る付箋。シールを引いている間か、持ったシールがマウスに付いている間だけ。 */
    targetNoteId:
      canStamp &&
      (drag !== null
        ? drag.didDrag
        : selectedKind !== null &&
          remaining[selectedKind] > 0 &&
          stampPointer !== null)
        ? hoverNoteId
        : null,
    palette: {
      voteRemaining: remaining,
      selectedKind,
      isReturnDropTarget,
      onStickerSelect: (
        kind: DotVoteKind,
        event: MouseEvent<HTMLButtonElement>,
      ) => {
        if (rootPressRef.current) return;
        if (suppressPaletteSelectRef.current && event.detail !== 0) return;
        // detail=0はEnter/Spaceによるnative activation。取消済みpointerとは分ける。
        if (event.detail === 0) suppressPaletteSelectRef.current = false;
        if (
          !canStamp ||
          remaining[kind] <= 0 ||
          dragRef.current ||
          hasOtherGesture()
        )
          return;
        const nextKind = selectedKind === kind ? null : kind;
        if (nextKind !== null) onDeselectNotes();
        setSelectedKind(nextKind);
        // Enter / Space で選んだときは座標が (0, 0) になり、シールが画面の左上の角に
        // 出てしまう。マウスが盤面の上で動いたときに出す。
        setStampPointer(
          nextKind === null ||
            event.detail === 0 ||
            lastPointerTypeRef.current === "touch"
            ? null
            : { clientX: event.clientX, clientY: event.clientY },
        );
      },
      onStickerDragStart: (
        kind: DotVoteKind,
        event: PointerEvent<HTMLButtonElement>,
      ) => startDrag(null, kind, event),
    },
    onPlacedStickerDragStart: (
      stickerId: string,
      kind: DotVoteKind,
      event: PointerEvent<HTMLButtonElement>,
    ) => startDrag(stickerId, kind, event),
    /** シールを手放す。 */
    release,
    hideStamp: () => setStampPointer(null),
    /** 引いているシールを元へ戻す。引いていなければ false。 */
    cancelDrag,
    /** 投票を終えた。捕捉と盤面の押下は片付けない（途中の取り消しは cancelDrag）。 */
    reset,
    hasDrag: () => dragRef.current !== null,
    hasMovedDrag: () => dragRef.current?.didDrag === true,
    /** その指でシールを引いている。owner を渡すと、そのシールを引いているときだけ。 */
    hasPointer: (pointerId: number, owner?: EventTarget) =>
      dragRef.current?.pointerId === pointerId &&
      (owner === undefined || dragRef.current.owner === owner),
    /** 押下の始まり。ほかの操作の途中にシールを押したら、その押下を受けずに true を返す。 */
    onPointerDown: (
      event: PointerEvent,
      element: Element | null,
      target: HTMLElement | null,
    ): boolean => {
      const { pointerId } = event;
      lastPointerTypeRef.current = event.pointerType;
      if (target === null || !isVoteSticker(target)) return false;
      if (!conflicts(pointerId, target)) {
        rejectedPointersRef.current.delete(pointerId);
        rejectedClickOwnersRef.current.delete(target);
        return false;
      }
      reject(pointerId, target);
      if (element !== target && element?.hasPointerCapture?.(pointerId))
        element.releasePointerCapture(pointerId);
      event.preventDefault();
      event.stopPropagation();
      return true;
    },
    acceptPointer: (pointerId: number) => {
      rejectedPointersRef.current.delete(pointerId);
    },
    acceptPaletteSelect: () => {
      suppressPaletteSelectRef.current = false;
    },
    isRejected: (pointerId: number) =>
      rejectedPointersRef.current.has(pointerId),
    isRejectedClick: (pointerId: number | null, target: HTMLElement | null) =>
      (pointerId !== null && rejectedPointersRef.current.has(pointerId)) ||
      (target !== null && rejectedClickOwnersRef.current.has(target)),
    /** 持っている・引いているシールをカーソルに付ける。引いていれば true。 */
    followPointer: (event: PointerEvent): boolean => {
      const { clientX, clientY } = event;
      if (selectedKind !== null && event.pointerType !== "touch") {
        setStampPointer({ clientX, clientY });
        setHoverNoteId(noteAt(clientX, clientY)?.dataset.noteId ?? null);
      }
      const current = dragRef.current;
      if (current?.pointerId !== event.pointerId) return current !== null;
      setHoverNoteId(noteAt(clientX, clientY)?.dataset.noteId ?? null);
      const didDrag =
        current.didDrag ||
        Math.hypot(
          clientX - current.startClientX,
          clientY - current.startClientY,
        ) >= DRAG_THRESHOLD_PX;
      const next = { ...current, clientX, clientY, didDrag };
      setIsReturnDropTarget(
        current.stickerId !== null &&
          didDrag &&
          !disconnected &&
          isVoting &&
          isOverPalette(clientX, clientY),
      );
      if (!current.didDrag && didDrag && current.stickerId === null) release();
      dragRef.current = next;
      setDrag(next);
      return true;
    },
    /** 引いていたシールを離した。付箋の上なら貼り、置き場の上なら外す。引いていなければ false。 */
    drop: (event: PointerEvent): boolean => {
      const current = dragRef.current;
      if (current?.pointerId !== event.pointerId) return false;
      clearDrag();
      if (current.owner.hasPointerCapture?.(event.pointerId))
        current.owner.releasePointerCapture(event.pointerId);
      const { stickerId, kind } = current;
      if (current.didDrag && canStamp) {
        event.preventDefault();
        if (stickerId !== null && isOverPalette(event.clientX, event.clientY)) {
          onNoteVoteStickerRemove(stickerId);
        } else {
          // 除外した付箋の上で離したら、シールは元へ戻す（通知は出さない）。
          const note = noteAt(event.clientX, event.clientY);
          const noteId = note?.dataset.noteId;
          const point = note ? pointOnNote(note, event) : null;
          if (noteId && point) {
            if (stickerId === null) onNoteVote(noteId, kind, point.x, point.y);
            else onNoteVoteStickerMove(stickerId, noteId, point.x, point.y);
          }
        }
      }
      if (current.didDrag && stickerId === null) {
        suppressPaletteSelectRef.current = true;
        globalThis.setTimeout(() => {
          suppressPaletteSelectRef.current = false;
        }, 0);
      }
      return true;
    },
    /** シールを持って付箋を押した。 */
    stampByClick: (event: MouseEvent) => {
      if (selectedKind === null || !canStamp || remaining[selectedKind] <= 0)
        return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      // スマホで指で続けて貼るときは小さなシールに当たりやすいので、シールを選んでいる間は
      // 自分のシールの上を押しても取り消さず、その付箋へもう 1 票貼る。
      // マウス・キーボードでは、シールの「取り消す」ボタンの名前どおり取り消す。
      const byTouch =
        event.detail !== 0 && lastPointerTypeRef.current === "touch";
      if (target.closest("[data-vote-own-badge]") && !byTouch) return;

      const note = target.closest<HTMLElement>("[data-note-id]");
      const noteId = note?.dataset.noteId;
      if (!note || !noteId || !confirmedNotes.some(({ id }) => id === noteId))
        return;
      // 除外した付箋には貼らない。選んだシールと残りの票はそのまま（通知は出さない）。
      if (isExcluded(note)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const point = pointOnNote(note, event);
      if (point === null) return;
      event.preventDefault();
      event.stopPropagation();
      onNoteVote(noteId, selectedKind, point.x, point.y);
      // Enter / Space で貼ったときは座標が (0, 0) なので、左上の角に出さない。
      // 指で貼ったときは指を離すと影が浮いたまま残るので出さない。
      setStampPointer(
        event.detail === 0 || lastPointerTypeRef.current === "touch"
          ? null
          : { clientX: event.clientX, clientY: event.clientY },
      );
      if (remaining[selectedKind] === 1) {
        // スマホ縦は使い切ったら、残っているもう一方のシールを自動で持つ（案 B）。
        // 4 票なら 4 回押すだけで貼り終える。
        const other: DotVoteKind =
          selectedKind === "subjective" ? "objective" : "subjective";
        setSelectedKind(
          isPhoneBoard && isVotingStep(phase) && remaining[other] > 0
            ? other
            : null,
        );
        setStampPointer(null);
      }
    },
  };
}
