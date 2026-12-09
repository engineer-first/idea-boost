"use client";

import { useEffect, useState } from "react";
import type { RoomPhase } from "@/contracts/phase";
import type { PhaseNumber } from "@/contracts/room-flow";

// フェーズの変わり目（課題 → 問い、問い → アイデア）で、盤面を引いて隣の盤面へ移る動きの長さ。
// タイマーや進行の時間は食わない（サーバーの進行とは別に、手元で上に重ねて見せるだけ）。
export const PHASE_TRANSITION_MS = 2200;
// 「視差効果を減らす」設定では、フェーズ名を短く出して消すだけにする。
export const REDUCED_PHASE_TRANSITION_MS = 1000;

export type PhaseTransition = { from: PhaseNumber; to: PhaseNumber };

export type ActivePhaseTransition = PhaseTransition & {
  /** 動きごとに変わる鍵。続けて進んだときも動きを始めからやり直す。 */
  key: number;
  reduced: boolean;
};

// 前に見ていた工程から、次のフェーズへ進んだときだけ盤面を移る。
// 同じフェーズの中の切り替え・前のフェーズへ戻す操作・開いた直後（再読み込み・途中参加）は移らない。
export function getPhaseTransition(
  previous: RoomPhase | null,
  next: RoomPhase,
): PhaseTransition | null {
  if (previous?.kind !== "step" || next.kind !== "step") return null;
  if (next.phase <= previous.phase) return null;
  return { from: previous.phase, to: next.phase };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

// 全員に同時に届く工程の更新（phase:updated）を見て、手元で同じ動きを始める。
// つながっている間に見ていた工程から進んだときだけ動かし、切断の後に届いた工程（つなぎ直し）では動かさない。
// 裏にあるタブでは動かさず、動きの途中で裏に回ったら消して、戻ったときに途中で固まらないようにする。
// 動くかどうかは工程が変わった描画の中で決める。effect で決めると、新しい工程の最初の描画では
// まだ動いていない扱いになり、ステップガイドが先に開いて既読になってしまう。
export function usePhaseTransition(
  phase: RoomPhase,
  live: boolean,
): ActivePhaseTransition | null {
  const phaseKey =
    phase.kind === "step" ? `${phase.phase}-${phase.step}` : phase.kind;
  const [seen, setSeen] = useState<{
    phaseKey: string;
    live: boolean;
    // つながっている間に見ていた工程。切断中は null にして、つなぎ直しで動かさない。
    livePhase: RoomPhase | null;
  }>({ phaseKey, live, livePhase: live ? phase : null });
  const [active, setActive] = useState<ActivePhaseTransition | null>(null);

  if (seen.phaseKey !== phaseKey || seen.live !== live) {
    setSeen({ phaseKey, live, livePhase: live ? phase : null });
    const transition = live ? getPhaseTransition(seen.livePhase, phase) : null;
    // フェーズに入ったことは room_step_entered（use-room-state）で数えるので、ここでは送らない。
    if (!transition || document.visibilityState === "hidden") {
      if (active !== null && (!live || transition)) setActive(null);
    } else {
      setActive({
        ...transition,
        key: (active?.key ?? 0) + 1,
        reduced: prefersReducedMotion(),
      });
    }
  }

  useEffect(() => {
    if (!active) return;
    const timeoutId = window.setTimeout(
      () => setActive(null),
      active.reduced ? REDUCED_PHASE_TRANSITION_MS : PHASE_TRANSITION_MS,
    );
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") setActive(null);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [active]);

  return active;
}
