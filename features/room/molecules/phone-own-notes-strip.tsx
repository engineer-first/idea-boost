"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import type { NoteColor } from "@/contracts/room-protocol";
import { StickyNote } from "@/features/notes";

export type PhoneOwnNote = {
  id: string;
  content: string;
  color?: NoteColor | null;
};

export type PhoneOwnNotesStripProps = {
  notes: readonly PhoneOwnNote[];
  /** 押す・上へはらうと、その付箋を盤面の見えている所へ出す。 */
  onPublish: (noteId: string) => void;
  disabled?: boolean;
};

// 上へこれだけ指を動かすと「はらった」とみなす。
const FLICK_DISTANCE = 40;
// 押した後にこれより動いたら、横へ送る操作として押したことにしない。
const TAP_SLOP = 10;

/**
 * スマホ縦の自分の発表の番に、出していない自分の付箋を画面の下に横 1 列で並べる（案 B）。
 * 付箋を押すか、上へはらうと出る。選んでから「この付箋を出す」を押す 2 回の操作をなくす。
 * 説明の文は出さない。
 */
export function PhoneOwnNotesStrip({
  notes,
  onPublish,
  disabled = false,
}: PhoneOwnNotesStripProps) {
  const t = useTranslations("app.boardPrivateNotes");
  const startRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const skipClickRef = useRef(false);
  if (notes.length === 0) return null;
  return (
    <ul
      aria-label={t("list")}
      data-testid="phone-own-notes-strip"
      data-board-fit-edge="bottom"
      data-yields-to-note-search=""
      // 盤面のパン・ピンチに取られず、押す・はらう・横へ送るを帯の中で受ける。
      data-board-native-control=""
      className="pointer-events-auto flex gap-2.5 overflow-x-auto overflow-y-hidden px-3 pt-2 pb-3 [scrollbar-width:none]"
    >
      {notes.map((note) => (
        <li key={note.id} className="shrink-0">
          <button
            type="button"
            aria-label={t("publishNote", { content: note.content })}
            disabled={disabled}
            data-note-id={note.id}
            className="block touch-pan-x rounded-md text-left focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
            onPointerDown={(event) => {
              skipClickRef.current = false;
              startRef.current = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
              };
            }}
            onPointerUp={(event) => {
              const start = startRef.current;
              startRef.current = null;
              if (!start || start.id !== event.pointerId) return;
              const dx = event.clientX - start.x;
              const dy = event.clientY - start.y;
              if (-dy >= FLICK_DISTANCE && Math.abs(dy) > Math.abs(dx)) {
                skipClickRef.current = true;
                if (!disabled) onPublish(note.id);
                return;
              }
              if (Math.hypot(dx, dy) > TAP_SLOP) skipClickRef.current = true;
            }}
            onPointerCancel={() => {
              startRef.current = null;
              skipClickRef.current = true;
            }}
            onClick={() => {
              if (skipClickRef.current) {
                skipClickRef.current = false;
                return;
              }
              onPublish(note.id);
            }}
          >
            <StickyNote
              noteId={note.id}
              color={note.color}
              width={148}
              height={100}
              className="pointer-events-none shadow-tool"
            >
              <span className="block px-2.5 py-2">
                <span className="line-clamp-3 text-sm leading-snug">
                  {note.content}
                </span>
              </span>
            </StickyNote>
          </button>
        </li>
      ))}
    </ul>
  );
}
