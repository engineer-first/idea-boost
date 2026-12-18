"use client";

import { useTranslations } from "next-intl";
import type { NoteColor } from "@/contracts/room-protocol";
import { BoardSheet, BoardSheetNote } from "./board-sheet";
import {
  NoteCommentThread,
  type NoteCommentThreadProps,
} from "./note-comment-thread";

export type NoteCommentSheetProps = NoteCommentThreadProps & {
  note: { color: NoteColor; content: string };
  onClose: () => void;
};

// スマホ縦で、付箋のコメントを下のシートに出す。どの付箋かは紙の色と本文で示し、名前は出さない。
export function NoteCommentSheet({
  note,
  onClose,
  ...thread
}: NoteCommentSheetProps) {
  const t = useTranslations("app.boardCanvas");
  return (
    <BoardSheet
      label={t("commentPanel")}
      testId="note-comment-sheet"
      onClose={onClose}
    >
      <BoardSheetNote
        color={note.color}
        content={note.content}
        placeholder={t("noContent")}
      />
      <div className="mt-3 flex min-h-0 flex-col">
        <NoteCommentThread {...thread} />
      </div>
    </BoardSheet>
  );
}
