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
    // hold を送らない画面（使う既定・ペンしか知らない古い画面）は、今の設定を変えない。
    const hold =
      message.features.hold === undefined
        ? getBoardFeatures(ctx.sql).hold !== false
        : message.features.hold;
    // branch も同じく、送らない画面は今の設定を変えない。
    const branch =
      message.features.branch === undefined
        ? getBoardFeatures(ctx.sql).branch !== false
        : message.features.branch;
    // grouping も同じく、送らない画面は今の設定を変えない。
    const grouping =
      message.features.grouping === undefined
        ? getBoardFeatures(ctx.sql).grouping !== false
        : message.features.grouping;
    // autoLayout も同じく、送らない画面は今の設定を変えない。
    const autoLayout =
      message.features.autoLayout === undefined
        ? getBoardFeatures(ctx.sql).autoLayout === true
        : message.features.autoLayout;
    // 確定（groupingEditable）も同じく、送らない画面は今の設定を変えない。
    const groupingEditable =
      message.features.groupingEditable === undefined
        ? getBoardFeatures(ctx.sql).groupingEditable !== false
        : message.features.groupingEditable;
    ctx.sql.exec(
      "INSERT INTO board_features(id, pen, hold, branch, grouping, auto_layout, grouping_editable) VALUES(1, ?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(id) DO UPDATE SET pen = excluded.pen, hold = excluded.hold, branch = excluded.branch, grouping = excluded.grouping, auto_layout = excluded.auto_layout, grouping_editable = excluded.grouping_editable",
      message.features.pen ? 1 : 0,
      hold ? 1 : 0,
      branch ? 1 : 0,
      grouping ? 1 : 0,
      autoLayout ? 1 : 0,
      groupingEditable ? 1 : 0,
    );
    ctx.broadcaster.broadcastToAll({
      type: "room:board-features-changed",
      features: getBoardFeatures(ctx.sql),
      operationId: message.operationId,
    });
  },
};
