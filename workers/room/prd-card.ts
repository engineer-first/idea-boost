// 続きのキャンバスの PRD の札（ADR 0052）。中身は元の成果の PRD で、ここは位置と幅だけを持つ。
// 置ける・動かせる・幅を変えられるのは、続きのルームのフリーボードの在籍者だけ。1 つの盤面に 1 枚。
import {
  PRD_CARD_MAX_WIDTH,
  PRD_CARD_MIN_WIDTH,
  type PrdCard,
} from "../../contracts/canvas-continuation";
import { isContinuationRoom } from "./canvas-continuation";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";

export function readPrdCard(sql: SqlStorage): PrdCard | null {
  const row = sql
    .exec<{ x: number; y: number }>(
      "SELECT x, y FROM continuation_prd_card WHERE id = 1",
    )
    .toArray()[0];
  return row ? { x: row.x, y: row.y } : null;
}

/** 角を引いて変えた幅。変えていない札・札が無いときは undefined。 */
function readPrdCardWidth(sql: SqlStorage): number | undefined {
  const width = sql
    .exec<{ width: number | null }>(
      "SELECT width FROM continuation_prd_card WHERE id = 1",
    )
    .toArray()[0]?.width;
  // 範囲の外の値は配らない（受け取る画面が入室時の状態ごと読めなくなる）。
  return typeof width === "number" &&
    width >= PRD_CARD_MIN_WIDTH &&
    width <= PRD_CARD_MAX_WIDTH
    ? width
    : undefined;
}

/**
 * snapshot に入れる札と幅。続きのルームのフリーボードでなければ何も入れない。
 * 幅は札とは別の項目にする（幅を知らない前の版の画面が、札の位置を今までどおり読める）。
 */
export function prdCardForSnapshot(sql: SqlStorage): {
  prdCard?: PrdCard | null;
  prdCardWidth?: number;
} {
  if (!isContinuationRoom(sql) || getPhase(sql).kind !== "free") return {};
  const prdCard = readPrdCard(sql);
  const prdCardWidth = prdCard ? readPrdCardWidth(sql) : undefined;
  return prdCardWidth === undefined ? { prdCard } : { prdCard, prdCardWidth };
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
    // 幅は変えない（画面は持っている幅を保つ）。
    broadcast(ctx, { x: message.x, y: message.y });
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
    const card = { x: message.x, y: message.y };
    ctx.broadcaster.broadcastGroup(
      { type: "prd-card:resized", card, width: message.width },
      (viewerId) => isMember(ctx.sql, viewerId),
    );
    // 幅を知らない前の版の画面は上の知らせを読み飛ばすので、位置は今までの形でも配る。
    broadcast(ctx, card);
  },
};
