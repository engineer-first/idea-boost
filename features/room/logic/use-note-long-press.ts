"use client";

import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Note } from "@/features/notes";

// これだけ押し続け、指がこれ（px）より動かなければ長押しにする。
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 8;

// スマホ縦で、板の付箋を指で押し続けたことを見分ける（案 B）。短いタップ（決める・選ぶ）とドラッグ（動かす）はここでは扱わない。
export function useNoteLongPress({
  isPhoneBoard,
  enabled,
  notes,
  boardScrollerRef,
  onLongPress,
}: {
  isPhoneBoard: boolean;
  // 長押しで出す操作が 1 つ以上ある。
  enabled: boolean;
  notes: readonly Note[];
  boardScrollerRef: RefObject<HTMLElement | null>;
  // 長押しになった。押していた付箋のタップ（決める・選ぶ）とドラッグをやめさせる。
  onLongPress: (pointerId: number) => void;
}) {
  const [noteId, setNoteId] = useState<string | null>(null);
  const pressRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  // 除外した付箋も含める（長押しで戻すため）。
  const findSharedNote = (id: string | null) =>
    notes.find((note) => note.id === id && note.visibility === "shared") ??
    null;
  const note = isPhoneBoard ? findSharedNote(noteId) : null;
  if (noteId !== null && note === null) setNoteId(null);
  const cancel = () => {
    if (pressRef.current) clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };
  useEffect(
    () => () => {
      if (pressRef.current) clearTimeout(pressRef.current.timer);
    },
    [],
  );

  return {
    /** 長押しした付箋。シートを閉じる・付箋が無くなると null。 */
    note,
    close: () => setNoteId(null),
    onPointerDown: (event: PointerEvent) => {
      cancel();
      const pressedId =
        isPhoneBoard &&
        enabled &&
        event.pointerType === "touch" &&
        event.isPrimary !== false &&
        event.target instanceof Element &&
        boardScrollerRef.current?.contains(event.target)
          ? (event.target.closest<HTMLElement>("[data-board-note-id]")?.dataset
              .boardNoteId ?? null)
          : null;
      if (pressedId === null || findSharedNote(pressedId) === null) return;
      const { pointerId } = event;
      pressRef.current = {
        pointerId,
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => {
          pressRef.current = null;
          onLongPress(pointerId);
          setNoteId(pressedId);
        }, LONG_PRESS_MS),
      };
    },
    onPointerMove: (event: PointerEvent) => {
      const press = pressRef.current;
      if (
        press?.pointerId === event.pointerId &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) >
          LONG_PRESS_SLOP
      )
        cancel();
    },
    onPointerEnd: (event: PointerEvent) => {
      if (pressRef.current?.pointerId === event.pointerId) cancel();
    },
  };
}
