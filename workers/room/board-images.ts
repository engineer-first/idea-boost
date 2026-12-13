// フリーボードの画面のカード（ADR 0046）。中身（画像・コードの要約）は BLOB で持ち、在籍者だけが HTTP で読む。
// WS には id・番号・位置・大きさだけを流す。画面は誰でも動かせ、消せ、消したものは控えから戻せる。
// 流れに沿って進めるときは置けない（フリーボードの道具）。

import {
  BOARD_CODE_SUMMARY_MAX,
  BOARD_HTML_CONTENT_TYPE,
  BOARD_HTML_MAX_BYTES,
  BOARD_IMAGE_LIMIT,
  BOARD_IMAGE_MAX_BYTES,
  type BoardImage,
  BoardImageContentTypeSchema,
  type BoardImageDraft,
  type BoardImagePlacement,
  BoardImageSchema,
  type BoardImageUploadResponse,
} from "../../contracts/board-image";
import { NOTE_UNDELETE_WINDOW_MS } from "../../contracts/note-undelete";
import type { ServerMessage } from "../../contracts/room-protocol";
import type { RoomBroadcaster } from "./broadcast";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase";

const CODE_CONTENT_TYPE = "text/plain; charset=utf-8";

// 見る人の枠を自動で別のページへ移す meta（<meta http-equiv="refresh">）を含むか。
// sandbox と CSP では止められないので、受けない。正規表現の後戻りを使わずに探す。
function hasAutoRefresh(html: string): boolean {
  const lower = html.toLowerCase();
  for (
    let at = lower.indexOf("http-equiv");
    at >= 0;
    at = lower.indexOf("http-equiv", at + 10)
  ) {
    const value = lower.slice(at + 10, at + 40).replace(/[\s="']/g, "");
    if (value.startsWith("refresh")) return true;
  }
  return false;
}

function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      bytes,
    );
  } catch {
    return null;
  }
}

type ImageRow = {
  id: string;
  seq: number;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
const COLUMNS = "id, seq, kind, x, y, width, height";

function toImage(row: ImageRow): BoardImage | null {
  const parsed = BoardImageSchema.safeParse({
    id: row.id,
    seq: Number(row.seq),
    kind: row.kind,
    x: Number(row.x),
    y: Number(row.y),
    width: Number(row.width),
    height: Number(row.height),
  });
  return parsed.success ? parsed.data : null;
}

export function listBoardImages(sql: SqlStorage): BoardImage[] {
  return sql
    .exec<ImageRow>(
      `SELECT ${COLUMNS} FROM board_images WHERE deleted_at IS NULL ORDER BY seq`,
    )
    .toArray()
    .flatMap((row) => toImage(row) ?? []);
}

function findImage(sql: SqlStorage, id: string): BoardImage | null {
  const row = sql
    .exec<ImageRow>(
      `SELECT ${COLUMNS} FROM board_images WHERE id = ? AND deleted_at IS NULL`,
      id,
    )
    .toArray()[0];
  return row ? toImage(row) : null;
}

function isFreeBoard(sql: SqlStorage): boolean {
  return getPhase(sql).kind === "free";
}

// 消した控えも合わせて持つ画面の上限。置いて消すのを繰り返しても、保存の量が際限なく増えない。
const BOARD_IMAGE_STORED_LIMIT = BOARD_IMAGE_LIMIT * 2;

// 控えの期限を過ぎた消した画面を片づける。
function forgetExpired(sql: SqlStorage, now: number): void {
  sql.exec(
    "DELETE FROM board_images WHERE deleted_at IS NOT NULL AND deleted_at < ?",
    now - NOTE_UNDELETE_WINDOW_MS,
  );
}

// 1 枚を足せるよう、古い控えから片づける（生きている画面は上限の内なので、控えだけで足りる）。
function makeRoomForOne(sql: SqlStorage): void {
  const stored = Number(
    sql.exec("SELECT COUNT(*) AS n FROM board_images").one().n,
  );
  const over = stored - BOARD_IMAGE_STORED_LIMIT + 1;
  if (over <= 0) return;
  sql.exec(
    "DELETE FROM board_images WHERE id IN (SELECT id FROM board_images WHERE deleted_at IS NOT NULL ORDER BY deleted_at LIMIT ?)",
    over,
  );
}

// 次の番号。消しても控えを片づけても詰めない。
function nextSeq(sql: SqlStorage): number {
  const seq =
    Math.max(
      Number(
        sql
          .exec(
            "SELECT COALESCE(MAX(last_seq), 0) AS n FROM board_image_counter",
          )
          .one().n,
      ),
      Number(
        sql.exec("SELECT COALESCE(MAX(seq), 0) AS n FROM board_images").one().n,
      ),
    ) + 1;
  sql.exec(
    "INSERT INTO board_image_counter(id, last_seq) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET last_seq = excluded.last_seq",
    seq,
  );
  return seq;
}

function broadcastToMembers(
  broadcaster: RoomBroadcaster,
  sql: SqlStorage,
  message: Extract<
    ServerMessage,
    { type: "image:added" | "image:placed" | "image:deleted" }
  >,
): void {
  broadcaster.broadcastGroup(message, (viewerId) => isMember(sql, viewerId));
}

// 頭のバイトで画像の形式を確かめる。名乗った形式と違えば受けない（HTML などを画像として持たない）。
function matchesImageType(bytes: Uint8Array, type: string): boolean {
  const starts = (...head: number[]) =>
    head.every((value, index) => bytes[index] === value);
  if (type === "image/png")
    return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (type === "image/jpeg") return starts(0xff, 0xd8, 0xff);
  if (type === "image/webp")
    return (
      starts(0x52, 0x49, 0x46, 0x46) &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  return false;
}

/** 置く画面の中身を確かめ、保存する形にする。受けられなければ理由を返す。 */
export function readBoardImageBody(
  kind: BoardImageDraft["kind"],
  contentType: string,
  bytes: Uint8Array,
):
  | { ok: true; contentType: string; bytes: Uint8Array }
  | { ok: false; reason: "format" | "too-large" } {
  if (kind === "code") {
    // 画面の HTML はそのまま持つ（描くときは別の origin に隔てる）。前の版の要約の文字も受ける。
    if (/^text\/html(;\s*charset=utf-8)?$/i.test(contentType.trim())) {
      if (bytes.byteLength > BOARD_HTML_MAX_BYTES)
        return { ok: false, reason: "too-large" };
      const html = decodeUtf8(bytes);
      if (html === null || hasAutoRefresh(html))
        return { ok: false, reason: "format" };
      return { ok: true, contentType: BOARD_HTML_CONTENT_TYPE, bytes };
    }
    if (!/^text\/plain(;\s*charset=utf-8)?$/i.test(contentType.trim()))
      return { ok: false, reason: "format" };
    const text = decodeUtf8(bytes);
    if (text === null) return { ok: false, reason: "format" };
    if (text.length > BOARD_CODE_SUMMARY_MAX)
      return { ok: false, reason: "too-large" };
    return { ok: true, contentType: CODE_CONTENT_TYPE, bytes };
  }
  const type = BoardImageContentTypeSchema.safeParse(contentType.trim());
  if (!type.success) return { ok: false, reason: "format" };
  if (bytes.byteLength > BOARD_IMAGE_MAX_BYTES)
    return { ok: false, reason: "too-large" };
  if (!matchesImageType(bytes, type.data))
    return { ok: false, reason: "format" };
  return { ok: true, contentType: type.data, bytes };
}

/** 画面を置く（HTTP から）。同じ id の送り直しは、置いた画面をそのまま返す。 */
export function addBoardImage(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  userId: string,
  draft: BoardImageDraft,
  body: { contentType: string; bytes: Uint8Array },
  now = Date.now(),
): BoardImageUploadResponse {
  if (!isFreeBoard(sql)) return { ok: false, reason: "unavailable" };
  const existing = sql
    .exec<ImageRow & { created_by: string; deleted_at: number | null }>(
      `SELECT ${COLUMNS}, created_by, deleted_at FROM board_images WHERE id = ?`,
      draft.id,
    )
    .toArray()[0];
  if (existing) {
    const image = toImage(existing);
    return existing.created_by === userId &&
      existing.deleted_at === null &&
      image
      ? { ok: true, image }
      : { ok: false, reason: "unavailable" };
  }
  forgetExpired(sql, now);
  const live = Number(
    sql
      .exec("SELECT COUNT(*) AS n FROM board_images WHERE deleted_at IS NULL")
      .one().n,
  );
  if (live >= BOARD_IMAGE_LIMIT) return { ok: false, reason: "limit" };
  makeRoomForOne(sql);
  const seq = nextSeq(sql);
  sql.exec(
    "INSERT INTO board_images(id, seq, kind, x, y, width, height, content_type, body, created_by, created_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    draft.id,
    seq,
    draft.kind,
    draft.x,
    draft.y,
    draft.width,
    draft.height,
    body.contentType,
    body.bytes,
    userId,
    now,
  );
  const image: BoardImage = {
    id: draft.id,
    seq,
    kind: draft.kind,
    x: draft.x,
    y: draft.y,
    width: draft.width,
    height: draft.height,
  };
  broadcastToMembers(broadcaster, sql, { type: "image:added", image });
  return { ok: true, image };
}

/** 板にある画面の中身。消した画面・無い画面は null。在籍の確かめは呼ぶ側で行う。 */
export function readBoardImage(
  sql: SqlStorage,
  imageId: string,
): { type: string; bytes: ArrayBuffer } | null {
  const row = sql
    .exec<{ content_type: string; body: ArrayBuffer }>(
      "SELECT content_type, body FROM board_images WHERE id = ? AND deleted_at IS NULL",
      imageId,
    )
    .toArray()[0];
  return row ? { type: row.content_type, bytes: row.body } : null;
}

function canEdit(ctx: HandlerCtx): boolean {
  return (
    ctx.authorizeMutation?.() !== false &&
    isMember(ctx.sql, ctx.userId) &&
    isFreeBoard(ctx.sql)
  );
}

export const boardImageHandlers: MessageHandlers<
  "image:place" | "image:delete" | "image:undelete"
> = {
  "image:place": (ctx, message) => {
    const ids = message.placements.map((placement) => placement.imageId);
    if (
      !canEdit(ctx) ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !findImage(ctx.sql, id))
    ) {
      replyForbidden(ctx);
      return;
    }
    ctx.storage.transactionSync(() => {
      for (const placement of message.placements)
        ctx.sql.exec(
          "UPDATE board_images SET x = ?, y = ?, width = ?, height = ? WHERE id = ?",
          placement.x,
          placement.y,
          placement.width,
          placement.height,
          placement.imageId,
        );
    });
    broadcastToMembers(ctx.broadcaster, ctx.sql, {
      type: "image:placed",
      placements: message.placements satisfies BoardImagePlacement[],
    });
  },
  "image:delete": (ctx, message) => {
    if (!canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    const now = Date.now();
    forgetExpired(ctx.sql, now);
    // もう消えている画面（二人が同時に消した）は、何もしない。
    const deleted =
      ctx.sql
        .exec(
          "UPDATE board_images SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL RETURNING id",
          now,
          message.imageId,
        )
        .toArray().length > 0;
    if (!deleted) return;
    broadcastToMembers(ctx.broadcaster, ctx.sql, {
      type: "image:deleted",
      imageId: message.imageId,
    });
  },
  "image:undelete": (ctx, message) => {
    if (!canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    forgetExpired(ctx.sql, Date.now());
    const live = Number(
      ctx.sql
        .exec("SELECT COUNT(*) AS n FROM board_images WHERE deleted_at IS NULL")
        .one().n,
    );
    if (live >= BOARD_IMAGE_LIMIT) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        kind: "failure",
        message: `板に置ける画面は ${BOARD_IMAGE_LIMIT} 枚までです。いらない画面を消してから戻してください。`,
      });
      return;
    }
    const restored =
      ctx.sql
        .exec(
          "UPDATE board_images SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL RETURNING id",
          message.imageId,
        )
        .toArray().length > 0;
    const image = restored ? findImage(ctx.sql, message.imageId) : null;
    if (!image) return;
    broadcastToMembers(ctx.broadcaster, ctx.sql, {
      type: "image:added",
      image,
    });
  },
};
