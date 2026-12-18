"use client";

import { MousePointer2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { cn } from "@/lib/utils";
import type { RemoteCursorPresence } from "../logic/cursor-presence";

export type RemoteCursorProps = {
  cursor: RemoteCursorPresence;
  // 動きが止まってしばらくたった。矢印を薄くし、名前の札を消す。
  isIdle: boolean;
  className?: string;
  style?: React.CSSProperties;
};

export function RemoteCursor({
  cursor,
  isIdle,
  className,
  style,
}: RemoteCursorProps) {
  const t = useTranslations("app.boardCanvas");
  const color = NOTE_COLOR_STYLES[cursor.color].backgroundColor;
  // 付箋を掴んでいる間は、止まっていても誰が持っているかを示し続ける。
  const isResting = isIdle && !cursor.draggingNoteId;
  return (
    <div
      aria-hidden="true"
      data-testid={`remote-cursor-${cursor.userId}`}
      data-dragging-note-id={cursor.draggingNoteId ?? undefined}
      data-idle={isIdle || undefined}
      className={cn(
        "pointer-events-none absolute z-50 size-0 transition-[transform,left,bottom,opacity] duration-100 ease-out motion-reduce:transition-none",
        className,
      )}
      style={{
        transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)`,
        ...style,
      }}
    >
      <MousePointer2
        className={cn(
          "absolute top-0 left-0 size-5 -translate-x-0.5 -translate-y-0.5 drop-shadow-sm text-foreground",
          isResting && "opacity-40",
        )}
        style={{ fill: color }}
      />
      {/* 札の左上を矢印の先から決まった位置に留める。名前の長さや人で距離を変えない。 */}
      <div
        className={cn(
          "absolute top-5 left-3 flex w-max max-w-44 items-center gap-1 rounded-lg border border-foreground/15 px-2 py-1 text-xs font-medium shadow-tool transition-opacity ease-out motion-reduce:transition-none",
          // 消すときはふっと、また動いたときはすぐ出す。
          isResting ? "duration-300" : "duration-75",
        )}
        style={{
          backgroundColor: color,
          color: NOTE_COLOR_STYLES[cursor.color].foregroundColor,
          opacity: isResting ? 0 : 1,
        }}
      >
        <span className="truncate">
          {cursor.name || t("unnamedParticipant")}
        </span>
      </div>
    </div>
  );
}
