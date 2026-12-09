// 採用と取消の認可・永続化・全員配信。現在の決定ステップでだけ選び直せる。

import { listOrderedFlowSteps } from "../../contracts/flow-steps";
import {
  isIdeaDecisionStep,
  isResultStep,
  type RoomPhase,
} from "../../contracts/phase";
import { clearDecision, getDecision, setDecision } from "./decisions";
import { getFlowSteps, hasArrangedFlowSteps } from "./flow-steps";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { hasCandidateNotes, requireNoteInCurrentPhase } from "./notes";
import { discardPrivateNotes, getPhase } from "./phase";

export const decisionHandlers: MessageHandlers<
  "note:decide" | "decision:clear" | "outcome:publish"
> = {
  "note:decide": (ctx, message) => {
    const note = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!note) return;
    if (note.visibility !== "shared" || note.excluded) {
      replyForbidden(ctx);
      return;
    }

    // phase はクライアントに送らせず、RoomDO の権威状態からだけ導出する。
    // フリーボードは工程を進めずに、書いたアイデアから 1 つ決める（アイデアのフェーズ 3 の決定として残す）。
    const phase = getPhase(ctx.sql);
    if (phase.kind !== "step" && phase.kind !== "free") {
      replyForbidden(ctx);
      return;
    }
    const decisionPhase = phase.kind === "free" ? 3 : phase.phase;

    if (ctx.broadcaster.retireAllAdoptionFocus()) {
      ctx.broadcaster.broadcastToAll({
        type: "adoption-focus:updated",
        noteId: null,
      });
    }

    ctx.storage.transactionSync(() => {
      setDecision(
        ctx.sql,
        decisionPhase,
        message.noteId,
        ctx.userId,
        note.content,
      );
    });
    ctx.broadcaster.retireAllActiveDrags();
    if (decisionPhase === 3) ctx.refreshSnapshots();
    ctx.broadcaster.broadcastToAll({
      type: "decision:updated",
      decision: {
        phase: decisionPhase,
        noteId: message.noteId,
        decidedBy: ctx.userId,
      },
    });
  },
  "decision:clear": (ctx, message) => {
    const phase = getPhase(ctx.sql);
    if (
      !isMember(ctx.sql, ctx.userId) ||
      !(phase.kind === "free" || (phase.kind === "step" && isResultStep(phase)))
    ) {
      replyForbidden(ctx);
      return;
    }
    const decisionPhase = phase.kind === "free" ? 3 : phase.phase;
    const decision = getDecision(ctx.sql, decisionPhase);
    if (decision && decision.noteId !== message.noteId) {
      replyForbidden(ctx);
      return;
    }
    // 同じ要求の二重送信は送信者へ未確定を返すだけ。別候補の決定は消さない。
    if (!decision) {
      ctx.reply({ type: "decision:updated", decision: null });
      return;
    }
    clearDecision(ctx.sql, decisionPhase);
    ctx.broadcaster.broadcastToAll({
      type: "decision:updated",
      decision: null,
    });
  },
  "outcome:publish": (ctx) => {
    const phase = getPhase(ctx.sql);
    if (!canPublishOutcome(ctx.sql, phase)) {
      replyForbidden(ctx);
      return;
    }
    const changed =
      ctx.sql
        .exec(
          "UPDATE room_state SET outcome_published = 1 WHERE id = 1 AND outcome_published = 0 RETURNING id",
        )
        .toArray().length > 0;
    if (changed) discardPrivateNotes(ctx.sql);
    const published = { type: "outcome:published", published: true } as const;
    if (changed) ctx.broadcaster.broadcastToAll(published);
    else ctx.reply(published);
  },
};

// 成果を残せるのは、アイデアを決める 3-5 と、決めたアイデアのあるフリーボード。どちらもアイデアを
// 決めてから。自由に並べたルーム（ADR 0045）は、流れの最後のステップで残せる。アイデアの決定が
// 無い並びでも完了でき、最後が候補のある決定なら決めるまで待つ。
export function canPublishOutcome(sql: SqlStorage, phase: RoomPhase): boolean {
  if (phase.kind === "free") return getDecision(sql, 3) !== null;
  if (phase.kind !== "step") return false;
  if (!hasArrangedFlowSteps(sql))
    return isIdeaDecisionStep(phase) && getDecision(sql, 3) !== null;
  const last = listOrderedFlowSteps(getFlowSteps(sql)).at(-1);
  if (!last || last.phase !== phase.phase || last.step !== phase.step)
    return false;
  return !(
    isResultStep(phase) &&
    hasCandidateNotes(sql, phase.phase) &&
    getDecision(sql, phase.phase) === null
  );
}
