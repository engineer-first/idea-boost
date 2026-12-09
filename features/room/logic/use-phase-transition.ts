"use client";

import { useEffect, useRef, useState } from "react";
import type { RoomPhase } from "@/contracts/phase";
import type { PhaseNumber } from "@/contracts/room-flow";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";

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

const ANALYTICS_PHASE: Record<PhaseNumber, string> = {
  1: "issue",
  2: "hmw",
  3: "idea",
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
export function usePhaseTransition(
  phase: RoomPhase,
  live: boolean,
): ActivePhaseTransition | null {
  const previousRef = useRef<RoomPhase | null>(null);
  const keyRef = useRef(0);
  const [active, setActive] = useState<ActivePhaseTransition | null>(null);
  const phaseKey =
    phase.kind === "step" ? `${phase.phase}-${phase.step}` : phase.kind;

  // biome-ignore lint/correctness/useExhaustiveDependencies: 工程とつながりが変わったときだけ見る。
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = live ? phase : null;
    if (!live) {
      setActive(null);
      return;
    }
    const transition = getPhaseTransition(previous, phase);
    if (!transition) return;
    const hidden = document.visibilityState === "hidden";
    const reduced = prefersReducedMotion();
    void captureAnalyticsEvent("room_phase_entered", {
      phase: ANALYTICS_PHASE[transition.to],
      motion: hidden ? "skipped" : reduced ? "reduced" : "full",
    });
    if (hidden) {
      setActive(null);
      return;
    }
    keyRef.current += 1;
    setActive({ ...transition, key: keyRef.current, reduced });
  }, [phaseKey, live]);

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
