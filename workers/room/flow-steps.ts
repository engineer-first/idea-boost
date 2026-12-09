// ルームごとのステップの並び（ADR 0045）。並べ替えていないルームは行を持たず、外したステップと
// 始めるフェーズから今と同じ並びとして読む。並べ替えたルームでは、進行状態に今のステップの種類を添え、
// 判定を種類で行う（contracts/phase.ts の stepKindOf）。
import {
  type FlowStepItem,
  FlowStepsSchema,
  readFlowSteps,
  withStepKind,
} from "../../contracts/flow-steps";
import {
  isLobby,
  PHASE_STEP_COUNTS,
  type RoomPhase,
} from "../../contracts/phase";
import {
  PHASE_NUMBERS,
  type PhaseNumber,
  ROOM_FLOW,
  type StepKind,
} from "../../contracts/room-flow";
import type { HandlerCtx } from "./handler-context";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase";
import { getSkippedSteps } from "./skipped-steps";
import { getStartPhase } from "./start-phase-store";

function readStoredFlowSteps(sql: SqlStorage): FlowStepItem[] | null {
  const rows = sql
    .exec("SELECT step_id, phase, kind FROM flow_steps ORDER BY position")
    .toArray();
  if (rows.length === 0) return null;
  const parsed = FlowStepsSchema.safeParse(
    rows.map((row) => ({ id: row.step_id, phase: row.phase, kind: row.kind })),
  );
  // 契約が受けない並びは保存していないはず。読めなければ今と同じ並びに倒す。
  return parsed.success ? parsed.data : null;
}

export function getFlowSteps(sql: SqlStorage): FlowStepItem[] {
  return readFlowSteps({
    steps: readStoredFlowSteps(sql) ?? undefined,
    skippedSteps: getSkippedSteps(sql),
    startPhase: getStartPhase(sql),
  });
}

// 並べ替えた並びを持つルームか。持たないルームは今と同じ固定の並びの位置で判定する。
export function hasArrangedFlowSteps(sql: SqlStorage): boolean {
  return readStoredFlowSteps(sql) !== null;
}

// 保存した進行状態を読む。並べ替えたルームは、並びに無い位置を開始待ちへ倒し（進行を勝手に
// 進めない側）、その位置のステップの種類を添える。並べ替えていないルームは今と同じく、
// 固定の並びの各フェーズのステップ数を超える位置だけを開始待ちへ倒し、種類は添えない。
export function resolveFlowPhase(sql: SqlStorage, phase: RoomPhase): RoomPhase {
  if (phase.kind !== "step") return phase;
  const stored = readStoredFlowSteps(sql);
  if (!stored)
    return phase.step <= PHASE_STEP_COUNTS[phase.phase]
      ? phase
      : { kind: "lobby" };
  const resolved = withStepKind(phase, stored);
  return resolved.kind === "step" && resolved.stepKind
    ? resolved
    : { kind: "lobby" };
}

// 外すステップ・始めるフェーズを選び直したら、並べ替えをやめて今と同じ並びに戻し、
// 並べ替えていないルームでも変わった並びを全員へ配る（画面は届いた並びをそのまま描く）。
export function clearArrangedFlowSteps(
  ctx: Pick<HandlerCtx, "sql" | "broadcaster">,
  operationId: string,
): void {
  if (hasArrangedFlowSteps(ctx.sql)) ctx.sql.exec("DELETE FROM flow_steps");
  ctx.broadcaster.broadcastToAll({
    type: "room:flow-steps-changed",
    steps: getFlowSteps(ctx.sql),
    operationId,
  });
}

// 段階的な導入（ADR 0045）：時間配分・決定の持ち越し・完了・票をステップ単位で扱う受け口が
// そろうまで、今の受け口で最後まで進められる並びだけを受け付ける。
// - 通るフェーズは、始めるフェーズから最後（アイデア）までのすべて（課題から／アイデアから）
// - 各フェーズは既定のステップ数まで、そのフェーズにある種類だけを重ねずに置き、書く→共有→…→決定の順に外せない3つを持つ
//   （決定の候補は共有した付箋なので、書く・共有が決定より前に無いと進めなくなる）
// 受け口をそろえる PR で、この制限を外す。
function isSupportedArrangement(
  steps: readonly FlowStepItem[],
  startPhase: PhaseNumber,
): boolean {
  return PHASE_NUMBERS.every((phase) => {
    const kinds = steps
      .filter((step) => step.phase === phase)
      .map((step) => step.kind);
    if (phase < startPhase) return kinds.length === 0;
    return (
      kinds.length > 0 &&
      kinds.length <= PHASE_STEP_COUNTS[phase] &&
      new Set(kinds).size === kinds.length &&
      kinds.every((kind) =>
        (ROOM_FLOW[phase] as readonly StepKind[]).includes(kind),
      ) &&
      kinds[0] === "write" &&
      kinds[1] === "share" &&
      kinds.at(-1) === "decide"
    );
  });
}

// 並びは、開始待ちの間に在籍する参加者全員が同じ権限で変える（ホストなし、ADR 0025）。
// 始まった後は進む先が変わるため変えない。
export const flowStepsHandlers: MessageHandlers<"room:flow-steps"> = {
  "room:flow-steps": (ctx, message) => {
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !isLobby(getPhase(ctx.sql)) ||
      !isSupportedArrangement(message.steps, getStartPhase(ctx.sql))
    ) {
      replyForbidden(ctx);
      return;
    }
    ctx.storage.transactionSync(() => {
      ctx.sql.exec("DELETE FROM flow_steps");
      for (const [position, step] of message.steps.entries())
        ctx.sql.exec(
          "INSERT INTO flow_steps(position, step_id, phase, kind) VALUES(?, ?, ?, ?)",
          position,
          step.id,
          step.phase,
          step.kind,
        );
    });
    ctx.broadcaster.broadcastToAll({
      type: "room:flow-steps-changed",
      steps: getFlowSteps(ctx.sql),
      operationId: message.operationId,
    });
  },
};
