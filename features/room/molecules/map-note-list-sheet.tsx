"use client";

import { List } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { BoardSheet } from "./board-sheet";

type ListedNote = { id: string; color: NoteColor; content: string };

export type MapNoteListSheetProps = {
  notes: readonly ListedNote[];
  onSelect: (noteId: string) => void;
  onClose: () => void;
};

export type MapNoteListButtonProps = {
  notes: readonly ListedNote[];
  disabled?: boolean;
  onSelect: (noteId: string) => void;
};

// 一覧を開くボタン。進行バー（「個人に戻って書き足す」の枠）に並べる。
export function MapNoteListButton({
  notes,
  disabled = false,
  onSelect,
}: MapNoteListButtonProps) {
  const t = useTranslations("app.boardSheet");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="h-11 px-3 text-sm"
        disabled={disabled || notes.length === 0}
        onClick={() => setOpen(true)}
      >
        <List aria-hidden="true" />
        {t("noteListOpen")}
      </Button>
      {open ? (
        <MapNoteListSheet
          notes={notes}
          onSelect={(noteId) => {
            setOpen(false);
            onSelect(noteId);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

// スマホ縦の 2 軸マップ（3-3）で、マップの小さな付箋を指で狙わずに選ぶ一覧（E1 の「下の一覧で選ぶ」）。
// 選ぶと一覧を閉じ、今までの「置き先を選ぶ」シートへ進む。付箋は作者色の紙と本文で示し、名前は出さない。
export function MapNoteListSheet({
  notes,
  onSelect,
  onClose,
}: MapNoteListSheetProps) {
  const t = useTranslations("app.boardSheet");
  const canvas = useTranslations("app.boardCanvas");
  const hintId = useId();
  return (
    <BoardSheet
      label={t("noteListLabel")}
      testId="map-note-list-sheet"
      onClose={onClose}
    >
      <p id={hintId} className="text-sm text-muted-foreground">
        {t("noteListHint")}
      </p>
      <ul aria-describedby={hintId} className="mt-2 flex flex-col gap-2 pb-1">
        {notes.map((note) => {
          const style = NOTE_COLOR_STYLES[note.color];
          return (
            <li key={note.id}>
              <button
                type="button"
                className="line-clamp-2 min-h-11 w-full rounded-note px-3 py-2 text-left text-base break-words outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                style={{
                  backgroundColor: style.backgroundColor,
                  color: style.foregroundColor,
                }}
                onClick={() => onSelect(note.id)}
              >
                {note.content || canvas("noContent")}
              </button>
            </li>
          );
        })}
      </ul>
    </BoardSheet>
  );
}
