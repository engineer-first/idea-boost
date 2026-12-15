// ルームの進行状態コントラクト。lobby と、フェーズごとのステップを
// 判別可能な直和で表す。ステップの並び（数・投票と決定の位置）の正本は room-flow.ts の
// ROOM_FLOW。ステップを足すときは ROOM_FLOW を先に変え、ROOM_PHASE_STEP_LABELS・
// skipped-steps.ts の SKIPPABLE_STEP_KEYS・画面のステップ名（messages）をそろえる。
// フェーズを足すときは RoomPhaseSchema も拡張する。
import { z } from "zod";
import { FLOW_STEPS_MAX, FlowStepIdSchema } from "./flow-steps";
import {
  listFlowSteps,
  ROOM_FLOW,
  STEP_KINDS,
  type StepKind,
  stepKindAt,
  stepNumberOf,
} from "./room-flow";

// ステップ数・投票と決定の位置は、ステップの並び（room-flow.ts）から決める。
export const PHASE_STEP_COUNTS = {
  1: ROOM_FLOW[1].length,
  2: ROOM_FLOW[2].length,
  3: ROOM_FLOW[3].length,
} as const;

export const ROOM_PHASE_STEP_LABELS = {
  1: {
    1: "1-1 自分の課題（個人）",
    2: "1-2 課題共有",
    3: "1-3 グループ化",
    4: "1-4 投票",
    5: "1-5 課題決定",
  },
  2: {
    1: "2-1 課題に対する問い（個人）",
    2: "2-2 問い共有",
    3: "2-3 投票",
    4: "2-4 問い決定",
  },
  3: {
    1: "3-1 アイデアを書き出す（個人）",
    2: "3-2 共有・分類（チーム）",
    3: "3-3 価値×実現のしやすさで評価",
    4: "3-4 ドット投票",
    5: "3-5 アイデアを決定",
  },
} as const;

function requiredStepNumberOf(
  phase: 1 | 2 | 3,
  kind: "vote" | "decide",
): number {
  const step = stepNumberOf(phase, kind);
  if (step === null)
    throw new Error(`${phase} に ${kind} のステップがありません`);
  return step;
}

export const VOTING_STEP_BY_PHASE = {
  1: requiredStepNumberOf(1, "vote"),
  2: requiredStepNumberOf(2, "vote"),
  3: requiredStepNumberOf(3, "vote"),
} as const;

export const RESULT_STEP_BY_PHASE = {
  1: requiredStepNumberOf(1, "decide"),
  2: requiredStepNumberOf(2, "decide"),
  3: requiredStepNumberOf(3, "decide"),
} as const;

// 今のステップの種類。並べ替えた流れ（ADR 0045）では、RoomDO が進行状態に添える。
// 添えない進行状態は、今の固定の並び（ROOM_FLOW）の位置から種類を引く。
const StepKindSchema = z.enum(STEP_KINDS);

export const RoomPhaseSchema = z.union([
  z.object({ kind: z.literal("lobby") }),
  // フリーボード（contracts/board-mode.ts）。ステップを持たず、付箋はアイデアのフェーズ（3）に属する。
  z.object({ kind: z.literal("free") }),
  z.object({
    kind: z.literal("step"),
    phase: z.literal(1),
    step: z.int().min(1).max(FLOW_STEPS_MAX),
    stepKind: StepKindSchema.optional(),
    stepId: FlowStepIdSchema.optional(),
  }),
  z.object({
    kind: z.literal("step"),
    phase: z.literal(2),
    step: z.int().min(1).max(FLOW_STEPS_MAX),
    stepKind: StepKindSchema.optional(),
    stepId: FlowStepIdSchema.optional(),
  }),
  z.object({
    kind: z.literal("step"),
    phase: z.literal(3),
    step: z.int().min(1).max(FLOW_STEPS_MAX),
    stepKind: StepKindSchema.optional(),
    stepId: FlowStepIdSchema.optional(),
  }),
]);

export type RoomPhase = z.infer<typeof RoomPhaseSchema>;
export type RoomStepPhase = Extract<RoomPhase, { kind: "step" }>;

type RoomPhaseLabelTarget =
  | RoomPhase
  | { kind: "step"; phase: number; step: number };

export function getRoomPhaseLabel(phase: RoomPhaseLabelTarget): string {
  if (phase.kind === "lobby") return "開始待ち";
  if (phase.kind === "free") return "フリーボード";
  const stepKind = "stepKind" in phase ? phase.stepKind : undefined;
  const labels = ROOM_PHASE_STEP_LABELS[
    phase.phase as keyof typeof ROOM_PHASE_STEP_LABELS
  ] as Record<number, string> | undefined;
  const unknown = `フェーズ${phase.phase}・ステップ${phase.step}`;
  if (stepKind === undefined) return labels?.[phase.step] ?? unknown;
  // 種類を添えた進行状態（ルームの並び、ADR 0045）は、今の位置の番号と、そのステップの名前で出す。
  // 既定に無い組み合わせ（問いのフェーズのグループ化など）は、種類の名前を使う。
  const step = defaultStepNumberOf({ ...phase, stepKind });
  const name =
    (step === null ? undefined : labels?.[step])?.replace(/^\d+-\d+\s*/, "") ??
    STEP_KIND_LABELS[stepKind];
  return `${phase.phase}-${phase.step} ${name}`;
}

// 種類だけの名前（既定に無い組み合わせのステップに使う）。既定の名前の「1-3 」を除いたもの。
const STEP_KIND_LABELS: Record<StepKind, string> = {
  write: "書く（個人）",
  share: "共有",
  group: "グループ化",
  vote: "投票",
  map: "価値×実現のしやすさで評価",
  decide: "決定",
};

// 種類を添えた進行状態（並べ替えた流れ、ADR 0045）が、既定の並びのどのステップにあたるか。
// 既定の識別子はその鍵の番号、足したステップは同じフェーズの同じ種類の番号。無ければ null。
function defaultStepNumberOf(phase: {
  phase: number;
  stepKind: StepKind;
  stepId?: string;
}): number | null {
  const match = /^([1-3])-([1-9])$/.exec(phase.stepId ?? "");
  if (match && Number(match[1]) === phase.phase) return Number(match[2]);
  if (phase.phase !== 1 && phase.phase !== 2 && phase.phase !== 3) return null;
  return stepNumberOf(phase.phase, phase.stepKind);
}

// 「次のステップへ」で進む先。ステップの並びで次のものへ進み、開始待ちで外したステップ
// （"1-3" の形）は飛ばす。最後のステップ（3-5）では current をそのまま返す。
export function getNextRoomPhase(
  current: RoomPhase,
  skippedSteps: readonly string[],
): RoomPhase {
  const flow = listFlowSteps(skippedSteps);
  // フリーボードの次は、書いた付箋（アイデアのフェーズ）から 1 つに決める決定。
  // 投票は板の上でいつでも入って抜けられる道具なので、ステップとしては通らない。
  if (current.kind === "free") {
    const next = flow.find(
      (item) => item.phase === 3 && item.step >= RESULT_STEP_BY_PHASE[3],
    );
    return next
      ? { kind: "step", phase: next.phase, step: next.step }
      : current;
  }
  const next =
    current.kind === "lobby"
      ? flow[0]
      : flow.find(
          (item) =>
            item.phase > current.phase ||
            (item.phase === current.phase && item.step > current.step),
        );
  return next ? { kind: "step", phase: next.phase, step: next.step } : current;
}

export function isFreeBoard(
  phase: RoomPhase,
): phase is Extract<RoomPhase, { kind: "free" }> {
  return phase.kind === "free";
}

// 付箋が属するフェーズ。フリーボードの付箋はアイデアのフェーズ（3）に置く。
// 開始待ちは付箋を持たない。
export function notePhaseOf(phase: RoomPhase): 1 | 2 | 3 | null {
  if (phase.kind === "step") return phase.phase;
  if (phase.kind === "free") return 3;
  return null;
}

export function isLobby(
  phase: RoomPhase,
): phase is Extract<RoomPhase, { kind: "lobby" }> {
  return phase.kind === "lobby";
}

// 今のステップの識別子（ADR 0045）。時間配分・進行ガイド・既読などを引く鍵。
// 添えない進行状態（並べ替えていないルーム）は、今と同じ位置の鍵（"1-3"）を使う。
export function stepIdOf(phase: {
  phase: number;
  step: number;
  stepId?: string;
}): string {
  return phase.stepId ?? `${phase.phase}-${phase.step}`;
}

// 今のステップの種類。開始待ち・フリーボードは null。判定は位置でなくこの種類で行う（ADR 0045）。
export function stepKindOf(phase: RoomPhase): StepKind | null {
  if (phase.kind !== "step") return null;
  return phase.stepKind ?? stepKindAt(phase.phase, phase.step);
}

function isStepKind(phase: RoomPhase, kind: StepKind): boolean {
  return stepKindOf(phase) === kind;
}

// 書くステップ。個人執筆中は共有付箋を記録として凍結し、本人の
// private 付箋だけを変更できるよう、Worker の認可と進行処理で共有する。
export function isPersonalWritingStep(phase: RoomPhase): boolean {
  return isStepKind(phase, "write");
}

// 共有のステップ（発表順に共有する）。
export function isSharingStep(phase: RoomPhase): boolean {
  return isStepKind(phase, "share");
}

// 整理（グループ化）のステップ。AI の整理と、近さでのまとめ直しを使う。並べ替えたルーム
// （ADR 0045）では問いのフェーズにも置け、そのフェーズの付箋をまとめる。アイデアのフェーズは
// 共有から先の付箋が2軸の上（0〜100 の座標）にあり、近さでまとめられないので使わない
// （一覧で注意を出す）。
export function isGroupingStep(phase: RoomPhase): boolean {
  return (
    phase.kind === "step" && phase.phase !== 3 && isStepKind(phase, "group")
  );
}

// アイデアのフェーズの共有。付箋を2軸の上で分類しながら共有する。
export function isIdeaSharingStep(phase: RoomPhase): boolean {
  return (
    phase.kind === "step" && phase.phase === 3 && isStepKind(phase, "share")
  );
}

// アイデアのフェーズの決定。成果を公開できる。
export function isIdeaDecisionStep(phase: RoomPhase): boolean {
  return phase.kind === "step" && phase.phase === 3 && isResultStep(phase);
}

// 2軸（価値×実現のしやすさで評価する）のステップ。並べ替えたルーム（ADR 0045）では
// アイデアのフェーズの外にも置け、そのフェーズの付箋を2軸の上で並べる。
export function isIdeaMappingStep(phase: RoomPhase): boolean {
  return isStepKind(phase, "map");
}

export function isPhaseStep(
  phase: RoomPhase,
  expectedPhase: number,
  expectedStep: number,
): boolean {
  if (phase.kind !== "step" || phase.phase !== expectedPhase) return false;
  // 並べ替えた流れでは、位置でなく添えた種類から既定のステップを引いて比べる（ADR 0045）。
  return phase.stepKind !== undefined
    ? defaultStepNumberOf({ ...phase, stepKind: phase.stepKind }) ===
        expectedStep
    : phase.step === expectedStep;
}

export function isVotingStep(phase: RoomPhase): boolean {
  return isStepKind(phase, "vote");
}

// 課題・問いの共有（アイデアの共有は2軸の上で分類するので、発表者の画面に合わせない）。
export function isPresenterViewFollowStep(phase: RoomPhase): boolean {
  return (
    phase.kind === "step" && phase.phase !== 3 && isStepKind(phase, "share")
  );
}

// リアルタイムカーソルは共有作業中だけ扱う。書くステップは個人執筆、
// 投票 Step は他者の動きによる同調を避けるステルス投票なので共有しない。
export function isCursorSharingAllowed(phase: RoomPhase): boolean {
  return (
    phase.kind === "step" &&
    !isPersonalWritingStep(phase) &&
    !isVotingStep(phase)
  );
}

// 書く・共有を終えて整理から先のステップ（整理・投票・決定）。グループの枠を出す。
// 並べていないルームは課題のフェーズだけ。並べ替えたルーム（種類を添える、ADR 0045）は、
// グループ化を置いたほかのフェーズでも出す（グループの無いフェーズでは枠が無いだけ）。
export function isAtOrAfterGroupingStep(phase: RoomPhase): boolean {
  const kind = stepKindOf(phase);
  return (
    phase.kind === "step" &&
    (phase.phase === 1 || phase.stepKind !== undefined) &&
    (kind === "group" || kind === "vote" || kind === "decide")
  );
}

export function isPublishAllowedStep(phase: RoomPhase): boolean {
  return phase.kind === "step" && !isPersonalWritingStep(phase);
}

export function isResultStep(phase: RoomPhase): boolean {
  return isStepKind(phase, "decide");
}

// アイデアのフェーズの、書く・共有のステップ。
export function isIdeaSupportAvailableStep(phase: RoomPhase): boolean {
  const kind = stepKindOf(phase);
  return (
    phase.kind === "step" &&
    phase.phase === 3 &&
    (kind === "write" || kind === "share")
  );
}

// 共有・整理・2軸からだけ、同じフェーズの個人作業へ戻れる（投票・決定からは戻らない）。
export function isRestartWritingAllowedStep(phase: RoomPhase): boolean {
  const kind = stepKindOf(phase);
  return kind === "share" || kind === "group" || kind === "map";
}
