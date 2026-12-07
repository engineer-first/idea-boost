// フリーボードのペンの線。描き終えた線を 1 本ずつ保存し、在籍する参加者全員に届ける。
// 線は誰でも消せる（消しゴム）。誰が描いたかは取り消しのために持つが、画面には出さない。
import {
  BOARD_STROKE_LIMIT,
  type BoardStroke,
  BoardStrokeSchema,
} from "../../contracts/board-stroke";
import type { ServerMessage } from "../../contracts/room-protocol";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase";

type StrokeRow = {
  id: string;
  author_id: string;
  color: string;
  width: number;
  points_json: string;
};

export function listBoardStrokes(sql: SqlStorage): BoardStroke[] {
  return sql
    .exec<StrokeRow>(
      "SELECT id, author_id, color, width, points_json FROM board_strokes ORDER BY created_at, rowid",
    )
    .toArray()
    .flatMap((row) => {
      const parsed = BoardStrokeSchema.safeParse({
        id: row.id,
        authorId: row.author_id,
        color: row.color,
        width: row.width,
        points: JSON.parse(row.points_json),
      });
      return parsed.success ? [parsed.data] : [];
    });
}

function canDraw(ctx: HandlerCtx): boolean {
  return (
    ctx.authorizeMutation?.() !== false &&
    isMember(ctx.sql, ctx.userId) &&
    getPhase(ctx.sql).kind === "free"
  );
}

function broadcastToMembers(
  ctx: HandlerCtx,
  message: Extract<ServerMessage, { type: "stroke:added" | "stroke:deleted" }>,
): void {
  ctx.broadcaster.broadcastGroup(message, (viewerId) =>
    isMember(ctx.sql, viewerId),
  );
}

export const boardStrokeHandlers: MessageHandlers<
  "stroke:add" | "stroke:delete"
> = {
  "stroke:add": (ctx, message) => {
    const count = Number(
      ctx.sql
        .exec<{ n: number }>("SELECT COUNT(*) AS n FROM board_strokes")
        .one().n,
    );
    const exists =
      ctx.sql
        .exec("SELECT 1 FROM board_strokes WHERE id = ?", message.stroke.id)
        .toArray().length > 0;
    if (!canDraw(ctx) || exists || count >= BOARD_STROKE_LIMIT) {
      replyForbidden(ctx);
      return;
    }
    const { id, color, width, points } = message.stroke;
    ctx.sql.exec(
      "INSERT INTO board_strokes(id, author_id, color, width, points_json, created_at) VALUES(?, ?, ?, ?, ?, ?)",
      id,
      ctx.userId,
      color,
      width,
      JSON.stringify(points),
      Date.now(),
    );
    broadcastToMembers(ctx, {
      type: "stroke:added",
      stroke: { ...message.stroke, authorId: ctx.userId },
    });
  },
  "stroke:delete": (ctx, message) => {
    const deleted = canDraw(ctx)
      ? ctx.sql
          .exec(
            "DELETE FROM board_strokes WHERE id = ? RETURNING id",
            message.strokeId,
          )
          .toArray().length > 0
      : false;
    if (!deleted) {
      replyForbidden(ctx);
      return;
    }
    broadcastToMembers(ctx, {
      type: "stroke:deleted",
      strokeId: message.strokeId,
    });
  },
};
