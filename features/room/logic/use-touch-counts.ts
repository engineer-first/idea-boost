"use client";

import { useCallback, useEffect, useRef } from "react";
import type { GraphCard } from "@/contracts/outcome-graph";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { isIdeaAsk } from "./board-ask";

/** 答えの後に画面案の知らせが届くまで待つ長さ。 */
const SETTLE_MS = 3_000;

export type TouchUse = "play" | "text" | "part" | "ask";

/**
 * 触れる画面案が返った・触られた・直されたことを数える。値は種類だけで、頼みの文や画面の中の文は渡さない。
 * 返った数は頼んだ人の画面でだけ、触った・直した数は画面を開いている間にカードと種類ごとに 1 度だけ数える。
 */
export function useTouchCounts(
  cards: readonly GraphCard[],
  touchIds: ReadonlySet<string> | undefined,
): (cardId: string, what: TouchUse) => void {
  // 読み直しが前後して答えが一度消えて見えても、2 度数えない。
  const waiting = useRef(new Set<string>());
  const counted = useRef(new Set<string>());
  const used = useRef(new Set<string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const latest = useRef(touchIds);
  latest.current = touchIds;
  useEffect(() => {
    for (const card of cards) {
      if (!card.mine || !isIdeaAsk(card) || counted.current.has(card.id))
        continue;
      if (card.answer === null) waiting.current.add(card.id);
      else if (waiting.current.delete(card.id)) {
        counted.current.add(card.id);
        const timer = setTimeout(() => {
          timers.current.delete(timer);
          void captureAnalyticsEvent("touch_screen_answered", {
            shape: latest.current?.has(card.id) ? "screen" : "text",
          });
        }, SETTLE_MS);
        timers.current.add(timer);
      }
    }
  }, [cards]);
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearTimeout);
  }, []);
  return useCallback((cardId, what) => {
    const key = `${cardId}:${what}`;
    if (used.current.has(key)) return;
    used.current.add(key);
    void (what === "play"
      ? captureAnalyticsEvent("touch_screen_used", {})
      : captureAnalyticsEvent("touch_screen_edited", {
          what: what === "ask" ? "ask-ai" : what,
        }));
  }, []);
}
