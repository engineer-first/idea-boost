// フリーボードのペンの線。描き終えた線を 1 本ずつ保存し、在籍する参加者全員に届ける。
// 線は誰でも消せる（消しゴム）。消した線は控え（deleted_at）として残し、取り消しで戻す。
// 誰が描いたかは取り消しのために持ち、付箋の authorId と同じく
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
import { NOTE_UNDELETE_WINDOW_MS } from "../../contracts/note-undelete";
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

function toStroke(row: StrokeRow): BoardStroke[] {
  const parsed = BoardStrokeSchema.safeParse({
    id: row.id,
    authorId: row.author_id,
    ...(row.kind === "highlighter" ? { kind: row.kind } : {}),
    color: row.color,
    width: row.width,
    points: JSON.parse(row.points_json),
  });
  return parsed.success ? [parsed.data] : [];
}

export function listBoardStrokes(sql: SqlStorage): BoardStroke[] {
  return sql
    .exec<StrokeRow>(
      "SELECT id, author_id, kind, color, width, points_json FROM board_strokes WHERE deleted_at IS NULL ORDER BY created_at, rowid",
    )
    .toArray()
    .flatMap(toStroke);
}

// 消した控えも合わせて持つ線の上限。描いて消すのを繰り返しても、保存の量が際限なく増えない。
const BOARD_STROKE_STORED_LIMIT = BOARD_STROKE_LIMIT * 2;

// 控えの期限（消した付箋を戻せる間と同じ）を過ぎた線と、上限を超えた古い控えを片づける。
function forgetErased(sql: SqlStorage, now: number, room = 0): void {
  sql.exec(
    "DELETE FROM board_strokes WHERE deleted_at IS NOT NULL AND deleted_at < ?",
    now - NOTE_UNDELETE_WINDOW_MS,
  );
  const stored = Number(
    sql.exec("SELECT COUNT(*) AS n FROM board_strokes").one().n,
  );
  const over = stored - BOARD_STROKE_STORED_LIMIT + room;
  if (over > 0)
    sql.exec(
      "DELETE FROM board_strokes WHERE id IN (SELECT id FROM board_strokes WHERE deleted_at IS NOT NULL ORDER BY deleted_at, rowid LIMIT ?)",
      over,
    );
  // 控えの点の合計も板の点の上限までにする（長い線を描いて消すのを繰り返しても溜めすぎない）。
  // 新しい控えから数えて、上限を超えたところより古い控えを片づける。
  sql.exec(
    `DELETE FROM board_strokes WHERE id IN (
      SELECT id FROM (
        SELECT id, SUM(point_count) OVER (ORDER BY deleted_at DESC, rowid DESC) AS kept
        FROM board_strokes WHERE deleted_at IS NOT NULL
      ) WHERE kept > ?
    )`,
    BOARD_STROKE_TOTAL_POINTS,
  );
}

function liveTotals(sql: SqlStorage): { count: number; points: number } {
  const totals = sql
    .exec<{ n: number; points: number | null }>(
      "SELECT COUNT(*) AS n, SUM(point_count) AS points FROM board_strokes WHERE deleted_at IS NULL",
    )
    .one();
  return { count: Number(totals.n), points: Number(totals.points ?? 0) };
}

function replyBoardFull(ctx: HandlerCtx, action: "描いて" | "戻して"): void {
  ctx.reply({
    type: "error",
    code: "forbidden",
    kind: "failure",
    message: `板に描ける線がいっぱいです。いらない線を消してから${action}ください。`,
  });
}

// 生きている線を消して控えにし、全員の板から外す。もう消えている線（二人が同時に消した・
// 取り消しの連打）は何もしない。
function eraseStrokes(ctx: HandlerCtx, strokeIds: readonly string[]): void {
  const now = Date.now();
  for (const strokeId of new Set(strokeIds)) {
    const erased =
      ctx.sql
        .exec(
          "UPDATE board_strokes SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL RETURNING id",
          now,
          strokeId,
        )
        .toArray().length > 0;
    if (erased) broadcastToMembers(ctx, { type: "stroke:deleted", strokeId });
  }
  // 消したばかりの控えも含めて、期限・本数・点の上限を超えた古い控えを片づける。
  forgetErased(ctx.sql, now);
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
  "stroke:add" | "stroke:delete" | "stroke:erase" | "stroke:restore"
> = {
  "stroke:add": (ctx, message) => {
    const totals = liveTotals(ctx.sql);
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
      totals.count >= BOARD_STROKE_LIMIT ||
      totals.points + pointCount > BOARD_STROKE_TOTAL_POINTS
    ) {
      replyBoardFull(ctx, "描いて");
      return;
    }
    forgetErased(ctx.sql, Date.now(), 1);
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
    eraseStrokes(ctx, [message.strokeId]);
  },
  "stroke:erase": (ctx, message) => {
    if (!canDraw(ctx)) {
      replyForbidden(ctx);
      return;
    }
    eraseStrokes(ctx, message.strokeIds);
  },
  // 消した線を、描いた人・形を控えのまま戻す。戻した線は板のいちばん上に来る（全員の画面と並びを揃える）。
  // 控えに無い線（消えていない・期限切れ・知らない）は何もしない。戻すと上限を超えるなら 1 本も戻さない。
  "stroke:restore": (ctx, message) => {
    if (!canDraw(ctx)) {
      replyForbidden(ctx);
      return;
    }
    const now = Date.now();
    forgetErased(ctx.sql, now);
    // id は 1 つの JSON で渡す（1 回の問い合わせに渡せる値の数には上限があり、1 なぞりで 100 本を超えて消せる）。
    const rows = ctx.sql
      .exec<StrokeRow & { point_count: number }>(
        "SELECT id, author_id, kind, color, width, points_json, point_count FROM board_strokes WHERE deleted_at IS NOT NULL AND id IN (SELECT value FROM json_each(?)) ORDER BY created_at, rowid",
        JSON.stringify(message.strokeIds),
      )
      .toArray();
    if (rows.length === 0) return;
    const totals = liveTotals(ctx.sql);
    const points = rows.reduce((sum, row) => sum + Number(row.point_count), 0);
    if (
      totals.count + rows.length > BOARD_STROKE_LIMIT ||
      totals.points + points > BOARD_STROKE_TOTAL_POINTS
    ) {
      replyBoardFull(ctx, "戻して");
      return;
    }
    rows.forEach((row, index) => {
      ctx.sql.exec(
        "UPDATE board_strokes SET deleted_at = NULL, created_at = ? WHERE id = ?",
        now + index,
        row.id,
      );
      for (const stroke of toStroke(row))
        broadcastToMembers(ctx, {
          type: "stroke:added",
          stroke: withStrokeKind(stroke),
        });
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
