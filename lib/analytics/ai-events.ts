import { captureAnalyticsEvent } from "./capture-event";

// AI のボタンを押した回数と、結果の成功・失敗を同じ形で数える。
// 送るのは機能の種類と結果、失敗の理由の種類（決まった英字の値）だけで、AI に渡した文や返った文は送らない。

export type AiFeature =
  | "grouping-preview"
  | "grouping-apply"
  | "recipe-consult"
  | "outcome-research"
  | "outcome-artifact";

// extra は AI でグループ分けの盤面（free）と分け方（既定でないとき）だけ。
export function captureAiRequested(
  feature: AiFeature,
  extra: { board?: "free"; style?: "similar" | "broad" | "fine" } = {},
): void {
  void captureAnalyticsEvent("ai_requested", { feature, ...extra });
}

export function captureAiFinished(
  feature: AiFeature,
  result: "success" | "failed",
  reason?: string,
): void {
  void captureAnalyticsEvent(
    "ai_finished",
    reason === undefined ? { feature, result } : { feature, result, reason },
  );
}
