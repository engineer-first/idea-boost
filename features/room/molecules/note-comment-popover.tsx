"use client";

import { useTranslations } from "next-intl";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { NOTE_WIDTH } from "@/contracts/board";
import { boardEventBoundary } from "../logic/board-event-boundary";
import {
  NoteCommentThread,
  type NoteCommentThreadProps,
} from "./note-comment-thread";

export type NoteCommentPopoverProps = NoteCommentThreadProps & {
  /** 付箋の高さ（盤面の座標）。付箋の横に出す位置を決める。 */
  noteHeight: number;
  onClose: () => void;
};

// 付箋のコメントを、付箋の横に浮かせて出す（PC・タブレット。スマホ縦は下のシート）。
// 置き場（付箋の左上を原点にした層）の中に描き、付箋が動いても盤面を動かしても付いていく。
// 盤面の外（body）へ出すので、中の操作を盤面のパン・選び直し・キー操作に渡さない。
export function NoteCommentPopover({
  noteHeight,
  onClose,
  ...thread
}: NoteCommentPopoverProps) {
  const t = useTranslations("app.boardCanvas");
  return (
    <Popover
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <PopoverAnchor asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0"
          style={{ width: NOTE_WIDTH, height: noteHeight }}
        />
      </PopoverAnchor>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={12}
        collisionPadding={12}
        updatePositionStrategy="always"
        aria-label={t("commentPanel")}
        data-note-comments=""
        data-testid="note-comment-popover"
        className="flex max-h-[min(22rem,var(--radix-popover-content-available-height))] w-72 flex-col p-2"
        // 読むために開いたときは、フォーカスを奪わない（書くために開いたときは欄が自分で受ける）。
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        // 件数の印は自分で開け閉めする。印へ押す・フォーカスが移るのを外の操作として閉じると、
        // 続く click で開き直してしまう。
        onInteractOutside={(event) => {
          const target = event.target;
          if (
            target instanceof Element &&
            target.closest("[data-testid='note-comment-badge']")
          )
            event.preventDefault();
        }}
        onKeyDown={(event) => event.stopPropagation()}
        {...boardEventBoundary}
      >
        <NoteCommentThread {...thread} />
      </PopoverContent>
    </Popover>
  );
}
