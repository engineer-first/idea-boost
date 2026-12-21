"use client";

import { Ban, FolderInput, MessageCircle, Pencil, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type MouseEvent, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { NoteColor } from "@/contracts/room-protocol";
import { BoardSheet, BoardSheetNote } from "./board-sheet";

export type SelectedNoteSheetProps = {
  note: { color: NoteColor; content: string };
  /** 直せるときだけ渡す。押すとキーボードの上の大きなカードで直す。 */
  onEdit?: () => void;
  /** 2 軸マップで、マップのタップで置き先を選べる間 true（E1）。 */
  placingOnMap?: boolean;
  /** 1-3 で動かせる行き先のグループ（D1）。押すとそのグループの隣へ動かす。 */
  groupTargets?: readonly { id: string; name: string; sample: string }[];
  onMoveToGroup?: (groupId: string) => void;
  /** グループへ移動した結果（動かした先、または置けなかったこと）。 */
  groupMoveResult?: { kind: "moved"; name: string } | { kind: "failed" };
  /** 付箋を長押ししたときに、コメントを開く（案 B）。 */
  onComment?: () => void;
  /** 付箋を長押ししたときに、除外する・除外を戻す（決定のステップ、案 B）。 */
  onToggleExclude?: () => void;
  excluded?: boolean;
  onClose: () => void;
  /** 開く前の場所が無いときに、閉じたらフォーカスを戻す先（選んだ付箋）。 */
  returnFocusTo?: () => HTMLElement | null;
};

// 名前の無いグループは、最初の付箋の本文の書き出しで示す。
const GROUP_SAMPLE_LENGTH = 16;

// スマホ縦で、盤面の付箋をタップで選んだときに下へ出す操作のシート（C1）。
// どの付箋かは作者色の紙と全文で示し、名前は出さない。
// 操作はステップごとにここへ足す（1-3 のグループへ移動、2 軸マップの置き先など）。
export function SelectedNoteSheet({
  note,
  onEdit,
  placingOnMap = false,
  groupTargets = [],
  onMoveToGroup,
  groupMoveResult,
  onComment,
  onToggleExclude,
  excluded = false,
  onClose,
  returnFocusTo,
}: SelectedNoteSheetProps) {
  const groupHintId = useId();
  // 下の方の付箋をタップすると、指を離した所にシートが開き、同じタップの click が
  // 開いたばかりのボタンに届く。シートの中で押し始めた操作（とキーボードの決定）だけを受け付ける。
  const pressedInside = useRef(false);
  const accepts = (event: MouseEvent) =>
    event.detail === 0 || pressedInside.current;
  const t = useTranslations("app.boardSheet");
  const canvas = useTranslations("app.boardCanvas");
  const sticky = useTranslations("app.boardStickyNote");
  return (
    <BoardSheet
      label={placingOnMap && !onEdit ? t("placeOnMapLabel") : t("selectedNote")}
      testId="selected-note-sheet"
      onClose={onClose}
      returnFocusTo={returnFocusTo}
    >
      <div
        className="contents"
        onPointerDownCapture={() => {
          pressedInside.current = true;
        }}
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
        {groupMoveResult ? (
          <p
            role="status"
            className={
              groupMoveResult.kind === "moved"
                ? "mt-3 text-sm font-semibold text-primary-strong"
                : "mt-3 text-sm font-semibold text-warning"
            }
          >
            {groupMoveResult.kind === "moved"
              ? t("movedToGroup", { name: groupMoveResult.name })
              : t("moveToGroupFailed")}
          </p>
        ) : null}
        {onMoveToGroup && groupTargets.length > 0 ? (
          <fieldset
            aria-describedby={groupHintId}
            className="mt-3 flex min-h-0 min-w-0 flex-col gap-2"
          >
            <legend className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <FolderInput aria-hidden="true" className="size-5" />
              {t("moveToGroup")}
            </legend>
            <ul className="flex max-h-[30dvh] flex-col gap-2 overflow-y-auto overscroll-contain">
              {groupTargets.map((group) => (
                <li key={group.id}>
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-12 w-full justify-start text-base"
                    onClick={(event) => {
                      if (accepts(event)) onMoveToGroup(group.id);
                    }}
                  >
                    <span className="min-w-0 truncate">
                      {group.name !== ""
                        ? group.name
                        : t("unnamedGroup", {
                            sample:
                              group.sample.length > GROUP_SAMPLE_LENGTH
                                ? `${group.sample.slice(0, GROUP_SAMPLE_LENGTH)}…`
                                : group.sample,
                          })}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
            <p id={groupHintId} className="text-sm text-muted-foreground">
              {t("moveToGroupHint")}
            </p>
          </fieldset>
        ) : null}
        {onComment ? (
          <Button
            type="button"
            variant="secondary"
            className="mt-3 h-12 w-full text-base [&_svg:not([class*='size-'])]:size-5"
            onClick={(event) => {
              if (accepts(event)) onComment();
            }}
          >
            <MessageCircle aria-hidden="true" />
            {canvas("commentTool")}
          </Button>
        ) : null}
        {onToggleExclude ? (
          <Button
            type="button"
            variant="secondary"
            className="mt-3 h-12 w-full text-base [&_svg:not([class*='size-'])]:size-5"
            onClick={(event) => {
              if (accepts(event)) onToggleExclude();
            }}
          >
            {excluded ? (
              <Undo2 aria-hidden="true" />
            ) : (
              <Ban aria-hidden="true" />
            )}
            {sticky(excluded ? "restoreAction" : "excludeAction")}
          </Button>
        ) : null}
        {onEdit ? (
          <Button
            type="button"
            // アイコンはシートの閉じると同じ 20px にそろえる。
            className="mt-3 h-12 w-full text-base [&_svg:not([class*='size-'])]:size-5"
            onClick={(event) => {
              if (accepts(event)) onEdit();
            }}
          >
            <Pencil aria-hidden="true" />
            {t("edit")}
          </Button>
        ) : null}
      </div>
    </BoardSheet>
  );
}
