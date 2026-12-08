import { listFlowSteps } from "@/contracts/room-flow";
import type { RoomSetup } from "@/contracts/room-setup";
import {
  STEP_MINUTES_MAX,
  STEP_MINUTES_MIN,
  type StepMinutesMap,
  stepKeyOf,
} from "@/contracts/step-minutes";
import { getPlannedStepMinutes } from "./step-minutes";

type Setup = Pick<RoomSetup, "skippedSteps" | "startPhase" | "stepMinutes">;

function plannedSteps({ skippedSteps, startPhase, stepMinutes }: Setup) {
  return listFlowSteps(skippedSteps, startPhase).map(({ phase, step }) => ({
    key: stepKeyOf({ phase, step }),
    minutes: getPlannedStepMinutes({ kind: "step", phase, step }, stepMinutes),
  }));
}

// 通るステップの目安の合計（分）。
export function roomSetupTotalMinutes(setup: Setup): number {
  return plannedSteps(setup).reduce((total, step) => total + step.minutes, 0);
}

const clamp = (minutes: number) =>
  Math.min(STEP_MINUTES_MAX, Math.max(STEP_MINUTES_MIN, minutes));

// 「全体を ◯ 分に合わせる」。通るステップの時間を今の比率で伸び縮みさせ、合計を目標にそろえる。
// 1 ステップは 1〜30 分なので、届かない目標はそこで止める。外したステップの時間はそのまま残す。
export function fitStepMinutes(setup: Setup, target: number): StepMinutesMap {
  const steps = plannedSteps(setup);
  const total = steps.reduce((sum, step) => sum + step.minutes, 0);
  const fitted = steps.map((step) => ({
    ...step,
    exact: (step.minutes * target) / total,
  }));
  for (const step of fitted) step.minutes = clamp(Math.round(step.exact));
  // 丸めでずれた分を、四捨五入で一番損・得をしたステップから 1 分ずつ戻す。
  let diff = target - fitted.reduce((sum, step) => sum + step.minutes, 0);
  while (diff !== 0) {
    const sign = Math.sign(diff);
    const candidates = fitted
      .filter((step) => clamp(step.minutes + sign) !== step.minutes)
      .sort(
        (a, b) => sign * (b.exact - b.minutes) - sign * (a.exact - a.minutes),
      );
    const next = candidates[0];
    if (!next) break;
    next.minutes += sign;
    diff -= sign;
  }
  return {
    ...setup.stepMinutes,
    ...Object.fromEntries(fitted.map((step) => [step.key, step.minutes])),
  };
}
