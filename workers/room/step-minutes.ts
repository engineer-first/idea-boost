import { isLobby } from "../../contracts/phase";
import {
  type StepMinutesMap,
  StepMinutesMapSchema,
} from "../../contracts/step-minutes";
import { getFlowSteps } from "./flow-steps";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";

export function getStepMinutes(sql: SqlStorage): StepMinutesMap {
  const rows = sql.exec("SELECT step, minutes FROM step_minutes").toArray();
  return StepMinutesMapSchema.parse(
    Object.fromEntries(rows.map((row) => [row.step, row.minutes])),
  );
}

// 共有ステップの時間は発表者全員の分。待機室の既定 6 分で 1 人 3 分になる比を保つ。
export const SHARING_TURN_MS_PER_STEP_MINUTE = 30_000;

// ステップの目安の時間は、開始待ちの間に在籍する参加者全員が同じ権限で変える
// （ホストなし、ADR 0025）。始まった後は進行中のタイマーと食い違うため変えない。
export const stepMinutesHandlers: MessageHandlers<"room:step-minutes"> = {
  "room:step-minutes": (ctx, message) => {
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !isLobby(getPhase(ctx.sql))
    ) {
      replyForbidden(ctx);
      return;
    }
    // 足したステップ（"x" の識別子、ADR 0045）は、いまの並びにあるものだけ時間を持てる。
    // 並びから外した足したステップの時間はここで消し、行が増え続けないようにする。
    const added = new Set(
      getFlowSteps(ctx.sql)
        .map((item) => item.id)
        .filter((id) => id.startsWith("x")),
    );
    if (message.step.startsWith("x") && !added.has(message.step)) {
      replyForbidden(ctx);
      return;
    }
    for (const row of ctx.sql
      .exec("SELECT step FROM step_minutes WHERE step LIKE 'x%'")
      .toArray())
      if (!added.has(String(row.step)))
        ctx.sql.exec("DELETE FROM step_minutes WHERE step=?", row.step);
    ctx.sql.exec(
      "INSERT INTO step_minutes(step,minutes) VALUES(?,?) ON CONFLICT(step) DO UPDATE SET minutes=excluded.minutes",
      message.step,
      message.minutes,
    );
    ctx.broadcaster.broadcastToAll({
      type: "room:step-minutes-changed",
      stepMinutes: getStepMinutes(ctx.sql),
      operationId: message.operationId,
    });
  },
};
