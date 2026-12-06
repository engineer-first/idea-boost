"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { NoteColor } from "@/contracts/room-protocol";
import { BoardSheet, BoardSheetNote } from "./board-sheet";

export type SelectedNoteSheetProps = {
  note: { color: NoteColor; content: string };
  /** 直せるときだけ渡す。押すとキーボードの上の大きなカードで直す。 */
  onEdit?: () => void;
  /** 2 軸マップで、マップのタップで置き先を選べる間 true（E1）。 */
  placingOnMap?: boolean;
  onClose: () => void;
};

// スマホ縦で、盤面の付箋をタップで選んだときに下へ出す操作のシート（C1）。
// どの付箋かは作者色の紙と全文で示し、名前は出さない。
// 操作はステップごとにここへ足す（グループへ移動など）。
export function SelectedNoteSheet({
  note,
  onEdit,
  placingOnMap = false,
  onClose,
}: SelectedNoteSheetProps) {
  const t = useTranslations("app.boardSheet");
  const canvas = useTranslations("app.boardCanvas");
  return (
    <BoardSheet
      label={placingOnMap && !onEdit ? t("placeOnMapLabel") : t("selectedNote")}
      testId="selected-note-sheet"
      onClose={onClose}
    >
      <BoardSheetNote
        color={note.color}
        content={note.content}
        placeholder={canvas("noContent")}
      />
      {placingOnMap ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {t("placeOnMapHint")}
        </p>
      ) : null}
      {onEdit ? (
        <Button
          type="button"
          // アイコンはシートの閉じると同じ 20px にそろえる。
          className="mt-3 h-12 w-full text-base [&_svg:not([class*='size-'])]:size-5"
          onClick={onEdit}
        >
          <Pencil aria-hidden="true" />
          {t("edit")}
        </Button>
      ) : null}
    </BoardSheet>
  );
}
