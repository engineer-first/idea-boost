"use client";

import { useEffect } from "react";
import { observeLandingSections } from "@/lib/analytics/landing-sections";

/**
 * LP のどの場面まで見られたかを数える（印 data-analytics-section の付いた節）。何も描かない。
 * 表示ごとに数えるので、ページを開き直したら数え直す。
 */
export function LandingSectionAnalytics() {
  useEffect(
    () => observeLandingSections(document, window.location.pathname),
    [],
  );
  return null;
}
