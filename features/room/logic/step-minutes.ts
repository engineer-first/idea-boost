import type { RoomPhase, RoomStepPhase } from "@/contracts/phase";
import {
  changedStepMinutesOf,
  type StepMinutesMap,
} from "@/contracts/step-minutes";
import { getFacilitationGuide } from "./facilitation-guide";

// ステップの目安の時間（分）。待機室で変えていればその時間、変えていなければ進行ガイドの時間。
export function getPlannedStepMinutes(
  phase: RoomStepPhase,
  stepMinutes: StepMinutesMap,
): number {
  return (
    changedStepMinutesOf(stepMinutes, phase) ??
    getFacilitationGuide(phase)?.durationMinutes ??
    DEFAULT_STEP_MINUTES
  );
}

const DEFAULT_STEP_MINUTES = 3;

// ステップに入ったときに始めるタイマーの長さ。共有ステップは発表1人分を RoomDO が決める。
export function getStepTimerDurationMs(
  phase: RoomPhase,
  stepMinutes: StepMinutesMap,
): number {
  const minutes =
    phase.kind === "step"
      ? getPlannedStepMinutes(phase, stepMinutes)
      : DEFAULT_STEP_MINUTES;
  return minutes * 60_000;
}
