"use client";

import { useEffect } from "react";
import type { DemoRoom } from "@/contracts/demo-room";
import { markDemoSession } from "@/lib/analytics/demo-session";

// 開いているルームがデモかを、計測の印に写す。状態が届く前は今の印のままにする。
export function useDemoAnalyticsMark(demo: DemoRoom | null | undefined): void {
  const isDemo = demo === undefined ? undefined : demo !== null;
  useEffect(() => {
    if (isDemo !== undefined) markDemoSession(isDemo);
  }, [isDemo]);
}
