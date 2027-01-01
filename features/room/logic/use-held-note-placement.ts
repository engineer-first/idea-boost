"use client";

import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { NoteStyle } from "@/contracts/note-style";
import { bubbleNoteSize, type Note } from "@/features/notes";
import {
  type CanvasCamera,
  clampCanvasCoordinate,
  screenToWorld,
} from "./canvas-camera";
import type { LiveCamera } from "./live-camera";
import {
  type FreeBoardHoldState,
  useFreeBoardHold,
} from "./use-free-board-hold";

// 手元（書く欄のすぐ上）に置いた付箋を、板へ移す。人が掴んで置けばその場所へ動かし、
// 触らなければ、アプリが決めた場所へ手元から入る様子を見せる。
export function useHeldNotePlacement({
  createdNoteId,
  enabled,
  notes,
  noteStyle,
  boardScrollerRef,
  liveCamera,
  camera,
  onPlaceNotes,
  onHoldChange,
}: {
  createdNoteId: string | null;
  enabled: boolean;
  notes: readonly Note[];
  noteStyle: NoteStyle;
  boardScrollerRef: RefObject<HTMLDivElement | null>;
  liveCamera: LiveCamera | undefined;
  camera: CanvasCamera;
  onPlaceNotes:
    | ((placements: { id: string; x: number; y: number }[]) => void)
    | undefined;
  onHoldChange: ((hold: FreeBoardHoldState) => void) | undefined;
}) {
  const hold = useFreeBoardHold({ createdNoteId, enabled });
  const heldNote =
    hold.heldNoteId === null
      ? null
      : (notes.find(({ id }) => id === hold.heldNoteId) ?? null);
  const heldNoteRef = useRef<HTMLDivElement>(null);
  const heldFromRect = useRef<DOMRect | null>(null);
  // 人が置いた付箋は、置いた場所が届くまでも離した場所に出す。アプリの場所に一度見せたり、
  // 隠して届いた時にアプリの場所から滑らせたりしない。
  const [placingNote, setPlacingNote] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const placingCurrent = placingNote
    ? notes.find(({ id }) => id === placingNote.id)
    : undefined;
  const placingArrived =
    placingNote === null ||
    placingCurrent === undefined ||
    (placingCurrent.x === placingNote.x && placingCurrent.y === placingNote.y);
  useEffect(() => {
    if (placingNote === null) return;
    if (placingArrived) {
      setPlacingNote(null);
      return;
    }
    // 届かなければ（サーバーが場所を整えたなど）、待たずに見せる。
    const timer = setTimeout(() => setPlacingNote(null), 2000);
    return () => clearTimeout(timer);
  }, [placingNote, placingArrived]);
  const pendingPlacement =
    placingNote !== null && !placingArrived ? placingNote : null;
  // 手元の付箋が板へ入るときに、手元の場所から飛んでいくように見せるため、手元にある間の位置を控える。
  useLayoutEffect(() => {
    if (hold.heldNoteId !== null && heldNoteRef.current)
      heldFromRect.current = heldNoteRef.current.getBoundingClientRect();
  });
  const releasedCount = hold.released?.count ?? 0;
  const releasedNoteId = hold.released?.noteId ?? null;
  useEffect(() => {
    onHoldChange?.({ enabled, releasedNoteId });
  }, [onHoldChange, enabled, releasedNoteId]);
  useLayoutEffect(() => {
    const from = heldFromRect.current;
    heldFromRect.current = null;
    if (releasedCount === 0 || releasedNoteId === null || from === null) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const element = boardScrollerRef.current?.querySelector<HTMLElement>(
      `[data-testid="board-note-${releasedNoteId}"]`,
    );
    if (!element || typeof element.animate !== "function") return;
    const to = element.getBoundingClientRect();
    const zoom = element.offsetWidth > 0 ? to.width / element.offsetWidth : 0;
    if (zoom <= 0 || to.width <= 0) return;
    element.animate(
      [
        {
          transformOrigin: "0 0",
          transform: `translate(${(from.left - to.left) / zoom}px, ${(from.top - to.top) / zoom}px) scale(${from.width / to.width})`,
        },
        { transformOrigin: "0 0", transform: "none" },
      ],
      { duration: 420, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [releasedCount, releasedNoteId, boardScrollerRef]);
  function drop(
    clientX: number,
    clientY: number,
    grab: { x: number; y: number },
  ): boolean {
    const viewport = boardScrollerRef.current;
    if (!heldNote || !viewport || !onPlaceNotes) return false;
    const rect = viewport.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    )
      return false;
    // 書く欄・道具・ダイアログの上で離したら置かない。指の下の手元の付箋そのものは除いて見る。
    const hit = document
      .elementsFromPoint?.(clientX, clientY)
      .find((element) => !heldNoteRef.current?.contains(element));
    if (
      hit?.closest(
        "[data-board-fit-edge], [data-cursor-private='true'], [role='dialog']",
      )
    )
      return false;
    const world = screenToWorld(
      { x: clientX - rect.left, y: clientY - rect.top },
      liveCamera ? liveCamera.get() : camera,
    );
    // 掴んだ所が指の下に残るよう、板に出る形（ふきだしは文字に合わせた大きさ）で戻す。
    const size =
      noteStyle === "bubble"
        ? bubbleNoteSize(heldNote.content, heldNote.fontSize, {
            bottomSpace: 8,
          })
        : {
            width: NOTE_WIDTH,
            height: getNoteHeight(heldNote.content, heldNote.fontSize),
          };
    const height = size.height;
    const x = Math.round(clampCanvasCoordinate(world.x - grab.x * size.width));
    const y = Math.round(clampCanvasCoordinate(world.y - grab.y * height));
    onPlaceNotes([{ id: heldNote.id, x, y }]);
    setPlacingNote({ id: heldNote.id, x, y });
    hold.place();
    return true;
  }

  return {
    heldNote,
    heldNoteRef,
    paused: hold.paused,
    pause: hold.pause,
    resume: hold.resume,
    drop,
    // 手元に置いている間、板の上では見せない付箋。
    hiddenNoteId: hold.heldNoteId,
    // 置いた場所がサーバーから届くまでの付箋と、その場所。
    pendingPlacement,
  };
}
