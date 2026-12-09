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
    if (decisionPhase === null) {
      replyForbidden(ctx);
      return;
    }
    // ほかの人が決めた直後に遅れて届いた注目は、送った人が何もしていなくても起きる行き違い。
    // 決めた時点で全員の注目は外してあるので、断りを返さず捨てる。
    if (getDecision(ctx.sql, decisionPhase)) return;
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
