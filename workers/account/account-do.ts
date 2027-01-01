import { DurableObject } from "cloudflare:workers";
import type { LeaveOutcomeAccess } from "../../contracts/completed-rooms";
import type { PreviewCheckpoint, PreviewRoom } from "../../contracts/preview";
import { issueCreationId } from "../../contracts/room-creation";
import type {
  ParticipationResult,
  ParticipationSource,
  ParticipationTarget,
} from "../../contracts/room-participation";
import type { VerifiedSession } from "../../contracts/session";
import { deleteRoom, findRoomById } from "../lib/db";
import { namedDurableObject } from "../lib/durable-object-location";
import {
  type CreationRequest,
  completeRoomCreation,
  creationIdentity,
  getCreationStatus,
  reserveRoomCreation,
} from "../lib/room-creation";
import type { PreviewRoomDO } from "../room/preview-room-do";
import { AiConnections, type AiConnectionView } from "./ai-connections";
import { participationUnavailable } from "./participation-destination";
import { ParticipationIndex } from "./participation-index";
import { ParticipationMove } from "./participation-move";

// 作成と並べて張った接続を、作成が終わるまで待たせる上限。過ぎたら画面は今までどおり張り直す。
const CREATION_WAIT_MS = 5_000;

// 各アカウントの要求を直列化する。途中の操作を永続化してから他DOを呼び、
// source側receiptで応答消失と再起動を照合する。共有状態はRoomDOだけが持つ。
export class AccountDO extends DurableObject<Env> {
  // 作成の結果を待っている接続と、最後に終わった作成。どちらも消えてよい控えで、真実は D1 の作成の記録。
  private creationWaiters = new Map<
    string,
    Set<(roomId: string | null) => void>
  >();
  private lastCreation: { requestId: string; roomId: string } | undefined;
  private readonly ai: AiConnections;
  private readonly index: ParticipationIndex;
  private readonly move: ParticipationMove;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ai = new AiConnections(ctx.storage);
    const room = (roomId: string) => this.stub(roomId);
    this.index = new ParticipationIndex(ctx, env, room);
    this.move = new ParticipationMove(ctx, env, this.index, room);
  }

  private stub(roomId: string) {
    return namedDurableObject(this.env.ROOM_DO, roomId);
  }
  async createPreviewSample(
    creator: VerifiedSession,
    checkpoint: PreviewCheckpoint,
  ): Promise<
    | { ok: true; room: PreviewRoom }
    | { ok: false; error: string; status: 409 | 503 }
  > {
    if (!(await this.index.ensure(creator.sub)))
      return {
        ok: false,
        status: 503,
        error: "参加状況を確認できません。もう一度ステップを選んでください。",
      };
    return this.ctx.blockConcurrencyWhile(async () => {
      type Sample = {
        id: string;
        checkpoint: PreviewCheckpoint;
        creation: CreationRequest;
      };
      const preview = (roomId: string) =>
        this.stub(roomId) as unknown as DurableObjectStub<PreviewRoomDO>;
      // 呼び出しはゲートの中で直列化されるため、残っている準備は再起動などで止まったもの。
      // Previewは検証用なので照合して再開せず、破棄して選ばれたステップで作り直す。
      const stale = await this.ctx.storage.get<Sample>(
        "preview-sample-pending",
      );
      if (stale) {
        try {
          // 公開まで終わったルームは利用者が開いている可能性があるため残す。
          const published = await this.env.DB.prepare(
            "SELECT 1 FROM rooms WHERE id=? AND creation_visibility<>'hidden'",
          )
            .bind(stale.creation.room_id)
            .first();
          if (
            !published &&
            (await preview(stale.creation.room_id).disband(
              undefined,
              creator.sub,
            ))
          )
            await deleteRoom(this.env.DB, stale.creation.room_id);
        } catch {
          // 公開前の部屋は一覧に出ず、作成受付の期限処理でも片付く。
        }
        await this.ctx.storage.transaction(async (tx) => {
          await tx.delete("preview-sample-pending");
          if ((await tx.get<string>("active")) === stale.id)
            await tx.delete("active");
        });
      }
      if (await this.move.activeOperation())
        return {
          ok: false,
          error:
            "別のルームへの移動を処理しています。少し待ってからステップを選び直してください。",
          status: 409,
        };
      try {
        const sources = await this.index.sources(creator.sub);
        // 参加中のルームがあれば、同じルームを選んだステップに作り直して全員に反映する。
        const [current] = sources;
        if (
          sources.length === 1 &&
          current &&
          (await preview(current.roomId).resetToCheckpoint(
            checkpoint,
            current.roomId,
            creator,
          )) === "ok"
        )
          return {
            ok: true,
            room: {
              roomId: current.roomId,
              inviteCode: current.inviteCode,
              checkpoint,
            },
          };
        const sample: Sample = {
          id: crypto.randomUUID(),
          checkpoint,
          creation: await reserveRoomCreation(
            this.env.DB,
            creator.sub,
            issueCreationId().requestId,
          ),
        };
        await this.ctx.storage.put("preview-sample-pending", sample);
        await completeRoomCreation(this.env.DB, sample.creation, async () =>
          preview(sample.creation.room_id).initializePreview(
            checkpoint,
            sample.creation.room_id,
            creator,
            creationIdentity(sample.creation),
          ),
        );
        // 新しいルームを用意できてから、通常の作成・参加と同じく参加中のルームを確認なしで退出する。
        for (const source of sources)
          await preview(source.roomId).leave(creator.sub);
        const room: PreviewRoom = {
          roomId: sample.creation.room_id,
          inviteCode: sample.creation.invite_code,
          checkpoint,
        };
        await this.ctx.storage.transaction(async (tx) => {
          await this.index.save(
            [
              {
                roomId: room.roomId,
                inviteCode: room.inviteCode,
                hostId: creator.sub,
              },
            ],
            tx,
          );
          await tx.delete("preview-sample-pending");
        });
        return { ok: true, room };
      } catch {
        return {
          ok: false,
          error:
            "ルームを準備できませんでした。もう一度ステップを選んでください。",
          status: 503,
        };
      }
    });
  }

  async mayOperate(_userId: string, roomId: string): Promise<boolean> {
    // 未照合は拒否。初回の照合は参加・再訪の入口で完了させ、WSから逆RPCをしない。
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        if (!(await this.index.ready())) return false;
        if (await this.move.activeOperation()) return false;
        const current = await this.index.rooms();
        return current.length === 1 && current[0].roomId === roomId;
      } catch {
        return false;
      }
    });
  }
  /**
   * 退会のため、索引にあるルーム ID を返す（在籍の真実ではない候補）。
   * 初回の照合が済んでいなければ済ませる。照合できなければ null。
   */
  async indexedRoomIds(userId: string): Promise<string[] | null> {
    if (!(await this.index.ensure(userId))) return null;
    return (await this.index.rooms()).map((room) => room.roomId);
  }
  // ---- 本人の AI のつながり（ai-connections.ts） ----
  async rememberAiSeatRoom(
    roomId: string,
    connectedAt: number | null,
  ): Promise<boolean> {
    return this.ai.rememberSeatRoom(roomId, connectedAt);
  }
  async aiConnectionAllowed(connectedAt: number | null): Promise<boolean> {
    return this.ai.allowed(connectedAt);
  }
  async recordAiConnection(
    clientId: string,
    connectedAt: number,
  ): Promise<void> {
    return this.ai.record(clientId, connectedAt);
  }
  async aiConnectionView(): Promise<AiConnectionView> {
    return this.ai.view();
  }
  async markAiDisconnected(): Promise<string[]> {
    return this.ai.disconnect();
  }
  async aiSeatRoomIds(): Promise<string[]> {
    return this.ai.seatRoomIds();
  }
  /** 退会したアカウントの参加状況を、索引・操作の記録・予約ごと消す。 */
  async forgetAccount(): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
    });
  }
  async currentRooms(userId: string): Promise<ParticipationSource[] | null> {
    return this.index.currentRooms(userId);
  }
  async inspect(
    userId: string,
    roomId: string,
  ): Promise<ParticipationResult | null> {
    if (!(await this.index.ensure(userId))) return participationUnavailable();
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        const resumed = await this.move.resumeActive(userId);
        if (resumed) return resumed;
        // 検証サンプルなど、専用経路で準備された再訪先もRoomDOの事実を確認して候補に加える。
        const rooms = await this.index.rooms();
        if (!rooms.some((room) => room.roomId === roomId)) {
          const room = await findRoomById(this.env.DB, roomId);
          if (
            room &&
            (await this.stub(roomId).isMember(userId)) &&
            (await this.stub(roomId).isJoinable())
          ) {
            rooms.push(room);
            await this.index.save(rooms, this.ctx.storage);
          }
        }
        const sources = await this.index.sources(userId, roomId);
        if (!sources.length) return null;
        return await this.move.prepare(
          userId,
          { kind: "revisit", roomId },
          true,
        );
      } catch {
        return participationUnavailable();
      }
    });
  }
  /**
   * options.onlyWhenFree: 別のルームに参加していれば移さずに断る（成果を開いたときの自動の入り方）。
   * 確かめるのは用意の直列化の中なので、確かめてから入るまでの間に別のルームへ入っても移さない。
   */
  async prepare(
    userId: string,
    target: ParticipationTarget,
    automatic = true,
    operationId?: string,
    options?: { onlyWhenFree?: boolean },
  ): Promise<ParticipationResult> {
    let result = participationUnavailable();
    try {
      if (!(await this.index.ensure(userId))) return result;
      result = await this.ctx.blockConcurrencyWhile(() =>
        this.move.prepare(
          userId,
          target,
          automatic,
          operationId,
          options?.onlyWhenFree === true,
        ),
      );
      return result;
    } finally {
      if (target.kind === "create")
        this.settleCreation(
          target.input.requestId,
          result.kind === "ready" ? result.roomId : null,
        );
    }
  }
  private settleCreation(requestId: string, roomId: string | null): void {
    const id = requestId.toLowerCase();
    if (roomId) this.lastCreation = { requestId: id, roomId };
    for (const resolve of this.creationWaiters.get(id) ?? []) resolve(roomId);
  }
  /**
   * 本人の作成要求が終わるのを待ち、できたルームの ID を返す。断られた・時間切れなら null。
   * 在籍も閲覧も認めない。呼ぶ側は、返った ID で /api/rooms/:id/ws と同じ確認を最初から行う。
   */
  async waitForCreation(
    userId: string,
    requestId: string,
    limitMs = CREATION_WAIT_MS,
  ): Promise<string | null> {
    const id = requestId.toLowerCase();
    if (this.lastCreation?.requestId === id) return this.lastCreation.roomId;
    const waiters = this.creationWaiters.get(id) ?? new Set();
    this.creationWaiters.set(id, waiters);
    let settle: (roomId: string | null) => void = () => {};
    const settled = new Promise<string | null>((resolve) => {
      settle = resolve;
    });
    waiters.add(settle);
    const timer = setTimeout(() => settle(null), limitMs);
    // 待ち始める前に終わっていて、上の控えも無い（この DO が作り直された）ときのために記録も見る。
    void getCreationStatus(this.env.DB, userId, id).then(
      (status) => {
        if (status.kind === "ready") settle(status.roomId);
        if (status.kind === "closed") settle(null);
      },
      () => {},
    );
    try {
      return await settled;
    } finally {
      clearTimeout(timer);
      waiters.delete(settle);
      if (waiters.size === 0) this.creationWaiters.delete(id);
    }
  }
  async status(userId: string, id: string): Promise<ParticipationResult> {
    if (!(await this.index.ensure(userId))) return participationUnavailable();
    return this.ctx.blockConcurrencyWhile(() => this.move.status(userId, id));
  }
  async commit(
    userId: string,
    id: string,
    _outcomeAccess: LeaveOutcomeAccess,
    _confirmationVersion: number,
  ): Promise<ParticipationResult> {
    if (!(await this.index.ensure(userId))) return participationUnavailable();
    return this.ctx.blockConcurrencyWhile(() => this.move.resume(userId, id));
  }
}
