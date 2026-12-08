"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

// 次の文へ切り替えるまでの時間。後ろの文ほど長く出す（待ちが長いほど切り替えを遅くする）。
const STAGE_STEP_MS = 4000;

/**
 * AI の返事を待つ間、何をしているかの短い文を順に切り替える。最後の文で止まる。
 * 読み上げは role="status" で、切り替わるたびに静かに伝える。
 */
export function AiWaitStatus({ stages }: { stages: readonly string[] }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (index >= stages.length - 1) return;
    const timer = setTimeout(
      () => setIndex((current) => current + 1),
      STAGE_STEP_MS * (index + 1),
    );
    return () => clearTimeout(timer);
  }, [index, stages.length]);
  return (
    <p role="status" className="flex items-center gap-2 text-base">
      <LoaderCircle
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground motion-safe:animate-spin"
      />
      {stages[Math.min(index, stages.length - 1)]}
    </p>
  );
}
