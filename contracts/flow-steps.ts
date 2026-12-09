// ルームごとに持つステップの並び（ADR 0044）。各ステップは、ルームの中で変わらない識別子・
// フェーズ・やることの種類を持つ。同じ種類を2回置け、書く・共有・決定も動かせる。
// 既定の並びは room-flow.ts の固定の並びと同じで、識別子には今の "1-3" の形の鍵を使う。
// 並びを持たない設定は、外したステップと始めるフェーズから今と同じ並びとして読む。
import { z } from "zod";
import {
  type FlowStep,
  listFlowSteps,
  PHASE_NUMBERS,
  type PhaseNumber,
  STEP_KINDS,
} from "./room-flow";
import type { SkippedSteps } from "./skipped-steps";

// 1フェーズの既定は最大5ステップ。同じ種類を重ねても進められる長さに抑える。
export const FLOW_STEPS_MAX = 30;

// 既定のステップは "1-3"、足したステップはクライアントが作る英数字とハイフンの識別子。
export const FlowStepIdSchema = z
  .string()
  .regex(/^[0-9a-z][0-9a-z-]{0,23}$/, "ステップの識別子の形が違います");

export const FlowStepItemSchema = z.strictObject({
  id: FlowStepIdSchema,
  phase: z.union(PHASE_NUMBERS.map((phase) => z.literal(phase))),
  kind: z.enum(STEP_KINDS),
});
export type FlowStepItem = z.infer<typeof FlowStepItemSchema>;

// 拒むのは壊れた並びだけ。成り立ちにくい並び（共有の前の決定など）は通し、画面で知らせる。
export const FlowStepsSchema = z
  .array(FlowStepItemSchema)
  .min(1)
  .max(FLOW_STEPS_MAX)
  .refine(
    (steps) => new Set(steps.map((step) => step.id)).size === steps.length,
    {
      message: "同じ識別子のステップを重ねて置けません",
    },
  )
  .refine(
    (steps) =>
      steps.every(
        (step, index) => index === 0 || steps[index - 1].phase <= step.phase,
      ),
    { message: "フェーズは課題・問い・アイデアの順に並べます" },
  );
export type FlowSteps = z.infer<typeof FlowStepsSchema>;

export function defaultFlowSteps(
  skippedSteps: readonly string[],
  startPhase: PhaseNumber,
): FlowStepItem[] {
  return listFlowSteps(skippedSteps, startPhase).map((step) => ({
    id: step.key,
    phase: step.phase,
    kind: step.kind,
  }));
}

// 並びを持たない今の設定（ルーム・保存済みの流れ）は、今と同じ並びとして読む。
export function readFlowSteps(setup: {
  steps?: readonly FlowStepItem[];
  skippedSteps: SkippedSteps | readonly string[];
  startPhase: PhaseNumber;
}): FlowStepItem[] {
  return setup.steps
    ? [...setup.steps]
    : defaultFlowSteps(setup.skippedSteps, setup.startPhase);
}

export type OrderedFlowStep = FlowStep & { id: string };

// フェーズの中の何番目か（RoomDO の進行状態のステップ番号）を、並びの順で数える。
// key は "フェーズ-番目" の位置の鍵で、既定の並びでは識別子と同じになる。
export function listOrderedFlowSteps(
  steps: readonly FlowStepItem[],
): OrderedFlowStep[] {
  const counts = new Map<PhaseNumber, number>();
  return steps.map((item) => {
    const step = (counts.get(item.phase) ?? 0) + 1;
    counts.set(item.phase, step);
    return {
      id: item.id,
      phase: item.phase,
      step,
      kind: item.kind,
      key: `${item.phase}-${step}`,
    };
  });
}
