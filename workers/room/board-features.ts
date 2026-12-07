import { isLobby } from "../../contracts/phase";
import { getBoardFeatures } from "./board-features-store";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase";

// フリーボードで使う機能は、開始待ちの間（作るときの設定）と、フリーボードの最中（その場のスイッチ）に、
// 在籍する参加者全員が同じ権限で切り替える（ホストなし、ADR 0025）。流れに沿って進めている間は変えない。
export const boardFeatureHandlers: MessageHandlers<"room:board-features"> = {
  "room:board-features": (ctx, message) => {
    const phase = getPhase(ctx.sql);
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !(isLobby(phase) || phase.kind === "free")
    ) {
      replyForbidden(ctx);
      return;
    }
    ctx.sql.exec(
      "INSERT INTO board_features(id, pen) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET pen = excluded.pen",
      message.features.pen ? 1 : 0,
    );
    ctx.broadcaster.broadcastToAll({
      type: "room:board-features-changed",
      features: getBoardFeatures(ctx.sql),
      operationId: message.operationId,
    });
  },
};
