"use client";
import { useLayoutEffect, useRef } from "react";

const EASE = "cubic-bezier(0.4, 0, 0.2, 1)";

/**
 * 今のステップが替わったとき、並びのずれを前の位置から滑らせ、今を示す面（data-plate）を
 * 前のタイルから次のタイルへ渡す。途中で替わったら、そのとき見えている位置から向きを変える。
 * 並び（listKey）が後から届いたり変わったりしたときは、滑らせずに置き直す。
 */
export function useStepSlide(stepKey: string, listKey: string) {
  const listRef = useRef<HTMLOListElement>(null);
  const before = useRef<{
    key: string;
    lefts: Map<string, number>;
    plate: { left: number; width: number } | null;
  } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 並びが替わったら札を取り直す。
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const plate = list.querySelector<HTMLElement>("[data-plate]");
    const items = [...list.querySelectorAll<HTMLElement>("[data-step-key]")];
    const place = () => {
      const current = items.find((item) => item.dataset.state === "current");
      if (!plate || !current) return null;
      const next = { left: current.offsetLeft, width: current.offsetWidth };
      plate.style.left = `${next.left}px`;
      plate.style.width = `${next.width}px`;
      plate.style.setProperty(
        "--step-kind-color",
        getComputedStyle(current).getPropertyValue("--step-kind-color"),
      );
      return next;
    };
    const target = place();
    const last = before.current;
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const animations: Animation[] = [];
    if (
      last &&
      last.key !== stepKey &&
      !reduced &&
      typeof list.animate === "function"
    ) {
      for (const item of items) {
        const from = last.lefts.get(item.dataset.stepKey ?? "");
        if (from === undefined || Math.abs(from - item.offsetLeft) < 1)
          continue;
        // transform だと札ごとに重なりの層ができ、下を滑る面を隠すので left で動かす。
        animations.push(
          item.animate(
            [{ left: `${from - item.offsetLeft}px` }, { left: "0px" }],
            { duration: 280, easing: EASE },
          ),
        );
      }
      if (plate && last.plate && target)
        animations.push(
          plate.animate(
            [
              { left: `${last.plate.left}px`, width: `${last.plate.width}px` },
              { left: `${target.left}px`, width: `${target.width}px` },
            ],
            { duration: 280, easing: EASE },
          ),
        );
    }
    // 次に替わる直前の見えている位置を、消える前に覚える。
    const remember = () => {
      const origin = list.getBoundingClientRect().left;
      const box = plate?.getBoundingClientRect();
      before.current = {
        key: stepKey,
        lefts: new Map(
          items.map((item) => [
            item.dataset.stepKey ?? "",
            item.getBoundingClientRect().left - origin,
          ]),
        ),
        plate: box ? { left: box.left - origin, width: box.width } : null,
      };
    };
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    for (const item of items) observer?.observe(item);
    return () => {
      observer?.disconnect();
      remember();
      for (const animation of animations) animation.cancel();
    };
  }, [stepKey, listKey]);
  return listRef;
}
