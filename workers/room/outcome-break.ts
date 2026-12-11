// 続きのルームで、一区切りの案内（成果を開いた最初の 1 回だけ出す）を見た人を覚える。
// 人ごとに覚え、見た本人にだけ返す。元の成果には書かない。
import { isContinuationRoom } from "./canvas-continuation";
import { isRoomClosed } from "./completed-rooms";
import type { MessageHandlers } from "./handler-context";
import { isMember } from "./members";

/** 入室時の状態。続きのルームでなければ undefined。 */
export function outcomeBreakSeenFor(
  sql: SqlStorage,
  userId: string,
): boolean | undefined {
  if (!isContinuationRoom(sql)) return undefined;
  return (
    sql
      .exec("SELECT 1 FROM outcome_break_seen WHERE user_id=?", userId)
      .toArray().length > 0
  );
}

export const outcomeBreakHandlers: MessageHandlers<"outcome-break:seen"> = {
  "outcome-break:seen": (ctx) => {
    // 断っても知らせない。案内は続きのルームの中の人にしか出ない。閉じたルームは手前でも断るが、ここでも確かめる。
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !isContinuationRoom(ctx.sql) ||
      isRoomClosed(ctx.sql)
    )
      return;
    ctx.sql.exec(
      "INSERT INTO outcome_break_seen(user_id, seen_at) VALUES(?, ?) ON CONFLICT(user_id) DO NOTHING",
      ctx.userId,
      Date.now(),
    );
    ctx.reply({ type: "outcome-break:updated", seen: true });
  },
};
