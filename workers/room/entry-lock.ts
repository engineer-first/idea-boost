import type { MessageHandlers } from "./handler-context";

export function isEntryLocked(sql: SqlStorage): boolean {
  return (
    sql.exec("SELECT 1 FROM room_entry_lock WHERE id=1").toArray().length > 0
  );
}

// 入室の締め切りは、在籍する参加者全員が同じ権限で切り替える（ホストなし、ADR 0025）。
// 認証・在籍・完了・期限のガードは RoomDO の共通入口で適用する。
// 進行（課題→問い→アイデア→投票）には触れない。
export const entryLockHandlers: MessageHandlers<"room:entry-lock"> = {
  "room:entry-lock": (ctx, message) => {
    if (ctx.authorizeMutation?.() === false) {
      ctx.broadcaster.authorize(ctx.ws);
      return;
    }
    if (message.locked)
      ctx.sql.exec(
        "INSERT INTO room_entry_lock(id,locked_at) VALUES(1,?) ON CONFLICT(id) DO NOTHING",
        Date.now(),
      );
    else ctx.sql.exec("DELETE FROM room_entry_lock");
    ctx.broadcaster.broadcastToAll({
      type: "room:entry-lock-changed",
      locked: message.locked,
      operationId: message.operationId,
    });
  },
};
