// 続きのキャンバスの触れる画面案（ADR 0074）。AI の返事のうち、押せて直せる画面の中身だけを続きのルームに持つ。
// 直しは部品 1 つずつの操作を今の形に当てて保存し、在籍者全員へその場で配る。だれが直したかは配らない。
// 見ている画面・押した選択・入力は各自の物なので、ここには届かない。
import type { TouchPage } from "../../contracts/touch-screen";
import {
  applyTouchOps,
  readTouchText,
  TOUCH_PAGES_JSON_MAX,
  TOUCH_SCREEN_CARDS_MAX,
  TOUCH_WRITING_MS,
  TOUCH_WRITINGS_MAX,
  type TouchScreenState,
  TouchScreenStateSchema,
  type TouchWriting,
  touchOpBlocked,
} from "../../contracts/touch-screen-ops";
import type { RoomBroadcaster } from "./broadcast";
import { isContinuationRoom } from "./canvas-continuation";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";

type Row = { card_id: string; pages_json: string; revision: number };

// 読めない行は、その画面案だけを文章のカードに落とす。
function toState(row: Row): TouchScreenState | null {
  let value: unknown;
  try {
    value = JSON.parse(row.pages_json);
  } catch {
    return null;
  }
  const state = TouchScreenStateSchema.safeParse({
    cardId: row.card_id,
    revision: Number(row.revision),
    pages: value,
  });
  return state.success ? state.data : null;
}

export function readTouchScreen(
  sql: SqlStorage,
  cardId: string,
): TouchScreenState | null {
  const row = sql
    .exec<Row>(
      "SELECT card_id, pages_json, revision FROM touch_screens WHERE card_id = ?",
      cardId,
    )
    .toArray()[0];
  return row ? toState(row) : null;
}

function isOpenBoard(sql: SqlStorage): boolean {
  return (
    isContinuationRoom(sql) &&
    !isRoomClosed(sql) &&
    getPhase(sql).kind === "free"
  );
}

/**
 * AI の返事から画面案を作る。続きのルームの開いた盤面でない・形や大きさが合わない・もうあるカード・
 * 上限を超えるときは作らず null（文章の返事だけが残る）。頼んだ人の在籍は呼ぶ側が確かめる。
 */
export function createTouchScreen(
  sql: SqlStorage,
  cardId: string,
  pages: TouchPage[],
): TouchScreenState | null {
  const state = TouchScreenStateSchema.safeParse({
    cardId,
    revision: 0,
    pages,
  });
  if (
    !state.success ||
    JSON.stringify(pages).length > TOUCH_PAGES_JSON_MAX ||
    !isOpenBoard(sql)
  )
    return null;
  const count = Number(
    sql.exec("SELECT COUNT(*) AS n FROM touch_screens").one().n,
  );
  if (count >= TOUCH_SCREEN_CARDS_MAX) return null;
  const now = Date.now();
  const created = sql
    .exec(
      "INSERT INTO touch_screens(card_id, pages_json, revision, created_at, updated_at) VALUES(?, ?, 0, ?, ?) ON CONFLICT(card_id) DO NOTHING RETURNING card_id",
      cardId,
      JSON.stringify(pages),
      now,
      now,
    )
    .toArray().length;
  return created > 0 ? state.data : null;
}

export function saveTouchPages(
  sql: SqlStorage,
  before: TouchScreenState,
  pages: TouchPage[],
): TouchScreenState {
  const next = { ...before, pages, revision: before.revision + 1 };
  sql.exec(
    "UPDATE touch_screens SET pages_json = ?, revision = ?, updated_at = ? WHERE card_id = ?",
    JSON.stringify(pages),
    next.revision,
    Date.now(),
    next.cardId,
  );
  return next;
}

/** snapshot に入れる画面案と、ほかの人が書いている文。続きのルームの自由な盤面でなければ何も入れない。 */
export function touchScreensForSnapshot(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  userId: string,
): { touchScreens?: TouchScreenState[]; touchWritings?: TouchWriting[] } {
  if (!isContinuationRoom(sql) || getPhase(sql).kind !== "free") return {};
  return {
    touchScreens: sql
      .exec<Row>(
        "SELECT card_id, pages_json, revision FROM touch_screens ORDER BY created_at, card_id",
      )
      .toArray()
      .flatMap((row) => toState(row) ?? []),
    touchWritings: broadcaster
      .touchWritingsOfOthers(userId)
      .slice(0, TOUCH_WRITINGS_MAX),
  };
}

function canEdit(ctx: HandlerCtx): boolean {
  return (
    ctx.authorizeMutation?.() !== false &&
    isMember(ctx.sql, ctx.userId) &&
    isOpenBoard(ctx.sql)
  );
}

export const touchScreenHandlers: MessageHandlers<
  "touch-screen:edit" | "touch-screen:writing"
> = {
  "touch-screen:edit": (ctx, message) => {
    if (!canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    const before = readTouchScreen(ctx.sql, message.cardId);
    const writing = ctx.broadcaster
      .touchWritingsOfOthers(ctx.userId)
      .filter((item) => item.cardId === message.cardId)
      .map((item) => item.key);
    const result =
      before && !message.ops.some((op) => touchOpBlocked(op, writing))
        ? applyTouchOps(before.pages, message.ops)
        : null;
    // 行き違い（先に消えた・ほかの人が書いている）か上限なので、画面は今の形に戻すだけでよい。
    if (!before || !result) {
      ctx.reply({
        type: "error",
        code: "content-conflict",
        message: "直しを入れられなかったので、今の形に戻しました。",
      });
      return;
    }
    // 自分の AI の直しを戻す操作は、依頼の ID で届く。戻し済みにし、読み直した後にもう一度戻して、
    // その間のほかの人の直しを消さないようにする。
    const used = ctx.sql.exec(
      "UPDATE ai_card_requests SET undo_json='[]' WHERE id=? AND user_id=? AND card_id=? AND status='answered'",
      message.operationId,
      ctx.userId,
      message.cardId,
    ).rowsWritten;
    ctx.broadcaster.broadcastGroup(
      {
        type: "touch-screen:updated",
        screen: saveTouchPages(ctx.sql, before, result.pages),
        operationId: message.operationId,
      },
      (viewerId) => isMember(ctx.sql, viewerId),
    );
    // 本人のほかのタブにも、戻し済みと知らせる。
    if (used > 0) ctx.aiRequests?.cards.send(ctx.userId);
  },
  "touch-screen:writing": (ctx, message) => {
    const { writing } = message;
    // 自分の印を外すだけなら、盤面が決定の工程へ進んだ後でも受ける。
    if (writing === null && isMember(ctx.sql, ctx.userId)) {
      ctx.broadcaster.setTouchWriting(ctx.ws, null, (viewerId) =>
        isMember(ctx.sql, viewerId),
      );
      return;
    }
    if (writing === null || !canEdit(ctx)) {
      replyForbidden(ctx);
      return;
    }
    const screen = readTouchScreen(ctx.sql, writing.cardId);
    // 無い文や、先に書いている人がいる文には付けない。
    const refused =
      !screen ||
      readTouchText(screen.pages, writing.key) === null ||
      ctx.broadcaster
        .touchWritingsOfOthers(ctx.userId)
        .some(
          (item) => item.cardId === writing.cardId && item.key === writing.key,
        );
    ctx.broadcaster.setTouchWriting(
      ctx.ws,
      refused ? null : { ...writing, until: Date.now() + TOUCH_WRITING_MS },
      (viewerId) => isMember(ctx.sql, viewerId),
    );
  },
};
