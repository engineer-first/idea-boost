// 採用と取消の認可・永続化・全員配信。現在の決定ステップでだけ選び直せる。
import { isResultStep, type RoomPhase } from "../../contracts/phase";
import { clearDecision, getDecision, setDecision } from "./decisions";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { requireNoteInCurrentPhase } from "./notes";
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
    if (!isOutcomePhase(phase) || !getDecision(ctx.sql, 3)) {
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

// 成果を残せるのは、アイデアを決める 3-5 と、決めたアイデアのあるフリーボード。
export function isOutcomePhase(phase: RoomPhase): boolean {
  return (
    phase.kind === "free" ||
    (phase.kind === "step" && phase.phase === 3 && isResultStep(phase))
  );
}
