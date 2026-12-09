// 流れの一覧で、行を「ブロック」として持ったとき・部品を足すときに、入れられる所を決める。
// 保存の形（外したステップ・始めるフェーズ）は変えず、並びは contracts/room-flow.ts の固定の順のまま。
// 外せる（＝足せる）のはグループ化・投票・2軸評価だけで、入る所はそのステップの元の位置だけ。
import {
  listFlowPhases,
  type PhaseNumber,
  ROOM_FLOW,
  type StepKind,
} from "@/contracts/room-flow";
import {
  isSkippableStepKey,
  SKIPPABLE_STEP_KEYS,
  type SkippableStepKey,
} from "@/contracts/skipped-steps";

export type FlowDragSource =
  | { type: "step"; key: string }
  | { type: "part"; kind: StepKind };

// 部品の一覧に並べる種類。外せる種類と同じ。
export const FLOW_PART_KINDS = ["group", "map", "vote"] as const;
export type FlowPartKind = (typeof FLOW_PART_KINDS)[number];

function parseKey(key: string): { phase: PhaseNumber; step: number } | null {
  const match = /^([123])-(\d+)$/.exec(key);
  if (!match) return null;
  const phase = Number(match[1]) as PhaseNumber;
  const step = Number(match[2]);
  return step >= 1 && step <= ROOM_FLOW[phase].length ? { phase, step } : null;
}

function kindOf(key: string): StepKind | null {
  const parsed = parseKey(key);
  if (!parsed) return null;
  const kinds: readonly StepKind[] = ROOM_FLOW[parsed.phase];
  return kinds[parsed.step - 1] ?? null;
}

function isVisible(
  key: string,
  skippedSteps: readonly string[],
  startPhase: PhaseNumber,
): boolean {
  const parsed = parseKey(key);
  return !!parsed && parsed.phase >= startPhase && !skippedSteps.includes(key);
}

// 外したステップを、通るフェーズの中で並びの順に。
function skippedInOrder(
  skippedSteps: readonly string[],
  startPhase: PhaseNumber,
): SkippableStepKey[] {
  const phases = listFlowPhases(startPhase);
  return SKIPPABLE_STEP_KEYS.filter(
    (key) =>
      skippedSteps.includes(key) &&
      phases.includes(parseKey(key)?.phase ?? (0 as never)),
  );
}

// 持ったものを入れられる所を、入ったときのステップの鍵で返す。
// 並んでいる行は順番を変えられないので、元の所だけ。部品は外した同じ種類の元の所。
export function flowDropTargets(
  source: FlowDragSource,
  skippedSteps: readonly string[],
  startPhase: PhaseNumber,
): string[] {
  if (source.type === "step")
    return isVisible(source.key, skippedSteps, startPhase) ? [source.key] : [];
  return skippedInOrder(skippedSteps, startPhase).filter(
    (key) => kindOf(key) === source.kind,
  );
}

// 並んでいる行のうち、外せるのはグループ化・投票・2軸評価だけ。
export function isRemovableStep(
  key: string,
  skippedSteps: readonly string[],
): boolean {
  return isSkippableStepKey(key) && !skippedSteps.includes(key);
}

// 外したステップが入る行の間。並んでいる行のうち、手前の行のステップ番号の後ろ（先頭なら 0）。
export function insertionGapOf(
  key: string,
  skippedSteps: readonly string[],
): { phase: PhaseNumber; after: number } | null {
  const parsed = parseKey(key);
  if (!parsed) return null;
  let after = 0;
  for (let step = 1; step < parsed.step; step++)
    if (!skippedSteps.includes(`${parsed.phase}-${step}`)) after = step;
  return { phase: parsed.phase, after };
}

// 行の間（phase の after 番の行の後ろ）に足せる、外したステップ。並びの順。
export function stepsInGap(
  phase: PhaseNumber,
  after: number,
  skippedSteps: readonly string[],
  startPhase: PhaseNumber,
): SkippableStepKey[] {
  return skippedInOrder(skippedSteps, startPhase).filter((key) => {
    const gap = insertionGapOf(key, skippedSteps);
    return gap?.phase === phase && gap.after === after;
  });
}

// 部品の一覧で、種類ごとに足せるステップ（通るフェーズで外したもの）。
export function addableStepsOf(
  skippedSteps: readonly string[],
  startPhase: PhaseNumber,
): Record<FlowPartKind, SkippableStepKey[]> {
  const skipped = skippedInOrder(skippedSteps, startPhase);
  return {
    group: skipped.filter((key) => kindOf(key) === "group"),
    map: skipped.filter((key) => kindOf(key) === "map"),
    vote: skipped.filter((key) => kindOf(key) === "vote"),
  };
}
