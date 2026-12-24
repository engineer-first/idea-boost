// 成果の画面の「キャンバスで続ける」（ADR 0044）。
// 元の成果（完了ルーム）の DO が、続きのルームを 1 つだけ作る受付を持ち、
// 続きのルームの DO が、引き継いだ札・入れる人・閉じる期限を持つ。

import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_WIDTH,
} from "../../contracts/board";
import {
  CONTINUATION_HEADROOM_HEIGHT,
  type ContinuationCard,
  type ContinuationCardPhase,
  ContinuationCardSchema,
  type RoomContinuation,
} from "../../contracts/canvas-continuation";
import { DemoThemeIdSchema } from "../../contracts/demo-room";
import type { DemoThemeId } from "../../contracts/demo-theme-id";
import {
  FREE_BOARD_GAP,
  FREE_BOARD_ORIGIN,
} from "../../contracts/free-board-placement";
import { issueCreationId } from "../../contracts/room-creation";

// 作ると決めた人が戻らないまま、この時間を過ぎた受付はほかの見返せる人が引き継げる。
export const CONTINUATION_CLAIM_STALE_MS = 2 * 60_000;

// 元の成果から続きのルームへ渡すもの。札の位置は続きのルームの側で決める。
export type ContinuationSeed = {
  originRoomId: string;
  originExpiresAt: number;
  name: string;
  cards: { phase: ContinuationCardPhase; content: string }[];
  viewers: string[];
  // 展示のデモの成果なら、見本のテーマ。
  demoTheme?: DemoThemeId;
};

export type ContinuationClaim =
  | { kind: "forbidden" }
  | {
      kind: "existing";
      roomId: string;
      inviteCode: string;
      seed: ContinuationSeed;
    }
  | {
      // mine: 押した本人の受付。pending: ほかの人が作っている最中。stale: 引き継げる。
      kind: "mine" | "pending" | "stale";
      requestId: string;
      creatorId: string;
      seed: ContinuationSeed;
    };

type ClaimRow = {
  request_id: string;
  creator_id: string;
  claimed_at: number;
  room_id: string | null;
  invite_code: string | null;
};

function readClaim(sql: SqlStorage): ClaimRow | undefined {
  return sql
    .exec<ClaimRow>(
      "SELECT request_id,creator_id,claimed_at,room_id,invite_code FROM outcome_continuation WHERE id=1",
    )
    .toArray()[0];
}

/** 元の成果の側。見返せる人の押下を受け付け、続きのルームを 1 つだけ作る順番を決める。 */
export function claimContinuation(
  sql: SqlStorage,
  userId: string,
  seed: ContinuationSeed | null,
  now = Date.now(),
): ContinuationClaim {
  if (!seed) return { kind: "forbidden" };
  const row = readClaim(sql);
  if (row?.room_id && row.invite_code)
    return {
      kind: "existing",
      roomId: row.room_id,
      inviteCode: row.invite_code,
      seed,
    };
  if (!row) {
    const { requestId } = issueCreationId(now);
    sql.exec(
      "INSERT INTO outcome_continuation(id,request_id,creator_id,claimed_at) VALUES(1,?,?,?)",
      requestId,
      userId,
      now,
    );
    return { kind: "mine", requestId, creatorId: userId, seed };
  }
  const kind =
    row.creator_id === userId
      ? "mine"
      : now - Number(row.claimed_at) > CONTINUATION_CLAIM_STALE_MS
        ? "stale"
        : "pending";
  return { kind, requestId: row.request_id, creatorId: row.creator_id, seed };
}

/** 作る人が戻らない受付を、見返せる別の人が引き継ぐ。すでに引き継がれていたら false。 */
export function takeOverContinuation(
  sql: SqlStorage,
  userId: string,
  staleRequestId: string,
  now = Date.now(),
): string | null {
  const { requestId } = issueCreationId(now);
  const changed = sql
    .exec(
      "UPDATE outcome_continuation SET request_id=?,creator_id=?,claimed_at=? WHERE id=1 AND request_id=? AND room_id IS NULL RETURNING id",
      requestId,
      userId,
      now,
      staleRequestId,
    )
    .toArray().length;
  return changed ? requestId : null;
}

/** 作れた続きのルームを結ぶ。先に結ばれたルームがあればそれを返す。 */
export function attachContinuation(
  sql: SqlStorage,
  requestId: string,
  roomId: string,
  inviteCode: string,
): { roomId: string; inviteCode: string } | null {
  sql.exec(
    "UPDATE outcome_continuation SET room_id=?,invite_code=? WHERE id=1 AND request_id=? AND room_id IS NULL",
    roomId,
    inviteCode,
    requestId,
  );
  const row = readClaim(sql);
  return row?.room_id && row.invite_code
    ? { roomId: row.room_id, inviteCode: row.invite_code }
    : null;
}

export function continuationRoomOf(sql: SqlStorage): string | null {
  return readClaim(sql)?.room_id ?? null;
}

// 札は板の左に縦に並べる。書いた付箋は札の右（ふだんの置き場所）から並ぶ。
const CARD_X = FREE_BOARD_ORIGIN.x - NOTE_WIDTH - FREE_BOARD_GAP * 2;

export function placeContinuationCards(
  cards: ContinuationSeed["cards"],
): ContinuationCard[] {
  let y = FREE_BOARD_ORIGIN.y;
  return [...cards]
    .sort((a, b) => a.phase - b.phase)
    .map((card) => {
      const placed = { ...card, x: CARD_X, y };
      y += getNoteHeight(card.content, NOTE_DEFAULT_FONT_SIZE) + FREE_BOARD_GAP;
      return placed;
    });
}

type ContinuationRow = {
  origin_room_id: string;
  origin_expires_at: number;
  cards_json: string;
  demo_theme: string | null;
};

function readContinuationRow(sql: SqlStorage): ContinuationRow | undefined {
  return sql
    .exec<ContinuationRow>(
      "SELECT origin_room_id,origin_expires_at,cards_json,demo_theme FROM room_continuation WHERE id=1",
    )
    .toArray()[0];
}

/** 続きのルームの側。続きのルームでないときは null。 */
export function readContinuation(sql: SqlStorage): RoomContinuation | null {
  const row = readContinuationRow(sql);
  if (!row) return null;
  const parsed = ContinuationCardSchema.array().safeParse(
    JSON.parse(row.cards_json),
  );
  const demoTheme = DemoThemeIdSchema.safeParse(row.demo_theme);
  return {
    originRoomId: row.origin_room_id,
    cards: parsed.success ? parsed.data : [],
    ...(demoTheme.success ? { demoTheme: demoTheme.data } : {}),
  };
}

/** 続きのルームの元の成果のルーム ID。続きのルームでなければ null。 */
export function continuationOriginOf(sql: SqlStorage): string | null {
  return readContinuationRow(sql)?.origin_room_id ?? null;
}

export function isContinuationRoom(sql: SqlStorage): boolean {
  return readContinuationRow(sql) !== undefined;
}

/** 続きのルームを閉じる期限（元の成果の見返し期限）。続きのルームでなければ null。 */
export function continuationExpiresAt(sql: SqlStorage): number | null {
  const row = readContinuationRow(sql);
  return row ? Number(row.origin_expires_at) : null;
}

/** 元の成果を見返せる人だけが続きのルームに入れる。続きのルームでなければ true。 */
export function mayEnterContinuation(sql: SqlStorage, userId: string): boolean {
  if (!isContinuationRoom(sql)) return true;
  return (
    sql
      .exec("SELECT 1 FROM room_continuation_viewers WHERE user_id=?", userId)
      .toArray().length > 0
  );
}

/**
 * 引き継いだ札・入れる人・期限を書く。2 回目以降は何もしない（false）。
 * 入れる人の写しにいない人がすでに在籍・予約していたら、続きのルームにしない（false）。
 */
export function writeContinuation(
  sql: SqlStorage,
  seed: ContinuationSeed,
): boolean {
  if (isContinuationRoom(sql)) return false;
  const viewers = new Set(seed.viewers);
  const present = sql
    .exec<{ user_id: string }>(
      "SELECT user_id FROM members UNION SELECT user_id FROM room_participation_reservations",
    )
    .toArray();
  if (present.some((row) => !viewers.has(row.user_id))) return false;
  sql.exec(
    "INSERT INTO room_continuation(id,origin_room_id,origin_expires_at,cards_json,demo_theme) VALUES(1,?,?,?,?)",
    seed.originRoomId,
    seed.originExpiresAt,
    JSON.stringify(placeContinuationCards(seed.cards)),
    seed.demoTheme ?? null,
  );
  for (const viewer of seed.viewers)
    sql.exec(
      "INSERT INTO room_continuation_viewers(user_id) VALUES(?) ON CONFLICT(user_id) DO NOTHING",
      viewer,
    );
  return true;
}

/** フリーボードの置き場所を探すときに、札も避ける。 */
export function continuationFootprints(
  sql: SqlStorage,
): { x: number; y: number; height: number }[] {
  const cards = readContinuation(sql)?.cards ?? [];
  const first = cards[0];
  // 最初の札の上に空けておく帯（台紙の「成果」のつまみの側）。
  const headroom = first
    ? [
        {
          x: first.x,
          y: first.y - CONTINUATION_HEADROOM_HEIGHT,
          height: CONTINUATION_HEADROOM_HEIGHT,
        },
      ]
    : [];
  return headroom.concat(
    cards.map((card) => ({
      x: card.x,
      y: card.y,
      height: getNoteHeight(card.content, NOTE_DEFAULT_FONT_SIZE),
    })),
  );
}
