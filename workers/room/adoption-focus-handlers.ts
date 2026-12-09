// 採用選択中の一時フォーカス。永続化せず SocketAttachment にだけ保持し、
// RoomDO が在籍・現在ステップ・候補妥当性を毎回再検証する。
import { isResultStep } from "../../contracts/phase";
import { getDecision } from "./decisions";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { requireNoteInCurrentPhase } from "./notes";
import { getPhase } from "./phase";

export const adoptionFocusHandlers: MessageHandlers<"adoption-focus:update"> = {
  "adoption-focus:update": (ctx, message) => {
    // null は遅れて届いても安全な解除操作なので、ステップに関係なく受理する。
    if (message.noteId === null) {
      if (ctx.broadcaster.setAdoptionFocus(ctx.ws, null)) {
        ctx.broadcaster.broadcastToAll({
          type: "adoption-focus:updated",
          noteId: null,
        });
      }
      return;
    }

    // フリーボードの決定は、誰でもいつでも入れるモードで付箋を押して選ぶ（アイデアのフェーズ 3 の決定として残す）。
    // 押す前に見ている付箋を全員に見せるのも、本流の決定のステップと同じく受ける。
    const phase = getPhase(ctx.sql);
    const decisionPhase =
      phase.kind === "free"
        ? 3
        : phase.kind === "step" && isResultStep(phase)
          ? phase.phase
          : null;
    if (decisionPhase === null || getDecision(ctx.sql, decisionPhase)) {
      replyForbidden(ctx);
      return;
    }
    const note = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!note) return;
    if (note.visibility !== "shared" || note.excluded) {
      replyForbidden(ctx);
      return;
    }

    ctx.broadcaster.setAdoptionFocus(ctx.ws, message.noteId);
    ctx.broadcaster.broadcastToAll({
      type: "adoption-focus:updated",
      noteId: message.noteId,
    });
  },
};
