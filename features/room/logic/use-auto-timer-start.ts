import { useCallback, useEffect, useRef, useState } from "react";
import { isPhaseStep, isSharingStep, type RoomPhase } from "@/contracts/phase";
import type { SharingState } from "@/contracts/room-protocol";
import type { StartPhase } from "@/contracts/start-phase";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import type { PhaseProgressState } from "./room-reducer";
import { getStepTimerDurationMs } from "./step-minutes";

/**
 * ステップに入ったら、タイマー（共有は最初の発表者の番）を自動で始める。
 * 全員が送らないよう、つながっている人のうち 1 人の画面だけが、ステップごとに 1 回送る
 * （切れてつながり直したら、送り直せる）。
 * 最初のステップ（1-1、アイデアから始めた部屋は 3-1）は、案内を閉じてから始める。
 */
export function useAutoTimerStart({
  roomKey,
  phase,
  phaseRevision,
  guidePhaseKey,
  startPhase,
  members,
  connectedUserIds,
  currentUserId,
  isDisconnected,
  blocked,
  timerIdle,
  stepMinutes,
  sharing,
  onTimerStart,
  onSharingStart,
}: {
  /** ルームごとに違う値。別のルームへ移ったら、また始められるようにする。 */
  roomKey: string;
  phase: RoomPhase;
  phaseRevision: number;
  /** 今のステップの案内の鍵。 */
  guidePhaseKey: string;
  startPhase: StartPhase;
  members: readonly { userId: string }[];
  connectedUserIds: PhaseProgressState["connectedUserIds"];
  currentUserId: string;
  isDisconnected: boolean;
  /** 人を外している・進む途中・成果を公開した後で、始めないか。 */
  blocked: boolean;
  timerIdle: boolean;
  stepMinutes: StepMinutesMap;
  /** 共有のステップの、順番の状態。 */
  sharing: SharingState | null;
  onTimerStart: (durationMs: number) => void;
  onSharingStart?: (durationMs: number) => void;
}) {
  const starterId = connectedUserIds
    .filter((id) => members.some((member) => member.userId === id))
    .sort()[0];
  const isStarter = starterId === currentUserId;
  const [readyPhaseKey, setReadyPhaseKey] = useState<string | null>(null);
  const requestedStart = useRef<string | null>(null);
  useEffect(() => {
    if (isDisconnected) {
      requestedStart.current = null;
      return;
    }
    if (
      (isPhaseStep(phase, startPhase, 1) && readyPhaseKey !== guidePhaseKey) ||
      phase.kind !== "step" ||
      !isStarter ||
      blocked ||
      !timerIdle
    )
      return;
    const startKey = `${roomKey}:${currentUserId}:${phaseRevision}:${guidePhaseKey}:${sharing?.revision ?? ""}`;
    if (requestedStart.current === startKey) return;
    if (isSharingStep(phase)) {
      if (
        sharing?.status === "ready" &&
        sharing.startsAt == null &&
        onSharingStart
      ) {
        requestedStart.current = startKey;
        onSharingStart(sharing.durationMs);
      }
      return;
    }
    requestedStart.current = startKey;
    onTimerStart(getStepTimerDurationMs(phase, stepMinutes));
  }, [
    roomKey,
    phase,
    phaseRevision,
    guidePhaseKey,
    startPhase,
    readyPhaseKey,
    isStarter,
    currentUserId,
    isDisconnected,
    blocked,
    timerIdle,
    stepMinutes,
    sharing,
    onTimerStart,
    onSharingStart,
  ]);
  /** 最初のステップの案内を閉じた（見たことがあって開かなかったときも）。 */
  return useCallback(() => {
    if (guidePhaseKey === `${startPhase}-1`) setReadyPhaseKey(guidePhaseKey);
  }, [guidePhaseKey, startPhase]);
}
