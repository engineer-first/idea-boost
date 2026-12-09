import { listOrderedFlowSteps, readFlowSteps } from "@/contracts/flow-steps";
import type { RoomSetup } from "@/contracts/room-setup";
import {
  STEP_MINUTES_MAX,
  STEP_MINUTES_MIN,
  StepMinutesKeySchema,
  type StepMinutesMap,
} from "@/contracts/step-minutes";
import { getPlannedStepMinutes } from "./step-minutes";

type Setup = Pick<RoomSetup, "skippedSteps" | "startPhase" | "stepMinutes"> &
  Partial<Pick<RoomSetup, "steps">>;

// 通るステップと目安の時間。並べ替えた流れ（ADR 0045）は並びのステップで数える。
// key は時間を変える鍵（既定のステップは "1-2"、足したステップはその識別子）。
function plannedSteps(setup: Setup) {
  return listOrderedFlowSteps(readFlowSteps(setup)).map((item) => {
    const key = StepMinutesKeySchema.safeParse(item.id);
    return {
      key: key.success ? key.data : null,
      minutes: getPlannedStepMinutes(
        {
          kind: "step",
          phase: item.phase,
          step: item.step,
          stepKind: item.kind,
          stepId: item.id,
        },
        setup.stepMinutes,
      ),
    };
  });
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
  const all = plannedSteps(setup);
  // 鍵を持たないステップ（読めない識別子）の時間は変えられないので、目標から引いて残りで分ける。
  const fixed = all
    .filter((step) => step.key === null)
    .reduce((sum, step) => sum + step.minutes, 0);
  const steps = all.flatMap((step) =>
    step.key === null ? [] : [{ key: step.key, minutes: step.minutes }],
  );
  const total = steps.reduce((sum, step) => sum + step.minutes, 0);
  const goal = Math.max(0, target - fixed);
  const fitted = steps.map((step) => ({
    ...step,
    exact: total > 0 ? (step.minutes * goal) / total : 0,
  }));
  for (const step of fitted) step.minutes = clamp(Math.round(step.exact));
  // 丸めでずれた分を、四捨五入で一番損・得をしたステップから 1 分ずつ戻す。
  let diff = goal - fitted.reduce((sum, step) => sum + step.minutes, 0);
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
