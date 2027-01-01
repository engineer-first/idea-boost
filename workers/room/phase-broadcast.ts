// 工程の変更の知らせ。
import type { RoomPhase } from "../../contracts/phase";
import { getDecision } from "./decisions";
import type { HandlerCtx } from "./handler-context";
import { getRollbackTarget } from "./phase-rollback";
import { getPhaseRevision } from "./phase-store";
import { isAdditionalWriting } from "./progress-history";

// 工程が変わったことを、その時点の版と一緒に全員へ知らせる。工程を書いた後に呼ぶ。
export function broadcastPhaseUpdated(
  ctx: Pick<HandlerCtx, "sql" | "broadcaster">,
  phase: RoomPhase,
): void {
  const { group_revision, map_revision } = ctx.sql
    .exec("SELECT group_revision, map_revision FROM room_state WHERE id=1")
    .one();
  const decision =
    phase.kind === "step" ? getDecision(ctx.sql, phase.phase) : null;
  ctx.broadcaster.broadcastToAll({
    type: "phase:updated",
    groupRevision: Number(group_revision),
    mapRevision: Number(map_revision),
    phase,
    ...(isAdditionalWriting(ctx.sql, phase)
      ? { isAdditionalWriting: true }
      : {}),
    phaseRevision: getPhaseRevision(ctx.sql),
    rollbackTarget: getRollbackTarget(ctx.sql),
    ...(decision ? { decision } : {}),
  });
}
