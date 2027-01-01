import { useState } from "react";
import { defaultStepKeyOf } from "@/contracts/flow-steps";
import { isSharingStep, type RoomPhase } from "@/contracts/phase";
import type { SharingState, TimerState } from "@/contracts/room-protocol";
import { getStepGuideSlides } from "./step-guide-copy";
import { useOwnTurnAlert } from "./use-own-turn-alert";
import { useSharingGuideWait } from "./use-sharing-guide-wait";
import { type TimerAlertKind, useTimerAlert } from "./use-timer-alert";

type BoardAlertsInput = {
  phase: RoomPhase;
  timer: TimerState;
  timerServerOffsetMs: number;
  sharing: SharingState | null;
  currentUserId: string;
  isDisconnected: boolean;
  outcomePublished: boolean;
  /** 次のステップへの予告の帯を出しているか。 */
  advanceNoticeShown: boolean;
  onSharingGuide?: (revision: string, reading: boolean) => void;
};

/**
 * 盤面の中央に出す知らせ（残り 1 分・時間切れ・「あなたの番です！」）を 1 枚に決める。
 * 進め方の案内を読み終えたかもここで覚える。案内が知らせを覆うので、閉じるまで待たせるため。
 */
export function useBoardAlerts({
  phase,
  timer,
  timerServerOffsetMs,
  sharing,
  currentUserId,
  isDisconnected,
  outcomePublished,
  advanceNoticeShown,
  onSharingGuide,
}: BoardAlertsInput) {
  const timerAlert = useTimerAlert({
    timer,
    serverOffsetMs: timerServerOffsetMs,
    active:
      !isDisconnected &&
      (phase.kind === "step" || phase.kind === "free") &&
      !outcomePublished,
  });
  // ステップガイドは全面を覆うので、開いている間は「あなたの番です！」を待たせ、閉じてから出す。
  const [settledStepGuideKey, setSettledStepGuideKey] = useState<string | null>(
    null,
  );
  const stepGuideKey = phase.kind === "step" ? defaultStepKeyOf(phase) : null;
  const stepGuideSettled =
    stepGuideKey !== null &&
    (settledStepGuideKey === stepGuideKey ||
      getStepGuideSlides(stepGuideKey).length === 0);
  const sharingActive =
    !isDisconnected && isSharingStep(phase) && !outcomePublished;
  useSharingGuideWait({
    sharing,
    active: sharingActive,
    guideSettled: stepGuideSettled,
    onChange: onSharingGuide,
  });
  const ownTurnAlert = useOwnTurnAlert({
    sharing,
    currentUserId,
    active: sharingActive && stepGuideSettled,
  });
  // 1 度に出す知らせは 1 枚。重なったら、今から動く人への「あなたの番です！」を出す。
  // 時間切れの予告の帯は「時間になりました」も伝えるので、同じ知らせを中央に重ねて帯の文を隠さない。
  const kind: TimerAlertKind | "yourTurn" | null = ownTurnAlert
    ? "yourTurn"
    : timerAlert === "timeUp" && advanceNoticeShown
      ? null
      : timerAlert;
  return {
    kind,
    /** このステップの進め方の案内を閉じたか、案内が無いか。 */
    stepGuideSettled,
    onStepGuideSettled: setSettledStepGuideKey,
  };
}
