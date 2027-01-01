// 続きのキャンバスから、本人がつないだ自分の AI に頼む依頼（ADR 0057）。
// 依頼は続きのルームに残し、頼んだ本人の AI だけが待ち受けの道具（MCP）で受け取って答える。
// Idea Boost 側の AI では答えを作らない。答えた依頼は消さず、2 度目の答えは受け付けない。
import {
  AI_LISTENER_ACTIVE_MS,
  AI_REQUEST_LIST_MAX,
  AI_REQUEST_OPEN_MAX,
  AI_REQUEST_WORKING_MS,
  type AiRequest,
  AiRequestSchema,
  type AiRequestsState,
} from "../../contracts/ai-requests";
import type { PrdSectionKey } from "../../contracts/outcome-prd";
import type { ClientMessage } from "../../contracts/room-protocol";
import type { RoomBroadcaster } from "./broadcast";
import { readContinuation } from "./canvas-continuation";
import { CardRequestStore, type TakenCardRequest } from "./card-requests";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";

type Row = {
  id: string;
  kind: "stitch-prompt" | "prd-section";
  message: string;
  section: string | null;
  before: string | null;
  after: string | null;
  reply: string | null;
  status: AiRequest["status"];
  created_at: number;
};

/** AI に渡す依頼。名前・ID は入れない。 */
export type TakenAiRequest =
  | { id: string; kind: "stitch-prompt"; message: string; draft: string }
  | {
      id: string;
      kind: "prd-section";
      message: string;
      section: PrdSectionKey;
    }
  | TakenCardRequest;

const REFUSED = "ここでは自分の AI に頼めません。";
const FULL =
  "答えを待っている依頼が多すぎます。どれかが終わるか、やめてから頼んでください。";

function toRequest(row: Row): AiRequest | null {
  const base = {
    id: row.id,
    status: row.status,
    reply: row.reply,
    createdAt: Number(row.created_at),
  };
  const parsed = AiRequestSchema.safeParse(
    row.kind === "stitch-prompt"
      ? {
          ...base,
          kind: row.kind,
          message: row.message,
          before: row.before ?? "",
          after: row.after,
        }
      : { ...base, kind: row.kind, message: row.message, section: row.section },
  );
  return parsed.success ? parsed.data : null;
}

export class AiRequestService {
  // 待ち受けている本人ごとの、起こす関数。DO が入れ替わると消えるが、待ち受けの道具が呼び直す。
  private readonly waiters = new Map<string, Set<() => void>>();
  /** カードについての依頼（ADR 0075）。待ち受けは同じ物を使い、古い順に 1 つずつ渡す。 */
  readonly cards: CardRequestStore;

  constructor(
    private readonly deps: {
      storage: DurableObjectStorage;
      broadcaster: RoomBroadcaster;
    },
  ) {
    this.cards = new CardRequestStore(deps.storage.sql, deps.broadcaster);
  }

  private get sql(): SqlStorage {
    return this.deps.storage.sql;
  }

  /** 頼めるのは、続きのルームのフリーボードにいる中の人だけ。 */
  private mayUse(ctx: HandlerCtx): boolean {
    return (
      ctx.authorizeMutation?.() !== false &&
      isMember(ctx.sql, ctx.userId) &&
      readContinuation(ctx.sql) !== null &&
      !isRoomClosed(ctx.sql) &&
      getPhase(ctx.sql).kind === "free"
    );
  }

  /** AI の側から来た呼び出しが、この成果の続きの、今の中の人のものか。 */
  mayServe(userId: string, originRoomId: string): boolean {
    const continuation = readContinuation(this.sql);
    return (
      continuation !== null &&
      continuation.originRoomId === originRoomId &&
      !isRoomClosed(this.sql) &&
      isMember(this.sql, userId)
    );
  }

  private listeningForMs(userId: string, now = Date.now()): number {
    const row = this.sql
      .exec<{ seen_at: number }>(
        "SELECT seen_at FROM ai_listeners WHERE user_id=?",
        userId,
      )
      .toArray()[0];
    if (!row) return 0;
    return Math.max(0, Number(row.seen_at) + AI_LISTENER_ACTIVE_MS - now);
  }

  /** 本人の依頼（新しい順）と、本人の AI が待ち受けているか。続きのルームでなければ返さない。 */
  state(userId: string): AiRequestsState | undefined {
    if (readContinuation(this.sql) === null) return undefined;
    const requests = this.sql
      .exec<Row>(
        "SELECT id, kind, message, section, before, after, reply, status, created_at FROM ai_requests WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?",
        userId,
        AI_REQUEST_LIST_MAX,
      )
      .toArray()
      .map(toRequest)
      .filter((request): request is AiRequest => request !== null);
    return { requests, listeningForMs: this.listeningForMs(userId) };
  }

  private send(userId: string): void {
    const state = this.state(userId);
    if (state)
      this.deps.broadcaster.sendToUser(userId, {
        type: "ai-requests:updated",
        state,
      });
  }

  private wake(userId: string): void {
    const waiters = this.waiters.get(userId);
    if (!waiters) return;
    this.waiters.delete(userId);
    for (const resolve of waiters) resolve();
  }

  /** 頼める人か、答えの無い依頼が上限に届いていないか。だめなら本人に知らせる。 */
  private accepts(ctx: HandlerCtx): boolean {
    const open = this.sql
      .exec<{ count: number }>(
        "SELECT COUNT(*) AS count FROM ai_requests WHERE user_id=? AND status IN ('waiting','working')",
        ctx.userId,
      )
      .one().count;
    const refusal = !this.mayUse(ctx)
      ? REFUSED
      : Number(open) + this.cards.openCount(ctx.userId) >= AI_REQUEST_OPEN_MAX
        ? FULL
        : null;
    if (refusal)
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: refusal,
        // 何をすればよいかは本人にしか分からないので、画面の帯で知らせる。
        ...(refusal === FULL ? { kind: "failure" as const } : {}),
      });
    return refusal === null;
  }

  createCard(
    ctx: HandlerCtx,
    message: Extract<ClientMessage, { type: "card-request:create" }>,
  ): void {
    const { request } = message;
    if (this.mayUse(ctx) && this.cards.isOpen(ctx.userId, request)) return;
    if (!this.accepts(ctx)) return;
    if (!this.cards.canAsk(request)) {
      ctx.reply({ type: "error", code: "forbidden", message: REFUSED });
      return;
    }
    this.cards.insert(ctx.userId, request);
    this.wake(ctx.userId);
  }

  cancelCard(
    ctx: HandlerCtx,
    message: Extract<ClientMessage, { type: "card-request:cancel" }>,
  ): void {
    if (ctx.authorizeMutation?.() === false || !isMember(ctx.sql, ctx.userId))
      return;
    this.cards.cancel(ctx.userId, message.id);
  }

  create(
    ctx: HandlerCtx,
    message: Extract<ClientMessage, { type: "ai-request:create" }>,
  ): void {
    if (!this.accepts(ctx)) return;
    const request = message.request;
    const now = Date.now();
    this.sql.exec(
      "INSERT INTO ai_requests(id, user_id, kind, message, section, before, status, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, 'waiting', ?, ?)",
      crypto.randomUUID(),
      ctx.userId,
      request.kind,
      request.message,
      request.kind === "prd-section" ? request.section : null,
      request.kind === "stitch-prompt" ? request.draft : null,
      now,
      now,
    );
    this.send(ctx.userId);
    this.wake(ctx.userId);
  }

  cancel(
    ctx: HandlerCtx,
    message: Extract<ClientMessage, { type: "ai-request:cancel" }>,
  ): void {
    if (ctx.authorizeMutation?.() === false || !isMember(ctx.sql, ctx.userId))
      return;
    // やめられるのは AI が受け取る前だけ。受け取った後は、PRD に書いた版を取り消せないので答えを待つ。
    ctx.sql.exec(
      "UPDATE ai_requests SET status='canceled', updated_at=? WHERE id=? AND user_id=? AND status='waiting'",
      Date.now(),
      message.id,
      ctx.userId,
    );
    this.send(ctx.userId);
  }

  /** before より前に受け取られたまま答えの無い依頼を、待ちに戻す。 */
  private returnWorking(userId: string, before: number): void {
    this.sql.exec(
      "UPDATE ai_requests SET status='waiting' WHERE user_id=? AND status='working' AND updated_at<?",
      userId,
      before,
    );
    this.cards.returnWorking(userId, before);
  }

  /**
   * 本人が AI を外した。外した時刻（disconnectedAt）までに受け取った AI はもう答えられないので、
   * その依頼を待ちに戻し、つなぎ直した AI へすぐ渡せるようにする。
   */
  returnDisconnected(userId: string, disconnectedAt: number): void {
    if (readContinuation(this.sql) === null) return;
    this.returnWorking(userId, disconnectedAt + 1);
    this.send(userId);
    this.cards.send(userId);
    this.wake(userId);
  }

  private take(userId: string): TakenAiRequest | null {
    // 受け取ったまま答えの無い依頼は、届かなかったか途中で止まったとみなし、待ちに戻して渡し直す。
    this.returnWorking(userId, Date.now() - AI_REQUEST_WORKING_MS);
    const row = this.sql
      .exec<Row>(
        "SELECT id, kind, message, section, before, after, reply, status, created_at FROM ai_requests WHERE user_id=? AND status='waiting' ORDER BY created_at, rowid LIMIT 1",
        userId,
      )
      .toArray()[0];
    const cardAt = this.cards.oldestWaitingAt(userId);
    if (cardAt !== null && (!row || cardAt < Number(row.created_at))) {
      const card = this.cards.take(userId);
      if (card) return card;
    }
    if (!row) return null;
    this.sql.exec(
      "UPDATE ai_requests SET status='working', updated_at=? WHERE id=?",
      Date.now(),
      row.id,
    );
    this.send(userId);
    return row.kind === "stitch-prompt"
      ? {
          id: row.id,
          kind: row.kind,
          message: row.message,
          draft: row.before ?? "",
        }
      : {
          id: row.id,
          kind: row.kind,
          message: row.message,
          section: row.section as PrdSectionKey,
        };
  }

  private markListening(userId: string): void {
    this.sql.exec(
      `INSERT INTO ai_listeners(user_id, seen_at) VALUES(?, ?)
       ON CONFLICT(user_id) DO UPDATE SET seen_at=excluded.seen_at`,
      userId,
      Date.now(),
    );
    // 待ち受けの道具は 25 秒ごとに聞き直すので、そのたびに本人の画面の「待ち受け中」を伸ばす。
    this.send(userId);
  }

  /**
   * 待ち受けの道具から。頼んだ本人の、まだ受け取っていない依頼を 1 つ渡す。無ければ waitMs まで待つ。
   * 呼べない人（この成果の続きでない・中の人でない・閉じた）は null ではなく "forbidden"。
   */
  async waitFor(
    userId: string,
    originRoomId: string,
    waitMs: number,
  ): Promise<TakenAiRequest | null | "forbidden"> {
    if (!this.mayServe(userId, originRoomId)) return "forbidden";
    this.markListening(userId);
    const now = this.take(userId);
    if (now || waitMs <= 0) return now;
    await new Promise<void>((resolve) => {
      const waiters = this.waiters.get(userId) ?? new Set<() => void>();
      const done = () => {
        clearTimeout(timer);
        waiters.delete(done);
        resolve();
      };
      const timer = setTimeout(done, waitMs);
      waiters.add(done);
      this.waiters.set(userId, waiters);
    });
    if (!this.mayServe(userId, originRoomId)) return "forbidden";
    return this.take(userId);
  }

  /** 受け取った依頼の答えを AI へ届けられなかった（待ち受けが切れた）。次の待ち受けで渡し直す。 */
  release(userId: string, originRoomId: string, requestId: string): void {
    if (!this.mayServe(userId, originRoomId)) return;
    this.sql.exec(
      "UPDATE ai_requests SET status='waiting', updated_at=? WHERE id=? AND user_id=? AND status='working'",
      Date.now(),
      requestId,
      userId,
    );
    this.send(userId);
    this.cards.release(userId, requestId);
    this.wake(userId);
  }

  /** 答える前に、本人の受け取った依頼かを確かめる。 */
  working(
    userId: string,
    originRoomId: string,
    requestId: string,
  ): AiRequest | "missing" | "already" {
    if (!this.mayServe(userId, originRoomId)) return "missing";
    const row = this.sql
      .exec<Row>(
        "SELECT id, kind, message, section, before, after, reply, status, created_at FROM ai_requests WHERE id=? AND user_id=?",
        requestId,
        userId,
      )
      .toArray()[0];
    if (!row) return "missing";
    if (row.status !== "working") return "already";
    return toRequest(row) ?? "missing";
  }

  /** 答えを入れる。雛形の壁打ちなら、本人の下書きを AI が整えた文にする（前の文は依頼に残る）。 */
  finish(
    userId: string,
    originRoomId: string,
    requestId: string,
    answer: { reply: string; draft?: string },
  ): AiRequest | "missing" | "already" {
    const request = this.working(userId, originRoomId, requestId);
    if (typeof request === "string") return request;
    const now = Date.now();
    this.deps.storage.transactionSync(() => {
      this.sql.exec(
        "UPDATE ai_requests SET status='answered', reply=?, after=?, updated_at=? WHERE id=?",
        answer.reply,
        request.kind === "stitch-prompt" ? (answer.draft ?? null) : null,
        now,
        requestId,
      );
      if (request.kind === "stitch-prompt" && answer.draft)
        this.sql.exec(
          `INSERT INTO stitch_prompt_drafts(user_id, body, updated_at) VALUES(?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET body=excluded.body, updated_at=excluded.updated_at`,
          userId,
          answer.draft,
          now,
        );
    });
    this.send(userId);
    const finished = this.working(userId, originRoomId, requestId);
    return finished === "already"
      ? (this.state(userId)?.requests.find((item) => item.id === requestId) ??
          "missing")
      : finished;
  }
}

export const aiRequestHandlers: MessageHandlers<
  | "ai-request:create"
  | "ai-request:cancel"
  | "card-request:create"
  | "card-request:cancel"
> = {
  "card-request:create": (ctx, message) => {
    if (ctx.aiRequests) ctx.aiRequests.createCard(ctx, message);
    else ctx.reply({ type: "error", code: "forbidden", message: REFUSED });
  },
  "card-request:cancel": (ctx, message) => {
    ctx.aiRequests?.cancelCard(ctx, message);
  },
  "ai-request:create": (ctx, message) => {
    if (ctx.aiRequests) ctx.aiRequests.create(ctx, message);
    else ctx.reply({ type: "error", code: "forbidden", message: REFUSED });
  },
  "ai-request:cancel": (ctx, message) => {
    ctx.aiRequests?.cancel(ctx, message);
  },
};
