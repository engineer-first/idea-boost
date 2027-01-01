import { hasFlowStepOfKind } from "../../contracts/flow-steps";
import { isLobby, VOTING_STEP_BY_PHASE } from "../../contracts/phase";
import {
  SKIPPABLE_STEP_KEYS,
  type SkippedSteps,
  SkippedStepsSchema,
} from "../../contracts/skipped-steps";
import {
  clearArrangedFlowSteps,
  getFlowSteps,
  hasArrangedFlowSteps,
} from "./flow-steps";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";

// 外したステップを、ステップの順に並べて返す。
export function getSkippedSteps(sql: SqlStorage): SkippedSteps {
  const stored = new Set(
    sql
      .exec("SELECT step_key FROM skipped_steps")
      .toArray()
      .map((row) => String(row.step_key)),
  );
  return SkippedStepsSchema.parse(
    SKIPPABLE_STEP_KEYS.filter((key) => stored.has(key)),
  );
}

// 開始待ちで、そのフェーズの投票を外したか。投票のやり直しと、決定の票の記録に使う。
export function isVotingSkipped(sql: SqlStorage, phase: number): boolean {
  if (phase !== 1 && phase !== 2 && phase !== 3) return false;
  // 並べ替えたルームは、そのフェーズに投票のステップが無ければ外したとみなす。
  if (hasArrangedFlowSteps(sql))
    return !hasFlowStepOfKind(getFlowSteps(sql), phase, "vote");
  const votingStep = `${phase}-${VOTING_STEP_BY_PHASE[phase]}`;
  return getSkippedSteps(sql).some((key) => key === votingStep);
}

// 外すステップは、開始待ちの間に在籍する参加者全員が同じ権限で変える
// （ホストなし、ADR 0025）。始まった後は進む先が変わるため変えない。
export const skippedStepsHandlers: MessageHandlers<"room:skipped-steps"> = {
  "room:skipped-steps": (ctx, message) => {
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !isLobby(getPhase(ctx.sql))
    ) {
      replyForbidden(ctx);
      return;
    }
    ctx.storage.transactionSync(() => {
      ctx.sql.exec("DELETE FROM skipped_steps");
      for (const key of message.skippedSteps)
        ctx.sql.exec("INSERT INTO skipped_steps(step_key) VALUES(?)", key);
    });
    clearArrangedFlowSteps(ctx, message.operationId);
    ctx.broadcaster.broadcastToAll({
      type: "room:skipped-steps-changed",
      skippedSteps: getSkippedSteps(ctx.sql),
      operationId: message.operationId,
    });
  },
};
