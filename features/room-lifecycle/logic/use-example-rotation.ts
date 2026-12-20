"use client";

import { useEffect, useState } from "react";

const INTERVAL_MS = 4000;
// 薄れきってから字を差し替える。room-entry-section.module.css の transition と同じ長さ。
const FADE_MS = 200;

/** active の間だけ、約 4 秒ごとに次の例へ進める。タブが裏にある間は時計ごと止める。 */
export function useExampleRotation(active: boolean) {
  const [step, setStep] = useState(0);
  const [fading, setFading] = useState(false);
  useEffect(() => {
    if (!active) return;
    let interval: number | undefined;
    let swap: number | undefined;
    const stop = () => {
      window.clearInterval(interval);
      window.clearTimeout(swap);
      setFading(false);
    };
    const sync = () => {
      stop();
      if (document.visibilityState === "hidden") return;
      interval = window.setInterval(() => {
        setFading(true);
        swap = window.setTimeout(() => {
          setStep((current) => current + 1);
          setFading(false);
        }, FADE_MS);
      }, INTERVAL_MS);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      stop();
    };
  }, [active]);
  return { step, fading };
}
