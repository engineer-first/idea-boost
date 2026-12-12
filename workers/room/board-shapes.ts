// フリーボードの図形・線・矢印・文字（ADR 0060）。1 つの物を 1 行にし、在籍する参加者全員に届ける。
// 物は誰でも動かし・直し・消せる（人が置いた物も AI が置いた物も同じ）。消した物は控え（deleted_at）として残し、
// 取り消しで戻す。置いた人は取り消しのために持ち、在籍者には届く（画面には名前を出さない）。
// ペンを切ったフリーボードでは、ペンの線と同じく置くのも直すのも消すのも受けない。

import { isBoardFeatureOn } from "../../contracts/board-features";
import {
  BOARD_SHAPE_LIMIT,
  BOARD_SHAPE_Z_LIMIT,
  type BoardShape,
  BoardShapeSchema,
  type BoardShapeUpdate,
  toBoardShapeUpdate,
} from "../../contracts/board-shape";
import { NOTE_UNDELETE_WINDOW_MS } from "../../contracts/note-undelete";
import type { ServerMessage } from "../../contracts/room-protocol";
import { getBoardFeatures } from "./board-features-store";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase";

type ShapeRow = {
  id: string;
  author_id: string;
  kind: string;
  shape_json: string;
  z: number;
};
const COLUMNS = "id, author_id, kind, shape_json, z";

function toShape(row: ShapeRow): BoardShape | null {
  let body: unknown;
  try {
    body = JSON.parse(row.shape_json);
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null) return null;
  const parsed = BoardShapeSchema.safeParse({
    ...body,
    id: row.id,
    kind: row.kind,
    z: Number(row.z),
    authorId: row.author_id,
  });
  return parsed.success ? parsed.data : null;
}

// 行に持つ形。id・種類・順・置いた人は列に持つので外す。
function shapeJson(shape: BoardShapeUpdate): string {
  const { id: _id, kind: _kind, z: _z, ...body } = shape;
  return JSON.stringify(body);
}

export function listBoardShapes(sql: SqlStorage): BoardShape[] {
  return sql
    .exec<ShapeRow>(
      `SELECT ${COLUMNS} FROM board_shapes WHERE deleted_at IS NULL ORDER BY z, id`,
    )
    .toArray()
    .flatMap((row) => toShape(row) ?? []);
}

// 消した控えも合わせて持つ物の上限。置いて消すのを繰り返しても、保存の量が際限なく増えない。
const BOARD_SHAPE_STORED_LIMIT = BOARD_SHAPE_LIMIT * 2;

// 控えの期限（消した付箋を戻せる間と同じ）を過ぎた物と、上限を超えた古い控えを片づける。
function forgetErased(sql: SqlStorage, now: number, room = 0): void {
  sql.exec(
    "DELETE FROM board_shapes WHERE deleted_at IS NOT NULL AND deleted_at < ?",
    now - NOTE_UNDELETE_WINDOW_MS,
  );
  const stored = Number(
    sql.exec("SELECT COUNT(*) AS n FROM board_shapes").one().n,
  );
  const over = stored - BOARD_SHAPE_STORED_LIMIT + room;
  if (over > 0)
    sql.exec(
      "DELETE FROM board_shapes WHERE id IN (SELECT id FROM board_shapes WHERE deleted_at IS NOT NULL ORDER BY deleted_at, rowid LIMIT ?)",
      over,
    );
}

function liveCount(sql: SqlStorage): number {
  return Number(
    sql
      .exec("SELECT COUNT(*) AS n FROM board_shapes WHERE deleted_at IS NULL")
      .one().n,
  );
}

function liveOrderRange(sql: SqlStorage): { min: number; max: number } {
  const row = sql
    .exec<{ min: number | null; max: number | null }>(
      "SELECT MIN(z) AS min, MAX(z) AS max FROM board_shapes WHERE deleted_at IS NULL",
    )
    .one();
  return { min: Number(row.min ?? 0), max: Number(row.max ?? 0) };
}

// 書き換えで受ける順は、今ある物のいちばん後ろ・前から上限の件数ぶんまでにとどめる。
// 極端な順を置かれても、後から置く物の順が上限を超えて板から消えないようにする。
function clampOrder(z: number, range: { min: number; max: number }): number {
  const low = Math.max(-BOARD_SHAPE_Z_LIMIT, range.min - BOARD_SHAPE_LIMIT);
  const high = Math.min(BOARD_SHAPE_Z_LIMIT, range.max + BOARD_SHAPE_LIMIT);
  return Math.min(high, Math.max(low, z));
}

// いちばん前の順が上限に届いたら、並びを保ったまま 1 から順を振り直し、全員に届ける。
function compactOrder(ctx: HandlerCtx): number {
  const rows = ctx.sql
    .exec<ShapeRow>(
      `SELECT ${COLUMNS} FROM board_shapes WHERE deleted_at IS NULL ORDER BY z, id`,
    )
    .toArray();
  const renumbered: BoardShape[] = [];
  ctx.storage.transactionSync(() => {
    rows.forEach((row, index) => {
      ctx.sql.exec(
        "UPDATE board_shapes SET z = ? WHERE id = ?",
        index + 1,
        row.id,
      );
      const shape = toShape({ ...row, z: index + 1 });
      if (shape) renumbered.push(shape);
    });
  });
  if (renumbered.length > 0)
    broadcastToMembers(ctx, { type: "shape:updated", shapes: renumbered });
  return rows.length;
}

function replyBoardFull(ctx: HandlerCtx, action: "置いて" | "戻して"): void {
  ctx.reply({
    type: "error",
    code: "forbidden",
    kind: "failure",
    message: `板に置ける図形と文字がいっぱいです。いらない物を消してから${action}ください。`,
  });
}

function canEdit(ctx: HandlerCtx): boolean {
  return (
    ctx.authorizeMutation?.() !== false &&
    isMember(ctx.sql, ctx.userId) &&
    getPhase(ctx.sql).kind === "free" &&
    isBoardFeatureOn(getBoardFeatures(ctx.sql), "pen")
  );
}

function broadcastToMembers(
  ctx: HandlerCtx,
  message: Extract<
    ServerMessage,
    { type: "shape:added" | "shape:updated" | "shape:deleted" }
  >,
): void {
  ctx.broadcaster.broadcastGroup(message, (viewerId) =>
    isMember(ctx.sql, viewerId),
  );
}

export const boardShapeHandlers: MessageHandlers<
  "shape:add" | "shape:update" | "shape:delete" | "shape:restore"
> = {
  // 置いた物は板のいちばん前に来る（全員の画面と並びを揃える）。
  "shape:add": (ctx, message) => {
    const { shape } = message;
    const exists =
      ctx.sql
        .exec("SELECT 1 FROM board_shapes WHERE id = ?", shape.id)
        .toArray().length > 0;
    if (!canEdit(ctx) || exists) {
      replyForbidden(ctx);
      return;
    }
    if (liveCount(ctx.sql) >= BOARD_SHAPE_LIMIT) {
      replyBoardFull(ctx, "置いて");
      return;
    }
    const now = Date.now();
    forgetErased(ctx.sql, now, 1);
    let front = liveOrderRange(ctx.sql).max;
    if (front + 1 > BOARD_SHAPE_Z_LIMIT) front = compactOrder(ctx);
    const placed: BoardShape = { ...shape, z: front + 1, authorId: ctx.userId };
    ctx.sql.exec(
      "INSERT INTO board_shapes(id, author_id, kind, shape_json, z, created_at) VALUES(?, ?, ?, ?, ?, ?)",
      placed.id,
      ctx.userId,
      placed.kind,
      shapeJson(toBoardShapeUpdate(placed)),
      placed.z,
      now,
    );
    broadcastToMembers(ctx, { type: "shape:added", shape: placed });
  },
  // 板にある物だけを書き換える。ほかの人が先に消した物・種類の違う書き換えは、静かに飛ばす。
  "shape:update": (ctx, message) => {
    if (!canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    const latest = new Map<string, BoardShapeUpdate>();
    for (const shape of message.shapes) latest.set(shape.id, shape);
    const updated: BoardShape[] = [];
    const range = liveOrderRange(ctx.sql);
    ctx.storage.transactionSync(() => {
      for (const requested of latest.values()) {
        const shape = { ...requested, z: clampOrder(requested.z, range) };
        const row = ctx.sql
          .exec<{ author_id: string }>(
            "UPDATE board_shapes SET shape_json = ?, z = ? WHERE id = ? AND kind = ? AND deleted_at IS NULL RETURNING author_id",
            shapeJson(shape),
            shape.z,
            shape.id,
            shape.kind,
          )
          .toArray()[0];
        if (row) updated.push({ ...shape, authorId: row.author_id });
      }
    });
    if (updated.length > 0)
      broadcastToMembers(ctx, { type: "shape:updated", shapes: updated });
  },
  // 生きている物を消して控えにする。もう消えている物（二人が同時に消した・取り消しの連打）は何もしない。
  "shape:delete": (ctx, message) => {
    if (!canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    const now = Date.now();
    const deleted = ctx.sql
      .exec<{ id: string }>(
        "UPDATE board_shapes SET deleted_at = ? WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?)) RETURNING id",
        now,
        JSON.stringify([...new Set(message.shapeIds)]),
      )
      .toArray()
      .map((row) => row.id);
    if (deleted.length > 0)
      broadcastToMembers(ctx, { type: "shape:deleted", shapeIds: deleted });
    forgetErased(ctx.sql, now);
  },
  // 消した物を、置いた人・形・順を控えのまま戻す。控えに無い物（消えていない・期限切れ・知らない）は何もしない。
  // 戻すと上限を超えるなら 1 つも戻さない。
  "shape:restore": (ctx, message) => {
    if (!canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    forgetErased(ctx.sql, Date.now());
    const rows = ctx.sql
      .exec<ShapeRow>(
        `SELECT ${COLUMNS} FROM board_shapes WHERE deleted_at IS NOT NULL AND id IN (SELECT value FROM json_each(?)) ORDER BY z, id`,
        JSON.stringify(message.shapeIds),
      )
      .toArray();
    if (rows.length === 0) return;
    if (liveCount(ctx.sql) + rows.length > BOARD_SHAPE_LIMIT) {
      replyBoardFull(ctx, "戻して");
      return;
    }
    for (const row of rows) {
      // 形の読めない控えは戻さない（数にだけ入って誰にも見えない物を作らない）。
      const shape = toShape(row);
      if (!shape) continue;
      ctx.sql.exec(
        "UPDATE board_shapes SET deleted_at = NULL WHERE id = ?",
        row.id,
      );
      broadcastToMembers(ctx, { type: "shape:added", shape });
    }
  },
};
