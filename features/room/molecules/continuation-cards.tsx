"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { getNoteHeight, NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import type { NoteStyle } from "@/contracts/note-style";
import { StickyNote } from "@/features/notes";
import { decisionPickKey } from "../logic/board-ask";
import { CONTINUATION_BACK_LINK_OFFSET } from "../logic/continuation-fit-areas";

export type ContinuationCardsProps = {
  continuation: RoomContinuation;
  noteStyle: NoteStyle;
  /** 選んでいる札のフェーズ（続きのキャンバスで、ほかの物と一緒に選んで AI に頼む）。 */
  selected?: ReadonlySet<number>;
  /** 渡すと札を押して選べる。add は Shift・⌘ で足すか、keyboard はキーボードで押したか。 */
  onSelect?: (phase: 1 | 2 | 3, add: boolean, keyboard: boolean) => void;
};

const NOTHING_SELECTED: ReadonlySet<number> = new Set();

/**
 * 成果から続けたルームの板に、元の成果で決めた課題・問い・アイデアを決定の札として出す（ADR 0044）。
 * 札は直せず消せない（今の決定の付箋と同じ）。名前は入れない。列の上から元の成果の画面へ戻れる。
 */
export function ContinuationCards({
  continuation,
  noteStyle,
  selected = NOTHING_SELECTED,
  onSelect,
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
      {continuation.cards.map((card) => {
        const body = (
          <>
            <span className="text-xs font-semibold text-muted-foreground">
              {t(`phase${card.phase}`)}
            </span>
            <p className="text-base leading-snug break-words whitespace-pre-wrap">
              {card.content}
            </p>
          </>
        );
        return (
          <StickyNote
            key={card.phase}
            noteId={`continuation-${card.phase}`}
            isDecided
            isSelected={selected.has(card.phase)}
            decisionPresentation="reference"
            color={null}
            shape={noteStyle}
            height={getNoteHeight(card.content, NOTE_DEFAULT_FONT_SIZE)}
            className="absolute"
            style={{ left: card.x, top: card.y }}
          >
            {onSelect ? (
              // 札は直せず消せない。押すと選ぶだけ（ほかの物と一緒に AI に頼む）。
              <button
                type="button"
                data-board-pick={decisionPickKey(card.phase)}
                // 札の上でも、ピンチ・Ctrl+ホイールは盤面を拡大する（use-canvas-camera）。
                data-board-zoom-through=""
                aria-pressed={selected.has(card.phase)}
                className="flex min-h-0 flex-1 flex-col gap-1 rounded-[inherit] p-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
                // 板のパン・範囲選択へ押下が渡らないようにする。
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) =>
                  onSelect(
                    card.phase,
                    event.metaKey || event.ctrlKey || event.shiftKey,
                    // キーボード（Enter・Space）で押すと detail が 0 になる。
                    event.detail === 0,
                  )
                }
              >
                {body}
              </button>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-1 p-3">
                {body}
              </div>
            )}
          </StickyNote>
        );
      })}
    </div>
  );
}
