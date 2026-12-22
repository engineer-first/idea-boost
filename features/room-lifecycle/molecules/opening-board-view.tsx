"use client";

import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef } from "react";
import { StatusNotes } from "@/components/ui/status-notes";

// 成果を開く → 入室の確認 → 盤面の用意、と置き場所が替わっても 1 つの待ちに見せるための、
// 待ちの始まりと、最後に画面から外れた時刻（document.timeline の ms）。
let waitStartedAt = 0;
let lastHiddenAt = Number.NEGATIVE_INFINITY;
// これより短い途切れなら、続きの待ちとして扱う。
const SAME_WAIT_MS = 1_000;

/**
 * 成果から盤面へ入るまでの間。文は出さず、形だけで待っていることを示す。
 * 短い待ちでちらつかないよう、絵は 0.3 秒たってから出す（地は最初から出す）。
 * 移る前（ルームの盤面）と移る先（成果の盤面）のあいだに別の形の画面を挟まないよう、
 * 上の帯ごと画面いっぱいを盤面の地の色で覆う。
 */
export function OpeningBoardView() {
  const t = useTranslations("app.canvasContinuation");
  const rootRef = useRef<HTMLDivElement>(null);
  // 絵の出始めと濃さの順番を、待ちの始まりから数える。替わるたびに絵が消えて出直さない。
  useLayoutEffect(() => {
    const now = Number(document.timeline?.currentTime ?? performance.now());
    if (now - lastHiddenAt > SAME_WAIT_MS) waitStartedAt = now;
    for (const animation of rootRef.current?.getAnimations?.({
      subtree: true,
    }) ?? [])
      animation.startTime = waitStartedAt;
    return () => {
      lastHiddenAt = Number(
        document.timeline?.currentTime ?? performance.now(),
      );
    };
  }, []);
  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-board-ground"
    >
      <p
        role="status"
        className="animate-in fade-in fill-mode-both delay-300 duration-200"
      >
        <StatusNotes kind="waiting" wordless />
        <span className="sr-only">{t("entryPending")}</span>
      </p>
    </div>
  );
}
