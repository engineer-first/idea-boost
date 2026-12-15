// 続きのキャンバスの PRD の札（ADR 0052）。中身は元の成果の PRD で、ここは位置と幅だけを持つ。
// 置ける・動かせる・幅を変えられるのは、続きのルームのフリーボードの在籍者だけ。1 つの盤面に 1 枚。
import type { PrdCard } from "../../contracts/canvas-continuation";
import { isContinuationRoom } from "./canvas-continuation";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase";

export function readPrdCard(sql: SqlStorage): PrdCard | null {
  const row = sql
    .exec<{ x: number; y: number; width: number | null }>(
      "SELECT x, y, width FROM continuation_prd_card WHERE id = 1",
    )
    .toArray()[0];
  if (!row) return null;
  // 幅を変えていない札は幅を付けない（幅を知らない前の版の画面でも読める形のまま）。
  return row.width === null
    ? { x: row.x, y: row.y }
    : { x: row.x, y: row.y, width: row.width };
}

/** snapshot に入れる札。続きのルームのフリーボードでなければ undefined。 */
export function prdCardForSnapshot(
  sql: SqlStorage,
): PrdCard | null | undefined {
  if (!isContinuationRoom(sql) || getPhase(sql).kind !== "free")
    return undefined;
  return readPrdCard(sql);
}

function canEdit(ctx: HandlerCtx): boolean {
  return (
    ctx.authorizeMutation?.() !== false &&
    isMember(ctx.sql, ctx.userId) &&
    isContinuationRoom(ctx.sql) &&
    !isRoomClosed(ctx.sql) &&
    getPhase(ctx.sql).kind === "free"
  );
}

function broadcast(ctx: HandlerCtx, card: PrdCard): void {
  ctx.broadcaster.broadcastGroup(
    { type: "prd-card:updated", card },
    (viewerId) => isMember(ctx.sql, viewerId),
  );
}

export const prdCardHandlers: MessageHandlers<
  "prd-card:place" | "prd-card:move" | "prd-card:resize"
> = {
  "prd-card:place": (ctx, message) => {
    if (!canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    const current = readPrdCard(ctx.sql);
    if (current) {
      // もう札があれば置き直さず、押した人へ今の札を返す（そこへ移動して見せる）。
      ctx.reply({ type: "prd-card:updated", card: current });
      return;
    }
    ctx.sql.exec(
      "INSERT INTO continuation_prd_card(id, x, y, updated_at) VALUES(1, ?, ?, ?)",
      message.x,
      message.y,
      Date.now(),
    );
    broadcast(ctx, { x: message.x, y: message.y });
  },
  "prd-card:move": (ctx, message) => {
    if (!canEdit(ctx) || !readPrdCard(ctx.sql)) {
      replyForbidden(ctx);
      return;
    }
    ctx.sql.exec(
      "UPDATE continuation_prd_card SET x = ?, y = ?, updated_at = ? WHERE id = 1",
      message.x,
      message.y,
      Date.now(),
    );
    const moved = readPrdCard(ctx.sql);
    if (moved) broadcast(ctx, moved);
  },
  "prd-card:resize": (ctx, message) => {
    if (!canEdit(ctx) || !readPrdCard(ctx.sql)) {
      replyForbidden(ctx);
      return;
    }
    ctx.sql.exec(
      "UPDATE continuation_prd_card SET x = ?, y = ?, width = ?, updated_at = ? WHERE id = 1",
      message.x,
      message.y,
      message.width,
      Date.now(),
    );
    broadcast(ctx, { x: message.x, y: message.y, width: message.width });
  },
};
