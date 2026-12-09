// フリーボードのペンの線。描き終えた線を 1 本ずつ保存し、在籍する参加者全員に届ける。
// 線は誰でも消せる（消しゴム）。誰が描いたかは取り消しのために持ち、付箋の authorId と同じく
// 在籍者には届く（匿名にする約束ではない）。画面には名前を出さない。線は在籍者全員に見える。
// ペンを切ったフリーボードでは描くのも消すのも受けない。

import { isBoardFeatureOn } from "../../contracts/board-features";
import {
  BOARD_STROKE_LIMIT,
  BOARD_STROKE_TOTAL_POINTS,
  type BoardStroke,
  BoardStrokeSchema,
  boardStrokeDrawnWidth,
  withStrokeKind,
} from "../../contracts/board-stroke";
import type { ServerMessage } from "../../contracts/room-protocol";
import { getBoardFeatures } from "./board-features-store";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase";

type StrokeRow = {
  id: string;
  author_id: string;
  kind: string;
  color: string;
  width: number;
  points_json: string;
};

export function listBoardStrokes(sql: SqlStorage): BoardStroke[] {
  return sql
    .exec<StrokeRow>(
      "SELECT id, author_id, kind, color, width, points_json FROM board_strokes ORDER BY created_at, rowid",
    )
    .toArray()
    .flatMap((row) => {
      const parsed = BoardStrokeSchema.safeParse({
        id: row.id,
        authorId: row.author_id,
        ...(row.kind === "highlighter" ? { kind: row.kind } : {}),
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
    getPhase(ctx.sql).kind === "free" &&
    isBoardFeatureOn(getBoardFeatures(ctx.sql), "pen")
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
    const totals = ctx.sql
      .exec<{ n: number; points: number | null }>(
        "SELECT COUNT(*) AS n, SUM(point_count) AS points FROM board_strokes",
      )
      .one();
    const pointCount = message.stroke.points.length / 2;
    const exists =
      ctx.sql
        .exec("SELECT 1 FROM board_strokes WHERE id = ?", message.stroke.id)
        .toArray().length > 0;
    if (!canDraw(ctx) || exists) {
      replyForbidden(ctx);
      return;
    }
    if (
      Number(totals.n) >= BOARD_STROKE_LIMIT ||
      Number(totals.points ?? 0) + pointCount > BOARD_STROKE_TOTAL_POINTS
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        kind: "failure",
        message:
          "板に描ける線がいっぱいです。いらない線を消してから描いてください。",
      });
      return;
    }
    const { id, kind, color, width, points } = message.stroke;
    ctx.sql.exec(
      "INSERT INTO board_strokes(id, author_id, kind, color, width, points_json, point_count, created_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      ctx.userId,
      kind ?? "pen",
      color,
      width,
      JSON.stringify(points),
      pointCount,
      Date.now(),
    );
    broadcastToMembers(ctx, {
      type: "stroke:added",
      stroke: { ...withStrokeKind(message.stroke), authorId: ctx.userId },
    });
  },
  "stroke:delete": (ctx, message) => {
    if (!canDraw(ctx)) {
      replyForbidden(ctx);
      return;
    }
    // もう消えている線（取り消しの連打・二人が同時に消した）は、何もしない。
    const deleted =
      ctx.sql
        .exec(
          "DELETE FROM board_strokes WHERE id = ? RETURNING id",
          message.strokeId,
        )
        .toArray().length > 0;
    if (!deleted) return;
    broadcastToMembers(ctx, {
      type: "stroke:deleted",
      strokeId: message.strokeId,
    });
  },
};

// 線ごとの外接矩形（板の座標）。フリーボードで書いた付箋を線と重ならない所へ置くのに使う。
export function listBoardStrokeBounds(
  sql: SqlStorage,
): { x: number; y: number; width: number; height: number }[] {
  return listBoardStrokes(sql).flatMap((stroke) => {
    const xs = stroke.points.filter((_, index) => index % 2 === 0);
    const ys = stroke.points.filter((_, index) => index % 2 === 1);
    if (xs.length === 0 || ys.length === 0) return [];
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const pad = boardStrokeDrawnWidth(stroke);
    return [
      {
        x: minX - pad,
        y: minY - pad,
        width: Math.max(...xs) - minX + pad * 2,
        height: Math.max(...ys) - minY + pad * 2,
      },
    ];
  });
}
