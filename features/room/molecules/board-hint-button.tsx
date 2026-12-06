"use client";

import { BookOpen } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { type Ref, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BoardSheet } from "./board-sheet";

export type BoardHintButtonProps = {
  /** 先生のヒント（広い画面で吹き出しに出す文）。無いときは null。 */
  message: string | null;
  /** 進め方の案内を開く。 */
  onOpenGuide: (from: HTMLElement | null) => void;
  /** このステップに開ける案内があるか。シートを開くときに確かめる。 */
  hasGuide: () => boolean;
  buttonRef?: Ref<HTMLButtonElement>;
};

// スマホ縦の上段で、先生と「進め方」を 1 つの小さなボタンにまとめる（A1）。
// 盤面の上に吹き出しの段を作らず、押すと下のシートでヒントと進め方の入口を出す。
// 新しいヒントが出て、まだ開いていないときは小さな点で知らせる。
export function BoardHintButton({
  message,
  onOpenGuide,
  hasGuide,
  buttonRef,
}: BoardHintButtonProps) {
  const t = useTranslations("app.boardHint");
  const [open, setOpen] = useState(false);
  const [guideAvailable, setGuideAvailable] = useState(false);
  const [seenMessage, setSeenMessage] = useState<string | null>(null);
  const ownRef = useRef<HTMLButtonElement | null>(null);
  const hasUnseen = message !== null && message !== seenMessage && !open;
  const setRefs = (element: HTMLButtonElement | null) => {
    ownRef.current = element;
    if (typeof buttonRef === "function") buttonRef(element);
    else if (buttonRef) buttonRef.current = element;
  };
  return (
    <>
      {/* 読み上げソフトは既存の枠の中身の変化を読むため、枠は常に置いておく。 */}
      <span role="status" className="sr-only">
        {message ?? ""}
      </span>
      <Button
        ref={setRefs}
        type="button"
        variant="ghost"
        aria-label={t("open")}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="board-hint-button"
        className="pointer-events-auto relative h-auto shrink-0 rounded-none rounded-r-xl border-0 border-l border-border px-2"
        onClick={() => {
          setGuideAvailable(hasGuide());
          setOpen(true);
          setSeenMessage(message);
        }}
      >
        <Image
          src="/room/teacher.webp"
          width={118}
          height={139}
          alt=""
          aria-hidden="true"
          className="h-8 w-auto"
          draggable={false}
        />
        {hasUnseen ? (
          <span
            aria-hidden="true"
            data-testid="board-hint-unseen"
            className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary"
          />
        ) : null}
      </Button>
      {open ? (
        <BoardSheet
          label={t("title")}
          testId="board-hint-sheet"
          onClose={() => {
            setOpen(false);
            ownRef.current?.focus();
          }}
        >
          <div className="flex items-start gap-3">
            <Image
              src="/room/teacher.webp"
              width={118}
              height={139}
              alt=""
              aria-hidden="true"
              className="h-auto w-12 shrink-0"
              draggable={false}
            />
            <p className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border bg-background px-3.5 py-2.5 text-base leading-snug">
              {message ?? t("empty")}
            </p>
          </div>
          {guideAvailable ? (
            <Button
              type="button"
              variant="secondary"
              // アイコンはシートの閉じると同じ 20px にそろえる。
              className="mt-3 h-12 w-full text-base [&_svg:not([class*='size-'])]:size-5"
              onClick={() => {
                setOpen(false);
                onOpenGuide(ownRef.current);
              }}
            >
              <BookOpen aria-hidden="true" />
              {t("guide")}
            </Button>
          ) : null}
        </BoardSheet>
      ) : null}
    </>
  );
}
