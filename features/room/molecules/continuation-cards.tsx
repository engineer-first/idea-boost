"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { getNoteHeight, NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import type { NoteStyle } from "@/contracts/note-style";
import { StickyNote } from "@/features/notes";
import { CONTINUATION_BACK_LINK_OFFSET } from "../logic/continuation-fit-areas";

export type ContinuationCardsProps = {
  continuation: RoomContinuation;
  noteStyle: NoteStyle;
};

/**
 * 成果から続けたルームの板に、元の成果で決めた課題・問い・アイデアを決定の札として出す（ADR 0044）。
 * 札は直せず消せない（今の決定の付箋と同じ）。名前は入れない。列の上から元の成果の画面へ戻れる。
 */
export function ContinuationCards({
  continuation,
  noteStyle,
}: ContinuationCardsProps) {
  const t = useTranslations("app.canvasContinuation");
  const first = continuation.cards[0];
  return (
    // biome-ignore lint/a11y/useSemanticElements: 板の上の札のまとまり。fieldset は入力欄のまとまりなので使わない。
    <div role="group" aria-label={t("cards")} data-testid="continuation-cards">
      {first ? (
        <a
          // 成果は開くと盤面に入るので、今までのページの形（?view=page）へ戻る。
          href={`/completed-rooms/${encodeURIComponent(continuation.originRoomId)}?view=page`}
          className="absolute inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          style={{
            left: first.x,
            top: first.y - CONTINUATION_BACK_LINK_OFFSET,
          }}
          // 板のパン・範囲選択へ押下が渡らないようにする。
          onPointerDown={(event) => event.stopPropagation()}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {t("backToOutcome")}
        </a>
      ) : null}
      {continuation.cards.map((card) => (
        <StickyNote
          key={card.phase}
          noteId={`continuation-${card.phase}`}
          isDecided
          decisionPresentation="reference"
          color={null}
          shape={noteStyle}
          height={getNoteHeight(card.content, NOTE_DEFAULT_FONT_SIZE)}
          className="absolute"
          style={{ left: card.x, top: card.y }}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-1 p-3">
            <span className="text-xs font-semibold text-muted-foreground">
              {t(`phase${card.phase}`)}
            </span>
            <p className="text-base leading-snug break-words whitespace-pre-wrap">
              {card.content}
            </p>
          </div>
        </StickyNote>
      ))}
    </div>
  );
}
