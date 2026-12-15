"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Hint } from "@/components/ui/tooltip";

export type NoteCommentBadgeProps = {
  count: number;
  /** この付箋のコメントを開いているか。 */
  open: boolean;
  onOpen: () => void;
  /** 左上の角に決定のはんこがあるとき。左の辺の少し下へずらす。 */
  shifted?: boolean;
};

// 付箋に付くコメントの件数の印（ADR 0070）。付箋の左上の角に、枠をまたいで小さな白い札を置く
// （票の札は右下から、AI の印とはんこは右上なので、空いている角）。件数だけを常に出し、
// 中身は押して開いたときだけ見せる。誰が書いたかは印にも出さない。
export function NoteCommentBadge({
  count,
  open,
  onOpen,
  shifted = false,
}: NoteCommentBadgeProps) {
  const t = useTranslations("app.boardCanvas");
  const label = t("commentCount", { count });
  return (
    <Hint label={label} side="top">
      <button
        type="button"
        data-board-native-control=""
        data-testid="note-comment-badge"
        aria-label={label}
        aria-expanded={open}
        className={`pointer-events-auto absolute -left-2 ${
          shifted ? "top-6" : "-top-4"
        } inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-full border-[1.5px] border-line-strong bg-background px-2 text-xs leading-none font-bold text-foreground shadow-sm outline-none before:absolute before:-inset-2 before:content-[''] hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:border-foreground`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onOpen();
        }}
      >
        <MessageCircle
          aria-hidden="true"
          className="size-3.5 text-muted-foreground"
        />
        <span className="tabular-nums">{count}</span>
      </button>
    </Hint>
  );
}
