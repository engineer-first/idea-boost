"use client";

import { useEffect, useState } from "react";

/** 「一区切り！」が出るのを待って集めておく上限。読み込みが遅いときに、課題と問いを隠したままにしない。 */
export const TRAIL_GATHER_LIMIT_MS = 4000;

type Stage =
  // まだ出るか分からない。広げておく。
  | "unknown"
  // これから出る。集めて待つ。
  | "waiting"
  // 出ている。集めておく。
  | "shown"
  // 広げた。もう集めない。
  | "spread";

function nextStage(stage: Stage, expected: boolean, open: boolean): Stage {
  if (stage === "spread") return "spread";
  if (open) return "shown";
  if (stage === "shown") return "spread";
  if (expected) return "waiting";
  return stage === "waiting" ? "spread" : "unknown";
}

/**
 * 続きの盤面の課題と問いの札を、アイデアの後ろに集めておくか。
 * 「一区切り！」の 1 枚が出る人だけ着いた時から集め、閉じたら 1 回だけ広げる。
 */
export function useTrailGather({
  expected,
  open,
}: {
  /** これから「一区切り！」が出ると分かっている。 */
  expected: boolean;
  /** 「一区切り！」が見えている。 */
  open: boolean;
}): boolean {
  const [stage, setStage] = useState<Stage>("unknown");
  const next = nextStage(stage, expected, open);
  if (next !== stage) setStage(next);
  const waiting = next === "waiting";
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setStage("spread"), TRAIL_GATHER_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return next === "waiting" || next === "shown";
}
