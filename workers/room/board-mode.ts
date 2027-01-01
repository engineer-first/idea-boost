import { isLobby } from "../../contracts/phase";
import { getBoardMode } from "./board-mode-store";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";

// 進め方は、開始待ちの間に在籍する参加者全員が同じ権限で選ぶ（ホストなし、ADR 0025）。
// 始まった後は板の作りが変わるため変えない。
export const boardModeHandlers: MessageHandlers<"room:board-mode"> = {
  "room:board-mode": (ctx, message) => {
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !isLobby(getPhase(ctx.sql))
    ) {
      replyForbidden(ctx);
      return;
    }
    ctx.sql.exec(
      "INSERT INTO board_mode(id, mode) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET mode = excluded.mode",
      message.boardMode,
    );
    ctx.broadcaster.broadcastToAll({
      type: "room:board-mode-changed",
      boardMode: getBoardMode(ctx.sql),
      operationId: message.operationId,
    });
  },
};
