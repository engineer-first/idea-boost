import { isLobby } from "../../contracts/phase";
import { clearArrangedFlowSteps } from "./flow-steps";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";
import { getStartPhase } from "./start-phase-store";

// 始めるフェーズは、開始待ちの間に在籍する参加者全員が同じ権限で選ぶ（ホストなし、ADR 0025）。
// 始まった後は進む先が変わるため変えない。
export const startPhaseHandlers: MessageHandlers<"room:start-phase"> = {
  "room:start-phase": (ctx, message) => {
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !isLobby(getPhase(ctx.sql))
    ) {
      replyForbidden(ctx);
      return;
    }
    ctx.sql.exec(
      "INSERT INTO start_phase(id, phase) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET phase = excluded.phase",
      message.startPhase,
    );
    clearArrangedFlowSteps(ctx, message.operationId);
    ctx.broadcaster.broadcastToAll({
      type: "room:start-phase-changed",
      startPhase: getStartPhase(ctx.sql),
      operationId: message.operationId,
    });
  },
};
