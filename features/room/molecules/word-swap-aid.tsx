"use client";

import { RefreshCw, TextCursorInput, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { WordSwapPart } from "@/contracts/word-swaps";
import { cn } from "@/lib/utils";
import type { WordSwapsState } from "../logic/use-word-swaps";
import type { WritingAidDraft } from "../logic/use-writing-aid-draft";
import styles from "./word-swap-aid.module.css";
import { WritingAid } from "./writing-aid";
import { WritingAidNote } from "./writing-aid-note";

export type WordSwaps = {
  /** 決めた課題の文。 */
  problem: string;
  state?: WordSwapsState;
  /** 言葉を頼む。できている間・待っている間は何もしない。 */
  onOpen: () => void;
};

const SENTENCE =
  "text-lg leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] sm:text-[22px]";

/**
 * 「言葉をつまむ」。決めた課題の文の「いつ・だれ・何」を押すと別の言葉に入れ替わり、問いの角度が変わる。
 * 入れ替える言葉だけを AI が出し、問いは人が書く。言葉を待つ間・出せないときも、上の書く欄は使える。
 */
export function WordSwapAid({
  swaps,
  draft,
}: {
  swaps: WordSwaps;
  draft: WritingAidDraft;
}) {
  const t = useTranslations("app.wordSwap");
  const { problem, state, onOpen } = swaps;
  return (
    <WritingAid
      name={t("name")}
      icon={<TextCursorInput aria-hidden="true" />}
      onOpen={onOpen}
    >
      {state?.status === "ready" ? (
        <Swapper parts={state.parts} draft={draft} />
      ) : (
        <div className="flex flex-col gap-2.5">
          <p className={SENTENCE}>{problem}</p>
          {state?.status === "failed" ? (
            <div className="flex flex-wrap items-center gap-3">
              <p role="status" className="text-sm">
                {t("failed")}
              </p>
              {state.retryable ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-10 max-sm:h-11"
                  onClick={onOpen}
                >
                  <RefreshCw aria-hidden="true" />
                  {t("retry")}
                </Button>
              ) : null}
            </div>
          ) : (
            <span
              role="status"
              aria-label={t("loading")}
              className="inline-flex h-9 items-center gap-1"
            >
              {[0, 1, 2].map((dot) => (
                <span
                  key={dot}
                  className={cn(
                    styles.dot,
                    "size-1.5 rounded-full bg-muted-foreground",
                  )}
                  style={{ animationDelay: `${dot * 150}ms` }}
                />
              ))}
            </span>
          )}
        </div>
      )}
    </WritingAid>
  );
}

function Swapper({
  parts,
  draft,
}: {
  parts: readonly WordSwapPart[];
  draft: WritingAidDraft;
}) {
  const t = useTranslations("app.wordSwap");
  // 何番目の言葉に替えているか。0 は元の言葉。
  const [chosen, setChosen] = useState<Record<number, number>>({});
  const [last, setLast] = useState<"when" | "who" | "what" | null>(null);
  const changed = Object.values(chosen).some((index) => index > 0);
  return (
    <div className="flex flex-col gap-2.5">
      <p className={SENTENCE}>
        {parts.map((part, index) => {
          if ("text" in part)
            // biome-ignore lint/suspicious/noArrayIndexKey: 文の並びは変わらない。
            return <span key={index}>{part.text}</span>;
          const at = chosen[index] ?? 0;
          const word = part.words[at];
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: 文の並びは変わらない。
              key={index}
              type="button"
              aria-label={t("swap", { kind: t(`kinds.${part.kind}`), word })}
              onClick={() => {
                setChosen({
                  ...chosen,
                  [index]: (at + 1) % part.words.length,
                });
                setLast(part.kind);
              }}
              className={cn(
                "relative mx-1 my-1 inline-block min-w-12 rounded-lg bg-secondary px-3 pt-6 pb-1.5 text-left leading-snug font-bold whitespace-normal transition-[background-color,scale] outline-none hover:bg-primary-soft focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-90",
                at > 0 && "bg-primary-soft text-primary-strong",
              )}
            >
              <span className="absolute top-1.5 left-3 text-xs leading-4 font-normal whitespace-nowrap text-muted-foreground">
                {t(`kinds.${part.kind}`)}
              </span>
              <span key={at} className={cn(styles.flip, "inline-block")}>
                {word}
              </span>
            </button>
          );
        })}
      </p>
      {changed && last !== null ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <WritingAidNote
            ask={t(`asks.${last}`)}
            cue={t("cue")}
            placeholder={t("placeholder")}
            draft={draft}
          />
          <Button
            type="button"
            variant="ghost"
            className="h-10 max-sm:h-11"
            onClick={() => {
              setChosen({});
              setLast(null);
            }}
          >
            <Undo2 aria-hidden="true" />
            {t("reset")}
          </Button>
        </div>
      ) : (
        <h2 className="py-1 text-lg font-bold">{t("pick")}</h2>
      )}
    </div>
  );
}
