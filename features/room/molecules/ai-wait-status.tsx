"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

// 次の文へ切り替えるまでの時間。1 つ目の文は 4 秒、2 つ目は 8 秒…と、後ろほど長く出す。
const STAGE_STEP_MS = 4000;

/**
 * AI の返事を待つ間、何をしているかの短い文を順に切り替える。最後の文で止まる。
 * 読み上げの枠（role="status"）は置く側が持つ（中身付きで差し込まれた枠は読まれないことがあるため）。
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
    <p className="flex items-center gap-2">
      <LoaderCircle
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground motion-safe:animate-spin"
      />
      {stages[Math.min(index, stages.length - 1)]}
    </p>
  );
}
