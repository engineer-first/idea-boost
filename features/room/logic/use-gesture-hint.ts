import { useCallback, useEffect, useState } from "react";

// スマホ縦の指の動き（カードを動かして置く・スワイプで投票・引き上げで次へ）の短い案内。
// 初めての 1 回だけ出し、閉じるか一度その動きをしたら、同じ端末では出さない。
// 記録は本人の端末だけの便利さなので localStorage に置き、使えないときは毎回出す側に倒さず出さない。
export type GestureHintKind = "map-card" | "vote-swipe" | "pull-advance";

export function gestureHintStorageKey(kind: GestureHintKind): string {
  return `gesture-hint-seen:${kind}`;
}

function readSeen(kind: GestureHintKind): boolean | null {
  try {
    return window.localStorage.getItem(gestureHintStorageKey(kind)) === "1";
  } catch {
    return null;
  }
}

export function useGestureHint(
  kind: GestureHintKind,
  enabled = true,
): { visible: boolean; dismiss: () => void } {
  // サーバー描画と最初の描画では出さず、端末の記録を読んでから出す。
  const [state, setState] = useState<"unknown" | "show" | "seen">("unknown");
  useEffect(() => {
    if (!enabled || state !== "unknown") return;
    const seen = readSeen(kind);
    setState(seen === false ? "show" : "seen");
  }, [enabled, kind, state]);
  const dismiss = useCallback(() => {
    setState("seen");
    try {
      window.localStorage.setItem(gestureHintStorageKey(kind), "1");
    } catch {
      // 記録できなくても、この画面の間は閉じたままにする。
    }
  }, [kind]);
  return { visible: enabled && state === "show", dismiss };
}
