"use client";

import { AlignHorizontalSpaceAround, Maximize2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";

export type BoardImageActionsProps = {
  /** 選んでいる画面の数。1 枚なら「大きく見る」を出す。 */
  count: number;
  canArrange: boolean;
  disabled?: boolean;
  onArrange: () => void;
  onOpen: () => void;
  /** 選んでいる画面を消す。 */
  onDelete: () => void;
};

/**
 * 選んだ画面の操作の列（横に並べる・大きく見る・消す）。
 * 盤面が画面の座標に置き、拡大しても大きさを変えない（付箋の操作の列と同じ）。
 */
export function BoardImageActions({
  count,
  canArrange,
  disabled = false,
  onArrange,
  onOpen,
  onDelete,
}: BoardImageActionsProps) {
  const t = useTranslations("app.boardImages");

  // 消した画面にあったフォーカスを板へ戻し、続けて Ctrl/⌘+Z で戻せるようにする。
  function deleteAndKeepFocus(from: HTMLElement) {
    const board = from.parentElement?.closest<HTMLElement>("[tabindex]");
    onDelete();
    board?.focus({ preventScroll: true });
  }

  return (
    <div
      data-board-image-actions=""
      className="pointer-events-auto flex items-center gap-1 rounded-xl border border-border bg-background p-1 shadow-tool"
      onPointerDown={(event) => event.stopPropagation()}
    >
      {canArrange ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={onArrange}
        >
          <AlignHorizontalSpaceAround aria-hidden="true" />
          {t("arrange")}
        </Button>
      ) : null}
      {count === 1 ? (
        <Hint label={t("open")}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("open")}
            onClick={onOpen}
          >
            <Maximize2 aria-hidden="true" />
          </Button>
        </Hint>
      ) : null}
      <Hint label={t("delete")}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("delete")}
          disabled={disabled}
          onClick={(event) => deleteAndKeepFocus(event.currentTarget)}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </Hint>
    </div>
  );
}
