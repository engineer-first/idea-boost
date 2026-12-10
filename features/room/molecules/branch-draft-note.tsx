"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import type { NoteStyle } from "@/contracts/note-style";
import {
  NOTE_CONTENT_MAX_LENGTH,
  type NoteColor,
} from "@/contracts/room-protocol";
import { bubbleNoteSize, StickyNote } from "@/features/notes";

export type BranchDraftNext = "child" | "sibling";

export type BranchDraftNoteProps = {
  color: NoteColor;
  shape: NoteStyle;
  /** 書いて確定した。next は続けて足す先（Tab は子、Enter は兄弟、外を押したときは null）。 */
  onConfirm: (content: string, next: BranchDraftNext | null) => void;
  /** Esc か、空のまま確定した。書きかけを捨てる。 */
  onCancel: () => void;
};

const LINE_HEIGHT = Math.ceil(NOTE_DEFAULT_FONT_SIZE * 1.5);

/**
 * 枝の先に足す、まだ板に出していない付箋。出たときから付箋の中で書け、Enter で確定して兄弟へ、
 * Tab で確定して子へ進む。Esc と空の確定は捨てる（板には何も残さない）。
 */
export function BranchDraftNote({
  color,
  shape,
  onConfirm,
  onCancel,
}: BranchDraftNoteProps) {
  const t = useTranslations("app.freeBoard.branch");
  const [content, setContent] = useState("");
  // Enter・Tab・Esc で終えた後の blur で、もう一度送らない。
  const settledRef = useRef(false);
  const settle = (next: BranchDraftNext | null) => {
    if (settledRef.current) return;
    settledRef.current = true;
    const trimmed = content.trim();
    if (trimmed === "") onCancel();
    else onConfirm(trimmed, next);
  };
  const bubble =
    shape === "bubble"
      ? bubbleNoteSize(content, NOTE_DEFAULT_FONT_SIZE, { bottomSpace: 8 })
      : null;
  return (
    <StickyNote
      noteId="branch-draft"
      isSelected
      color={color}
      shape={shape}
      width={bubble?.width}
      height={bubble?.height}
      testId="branch-draft-note"
      data-editing
    >
      <textarea
        // 出たときから書けるようにする（キーボードだけで枝を足し続けるため）。
        // biome-ignore lint/a11y/noAutofocus: 枝を足す操作で出した欄なので、そのまま書き始める。
        autoFocus
        value={content}
        maxLength={NOTE_CONTENT_MAX_LENGTH}
        aria-label={t("growLabel")}
        onChange={(event) => setContent(event.target.value)}
        onBlur={() => settle(null)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          // 盤面のショートカット（削除・道具の持ち替えなど）に渡さない。
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            settledRef.current = true;
            onCancel();
            return;
          }
          if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
            event.preventDefault();
            settle("sibling");
            return;
          }
          if (event.key === "Tab" && !event.shiftKey) {
            event.preventDefault();
            settle("child");
          }
        }}
        className={`min-h-0 flex-1 resize-none bg-transparent pt-2 text-foreground outline-none ${
          bubble ? "px-3 pb-2 font-bold [word-break:break-all]" : "px-2 pb-12"
        }`}
        style={{
          fontSize: `${NOTE_DEFAULT_FONT_SIZE}px`,
          lineHeight: `${LINE_HEIGHT}px`,
        }}
      />
    </StickyNote>
  );
}
