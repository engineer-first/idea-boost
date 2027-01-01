import {
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { DRAG_THRESHOLD_PX } from "@/contracts/board";
import type { DecideHintKind, Note } from "@/features/notes";
import type { CanvasTool } from "./use-canvas-selection";

// 決定するモードで、付箋の上に重ねた当たり判定（AdoptTarget）を押す・運ぶ・選ぶ操作を受け持つ。
// 押したら決定、しきい値を越えて動かしたら付箋のドラッグに渡す。どの付箋に決定のはんこを
// 示すかも、マウス・指・キーボードのうち今使っているもので決める。
export function useAdoptPointer({
  notes,
  isAdoptMode,
  interactionTool,
  isDisconnected,
  isPhoneBoard,
  onAdoptNote,
  onNoteDragStart,
}: {
  notes: readonly Note[];
  isAdoptMode: boolean;
  interactionTool: CanvasTool;
  isDisconnected: boolean;
  isPhoneBoard: boolean;
  onAdoptNote: (noteId: string) => void;
  onNoteDragStart: (
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
    origin: { clientX: number; clientY: number },
  ) => void;
}) {
  const adoptionPointerNoteIdRef = useRef<string | null>(null);
  // 採用の当たり判定は付箋の上に重なるので、付箋側の除外ボタンへホバーを伝える。
  const [adoptionHoverNoteId, setAdoptionHoverNoteId] = useState<string | null>(
    null,
  );
  const adoptionKeyboardNoteIdRef = useRef<string | null>(null);
  // 自分が決定するモードで見ている候補（フォーカスを乗せている候補を優先）。枠は自分の画面だけに示し、
  // ほかの参加者へは送らない（「決定する」モードは各自の画面だけが持つ）。
  const [ownAdoptionFocusNoteId, setOwnAdoptionFocusNoteId] = useState<
    string | null
  >(null);
  // 自分が今クリック（Enter）すれば決定できる付箋。キーボードの選択をポインターより優先する。
  const [adoptionKeyboardFocusNoteId, setAdoptionKeyboardFocusNoteId] =
    useState<string | null>(null);
  // 除外などで当たり判定ごと消えた付箋には blur が届かないので、候補に残る間だけ優先する。
  const keyboardDecideHintNoteId = notes.some(
    (note) =>
      note.id === adoptionKeyboardFocusNoteId &&
      note.visibility === "shared" &&
      !note.excluded,
  )
    ? adoptionKeyboardFocusNoteId
    : null;
  // マウスで重ねている候補。タッチの pointerenter はタップの瞬間だけなので、はんこのカーソルは出さない。
  const [adoptionHoverIsTouch, setAdoptionHoverIsTouch] = useState(false);
  // タブレット（スマホ縦より広いタッチ）は重ねて見る手段が無いので、1 回目のタップで
  // はんこを置いて示し、同じ付箋をもう一度タップすると決める。スマホ縦は PC と同じく 1 回のタップで決める。
  const [touchArmedNoteId, setTouchArmedNoteId] = useState<string | null>(null);
  // 置いた付箋が除外された・道具を手のひらにした・切断したなど、押せなくなったら置いた状態を捨てる。
  // 戻ったときに 1 回のタップで決まらないよう、表示を隠すだけでなく状態ごと消す。
  const isTouchArmedValid =
    touchArmedNoteId !== null &&
    interactionTool === "select" &&
    !isDisconnected &&
    notes.some(
      (note) =>
        note.id === touchArmedNoteId &&
        note.visibility === "shared" &&
        !note.excluded,
    );
  useEffect(() => {
    if (touchArmedNoteId !== null && !isTouchArmedValid)
      setTouchArmedNoteId(null);
  }, [touchArmedNoteId, isTouchArmedValid]);
  // マウスで乗せていた候補が除外されると、当たり判定ごと消えて leave が届かない。戻されたときに
  // 乗せていない付箋へ枠とはんこが出直さないよう、候補でなくなったら乗せている状態を捨てる。
  const isAdoptionHoverValid =
    adoptionHoverNoteId !== null &&
    notes.some(
      (note) =>
        note.id === adoptionHoverNoteId &&
        note.visibility === "shared" &&
        !note.excluded,
    );
  useEffect(() => {
    if (adoptionHoverNoteId === null || isAdoptionHoverValid) return;
    if (adoptionPointerNoteIdRef.current === adoptionHoverNoteId)
      adoptionPointerNoteIdRef.current = null;
    setAdoptionHoverNoteId(null);
    setOwnAdoptionFocusNoteId(
      adoptionKeyboardNoteIdRef.current ?? adoptionPointerNoteIdRef.current,
    );
  }, [adoptionHoverNoteId, isAdoptionHoverValid]);
  const adoptionPointerTypeRef = useRef<string | null>(null);
  // マウス・指で押した候補。押したことで入るフォーカスを、キーボードの操作と見分ける。
  const adoptionPressNoteIdRef = useRef<string | null>(null);
  // 決定するモードの手がかり（オーナーが選んだ案 E：はんこのカーソル）。
  // キーボードのフォーカスを優先し、次にタップで置いたはんこ、最後にマウスのカーソル。
  const decideHint: { noteId: string; kind: DecideHintKind } | null =
    !isAdoptMode
      ? null
      : keyboardDecideHintNoteId !== null
        ? { noteId: keyboardDecideHintNoteId, kind: "keyboard" }
        : touchArmedNoteId !== null && isTouchArmedValid
          ? { noteId: touchArmedNoteId, kind: "touch" }
          : adoptionHoverNoteId !== null && !adoptionHoverIsTouch
            ? { noteId: adoptionHoverNoteId, kind: "pointer" }
            : null;

  useEffect(() => {
    if (isAdoptMode) return;
    // 候補ボタンは確定・キャンセル時にアンマウントされるため、pointerleave / blur
    // が発火するとは限らない。次に選び直した候補へ前回の focus が勝たないよう、
    // 選択モードを抜けた時点で両モダリティの一時状態を破棄する。
    adoptionPointerNoteIdRef.current = null;
    adoptionKeyboardNoteIdRef.current = null;
    adoptionPressNoteIdRef.current = null;
    setAdoptionHoverNoteId(null);
    setAdoptionKeyboardFocusNoteId(null);
    setOwnAdoptionFocusNoteId(null);
    setTouchArmedNoteId(null);
  }, [isAdoptMode]);

  function syncOwnAdoptionFocus(): void {
    setOwnAdoptionFocusNoteId(
      adoptionKeyboardNoteIdRef.current ?? adoptionPointerNoteIdRef.current,
    );
  }

  function handleAdoptionPointerEnter(
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
  ): void {
    adoptionPointerNoteIdRef.current = noteId;
    setAdoptionHoverNoteId(noteId);
    setAdoptionHoverIsTouch(event.pointerType === "touch");
    if (event.pointerType !== "touch") {
      // タッチ対応の PC で、指で置いたはんこの後にマウスへ持ち替えたら、マウスの手がかりに戻す。
      setTouchArmedNoteId(null);
      moveDecideCursor(noteId, event);
    }
    syncOwnAdoptionFocus();
  }

  // はんこのカーソルの位置を、付箋の左上からの px で枠に書く。マウスの動きごとに
  // React を通さず CSS 変数だけを書き換え、盤面全体を描き直さない。
  function moveDecideCursor(
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
  ): void {
    // キーボードで選んでいる付箋のはんこは中央に留め、マウスに付いて動かさない。
    if (keyboardDecideHintNoteId === noteId) return;
    const target = event.currentTarget;
    const frame = target.parentElement;
    if (!frame) return;
    const rect = target.getBoundingClientRect();
    const scale = target.offsetWidth > 0 ? rect.width / target.offsetWidth : 1;
    if (!Number.isFinite(scale) || scale <= 0) return;
    frame.style.setProperty(
      "--decide-cursor-x",
      `${(event.clientX - rect.left) / scale}px`,
    );
    frame.style.setProperty(
      "--decide-cursor-y",
      `${(event.clientY - rect.top) / scale}px`,
    );
  }

  function clearDecideCursor(target: HTMLElement): void {
    target.parentElement?.style.removeProperty("--decide-cursor-x");
    target.parentElement?.style.removeProperty("--decide-cursor-y");
  }

  function handleAdoptionPointerLeave(noteId: string): void {
    if (adoptionPointerNoteIdRef.current === noteId) {
      adoptionPointerNoteIdRef.current = null;
    }
    setAdoptionHoverNoteId((current) => (current === noteId ? null : current));
    syncOwnAdoptionFocus();
  }

  function handleAdoptionFocus(noteId: string, target: HTMLElement): void {
    adoptionKeyboardNoteIdRef.current = noteId;
    // マウス・タッチで押してフォーカスが入ったときは、キーボードの案内に切り替えない。
    if (adoptionPressNoteIdRef.current !== noteId) {
      clearDecideCursor(target);
      setAdoptionKeyboardFocusNoteId(noteId);
    }
    syncOwnAdoptionFocus();
  }

  function handleAdoptionBlur(noteId: string): void {
    if (adoptionPressNoteIdRef.current === noteId)
      adoptionPressNoteIdRef.current = null;
    if (adoptionKeyboardNoteIdRef.current === noteId) {
      adoptionKeyboardNoteIdRef.current = null;
    }
    setAdoptionKeyboardFocusNoteId((current) =>
      current === noteId ? null : current,
    );
    syncOwnAdoptionFocus();
  }

  const adoptionDragRef = useRef<{
    noteId: string;
    pointerId: number;
    x: number;
    y: number;
    didDrag: boolean;
  } | null>(null);
  const suppressAdoptionClickRef = useRef(false);
  // キーボードで採用すると当たり判定のボタンが消え、フォーカスが body へ落ちる。
  // 採用した付箋の枠を覚えておき、描画後にその付箋のサーフェスへ戻す。
  const adoptedFocusFrameRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const frame = adoptedFocusFrameRef.current;
    if (!frame) return;
    adoptedFocusFrameRef.current = null;
    if (!frame.isConnected || frame.querySelector("[data-adopt-target]"))
      return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    frame
      .querySelector<HTMLElement>("[data-canvas-note-surface]")
      ?.focus({ preventScroll: true });
  });
  function finishAdoptionPointer(
    event: ReactPointerEvent,
    cancelled = false,
  ): void {
    const drag = adoptionDragRef.current;
    // click が来ない押し方（ドラッグ・取り消し）では、押した印をここで消す。
    if (cancelled || drag?.didDrag) adoptionPressNoteIdRef.current = null;
    if (drag?.pointerId !== event.pointerId) return;
    suppressAdoptionClickRef.current = cancelled || drag.didDrag;
    adoptionDragRef.current = null;
  }

  // 付箋の上に重ねる当たり判定（AdoptTarget）に渡すイベント。
  function targetHandlers(noteId: string) {
    return {
      onPointerEnter: (event: ReactPointerEvent<HTMLElement>) =>
        handleAdoptionPointerEnter(noteId, event),
      onPointerLeave: () => handleAdoptionPointerLeave(noteId),
      onFocus: (event: ReactFocusEvent<HTMLElement>) =>
        handleAdoptionFocus(noteId, event.currentTarget),
      onBlur: () => handleAdoptionBlur(noteId),
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        if (event.button !== 0 || event.isPrimary === false) return;
        adoptionPointerTypeRef.current = event.pointerType;
        adoptionPressNoteIdRef.current = noteId;
        if (event.pointerType === "touch") moveDecideCursor(noteId, event);
        suppressAdoptionClickRef.current = false;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        adoptionDragRef.current = {
          noteId,
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          didDrag: false,
        };
      },
      onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
        if (event.pointerType !== "touch") moveDecideCursor(noteId, event);
        const drag = adoptionDragRef.current;
        if ((event.buttons & 1) === 0) {
          adoptionDragRef.current = null;
          return;
        }
        if (
          !drag ||
          drag.pointerId !== event.pointerId ||
          drag.didDrag ||
          Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <
            DRAG_THRESHOLD_PX
        )
          return;
        drag.didDrag = true;
        event.currentTarget.releasePointerCapture?.(event.pointerId);
        // 押した位置を起点に渡し、しきい値を越えた最初の動きも付箋に乗せる。
        onNoteDragStart(noteId, event, {
          clientX: drag.x,
          clientY: drag.y,
        });
      },
      onPointerUp: (event: ReactPointerEvent<HTMLElement>) =>
        finishAdoptionPointer(event),
      onPointerCancel: (event: ReactPointerEvent<HTMLElement>) =>
        finishAdoptionPointer(event, true),
      onClick: (event: ReactMouseEvent<HTMLElement>) => {
        // 指では pointerup の後にフォーカスが入るので、押した印は click で消す。
        adoptionPressNoteIdRef.current = null;
        if (suppressAdoptionClickRef.current && event.detail !== 0) return;
        adoptionDragRef.current = null;
        // タブレットのタップは、1 回目ではんこを置いて示すだけにする。
        if (
          event.detail !== 0 &&
          adoptionPointerTypeRef.current === "touch" &&
          !isPhoneBoard &&
          touchArmedNoteId !== noteId
        ) {
          setTouchArmedNoteId(noteId);
          return;
        }
        // マウスで押したボタンにもフォーカスが入るブラウザがあるため、
        // キーボードで押したとき（detail が 0）だけ付箋へ戻す。
        if (
          event.detail === 0 &&
          event.currentTarget === document.activeElement
        )
          adoptedFocusFrameRef.current = event.currentTarget.parentElement;
        onAdoptNote(noteId);
      },
    };
  }

  return {
    decideHint,
    focusedNoteId: ownAdoptionFocusNoteId,
    hoveredNoteId: adoptionHoverNoteId,
    finishPointer: finishAdoptionPointer,
    targetHandlers,
  };
}
