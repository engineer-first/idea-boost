"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import type { NoteStyle } from "@/contracts/note-style";
import { StickyNote } from "@/features/notes";
import { cn } from "@/lib/utils";
import { decisionPickKey } from "../logic/board-ask";
import { continuationStack } from "../logic/continuation-stack";
import { outcomeNoteColor } from "../logic/outcome-note-colors";
import styles from "./continuation-cards.module.css";

export type ContinuationCardsProps = {
  continuation: RoomContinuation;
  noteStyle: NoteStyle;
  /** 選んでいる札のフェーズ（続きのキャンバスで、ほかの物と一緒に選んで AI に頼む）。 */
  selected?: ReadonlySet<number>;
  /** 渡すと札を押して選べる。add は Shift・⌘ で足すか、keyboard はキーボードで押したか。 */
  onSelect?: (phase: 1 | 2 | 3, add: boolean, keyboard: boolean) => void;
};

const NOTHING_SELECTED: ReadonlySet<number> = new Set();

// 余白と文字の大きさは、札の並べ方（logic/continuation-stack.ts）の見込みと対で決める。変えるときは両方を直す。
// 主役（採用したアイデア）は見出しの大きさと太字、軌跡（課題・問い）は台紙を開いた倍率で読める本文の大きさ。
// 色つきの地では muted の文字が 4.5:1 に届かないので、見出しも本文と同じ色にし、大きさで控えめにする。
const BODY_CLASS = {
  // 下の余白は決定のはんこの置き場。本文が見込みより多く折り返しても、はんこが本文に掛からない。
  idea: "gap-2 p-6 pb-[100px]",
  trail: "gap-1 p-4",
} as const;
const LABEL_CLASS = {
  idea: "text-sm font-semibold",
  trail: "text-sm leading-5 font-semibold",
} as const;
const TEXT_CLASS = {
  // 語の途中で折り返さず、最後の行を 1 文字だけにしない（auto-phrase 非対応の環境は pretty だけ効く）。
  idea: "text-3xl leading-[1.4] font-bold text-pretty [word-break:auto-phrase]",
  trail: "text-[20px] leading-7",
} as const;

/**
 * 成果から続けたルームの板に、元の成果で決めた課題・問い・アイデアを重ねた札として出す（ADR 0044）。
 * 成果の主役は採用したアイデアなので、いちばん手前に大きく、決定のはんこ付きで置く。
 * 課題と問いはそこへ至る軌跡として後ろに重ね、本文は隠さない。色は項目ごとに分ける。
 * 札は直せず消せない（今の決定の付箋と同じ）。名前は入れない。
 */
export function ContinuationCards({
  continuation,
  noteStyle,
  selected = NOTHING_SELECTED,
  onSelect,
}: ContinuationCardsProps) {
  const t = useTranslations("app.canvasContinuation");
  const stack = continuationStack(continuation);
  const hero = stack.at(-1);
  return (
    // biome-ignore lint/a11y/useSemanticElements: 板の上の札のまとまり。fieldset は入力欄のまとまりなので使わない。
    <div role="group" aria-label={t("cards")} data-testid="continuation-cards">
      {/* 後ろから順に描く（後に描いた札が手前）。 */}
      {stack.map((card, index) => {
        const body = (
          <>
            <span className={LABEL_CLASS[card.role]}>
              {t(`phase${card.phase}`)}
            </span>
            <p
              className={cn(
                "break-words whitespace-pre-wrap",
                TEXT_CLASS[card.role],
              )}
            >
              {card.content}
            </p>
          </>
        );
        const idea = card.role === "idea";
        return (
          <StickyNote
            key={card.phase}
            noteId={`continuation-${card.phase}`}
            isDecided={idea}
            isSelected={selected.has(card.phase)}
            decisionPresentation="reference"
            stampSize={idea ? "large" : undefined}
            color={outcomeNoteColor(card.phase)}
            shape={noteStyle}
            width={card.width}
            // 軌跡の札は成果の台紙より手前、主役（決定の付箋は z-index 20）より後ろに置く。
            className={cn("absolute", !idea && ["z-10", styles.trail])}
            style={
              {
                left: card.x,
                top: card.y,
                // 本文が見込みより長く折り返したら、主役の札は下へ伸ばす。
                height: idea ? "auto" : card.height,
                minHeight: idea ? card.height : undefined,
                rotate: card.tilt ? `${card.tilt}deg` : undefined,
                // 集めておく所は、主役の札の真ん中。手前の札（問い）から先に広げる。
                ...(hero && !idea
                  ? {
                      "--gather-x": `${hero.x + (hero.width - card.width) / 2 - card.x}px`,
                      "--gather-y": `${hero.y + (hero.height - card.height) / 2 - card.y}px`,
                      "--spread-order": stack.length - 2 - index,
                    }
                  : {}),
              } as CSSProperties
            }
          >
            {onSelect ? (
              // 札は直せず消せない。押すと選ぶだけ（ほかの物と一緒に AI に頼む）。
              <button
                type="button"
                data-board-pick={decisionPickKey(card.phase)}
                // 札の上でも、ピンチ・Ctrl+ホイールは盤面を拡大する（use-canvas-camera）。
                data-board-zoom-through=""
                aria-pressed={selected.has(card.phase)}
                className={cn(
                  "flex min-h-0 flex-1 flex-col rounded-[inherit] text-left focus-visible:outline-2 focus-visible:outline-ring",
                  BODY_CLASS[card.role],
                )}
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
              <div
                className={cn(
                  "flex min-h-0 flex-1 flex-col",
                  BODY_CLASS[card.role],
                )}
              >
                {body}
              </div>
            )}
          </StickyNote>
        );
      })}
    </div>
  );
}
