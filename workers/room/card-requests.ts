// 続きのキャンバスのカードについて、本人がつないだ自分の AI に頼む依頼（ADR 0075）。
// 待ち受けと、だれの依頼を渡すかの確かめは ai-requests.ts が持ち、ここは表の読み書きだけをする。
import { z } from "zod";
import {
  AI_REQUEST_LIST_MAX,
  AI_REQUEST_WORKING_MS,
} from "../../contracts/ai-requests";
import {
  type CardRequest,
  type CardRequestCreate,
  CardRequestSchema,
} from "../../contracts/card-requests";
import {
  type TouchPage,
  type TouchPart,
  TouchPartSchema,
  toTouchWire,
} from "../../contracts/touch-screen";
import {
  TOUCH_OPS_MAX,
  type TouchOp,
  TouchOpSchema,
} from "../../contracts/touch-screen-ops";
import type { RoomBroadcaster } from "./broadcast";
import { readTouchScreen } from "./touch-screens";

type Row = {
  id: string;
  kind: string;
  card_id: string;
  part_id: string | null;
  message: string;
  base_json: string | null;
  undo_json: string | null;
  reply: string | null;
  status: CardRequest["status"];
  created_at: number;
};
const COLUMNS =
  "id, kind, card_id, part_id, message, base_json, undo_json, reply, status, created_at";

/** AI に渡す依頼。名前・ID（依頼とカードの ID を除く）は入れない。 */
export type TakenCardRequest =
  | { id: string; kind: "card"; cardId: string }
  | {
      id: string;
      kind: "touch-edit";
      cardId: string;
      message: string;
      partId: string;
      /** 人が直した今の画面の全体。AI とやり取りする形。 */
      screen: ReturnType<typeof toTouchWire>;
    };

function findPart(pages: readonly TouchPage[], id: string | null) {
  return pages.flatMap((page) => page.parts).find((part) => part.id === id);
}
const TouchUndoSchema = z.array(TouchOpSchema).max(TOUCH_OPS_MAX);
function readJson(value: string | null): unknown {
  try {
    return JSON.parse(value ?? "null");
  } catch {
    return null;
  }
}
function toRequest(row: Row): CardRequest | null {
  // 取り消す操作が読めない行も、依頼としては残す（答えられないまま枠を使い続けないように）。
  const undo = TouchUndoSchema.safeParse(readJson(row.undo_json));
  const parsed = CardRequestSchema.safeParse({
    id: row.id,
    kind: row.kind,
    cardId: row.card_id,
    status: row.status,
    reply: row.reply,
    createdAt: Number(row.created_at),
    ...(row.kind === "touch-edit"
      ? {
          partId: row.part_id,
          message: row.message,
          undo: undo.success ? undo.data : [],
        }
      : {}),
  });
  return parsed.success ? parsed.data : null;
}

export class CardRequestStore {
  constructor(
    private readonly sql: SqlStorage,
    private readonly broadcaster: RoomBroadcaster,
  ) {}

  list(userId: string): CardRequest[] {
    return this.sql
      .exec<Row>(
        `SELECT ${COLUMNS} FROM ai_card_requests WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?`,
        userId,
        AI_REQUEST_LIST_MAX,
      )
      .toArray()
      .flatMap((row) => toRequest(row) ?? []);
  }
  send(userId: string): void {
    this.broadcaster.sendToUser(userId, {
      type: "card-requests:updated",
      requests: this.list(userId),
    });
  }
  openCount(userId: string): number {
    return Number(
      this.sql
        .exec<{ n: number }>(
          "SELECT COUNT(*) AS n FROM ai_card_requests WHERE user_id=? AND status IN ('waiting','working')",
          userId,
        )
        .one().n,
    );
  }
  /** 同じカード・同じ部品の、まだ答えの無い依頼があるか。2 重に押しても増やさない。 */
  isOpen(userId: string, request: CardRequestCreate): boolean {
    return (
      this.sql
        .exec(
          "SELECT 1 FROM ai_card_requests WHERE user_id=? AND kind=? AND card_id=? AND COALESCE(part_id,'')=? AND status IN ('waiting','working')",
          userId,
          request.kind,
          request.cardId,
          request.kind === "touch-edit" ? request.partId : "",
        )
        .toArray().length > 0
    );
  }
  /** 直しは、今の画面にある部品にだけ頼める。 */
  canAsk(request: CardRequestCreate): boolean {
    if (request.kind === "card") return true;
    const screen = readTouchScreen(this.sql, request.cardId);
    return Boolean(screen && findPart(screen.pages, request.partId));
  }
  insert(userId: string, request: CardRequestCreate): void {
    const now = Date.now();
    this.sql.exec(
      "INSERT INTO ai_card_requests(id, user_id, kind, card_id, part_id, message, status, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, 'waiting', ?, ?)",
      crypto.randomUUID(),
      userId,
      request.kind,
      request.cardId,
      request.kind === "touch-edit" ? request.partId : null,
      request.kind === "touch-edit" ? request.message : "",
      now,
      now,
    );
    this.send(userId);
  }
  private setStatus(id: string, status: CardRequest["status"]): void {
    this.sql.exec(
      "UPDATE ai_card_requests SET status=?, updated_at=? WHERE id=?",
      status,
      Date.now(),
      id,
    );
  }
  cancel(userId: string, id: string): void {
    this.sql.exec(
      "UPDATE ai_card_requests SET status='canceled', updated_at=? WHERE id=? AND user_id=? AND status='waiting'",
      Date.now(),
      id,
      userId,
    );
    this.send(userId);
  }
  /**
   * 受け取ったまま答えの無い依頼は、待ちに戻して渡し直す。直しの依頼は ID も新しくし、
   * 前に受け取った AI の遅れた答え（古い画面を元にした物）が入らないようにする。
   */
  expireWorking(userId: string): void {
    const expired = this.sql
      .exec<{ id: string }>(
        "SELECT id FROM ai_card_requests WHERE user_id=? AND kind='touch-edit' AND status='working' AND updated_at<?",
        userId,
        Date.now() - AI_REQUEST_WORKING_MS,
      )
      .toArray();
    for (const { id } of expired)
      this.sql.exec(
        "UPDATE ai_card_requests SET id=? WHERE id=?",
        crypto.randomUUID(),
        id,
      );
    this.sql.exec(
      "UPDATE ai_card_requests SET status='waiting' WHERE user_id=? AND status='working' AND updated_at<?",
      userId,
      Date.now() - AI_REQUEST_WORKING_MS,
    );
    if (expired.length > 0) this.send(userId);
  }
  oldestWaitingAt(userId: string): number | null {
    const row = this.sql
      .exec<{ created_at: number }>(
        "SELECT created_at FROM ai_card_requests WHERE user_id=? AND status='waiting' ORDER BY created_at, rowid LIMIT 1",
        userId,
      )
      .toArray()[0];
    return row ? Number(row.created_at) : null;
  }
  /** いちばん古い待ちを受け取る。直す部品が消えていた依頼は、やめたことにして次を見る。 */
  take(userId: string): TakenCardRequest | null {
    for (;;) {
      const row = this.sql
        .exec<Row>(
          `SELECT ${COLUMNS} FROM ai_card_requests WHERE user_id=? AND status='waiting' ORDER BY created_at, rowid LIMIT 1`,
          userId,
        )
        .toArray()[0];
      if (!row) return null;
      if (row.kind === "card") {
        this.setStatus(row.id, "working");
        this.send(userId);
        return { id: row.id, kind: "card", cardId: row.card_id };
      }
      const screen = readTouchScreen(this.sql, row.card_id);
      const part = screen ? findPart(screen.pages, row.part_id) : undefined;
      if (row.kind !== "touch-edit" || !screen || !part) {
        this.setStatus(row.id, "canceled");
        this.send(userId);
        continue;
      }
      this.sql.exec(
        "UPDATE ai_card_requests SET status='working', base_json=?, updated_at=? WHERE id=?",
        JSON.stringify(part),
        Date.now(),
        row.id,
      );
      this.send(userId);
      return {
        id: row.id,
        kind: "touch-edit",
        cardId: row.card_id,
        message: row.message,
        partId: part.id,
        screen: toTouchWire(screen.pages),
      };
    }
  }
  release(userId: string, id: string): void {
    this.sql.exec(
      "UPDATE ai_card_requests SET status='waiting', updated_at=? WHERE id=? AND user_id=? AND status='working'",
      Date.now(),
      id,
      userId,
    );
    this.send(userId);
  }
  /** 本人の受け取った依頼。base は受け取った時点の部品。 */
  working(
    userId: string,
    id: string,
  ): { request: CardRequest; base: TouchPart | null } | "missing" | "already" {
    const row = this.sql
      .exec<Row>(
        `SELECT ${COLUMNS} FROM ai_card_requests WHERE id=? AND user_id=?`,
        id,
        userId,
      )
      .toArray()[0];
    const request = row ? toRequest(row) : null;
    if (!row || !request) return "missing";
    if (row.status !== "working") return "already";
    const base = TouchPartSchema.safeParse(readJson(row.base_json));
    return { request, base: base.success ? base.data : null };
  }
  /** 知らせるのは、画面の保存も済ませた呼び出し側。 */
  finish(userId: string, id: string, reply: string, undo: TouchOp[]): void {
    this.sql.exec(
      "UPDATE ai_card_requests SET status='answered', reply=?, undo_json=?, updated_at=? WHERE id=? AND user_id=? AND status='working'",
      reply,
      JSON.stringify(undo),
      Date.now(),
      id,
      userId,
    );
  }
  /** カードに答えが入った・もう答えられない。開いているカードの依頼を片付ける。 */
  settleCard(
    userId: string,
    cardId: string,
    status: "answered" | "canceled",
  ): void {
    this.sql.exec(
      "UPDATE ai_card_requests SET status=?, updated_at=? WHERE user_id=? AND card_id=? AND kind='card' AND status IN ('waiting','working')",
      status,
      Date.now(),
      userId,
      cardId,
    );
    this.send(userId);
  }
}
