// 開始待ちの流れの一覧で、ステップを並べ替える・外す・足す（ADR 0045）。
// RoomDO が受け付ける並び（書く→共有→…→決定、同じ種類を重ねない）を保つ操作だけを返し、
// 保てない操作は null にする。並びの真実は RoomDO にあり、ここは送る並びを作るだけ。
import {
  defaultFlowSteps,
  type FlowStepItem,
  isDefaultShaped,
} from "@/contracts/flow-steps";
import {
  type PhaseNumber,
  ROOM_FLOW,
  type StepKind,
} from "@/contracts/room-flow";
import {
  SKIPPABLE_STEP_KEYS,
  type SkippableStepKey,
} from "@/contracts/skipped-steps";

// 共有と決定の間で動かせる種類。書く・共有・決定は、受け口がそろうまで動かさない。
const MOVABLE_KINDS: readonly StepKind[] = ["group", "vote", "map"];

function isMovable(item: FlowStepItem | undefined): boolean {
  return !!item && MOVABLE_KINDS.includes(item.kind);
}

export function canMoveStep(
  steps: readonly FlowStepItem[],
  id: string,
): boolean {
  return isMovable(steps.find((item) => item.id === id));
}

// 外しただけの並び（既定の順のまま）は、プリセットの順。開始待ちでは外したステップとして送る。
export function isPresetOrder(steps: readonly FlowStepItem[]): boolean {
  return isDefaultShaped(steps);
}

function without(steps: readonly FlowStepItem[], id: string): FlowStepItem[] {
  return steps.filter((item) => item.id !== id);
}

// 前（-1）か後（+1）の動かせる行と入れ替える。端なら null。
export function moveStepBy(
  steps: readonly FlowStepItem[],
  id: string,
  delta: -1 | 1,
): FlowStepItem[] | null {
  const index = steps.findIndex((item) => item.id === id);
  const neighbor = steps[index + delta];
  if (
    !isMovable(steps[index]) ||
    !isMovable(neighbor) ||
    neighbor.phase !== steps[index].phase
  )
    return null;
  const next = [...steps];
  [next[index], next[index + delta]] = [next[index + delta], next[index]];
  return next;
}

// 持って離した行（before）の前へ入れられる行。同じフェーズの動かせる行と決定で、
// 入れても並びが変わらない行（自分と、すぐ後ろの行）は除く。
export function stepMoveTargets(
  steps: readonly FlowStepItem[],
  id: string,
): string[] {
  const index = steps.findIndex((item) => item.id === id);
  const source = steps[index];
  if (!isMovable(source)) return [];
  return steps
    .filter(
      (item, position) =>
        item.phase === source.phase &&
        (isMovable(item) || item.kind === "decide") &&
        position !== index &&
        position !== index + 1,
    )
    .map((item) => item.id);
}

export function moveStepBefore(
  steps: readonly FlowStepItem[],
  id: string,
  beforeId: string,
): FlowStepItem[] | null {
  if (!stepMoveTargets(steps, id).includes(beforeId)) return null;
  const source = steps.find((item) => item.id === id);
  if (!source) return null;
  const rest = without(steps, id);
  const at = rest.findIndex((item) => item.id === beforeId);
  return [...rest.slice(0, at), source, ...rest.slice(at)];
}

export function removeStepFrom(
  steps: readonly FlowStepItem[],
  id: string,
): FlowStepItem[] {
  return without(steps, id);
}

// 外したステップ（既定の鍵）を、afterId の行の後ろへ足し戻す。
export function insertStepAfter(
  steps: readonly FlowStepItem[],
  key: SkippableStepKey,
  afterId: string,
): FlowStepItem[] {
  const [phase, step] = key.split("-").map(Number) as [PhaseNumber, number];
  const item: FlowStepItem = {
    id: key,
    phase,
    kind: ROOM_FLOW[phase][step - 1],
  };
  const after = steps.findIndex((candidate) => candidate.id === afterId);
  if (after < 0) return [...steps];
  return [...steps.slice(0, after + 1), item, ...steps.slice(after + 1)];
}

// 並びから外れているステップ。通らないフェーズで外したステップは、始めるフェーズを
// 戻したときのために今の値を残す。
export function skippedStepsOf(
  steps: readonly FlowStepItem[],
  startPhase: PhaseNumber,
  current: readonly string[],
): SkippableStepKey[] {
  const listed = new Set(steps.map((item) => item.id));
  return SKIPPABLE_STEP_KEYS.filter((key) => {
    const phase = Number(key[0]);
    return phase < startPhase ? current.includes(key) : !listed.has(key);
  });
}

// 外したステップを保ったまま、ステップの順だけをプリセットに戻した並び。
export function presetOrderOf(
  steps: readonly FlowStepItem[],
  startPhase: PhaseNumber,
): FlowStepItem[] {
  return defaultFlowSteps(skippedStepsOf(steps, startPhase, []), startPhase);
}
