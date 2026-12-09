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
  stepKindAt,
} from "./room-flow";
import type { SkippedSteps } from "./skipped-steps";

// 既定の 14 ステップの 2 倍強。同じ種類を重ねても、1 回の会で進めきれる長さに抑える。
export const FLOW_STEPS_MAX = 30;

// 既定のステップは今の鍵（"1-3"）をそのまま、足したステップは "x" で始まる英小文字と数字
// （例：crypto.randomUUID() のハイフンを除いた先頭 12 文字に "x" を付ける）を識別子にする。
// 形を分けて、足したステップが既定のステップの時間配分・既読・決定を拾わないようにする。
// 既定の鍵は 1 フェーズ 9 ステップまでの1桁を前提にする（今の ROOM_FLOW は最大 5）。
const DEFAULT_STEP_ID = /^[1-3]-[1-9]$/;
export const FlowStepIdSchema = z
  .string()
  .regex(/^(?:[1-3]-[1-9]|x[0-9a-z]{1,23})$/, "ステップの識別子の形が違います");

export const FlowStepItemSchema = z.strictObject({
  id: FlowStepIdSchema,
  phase: z.union(PHASE_NUMBERS.map((phase) => z.literal(phase))),
  kind: z.enum(STEP_KINDS),
});
export type FlowStepItem = z.infer<typeof FlowStepItemSchema>;

// 既定の鍵の形の識別子は、その鍵の既定のフェーズ・種類のステップにだけ使える。
function matchesDefaultStep(item: FlowStepItem): boolean {
  if (!DEFAULT_STEP_ID.test(item.id)) return true;
  const [phase, step] = item.id.split("-").map(Number);
  return phase === item.phase && stepKindAt(item.phase, step) === item.kind;
}

// 拒むのは壊れた並びだけ（空・知らない種類・識別子の形や重複・既定の鍵の取り違え・
// フェーズの逆戻り・長すぎる）。成り立ちにくい並び（共有の前の決定など）は通し、画面で知らせる。
export const FlowStepsSchema = z
  .array(FlowStepItemSchema)
  .min(1)
  .max(FLOW_STEPS_MAX)
  .refine((steps) => steps.every(matchesDefaultStep), {
    message: "既定のステップの識別子を、別のステップに使えません",
  })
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
// 並びを持つ設定は並びが正で、外したステップと始めるフェーズは読まない。
export function readFlowSteps(setup: {
  steps?: readonly FlowStepItem[];
  skippedSteps: SkippedSteps | readonly string[];
  startPhase: PhaseNumber;
}): FlowStepItem[] {
  return setup.steps
    ? [...setup.steps]
    : defaultFlowSteps(setup.skippedSteps, setup.startPhase);
}

export type OrderedFlowStep = Omit<FlowStep, "key"> & {
  id: string;
  // "フェーズ-番目" の位置の鍵。並べ替えると識別子と食い違うので、時間配分などの鍵には id を使う。
  positionKey: string;
};

// フェーズの中の何番目か（RoomDO の進行状態のステップ番号）を、並びの順で数える。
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
      positionKey: `${item.phase}-${step}`,
    };
  });
}
