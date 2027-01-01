import { removeAiSeat } from "./ai-seats";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { isMember } from "./members";

/** 外せたら true。対象は在籍者か、参加者一覧に並ぶ AI の席（ADR 0055）。付箋・票はどちらも残す。 */
function removeTarget(ctx: HandlerCtx, targetId: string): boolean {
  // 認可と削除は、同じDOイベント内で同期的に完結する。未接続のメンバーも対象とし、
  // 付箋・票・色の履歴は通常退出と同様に保持する。
  if (!isMember(ctx.sql, targetId))
    return removeAiSeat(ctx.sql, ctx.broadcaster, targetId);
  if (!ctx.leaveMember) return false;
  ctx.leaveMember(targetId, ctx.userId);
  return true;
}

export const memberRemovalHandlers: MessageHandlers<"member:remove"> = {
  "member:remove": (ctx, message) => {
    const removed =
      isMember(ctx.sql, ctx.userId) &&
      !isRoomClosed(ctx.sql) &&
      message.targetUserId !== ctx.userId &&
      removeTarget(ctx, message.targetUserId);
    if (!removed) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message:
          "メンバーを外せませんでした。進行処理が終わってから、現在のメンバーを選び直してください。",
      });
      return;
    }
    ctx.reply({
      type: "member:removed",
      targetUserId: message.targetUserId,
      operationId: message.operationId,
    });
  },
};
