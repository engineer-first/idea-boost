import { isLobby } from "../../contracts/phase";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getNoteStyle } from "./note-style-store";
import { getPhase } from "./phase-store";

// 盤面の付箋の形は、開始待ちの間に在籍する参加者全員が同じ権限で選ぶ（ホストなし、ADR 0025）。
export const noteStyleHandlers: MessageHandlers<"room:note-style"> = {
  "room:note-style": (ctx, message) => {
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !isLobby(getPhase(ctx.sql))
    ) {
      replyForbidden(ctx);
      return;
    }
    ctx.sql.exec(
      "INSERT INTO note_style(id, style) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET style = excluded.style",
      message.noteStyle,
    );
    ctx.broadcaster.broadcastToAll({
      type: "room:note-style-changed",
      noteStyle: getNoteStyle(ctx.sql),
      operationId: message.operationId,
    });
  },
};
