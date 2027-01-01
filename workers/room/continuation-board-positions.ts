// 続きのキャンバスに出す、元の成果の AI と PRD のカード（ADR 0059）と、まとめマップ・次に試すことの札の盤面の位置。
// 中身は元の成果の RoomDO にあり、ここは位置だけを持つ。元の成果のカードの x・y は書き換えない。
// 動かせるのは、続きのルームのフリーボードの在籍者だけ。
import {
  GRAPH_CARD_POSITIONS_MAX,
  type GraphCardPosition,
  OutcomeItemKeySchema,
  type OutcomeItemPosition,
} from "../../contracts/canvas-continuation";
import { isContinuationRoom } from "./canvas-continuation";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";

const GRAPH_REF_PREFIX = "graph:";

export function readGraphPositions(sql: SqlStorage): GraphCardPosition[] {
  return sql
    .exec<{ ref: string; x: number; y: number }>(
      "SELECT ref, x, y FROM continuation_board_positions WHERE ref LIKE 'graph:%' ORDER BY updated_at, ref",
    )
    .toArray()
    .map((row) => ({
      cardId: row.ref.slice(GRAPH_REF_PREFIX.length),
      x: row.x,
      y: row.y,
    }));
}

/** snapshot に入れる位置。続きのルームのフリーボードでなければ undefined。 */
export function graphPositionsForSnapshot(
  sql: SqlStorage,
): GraphCardPosition[] | undefined {
  if (!isContinuationRoom(sql) || getPhase(sql).kind !== "free")
    return undefined;
  return readGraphPositions(sql);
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

/**
 * まだ覚えていないカードを覚える前に、上限に届いていれば、動かした時刻のいちばん古い位置を消す。
 * カードが元の成果にあるかはここでは確かめない（別の DO）ので、でたらめな ID で埋められても
 * 新しいカードを動かせなくならないようにする。消したカードは決めた式の位置に戻るだけ。
 */
function makeRoom(sql: SqlStorage, ref: string): void {
  const known = sql
    .exec("SELECT 1 FROM continuation_board_positions WHERE ref = ?", ref)
    .toArray().length;
  if (known) return;
  const count = Number(
    sql
      .exec<{ count: number }>(
        "SELECT COUNT(*) AS count FROM continuation_board_positions WHERE ref LIKE 'graph:%'",
      )
      .one().count,
  );
  if (count < GRAPH_CARD_POSITIONS_MAX) return;
  sql.exec(
    "DELETE FROM continuation_board_positions WHERE ref IN (SELECT ref FROM continuation_board_positions WHERE ref LIKE 'graph:%' ORDER BY updated_at, ref LIMIT ?)",
    count - GRAPH_CARD_POSITIONS_MAX + 1,
  );
}

export const graphPositionHandlers: MessageHandlers<"graph-card:move"> = {
  "graph-card:move": (ctx, message) => {
    const ref = `${GRAPH_REF_PREFIX}${message.cardId}`;
    if (!canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    makeRoom(ctx.sql, ref);
    ctx.sql.exec(
      "INSERT INTO continuation_board_positions(ref, x, y, updated_at) VALUES(?, ?, ?, ?) ON CONFLICT(ref) DO UPDATE SET x = excluded.x, y = excluded.y, updated_at = excluded.updated_at",
      ref,
      message.x,
      message.y,
      Date.now(),
    );
    const position = { cardId: message.cardId, x: message.x, y: message.y };
    ctx.broadcaster.broadcastGroup(
      { type: "graph-card:moved", position },
      (viewerId) => isMember(ctx.sql, viewerId),
    );
  },
};

const OUTCOME_REF_PREFIX = "outcome:";

export function readOutcomeItemPositions(
  sql: SqlStorage,
): OutcomeItemPosition[] {
  return sql
    .exec<{ ref: string; x: number; y: number }>(
      "SELECT ref, x, y FROM continuation_board_positions WHERE ref LIKE 'outcome:%' ORDER BY ref",
    )
    .toArray()
    .flatMap((row) => {
      const item = OutcomeItemKeySchema.safeParse(
        row.ref.slice(OUTCOME_REF_PREFIX.length),
      );
      return item.success ? [{ item: item.data, x: row.x, y: row.y }] : [];
    });
}

/** snapshot に入れる成果の札の位置。続きのルームのフリーボードでなければ undefined。 */
export function outcomeItemPositionsForSnapshot(
  sql: SqlStorage,
): OutcomeItemPosition[] | undefined {
  if (!isContinuationRoom(sql) || getPhase(sql).kind !== "free")
    return undefined;
  return readOutcomeItemPositions(sql);
}

// 札は決まった 2 枚だけなので、上限で消す必要はない。
export const outcomeItemPositionHandlers: MessageHandlers<"outcome-item:move"> =
  {
    "outcome-item:move": (ctx, message) => {
      if (!canEdit(ctx)) {
        replyForbidden(ctx);
        return;
      }
      ctx.sql.exec(
        "INSERT INTO continuation_board_positions(ref, x, y, updated_at) VALUES(?, ?, ?, ?) ON CONFLICT(ref) DO UPDATE SET x = excluded.x, y = excluded.y, updated_at = excluded.updated_at",
        `${OUTCOME_REF_PREFIX}${message.item}`,
        message.x,
        message.y,
        Date.now(),
      );
      const position = { item: message.item, x: message.x, y: message.y };
      ctx.broadcaster.broadcastGroup(
        { type: "outcome-item:moved", position },
        (viewerId) => isMember(ctx.sql, viewerId),
      );
    },
  };
