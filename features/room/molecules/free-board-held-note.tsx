"use client";

import { forwardRef, useRef, useState } from "react";
import { DRAG_THRESHOLD_PX, NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import type { NoteStyle } from "@/contracts/note-style";
import type { NoteColor } from "@/contracts/room-protocol";
import { bubbleBorderColor, bubbleNoteSize } from "@/features/notes";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { getPaperShadow } from "@/lib/paper-shadow";
import styles from "./free-board-held-note.module.css";

export type FreeBoardHeldNoteProps = {
  // 影の出方を板の同じ付箋とそろえる。
  noteId: string;
  content: string;
  color: NoteColor;
  // 板と同じ形で待つ。ふきだし型の部屋ではふきだしの見た目にする。
  shape?: NoteStyle;
  // 掴んでいる間（時間を止めている間）。
  paused: boolean;
  // つながっていない間などは掴めない。時間が来ればアプリが置く。
  disabled: boolean;
  // 掴んだ。
  onGrab: () => void;
  // 離した。板の上なら置いて true、置けない所なら false（手元に戻す）。
  // grab は掴んだ所の、付箋の幅・高さに対する割合。
  onDrop: (
    clientX: number,
    clientY: number,
    grab: { x: number; y: number },
  ) => boolean;
  // 離さずに終わった（指が外れた・Esc など）。手元に戻す。
  onCancel: () => void;
};

type Press = {
  pointerId: number;
  startX: number;
  startY: number;
  grab: { x: number; y: number };
};

// フリーボードで書いた付箋を、書く欄のすぐ上にいったん置いておく小さな付箋（ふきだし型の部屋では
// ふきだし）。掴んで板へ持っていけばその場所に置け、触らなければ約 3 秒でアプリが板へ入れる。
// 残りの時間は利用者が知らなくてよいので出さない。付箋に名前は出さない（作者色だけ）。
export const FreeBoardHeldNote = forwardRef<
  HTMLDivElement,
  FreeBoardHeldNoteProps
>(function FreeBoardHeldNote(
  {
    noteId,
    content,
    color,
    shape = "sticky",
    paused,
    disabled,
    onGrab,
    onDrop,
    onCancel,
  },
  ref,
) {
  const press = useRef<Press | null>(null);
  const [dragging, setDragging] = useState(false);
  const { backgroundColor } = NOTE_COLOR_STYLES[color];
  const isBubble = shape === "bubble";
  // ふきだしは板のふきだしと同じ大きさ（拡大 100% のとき）にし、置いたときに形が変わらないようにする。
  const bubbleSize = isBubble
    ? bubbleNoteSize(content, NOTE_DEFAULT_FONT_SIZE, { bottomSpace: 8 })
    : null;

  function reset(element: HTMLDivElement): void {
    press.current = null;
    setDragging(false);
    element.style.transform = "";
  }

  return (
    <div
      ref={ref}
      data-testid="free-board-held-note"
      data-paused={paused || undefined}
      data-dragging={dragging || undefined}
      data-disabled={disabled || undefined}
      data-note-style={isBubble ? "bubble" : undefined}
      className={isBubble ? styles.bubble : styles.note}
      // 付箋の影は板の付箋と同じ紙の影。ふきだしは板と同じ枠で、掴んでいる間だけ持ち上げた影にする。
      style={
        bubbleSize
          ? {
              backgroundColor,
              width: bubbleSize.width,
              minHeight: bubbleSize.height,
              // 枠は内側の影で描き、本文の幅を板のふきだし（枠は後ろの紙の層）と同じにする。
              boxShadow: [
                `inset 0 0 0 2px ${bubbleBorderColor(color)}`,
                ...(dragging
                  ? [getPaperShadow(noteId, { isLifted: true })]
                  : []),
              ].join(", "),
            }
          : {
              backgroundColor,
              boxShadow: getPaperShadow(noteId, { isLifted: dragging }),
            }
      }
      onPointerDown={(event) => {
        if (disabled || event.button !== 0 || press.current) return;
        const rect = event.currentTarget.getBoundingClientRect();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        press.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          grab: {
            x: rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0,
            y: rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0,
          },
        };
        setDragging(true);
        onGrab();
      }}
      onPointerMove={(event) => {
        const current = press.current;
        if (!current || current.pointerId !== event.pointerId) return;
        // 動かすたびに描き直さず、指の動きだけ見た目をずらす。
        event.currentTarget.style.transform = `translate(${event.clientX - current.startX}px, ${event.clientY - current.startY}px)`;
      }}
      onPointerUp={(event) => {
        const current = press.current;
        if (!current || current.pointerId !== event.pointerId) return;
        const element = event.currentTarget;
        if (element.hasPointerCapture?.(event.pointerId))
          element.releasePointerCapture(event.pointerId);
        // 触っただけ（動かしていない）なら置かず、手元に戻す。
        const moved =
          Math.hypot(
            event.clientX - current.startX,
            event.clientY - current.startY,
          ) >= DRAG_THRESHOLD_PX;
        const placed =
          moved && onDrop(event.clientX, event.clientY, current.grab);
        reset(element);
        if (!placed) onCancel();
      }}
      onPointerCancel={(event) => {
        if (press.current?.pointerId !== event.pointerId) return;
        reset(event.currentTarget);
        onCancel();
      }}
    >
      <span className={styles.text}>{content}</span>
    </div>
  );
});
