// ルームごとに持つステップの並び（ADR 0045）。各ステップは、ルームの中で変わらない識別子・
// フェーズ・やることの種類を持つ。同じ種類を2回置け、書く・共有・決定も動かせる。
// 既定の並びは room-flow.ts の固定の並びと同じで、識別子には今の "1-3" の形の鍵を使う。
// 並びを持たない設定は、外したステップと始めるフェーズから今と同じ並びとして読む。
import { z } from "zod";
import type { RoomPhase } from "./phase";
import {
  type FlowStep,
  listFlowSteps,
  PHASE_NUMBERS,
  type PhaseNumber,
  STEP_KINDS,
  type StepKind,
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

// 問いのフェーズのグループ化。流れの見本が最初から持つ、足したステップ（問いの付箋は文が長いので、
// 投票の前にまとめて読みやすくする。2026-12-15 オーナーの依頼）。既定の鍵の表（ROOM_FLOW）には
// 入れない。今あるルーム・残した流れ・完了したルームの記録は "2-3" を投票として位置で読むので、
// 鍵をずらすと別のステップとして読んでしまう。識別子は決まった値にし、時間配分と見本で引けるようにする。
export const QUESTION_GROUP_STEP = {
  id: "xgroup2",
  phase: 2,
  kind: "group",
} as const satisfies FlowStepItem;

// 問いの共有（2-2）のすぐ後ろへ、問いのグループ化を足す。問いのフェーズを通らない並びはそのまま。
export function withQuestionGroupStep(
  steps: readonly FlowStepItem[],
): FlowStepItem[] {
  const share = steps.findIndex((item) => item.id === "2-2");
  if (share < 0 || steps.some((item) => item.id === QUESTION_GROUP_STEP.id))
    return [...steps];
  return [
    ...steps.slice(0, share + 1),
    QUESTION_GROUP_STEP,
    ...steps.slice(share + 1),
  ];
}

// おすすめの並び。既定の並びに問いのグループ化を足したもので、新しく作るルームの見本と
// 「おすすめの順に戻す」が使う。並びを持たない今のルームは、下の readFlowSteps のまま読む。
export function recommendedFlowSteps(startPhase: PhaseNumber): FlowStepItem[] {
  return withQuestionGroupStep(defaultFlowSteps([], startPhase));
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

// 既定の並びから外しただけの並び（識別子がすべて既定の鍵で、既定の順のまま）か。
export function isDefaultShaped(steps: readonly FlowStepItem[]): boolean {
  let previous = 0;
  for (const item of steps) {
    if (!DEFAULT_STEP_ID.test(item.id)) return false;
    const [phase, step] = item.id.split("-").map(Number);
    const order = phase * 10 + step;
    if (order <= previous) return false;
    previous = order;
  }
  return true;
}

// フェーズの中の何番目か（RoomDO の進行状態のステップ番号）。並べ替えた並びは並びの順で数える。
// 既定の並びから外しただけの並びは、今と同じく既定の鍵の番号を使う（外したステップの番号は欠ける）。
// 進行中の今のルームの保存（"phase1-step4" など）を、そのままの意味で読むため。
export function listOrderedFlowSteps(
  steps: readonly FlowStepItem[],
): OrderedFlowStep[] {
  const byKey = isDefaultShaped(steps);
  const counts = new Map<PhaseNumber, number>();
  return steps.map((item) => {
    const step = byKey
      ? Number(item.id.split("-")[1])
      : (counts.get(item.phase) ?? 0) + 1;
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

// 進行状態（フェーズ番号・フェーズの中の何番目か）に、並びのその位置のステップの種類を添える。
// 判定は種類で行うので（contracts/phase.ts の stepKindOf）、RoomDO は保存した並びから毎回引く。
export function withStepKind(
  phase: RoomPhase,
  steps: readonly FlowStepItem[],
): RoomPhase {
  if (phase.kind !== "step") return phase;
  const found = listOrderedFlowSteps(steps).find(
    (item) => item.phase === phase.phase && item.step === phase.step,
  );
  return found ? toRoomPhase(found) : phase;
}

function toRoomPhase(item: OrderedFlowStep): RoomPhase {
  return {
    kind: "step",
    phase: item.phase,
    step: item.step,
    stepKind: item.kind,
    stepId: item.id,
  } as RoomPhase;
}

// 開始で入る、並びの先頭のステップ。
export function firstFlowPhase(steps: readonly FlowStepItem[]): RoomPhase {
  const [first] = listOrderedFlowSteps(steps);
  return first ? toRoomPhase(first) : { kind: "lobby" };
}

// 「次のステップへ」で進む先。並びの次のステップへ進み、最後のステップでは current をそのまま返す。
// フリーボードの次は、アイデアのフェーズの最初の決定（投票は板の上の道具なので通らない）。
export function nextFlowPhase(
  current: RoomPhase,
  steps: readonly FlowStepItem[],
): RoomPhase {
  const ordered = listOrderedFlowSteps(steps);
  if (current.kind === "free") {
    const decide = ordered.find(
      (item) => item.phase === 3 && item.kind === "decide",
    );
    return decide ? toRoomPhase(decide) : current;
  }
  if (current.kind === "lobby") return firstFlowPhase(steps);
  const index = ordered.findIndex(
    (item) => item.phase === current.phase && item.step === current.step,
  );
  const next =
    index >= 0
      ? ordered[index + 1]
      : ordered.find(
          (item) =>
            item.phase > current.phase ||
            (item.phase === current.phase && item.step > current.step),
        );
  return next ? toRoomPhase(next) : current;
}

// 同じフェーズで今より前の、いちばん近いその種類のステップ（投票のやり直し・書き直しの戻り先）。
export function previousFlowPhaseOfKind(
  current: RoomPhase,
  steps: readonly FlowStepItem[],
  kind: StepKind,
): RoomPhase | null {
  if (current.kind !== "step") return null;
  const found = listOrderedFlowSteps(steps)
    .filter(
      (item) =>
        item.phase === current.phase &&
        item.step < current.step &&
        item.kind === kind,
    )
    .at(-1);
  return found ? toRoomPhase(found) : null;
}

// 同じフェーズで今より前に投票・2軸・決定を通った整理のステップか。票と決定が指す物を変えないよう、
// グループの中身と名前を変えない（RoomDO も画面も同じ判定を使う）。
export function isGroupingLockedStep(
  phase: RoomPhase,
  steps: readonly FlowStepItem[],
): boolean {
  const resolved = withStepKind(phase, steps);
  if (resolved.kind !== "step" || resolved.stepKind !== "group") return false;
  return (["vote", "map", "decide"] as const).some(
    (kind) => previousFlowPhaseOfKind(resolved, steps, kind) !== null,
  );
}

export function hasFlowStepOfKind(
  steps: readonly FlowStepItem[],
  phase: PhaseNumber,
  kind: StepKind,
): boolean {
  return steps.some((item) => item.phase === phase && item.kind === kind);
}

// そのステップの進行ガイド・既定の時間に使う、既定の並びのステップの位置。既定の識別子は
// その鍵の位置、足したステップは同じフェーズの同じ種類の既定のステップ（無ければほかのフェーズの
// 同じ種類）、識別子を持たない（並べ替えていない）ときは今の位置。
export function defaultStepPositionOf(phase: {
  phase: PhaseNumber;
  step: number;
  stepId?: string;
  stepKind?: StepKind;
}): { phase: PhaseNumber; step: number } {
  if (phase.stepId !== undefined && DEFAULT_STEP_ID.test(phase.stepId)) {
    const [, step] = phase.stepId.split("-").map(Number);
    return { phase: phase.phase, step };
  }
  const preset = defaultFlowSteps([], 1);
  // 同じフェーズに同じ種類が無い（アイデアのフェーズのグループ化など）ときは、ほかのフェーズの
  // 同じ種類を使う。今の位置の別の種類（決定など）の名前・案内を拾わないため。
  const sameKind =
    preset.find(
      (item) => item.phase === phase.phase && item.kind === phase.stepKind,
    ) ?? preset.find((item) => item.kind === phase.stepKind);
  if (phase.stepId !== undefined && sameKind) {
    const [samePhase, step] = sameKind.id.split("-").map(Number);
    return { phase: samePhase as PhaseNumber, step };
  }
  return { phase: phase.phase, step: phase.step };
}

// そのステップの名前・紹介・案内を引く既定の鍵（"1-4" の形）。並べ替えていないルームは今の位置、
// 並べ替えたルームは識別子と種類から求める（位置の別の種類の紹介を出さないため）。
export function defaultStepKeyOf(phase: {
  phase: PhaseNumber;
  step: number;
  stepId?: string;
  stepKind?: StepKind;
}): string {
  const position = defaultStepPositionOf(phase);
  return `${position.phase}-${position.step}`;
}

// ボードの上に並べるステップ（現在地・全体の流れ・予告）。step は進行状態と比べる位置、
// key は名前や案内を引く識別子。並びを配らない旧サーバーは、外したステップと始めるフェーズから
// 今と同じ並びを作る。並べ替えていないルームは listFlowSteps と同じ形になる。
export function boardFlowStepsOf(
  flowSteps: readonly FlowStepItem[] | null,
  skippedSteps: readonly string[],
  startPhase: PhaseNumber,
): readonly FlowStep[] {
  if (!flowSteps) return listFlowSteps(skippedSteps, startPhase);
  return listOrderedFlowSteps(flowSteps).map((item) => ({
    phase: item.phase,
    step: item.step,
    kind: item.kind,
    key: item.id,
  }));
}

// ステップの名前・説明を引く既定の鍵（"3-4" の形）。足したステップは同じフェーズの同じ種類の名前を使う。
export function stepNameKeyOf(step: FlowStep): string {
  const position = defaultStepPositionOf({
    phase: step.phase,
    step: step.step,
    stepId: step.key,
    stepKind: step.kind,
  });
  return `${position.phase}-${position.step}`;
}
