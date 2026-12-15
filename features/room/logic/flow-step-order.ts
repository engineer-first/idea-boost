// 開始待ちと流れを組み立てる画面の一覧で、ステップを並べ替える・外す・足す（ADR 0045）。
// どの種類も動かせ・外せ・同じ種類を2回置け、フェーズをまたいで動かせる。並びの真実は RoomDO にあり、
// ここは送る並びを作るだけ。壊れた並び（契約が断る形）は作らず、成り立ちにくい並びは知らせだけを返す。
import {
  defaultFlowSteps,
  FLOW_STEPS_MAX,
  type FlowStepItem,
  isDefaultShaped,
  QUESTION_GROUP_STEP,
  recommendedFlowSteps,
  withQuestionGroupStep,
} from "@/contracts/flow-steps";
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

// 持っているもの。並んでいる行（識別子）か、部品の一覧の部品（種類）。
export type FlowDragSource =
  | { type: "step"; key: string }
  | { type: "part"; kind: StepKind };

// 並びを配らない旧サーバーで、部品の一覧に並べる種類（外せる種類）。
export const FLOW_PART_KINDS = ["group", "map", "vote"] as const;

// 行の間の名前。"フェーズ:その後ろの行の識別子"、フェーズの最後は "フェーズ:end"。
export type FlowGapId = `${PhaseNumber}:${string}`;

// 足したステップの識別子（"x" と英小文字・数字）。既定の鍵と形を分ける（contracts/flow-steps.ts）。
export function newFlowStepId(): string {
  return `x${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

export type NewStepId = () => string;

function gapAt(phase: PhaseNumber, beforeId: string | undefined): FlowGapId {
  return `${phase}:${beforeId ?? "end"}`;
}

function parseGap(gap: string): { phase: PhaseNumber; before: string | null } {
  const [phase, before] = gap.split(":");
  return {
    phase: Number(phase) as PhaseNumber,
    before: before === "end" ? null : before,
  };
}

// 通るフェーズの、行の前と最後の行の後ろ。ステップの無いフェーズにも最後の所を置き、足し戻せるようにする。
export function flowGapsOf(
  steps: readonly FlowStepItem[],
  startPhase: PhaseNumber,
): FlowGapId[] {
  return listFlowPhases(startPhase).flatMap((phase) => [
    ...steps
      .filter((item) => item.phase === phase)
      .map((item) => gapAt(phase, item.id)),
    gapAt(phase, undefined),
  ]);
}

// その行のすぐ後ろの行の間（同じフェーズの次の行の前か、フェーズの最後）。
function gapAfter(
  steps: readonly FlowStepItem[],
  id: string,
): FlowGapId | null {
  const index = steps.findIndex((item) => item.id === id);
  const item = steps[index];
  if (!item) return null;
  const next = steps[index + 1];
  return gapAt(item.phase, next?.phase === item.phase ? next.id : undefined);
}

// 別のフェーズへ移すと、既定の識別子はそのフェーズでは使えない（契約が断る）。移った先のフェーズの
// 同じ種類の既定の識別子が空いていればそれを、無ければ足したステップの識別子を付ける。
function idFor(
  kind: StepKind,
  phase: PhaseNumber,
  rest: readonly FlowStepItem[],
  newId: NewStepId,
): string {
  const used = new Set(rest.map((item) => item.id));
  const kinds: readonly StepKind[] = ROOM_FLOW[phase];
  const free = kinds
    .map((candidate, index) => ({ candidate, id: `${phase}-${index + 1}` }))
    .find(({ candidate, id }) => candidate === kind && !used.has(id));
  return free?.id ?? newId();
}

function insertAtGap(
  rest: readonly FlowStepItem[],
  item: FlowStepItem,
  gap: string,
): FlowStepItem[] | null {
  const { phase, before } = parseGap(gap);
  if (item.phase !== phase) return null;
  const at =
    before === null
      ? rest.findIndex((candidate) => candidate.phase > phase)
      : rest.findIndex(
          (candidate) => candidate.id === before && candidate.phase === phase,
        );
  if (before !== null && at < 0) return null;
  const index = at < 0 ? rest.length : at;
  return [...rest.slice(0, index), item, ...rest.slice(index)];
}

export function canRemoveStep(
  steps: readonly FlowStepItem[],
  id: string,
): boolean {
  return steps.length > 1 && steps.some((item) => item.id === id);
}

export function canAddStep(steps: readonly FlowStepItem[]): boolean {
  return steps.length < FLOW_STEPS_MAX;
}

// 持って離せる所。通るフェーズのどの行の間でもよく、離しても並びが変わらない所（自分の前と後ろ）は除く。
export function stepMoveTargets(
  steps: readonly FlowStepItem[],
  id: string,
  startPhase: PhaseNumber,
): FlowGapId[] {
  const item = steps.find((candidate) => candidate.id === id);
  if (!item) return [];
  const own = [gapAt(item.phase, id), gapAfter(steps, id)];
  return flowGapsOf(steps, startPhase).filter((gap) => !own.includes(gap));
}

// 行を、行の間（gap）へ動かす。別のフェーズへ入るときは識別子を付け直す。並びが変わらなければ null。
export function moveStepToGap(
  steps: readonly FlowStepItem[],
  id: string,
  gap: string,
  newId: NewStepId = newFlowStepId,
): FlowStepItem[] | null {
  const source = steps.find((item) => item.id === id);
  if (!source || gap === gapAt(source.phase, id) || gap === gapAfter(steps, id))
    return null;
  const rest = steps.filter((item) => item.id !== id);
  const { phase } = parseGap(gap);
  const moved: FlowStepItem =
    phase === source.phase
      ? source
      : { ...source, phase, id: idFor(source.kind, phase, rest, newId) };
  return insertAtGap(rest, moved, gap);
}

// 前（-1）か後（+1）へ1つ動かす。フェーズの端では隣のフェーズの端へ入る。通るフェーズの外へは動かさない。
export function moveStepBy(
  steps: readonly FlowStepItem[],
  id: string,
  delta: -1 | 1,
  startPhase: PhaseNumber,
  newId: NewStepId = newFlowStepId,
): FlowStepItem[] | null {
  const index = steps.findIndex((item) => item.id === id);
  const item = steps[index];
  if (!item) return null;
  const neighbor = steps[index + delta];
  if (neighbor?.phase === item.phase) {
    const next = [...steps];
    [next[index], next[index + delta]] = [neighbor, item];
    return next;
  }
  const phase = item.phase + delta;
  if (phase < startPhase || phase > 3) return null;
  const target = phase as PhaseNumber;
  const first = steps.find((candidate) => candidate.phase === target);
  return moveStepToGap(
    steps,
    id,
    delta < 0 ? gapAt(target, undefined) : gapAt(target, first?.id),
    newId,
  );
}

// その種類のステップを足す。gap を渡せばそこへ、渡さなければ入りそうな所へ入れる。
// 既定のステップが空いていれば既定の識別子で元の位置へ、2回目は同じ種類の後ろ（無ければ決定の前）へ入る。
export function addStepOfKind(
  steps: readonly FlowStepItem[],
  kind: StepKind,
  phase: PhaseNumber,
  gap: string | null,
  newId: NewStepId = newFlowStepId,
): FlowStepItem[] {
  const item: FlowStepItem = {
    id: idFor(kind, phase, steps, newId),
    phase,
    kind,
  };
  const placed = insertAtGap(steps, item, gap ?? defaultGapOf(steps, item));
  return placed ?? [...steps];
}

function defaultGapOf(
  steps: readonly FlowStepItem[],
  item: FlowStepItem,
): FlowGapId {
  const inPhase = steps.filter((candidate) => candidate.phase === item.phase);
  const number = /^\d-(\d)$/.exec(item.id)?.[1];
  if (number) {
    const after = inPhase.find((candidate) => {
      const other = /^\d-(\d)$/.exec(candidate.id)?.[1];
      return other !== undefined && Number(other) > Number(number);
    });
    return gapAt(item.phase, after?.id);
  }
  const sameKind = inPhase.findLastIndex(
    (candidate) => candidate.kind === item.kind,
  );
  if (sameKind >= 0) return gapAt(item.phase, inPhase[sameKind + 1]?.id);
  const decide = inPhase.findLast((candidate) => candidate.kind === "decide");
  return gapAt(item.phase, decide?.id);
}

export function removeStepFrom(
  steps: readonly FlowStepItem[],
  id: string,
): FlowStepItem[] {
  return steps.filter((item) => item.id !== id);
}

// 外した既定のステップを、afterId の行の後ろへ足し戻す（行の間の＋）。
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

// 外せるステップを外しただけの並び（既定の順のまま）。開始待ちでは外したステップとして送り、
// RoomDO は今と同じ並びとして読む。書く・共有・決定を外した並びや動かした並びは、並びとして送る。
export function isPresetOrder(
  steps: readonly FlowStepItem[],
  startPhase: PhaseNumber,
): boolean {
  if (!isDefaultShaped(steps)) return false;
  if (steps.some((item) => item.phase < startPhase)) return false;
  const listed = new Set(steps.map((item) => item.id));
  return defaultFlowSteps([], startPhase).every(
    (item) => listed.has(item.id) || isSkippableStepKey(item.id),
  );
}

// 並びから外れている外せるステップ。通らないフェーズで外したステップは、始めるフェーズを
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

// おすすめの並び（外したステップも戻し、問いのフェーズにもグループ化を持つ並び）。
export function presetOrderOf(startPhase: PhaseNumber): FlowStepItem[] {
  return recommendedFlowSteps(startPhase);
}

// 始めるフェーズを変えた後の並び。並べ替えはやめる（ADR 0045）が、問いのフェーズを通り、課題の
// グループ化を外していない流れは、おすすめの並びと同じく問いのグループ化を持つ。持たない流れは null。
export function flowStepsAfterStartPhaseChange(
  skippedSteps: readonly SkippableStepKey[],
  startPhase: PhaseNumber,
): FlowStepItem[] | null {
  if (startPhase > QUESTION_GROUP_STEP.phase || skippedSteps.includes("1-3"))
    return null;
  return withQuestionGroupStep(defaultFlowSteps(skippedSteps, startPhase));
}

// 成り立ちにくい並びの知らせ。拒まずに、フェーズの見出しの下へ控えめに出す。
export type FlowWarning =
  | {
      phase: PhaseNumber;
      type:
        | "empty"
        | "noWrite"
        | "noDecide"
        | "decideBeforeWrite"
        | "shareBeforeWrite";
    }
  | { phase: PhaseNumber; type: "offPhase"; kind: "group" };

export function flowWarningsOf(
  steps: readonly FlowStepItem[],
  startPhase: PhaseNumber,
): FlowWarning[] {
  return listFlowPhases(startPhase).flatMap((phase): FlowWarning[] => {
    const kinds = steps
      .filter((item) => item.phase === phase)
      .map((item) => item.kind);
    if (kinds.length === 0) return [{ phase, type: "empty" }];
    const warnings: FlowWarning[] = [];
    const firstWrite = kinds.indexOf("write");
    if (firstWrite < 0) warnings.push({ phase, type: "noWrite" });
    if (!kinds.includes("decide")) warnings.push({ phase, type: "noDecide" });
    const before = firstWrite < 0 ? [] : kinds.slice(0, firstWrite);
    if (before.includes("decide"))
      warnings.push({ phase, type: "decideBeforeWrite" });
    else if (before.includes("share"))
      warnings.push({ phase, type: "shareBeforeWrite" });
    // アイデアのフェーズは共有から先の付箋が2軸の上にあるので、グループ化では付箋を動かせるが、
    // 近さでのまとまりと AI のグループ分けは出ない。2軸評価はどのフェーズでも成り立つ。
    if (phase === 3 && kinds.includes("group"))
      warnings.push({ phase, type: "offPhase", kind: "group" });
    return warnings;
  });
}

// 外した既定のステップが足し戻る行の間（元の位置）。
export function skippedStepGapOf(
  steps: readonly FlowStepItem[],
  key: SkippableStepKey,
): FlowGapId {
  const [phase, step] = key.split("-").map(Number) as [PhaseNumber, number];
  return defaultGapOf(steps, {
    id: key,
    phase,
    kind: ROOM_FLOW[phase][step - 1],
  });
}

// 外した行を、ほかの人が並びを変えた後で戻す。外す前にすぐ後ろにあった同じフェーズの行の前へ、
// その行も無ければフェーズの最後へ入れる。識別子が使われていれば何もしない。
export function restoreStep(
  steps: readonly FlowStepItem[],
  item: FlowStepItem,
  before: readonly FlowStepItem[],
): FlowStepItem[] {
  if (steps.some((candidate) => candidate.id === item.id)) return [...steps];
  const listed = new Set(steps.map((candidate) => candidate.id));
  const index = before.findIndex((candidate) => candidate.id === item.id);
  const next = before
    .slice(index + 1)
    .find(
      (candidate) => candidate.phase === item.phase && listed.has(candidate.id),
    );
  return insertAtGap(steps, item, gapAt(item.phase, next?.id)) ?? [...steps];
}
