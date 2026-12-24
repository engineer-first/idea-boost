import {
  defaultFlowSteps,
  type FlowSteps,
  listOrderedFlowSteps,
} from "@/contracts/flow-steps";
import type { RoomStepPhase } from "@/contracts/phase";
import { listFlowSteps, type PhaseNumber } from "@/contracts/room-flow";
import {
  ROOM_RECIPES,
  type RoomRecipe,
  roomRecipeFlowSteps,
} from "@/contracts/room-recipes";
import type { RoomRecipeId } from "@/contracts/room-start-choice";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import {
  type StepMinutesKey,
  type StepMinutesMap,
  stepKeyOf,
} from "@/contracts/step-minutes";
import { getPlannedStepMinutes } from "./step-minutes";

type Current = {
  skippedSteps: SkippedSteps;
  // 並べ替えたルーム（ADR 0045）。外すステップが同じでも送り直し、RoomDO に並べ替えをやめさせる。
  arranged?: boolean;
  stepMinutes: StepMinutesMap;
  replaceSkippedSteps: (skippedSteps: SkippedSteps) => void;
  changeStepMinutes: (step: StepMinutesKey, minutes: number) => void;
  // ルームの並び（ADR 0045）。value が null なら並びを配らない旧サーバーなので、並びは送らない。
  flowSteps?: { value: FlowSteps | null; arrange: (steps: FlowSteps) => void };
  // 始めるフェーズを送った直後か。RoomDO は並べ替えをやめるので、同じ並びでも送り直す。
  resetArrangement?: boolean;
};

// 当てる流れ。並び（steps）を持つ流れは、外したステップを送った後に、ルームの並びとして送る。
// 見本の並び（問いのグループ化を持つ）は roomRecipeSetupOf で添える。
export type RoomRecipeSetup = Pick<RoomRecipe, "skippedSteps"> & {
  stepMinutes: StepMinutesMap;
  steps?: FlowSteps | null;
};

// 見本を、当てる流れ（並びを添えた形）にする。
export function roomRecipeSetupOf(
  recipe: RoomRecipe,
  startPhase: PhaseNumber = 1,
): RoomRecipeSetup {
  return { ...recipe, steps: roomRecipeFlowSteps(recipe, startPhase) };
}

function plannedMinutesOf(
  item: { id: string; phase: PhaseNumber; step: number; kind: string },
  stepMinutes: StepMinutesMap,
): number {
  return getPlannedStepMinutes(
    {
      kind: "step",
      phase: item.phase,
      step: item.step,
      stepKind: item.kind,
      stepId: item.id,
    } as RoomStepPhase,
    stepMinutes,
  );
}

// 流れの見本を開始待ちの設定（外したステップ・ステップの時間・並び）として当てる。
// 今と違うものだけを送る。送った後は全員に届き、誰でも 1 つずつ変えられる（ADR 0025）。
export function applyRoomRecipe(
  recipe: RoomRecipeSetup,
  {
    skippedSteps,
    stepMinutes,
    arranged = false,
    replaceSkippedSteps,
    changeStepMinutes,
    flowSteps,
    resetArrangement = false,
  }: Current,
): void {
  const room = flowSteps?.value ? flowSteps : null;
  const steps = room ? (recipe.steps ?? null) : null;
  const sameSkips =
    skippedSteps.length === recipe.skippedSteps.length &&
    recipe.skippedSteps.every((key) => skippedSteps.includes(key));
  // 外したステップを送ると、RoomDO は並べ替えをやめる。並びを持たない流れを並べ替えたルームへ
  // 当てるときは、外したステップが同じでも送り直す。
  let reset = resetArrangement;
  if (!sameSkips || (arranged && !steps)) {
    replaceSkippedSteps(recipe.skippedSteps);
    reset = true;
  }
  for (const { phase, step } of listFlowSteps(recipe.skippedSteps)) {
    const key = stepKeyOf({ phase, step });
    const minutes = recipe.stepMinutes[key];
    if (
      minutes !== undefined &&
      minutes !==
        getPlannedStepMinutes({ kind: "step", phase, step }, stepMinutes)
    )
      changeStepMinutes(key, minutes);
  }
  if (!room || !steps) return;
  // 並びは、外したステップを送った後に送る。
  if (reset || JSON.stringify(room.value) !== JSON.stringify(steps))
    room.arrange(steps);
  // 足したステップ（"x" の識別子）の時間は、RoomDO が並びにあるものだけを受け付けるので、
  // 並びを送った後に送る。
  for (const item of listOrderedFlowSteps(steps)) {
    if (!item.id.startsWith("x")) continue;
    const minutes = recipe.stepMinutes[item.id as StepMinutesKey];
    if (
      minutes !== undefined &&
      minutes !== plannedMinutesOf(item, stepMinutes)
    )
      changeStepMinutes(item.id as StepMinutesKey, minutes);
  }
}

// いまの開始待ちの設定と、並び（外したステップ）も時間もそろう見本。どれとも違えば null。
// ルームの並びが届いていれば並びで比べ（問いのグループ化の有無も見る）、並びを配らない旧サーバーでは
// 外したステップで比べる。
export function findCurrentRoomRecipe(
  skippedSteps: SkippedSteps,
  stepMinutes: StepMinutesMap,
  flowSteps: FlowSteps | null = null,
  startPhase: PhaseNumber = 1,
): RoomRecipeId | null {
  const recipe = ROOM_RECIPES.find((candidate) => {
    const steps =
      (flowSteps ? roomRecipeFlowSteps(candidate, startPhase) : null) ??
      defaultFlowSteps(candidate.skippedSteps, flowSteps ? startPhase : 1);
    const sameFlow = flowSteps
      ? JSON.stringify(flowSteps) === JSON.stringify(steps)
      : candidate.skippedSteps.length === skippedSteps.length &&
        candidate.skippedSteps.every((key) => skippedSteps.includes(key));
    const minutes: Partial<Record<string, number>> = candidate.stepMinutes;
    return (
      sameFlow &&
      listOrderedFlowSteps(steps).every(
        (item) => minutes[item.id] === plannedMinutesOf(item, stepMinutes),
      )
    );
  });
  return recipe?.id ?? null;
}
