// ルームへ入る・移る 1 回の操作を、途中で止まっても同じ操作の続きとして最後まで進める。
// 進み（確認 → 退出 → 参加 → 完了）を他の DO を呼ぶ前に保存し、応答が消えても RoomDO の控えで照合する。
// 直列化（blockConcurrencyWhile）は呼ぶ側の AccountDO が行う。
import { ENTRY_LOCKED_MESSAGE } from "../../contracts/api";
import { CONTINUATION_ELSEWHERE_REASON } from "../../contracts/canvas-continuation";
import type { LeaveOutcomeAccess } from "../../contracts/completed-rooms";
import { defaultDisplayName } from "../../contracts/display-name";
import type {
  ParticipationConfirmation,
  ParticipationFailureContext,
  ParticipationResult,
  ParticipationSource,
  ParticipationTarget,
} from "../../contracts/room-participation";
import {
  deleteRoom,
  findRoomById,
  findUserDisplayNameById,
  type RoomRecord,
} from "../lib/db";
import {
  CreationGone,
  completeRoomCreation,
  creationIdentity,
  getCreationStatus,
  readCreationControl,
  readCreationRequest,
  reserveRoomCreation,
} from "../lib/room-creation";
import type { RoomDO } from "../room/room-do";
import {
  creationFailure,
  findDestination,
  participationUnavailable,
} from "./participation-destination";
import type { ParticipationIndex } from "./participation-index";

type Operation = {
  userId: string;
  confirmation: ParticipationConfirmation;
  phase: "confirmation" | "leaving" | "joining" | "ready";
  left: string[];
  outcomeAccess: LeaveOutcomeAccess;
  result?: ParticipationResult;
  destination?: RoomRecord;
  generation?: number;
  sourceHistory?: ParticipationSource[];
  terminalFailure?: { reason: string; error: string };
};
function targetKey(target: ParticipationTarget): string {
  return JSON.stringify(
    target.kind === "create"
      ? {
          kind: target.kind,
          input: {
            requestId: target.input.requestId,
            expectedPrincipal: target.input.expectedPrincipal,
            name: target.input.name?.trim() || "",
          },
        }
      : target,
  );
}
export class ParticipationMove {
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: Env,
    private readonly index: ParticipationIndex,
    private readonly room: (roomId: string) => DurableObjectStub<RoomDO>,
  ) {}

  private async normalizeConfirmation(op: Operation): Promise<void> {
    // 旧保存形式の版を補完する。利用者の再確認には使わず、サーバー内で在籍を再照合する。
    if (op.confirmation.version === undefined) {
      op.confirmation.version = 1;
      await this.ctx.storage.put(`op:${op.confirmation.operationId}`, op);
    }
  }
  /** 途中の移動の操作 ID。無ければ undefined。終わった移動の印が残っていれば、ここで外す。 */
  async activeOperation(): Promise<string | undefined> {
    const active = await this.ctx.storage.get<string>("active");
    if (!active) return undefined;
    const op = await this.ctx.storage.get<Operation>(`op:${active}`);
    // result保存とactive解除の間で停止しても、確定済みのロックを回復する。
    if (op?.phase === "ready") {
      await this.ctx.storage.delete("active");
      return undefined;
    }
    return active;
  }
  /** 途中の移動があれば続きを進め、その結果を返す。無ければ null。 */
  async resumeActive(userId: string): Promise<ParticipationResult | null> {
    const active = await this.activeOperation();
    if (active) {
      const op = await this.ctx.storage.get<Operation>(`op:${active}`);
      if (!op)
        return {
          kind: "rejected",
          reason: "busy",
          error:
            "検証ステップを準備しています。同じステップを再試行してください。",
        };
      await this.normalizeConfirmation(op);
      if (op.userId === userId && op.phase !== "ready") {
        const result = await this.resume(userId, active);
        return result.kind === "ready"
          ? { ...result, operationId: active }
          : result;
      }
    }
    return null;
  }
  /** 前の操作の結果を答える。まだ終わっていなければ、続きを進める。 */
  async status(userId: string, id: string): Promise<ParticipationResult> {
    const op = await this.ctx.storage.get<Operation>(`op:${id}`);
    if (!op || op.userId !== userId)
      return {
        kind: "rejected",
        reason: "not_found",
        error: "この操作を確認できません。",
      };
    await this.normalizeConfirmation(op);

    if (op.result) {
      if ((await this.activeOperation()) === id)
        await this.ctx.storage.delete("active");
      return op.result;
    }
    return this.resume(userId, id);
  }
  private pending(op: Operation): ParticipationResult {
    return {
      kind: "pending",
      operationId: op.confirmation.operationId,
      progress: op.phase === "joining" ? "joining" : "leaving",
      target: op.confirmation.target,
      targetName: op.confirmation.targetName,
      error: "移動の結果を確認しています。同じ操作を再試行してください。",
    };
  }
  /** 移動先を決め、操作を保存してから進める。同じ操作の再送は、前の続きか結果を返す。 */
  async prepare(
    userId: string,
    target: ParticipationTarget,
    _automatic: boolean,
    operationId?: string,
    onlyWhenFree = false,
  ): Promise<ParticipationResult> {
    operationId ??=
      target.kind === "create" ? target.input.requestId : undefined;
    if (operationId) {
      const alias = await this.ctx.storage.get<{
        userId: string;
        target: ParticipationTarget;
        operationId: string;
      }>(`request:${operationId}`);
      if (alias) {
        if (
          alias.userId !== userId ||
          targetKey(alias.target) !== targetKey(target)
        )
          return {
            kind: "rejected",
            reason: "input_conflict",
            error: "ページを読み直して、もう一度お試しください。",
          };
        if (target.kind === "create") {
          const accepted = await this.ctx.storage.get<Operation>(
            `op:${alias.operationId}`,
          );
          if (
            accepted &&
            targetKey(accepted.confirmation.target) !== targetKey(target)
          )
            return {
              kind: "rejected",
              reason: "input_conflict",
              error:
                "別のルームへの移動が先に進んでいます。ホームからもう一度お試しください。",
            };
        }
        return this.resume(userId, alias.operationId);
      }
      const previous = await this.ctx.storage.get<Operation>(
        `op:${operationId}`,
      );
      if (previous) {
        if (
          previous.userId !== userId ||
          targetKey(previous.confirmation.target) !== targetKey(target)
        )
          return {
            kind: "rejected",
            reason: "input_conflict",
            error: "ページを読み直して、もう一度お試しください。",
          };
        if (target.kind === "create" && previous.result?.kind === "ready") {
          try {
            await reserveRoomCreation(
              this.env.DB,
              userId,
              target.input.requestId,
              target.input.name,
            );
          } catch (cause) {
            return creationFailure(cause) ?? participationUnavailable();
          }
        }
        return this.resume(userId, operationId);
      }
    }
    const active = await this.activeOperation();
    if (active) {
      const op = await this.ctx.storage.get<Operation>(`op:${active}`);
      if (!op)
        return {
          kind: "rejected",
          reason: "busy",
          error:
            "検証ステップを準備しています。同じステップを再試行してください。",
        };
      await this.normalizeConfirmation(op);
      if (op.phase !== "ready") {
        if (operationId && operationId !== active)
          await this.ctx.storage.put(`request:${operationId}`, {
            userId,
            target,
            operationId: active,
          });
        if (targetKey(op.confirmation.target) === targetKey(target))
          return this.resume(userId, active);
        return this.pending(op);
      }
    }
    // ready済みの作成再送は、現在の参加先を動かす新しい意思として扱わない。
    try {
      if (target.kind === "create") {
        const status = await getCreationStatus(
          this.env.DB,
          userId,
          target.input.requestId,
        );
        if (status.kind === "ready") {
          await reserveRoomCreation(
            this.env.DB,
            userId,
            target.input.requestId,
            target.input.name,
          );
          return {
            kind: "ready",
            roomId: status.roomId,
            inviteCode: status.inviteCode,
          };
        }
        if (status.kind === "closed") throw new CreationGone();
      }
      const destination = await findDestination(
        this.env,
        this.room,
        userId,
        target,
      );
      const sources = await this.index.sources(userId, destination?.roomId);
      if (onlyWhenFree && sources.length)
        return {
          kind: "rejected",
          reason: CONTINUATION_ELSEWHERE_REASON,
          error: "別のルームに参加しています。",
        };
      if (target.kind === "join" && sources.length && !operationId)
        return {
          kind: "rejected",
          reason: "update_required",
          error: "ページを読み直して、もう一度お試しください。",
        };
      const confirmation: ParticipationConfirmation = {
        operationId: operationId ?? crypto.randomUUID(),
        version: 0,
        target,
        targetName:
          target.kind === "create"
            ? target.input.name || "新しいルーム"
            : destination
              ? await this.room(destination.roomId).participationName(
                  destination.inviteCode,
                )
              : "ルーム",
        sources,
      };
      const op: Operation = {
        userId,
        confirmation,
        phase: "confirmation",
        left: [],
        sourceHistory: [...sources],
        outcomeAccess: "retain",
        ...(destination ? { destination } : {}),
      };
      await this.ctx.storage.transaction(async (tx) => {
        await tx.put(`op:${confirmation.operationId}`, op);
        await tx.put("active", confirmation.operationId);
      });
      return this.resume(userId, confirmation.operationId);
    } catch (cause) {
      const known = creationFailure(cause);
      if (known) return known;
      return {
        kind: "rejected",
        reason: "destination_unavailable",
        error:
          cause instanceof Error ? cause.message : "移動先を確認できません。",
      };
    }
  }
  private sourceHistory(op: Operation): ParticipationSource[] {
    const sources = new Map(
      (op.sourceHistory ?? op.confirmation.sources).map((source) => [
        source.roomId,
        source,
      ]),
    );
    for (const source of op.confirmation.sources)
      sources.set(source.roomId, source);
    op.sourceHistory = [...sources.values()];
    return op.sourceHistory;
  }

  private async reconcileExits(userId: string, op: Operation): Promise<void> {
    for (const source of this.sourceHistory(op)) {
      const receipt = await this.room(source.roomId).participationReceipt(
        userId,
        op.confirmation.operationId,
      );
      if (receipt) {
        if (!op.left.includes(source.roomId)) op.left.push(source.roomId);
      }
    }
    await this.ctx.storage.put(`op:${op.confirmation.operationId}`, op);
  }

  private async failureContext(
    userId: string,
    op: Operation,
  ): Promise<ParticipationFailureContext> {
    const exitedSources: ParticipationFailureContext["exitedSources"] = [];
    for (const source of this.sourceHistory(op)) {
      const stub = this.room(source.roomId);
      const receipt = await stub.participationReceipt(
        userId,
        op.confirmation.operationId,
      );
      if (receipt) {
        exitedSources.push({
          roomId: source.roomId,
          name: source.name,
          result: receipt,
        });
      } else if (!(await stub.isMember(userId)) || !(await stub.isJoinable()))
        exitedSources.push({
          roomId: source.roomId,
          name: source.name,
          result: "inactive",
        });
    }
    const remainingSources = await this.index.sources(userId);
    return {
      operationId: op.confirmation.operationId,
      exitedSources,
      remainingSources,
      ...(remainingSources.length === 1
        ? { currentRoomId: remainingSources[0].roomId }
        : {}),
    };
  }

  private async finishReady(
    userId: string,
    op: Operation,
    result: Extract<ParticipationResult, { kind: "ready" }>,
  ): Promise<ParticipationResult> {
    await this.reconcileExits(userId, op);
    const exitedRoomNames: string[] = [];
    for (const source of this.sourceHistory(op)) {
      const receipt = await this.room(source.roomId).participationReceipt(
        userId,
        op.confirmation.operationId,
      );
      if (receipt === "left" || receipt === "disbanded")
        exitedRoomNames.push(source.name);
    }
    result = {
      ...result,
      operationId: op.confirmation.operationId,
      exitedRoomNames,
    };
    op.result = result;
    op.phase = "ready";
    op.terminalFailure = undefined;
    const destination =
      op.destination ?? (await findRoomById(this.env.DB, result.roomId));
    if (!destination) throw new Error("参加先を確認できません。");
    await this.ctx.storage.transaction(async (tx) => {
      await tx.put(`op:${op.confirmation.operationId}`, op);
      await this.index.arrive(tx, destination, result.roomId, op.left);
      if ((await tx.get("active")) === op.confirmation.operationId)
        await tx.delete("active");
    });
    return result;
  }
  private async committedCreation(
    userId: string,
    op: Operation,
  ): Promise<Extract<ParticipationResult, { kind: "ready" }> | null> {
    const target = op.confirmation.target;
    if (target.kind !== "create") return null;
    const status = await getCreationStatus(
      this.env.DB,
      userId,
      target.input.requestId,
    );
    if (status.kind !== "ready") return null;
    const detail = await readCreationRequest(
      this.env.DB,
      userId,
      target.input.requestId,
    );
    if (
      (!detail && op.phase !== "joining") ||
      (detail && detail.name !== (target.input.name?.trim() || ""))
    )
      return null;
    return {
      kind: "ready",
      roomId: status.roomId,
      inviteCode: status.inviteCode,
    };
  }

  private async finishFailure(
    userId: string,
    op: Operation,
    reason: string,
    error: string,
  ): Promise<ParticipationResult> {
    const id = op.confirmation.operationId;
    op.terminalFailure = { reason, error };
    this.sourceHistory(op);
    // RPCの応答消失中にリセットされても、次の再開は退出へ戻らず取消fenceを完了する。
    await this.ctx.storage.put(`op:${id}`, op);
    if (
      op.confirmation.target.kind === "create" &&
      op.phase !== "confirmation" &&
      reason !== "input_conflict" &&
      reason !== "update_required"
    ) {
      const target = op.confirmation.target;
      const committed = await this.committedCreation(userId, op);
      if (committed && op.phase === "joining")
        return await this.finishReady(userId, op, committed);
      const control = await readCreationControl(
        this.env.DB,
        userId,
        target.input.requestId,
      );
      // readyは確定済み結果。新しい受付の拒否で既存の公開ルームを解散しない。
      if (control && control.status !== "ready") {
        await this.env.DB.prepare(
          "UPDATE room_creation_control SET status='closed' WHERE user_id=? AND request_id=? AND status='pending'",
        )
          .bind(userId, control.request_id)
          .run();
        const published = await this.committedCreation(userId, op);
        if (published && op.phase === "joining")
          return await this.finishReady(userId, op, published);
        const current = await readCreationControl(
          this.env.DB,
          userId,
          target.input.requestId,
        );
        if (current?.status === "closed") {
          await this.room(control.room_id).closeCreationForParticipation(
            creationIdentity(control),
          );
          await deleteRoom(this.env.DB, control.room_id);
        }
      }
    }
    const roomIds = new Set(op.sourceHistory?.map((source) => source.roomId));
    if (op.destination) roomIds.add(op.destination.roomId);
    for (const roomId of roomIds)
      await this.room(roomId).cancelParticipation(
        userId,
        id,
        op.generation ?? 0,
      );
    const failure = await this.failureContext(userId, op);
    op.result = { kind: "rejected", reason, error, failure };
    op.phase = "ready";
    await this.ctx.storage.transaction(async (tx) => {
      await tx.put(`op:${id}`, op);
      const generation = (await tx.get<number>("generation")) ?? 0;
      await tx.put(
        "generation",
        Math.max(generation, (op.generation ?? 0) + 1),
      );
      if ((await tx.get("active")) === id) await tx.delete("active");
    });
    return op.result;
  }

  private async admission(
    userId: string,
    op: Operation,
  ): Promise<
    | { kind: "admitted"; expiresAt: number }
    | { kind: "joined" }
    | { kind: "rejected"; reason: string; error: string }
  > {
    const target = op.confirmation.target;
    if (target.kind === "create") {
      const creation = await reserveRoomCreation(
        this.env.DB,
        userId,
        target.input.requestId,
        target.input.name,
      );
      if (
        !(await this.env.DB.prepare("SELECT id FROM rooms WHERE id=?")
          .bind(creation.room_id)
          .first())
      )
        throw new CreationGone();
      op.destination = {
        roomId: creation.room_id,
        inviteCode: creation.invite_code,
        hostId: userId,
      };
      const status = await this.room(
        creation.room_id,
      ).inspectOrCloseExpiredCreation(creationIdentity(creation));
      if (status === "closed")
        return {
          kind: "rejected",
          reason: "closed",
          error: "作成先は終了しています。この移動の処理を終了しました。",
        };
      return { kind: "admitted", expiresAt: creation.expires_at };
    }
    const room = op.destination;
    if (!room) throw new Error("移動先を確認できません。");
    const stub = this.room(room.roomId),
      id = op.confirmation.operationId,
      generation = op.generation ?? 0;
    if (
      (await stub.participationAdmission(userId, id, generation)) === "joined"
    )
      return { kind: "joined" };
    const reserved = await stub.reserveParticipation(userId, id, generation);
    if (reserved !== "ok")
      return {
        kind: "rejected",
        reason:
          reserved === "room-full"
            ? "destination_full"
            : reserved === "room-closed"
              ? "destination_closed"
              : reserved === "room-locked"
                ? "destination_locked"
                : "stale_operation",
        error:
          reserved === "room-full"
            ? "移動先は満員です。この移動の処理を終了しました。"
            : reserved === "room-closed"
              ? "移動先は終了しています。この移動の処理を終了しました。"
              : reserved === "room-locked"
                ? ENTRY_LOCKED_MESSAGE
                : "古い移動の処理を終了しました。現在の参加先を確認してください。",
      };
    const expiresAt = await stub.participationReservationExpiresAt(
      userId,
      id,
      generation,
    );
    if (expiresAt === null)
      throw new Error(
        "参加枠の有効期限を確認できません。同じ操作で結果を確認してください。",
      );
    return { kind: "admitted", expiresAt };
  }

  /** 同じ永続操作を最大3回進める。応答喪失もRoomDOのreceiptで照合する。 */
  async resume(userId: string, id: string): Promise<ParticipationResult> {
    let result: ParticipationResult = {
      kind: "rejected",
      reason: "not_found",
      error: "もう一度お試しください。",
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      result = await this.step(userId, id, "retain", 0);
      if (result.kind !== "pending") return result;
    }
    return {
      ...result,
      error: "ルームに移動できませんでした。もう一度お試しください。",
    };
  }

  private async step(
    userId: string,
    id: string,
    _outcomeAccess: LeaveOutcomeAccess,
    _confirmationVersion: number,
  ): Promise<ParticipationResult> {
    const op = await this.ctx.storage.get<Operation>(`op:${id}`);
    if (!op || op.userId !== userId)
      return {
        kind: "rejected",
        reason: "not_found",
        error: "この操作を確認できません。",
      };
    await this.normalizeConfirmation(op);
    // 本人退出の成果は常に保持するため、旧discardとretainの再送を同じ操作として扱う。
    if (op.result) {
      if ((await this.activeOperation()) === id)
        await this.ctx.storage.delete("active");
      return op.result;
    }
    try {
      if (op.phase === "joining" && !op.terminalFailure) {
        const committed = await this.committedCreation(userId, op);
        if (committed) return await this.finishReady(userId, op, committed);
      }
    } catch {
      return this.pending(op);
    }
    if (op.terminalFailure) {
      try {
        return await this.finishFailure(
          userId,
          op,
          op.terminalFailure.reason,
          op.terminalFailure.error,
        );
      } catch {
        return this.pending(op);
      }
    }
    this.sourceHistory(op);
    const latestGeneration =
      (await this.ctx.storage.get<number>("generation")) ?? 0;
    if (op.generation !== undefined && op.generation < latestGeneration) {
      op.result = {
        kind: "rejected",
        reason: "stale_operation",
        error: "この移動は古い操作です。現在の参加先を確認してください。",
      };
      op.phase = "ready";
      await this.ctx.storage.put(`op:${id}`, op);
      if ((await this.activeOperation()) === id)
        await this.ctx.storage.delete("active");
      return op.result;
    }
    const active = await this.activeOperation();
    if (active && active !== id) {
      const other = await this.ctx.storage.get<Operation>(`op:${active}`);
      return other
        ? this.pending(other)
        : {
            kind: "rejected",
            reason: "busy",
            error: "別の移動を処理しています。",
          };
    }
    const save = () => this.ctx.storage.put(`op:${id}`, op);
    try {
      if (op.phase === "confirmation") {
        const committed = await this.committedCreation(userId, op);
        if (committed && op.confirmation.target.kind === "create") {
          await reserveRoomCreation(
            this.env.DB,
            userId,
            op.confirmation.target.input.requestId,
            op.confirmation.target.input.name,
          );
          return await this.finishReady(userId, op, committed);
        }
        const destination = await findDestination(
          this.env,
          this.room,
          userId,
          op.confirmation.target,
        );
        const current = await this.index.sources(userId, destination?.roomId);
        if (
          JSON.stringify(current) !== JSON.stringify(op.confirmation.sources)
        ) {
          op.confirmation.sources = current;
          op.confirmation.version = op.confirmation.version + 1;
          await save();
          this.sourceHistory(op);
        }
        op.generation ??=
          ((await this.ctx.storage.get<number>("generation")) ?? 0) + 1;
        await this.ctx.storage.transaction(async (tx) => {
          await tx.put("generation", op.generation);
          await tx.put("active", id);
          await tx.put(`op:${id}`, op);
        });
        op.outcomeAccess = "retain";
        if (op.confirmation.target.kind === "create") {
          const input = op.confirmation.target.input;
          const creation = await reserveRoomCreation(
            this.env.DB,
            userId,
            input.requestId,
            input.name,
          );
          if (
            !(await this.env.DB.prepare("SELECT id FROM rooms WHERE id=?")
              .bind(creation.room_id)
              .first())
          )
            throw new CreationGone();
          op.destination = {
            roomId: creation.room_id,
            inviteCode: creation.invite_code,
            hostId: userId,
          };
        } else if (destination) {
          const reservation = await this.room(
            destination.roomId,
          ).reserveParticipation(userId, id, op.generation);
          if (reservation !== "ok")
            return await this.finishFailure(
              userId,
              op,
              reservation === "room-full"
                ? "destination_full"
                : reservation === "room-closed"
                  ? "destination_closed"
                  : reservation === "room-locked"
                    ? "destination_locked"
                    : "stale_operation",
              "移動先の参加枠を確保できないため、この移動の処理を終了しました。",
            );
        }
        op.phase = "leaving";
        await this.ctx.storage.transaction(async (tx) => {
          await tx.put("active", id);
          await tx.put(`op:${id}`, op);
        });
      }
      if (op.phase === "leaving") {
        await this.reconcileExits(userId, op);
        for (const source of op.confirmation.sources) {
          if (op.left.includes(source.roomId)) continue;
          const stub = this.room(source.roomId);
          let result = await stub.participationReceipt(userId, id);
          if (!result) {
            const room = await findRoomById(this.env.DB, source.roomId);
            // 完了・除外・通常退出などはRoomDOで再照合し、未確定の退出と区別する。
            if (
              !room ||
              !(await stub.isMember(userId)) ||
              !(await stub.isJoinable())
            ) {
              op.left.push(source.roomId);
              await save();
              continue;
            }
            // 保存待ち・DO停止・部分退出の再開では、破壊的処理の直前にも予約を再照合する。
            const admission = await this.admission(userId, op);
            if (admission.kind === "rejected")
              return await this.finishFailure(
                userId,
                op,
                admission.reason,
                admission.error,
              );
            if (admission.kind === "joined")
              throw new Error(
                "移動先の参加は確定しています。元ルームの処理結果を確認してください。",
              );
            await stub.ensureSharedOutcome(source.roomId, room.createdAt);
            const leaving = await stub.leaveForParticipation(
              userId,
              id,
              source,
              room.hostId,
              op.outcomeAccess,
              op.generation ?? 0,
              admission.expiresAt,
            );
            if (leaving === "busy" || leaving === "reservation-expired")
              return this.pending(op);
            if (leaving === "changed") {
              const current = await this.index.sources(
                userId,
                op.destination?.roomId,
              );
              op.confirmation.sources = current;
              op.confirmation.version = op.confirmation.version + 1;
              op.confirmation.progress = op.left.length
                ? "partially_left"
                : "confirming";
              op.phase = "confirmation";
              await save();
              return this.pending(op);
            }
            result = leaving;
          }
          op.left.push(source.roomId);
          await save();
        }
        op.phase = "joining";
        await save();
      }
      if (op.phase === "joining") {
        let result: Extract<ParticipationResult, { kind: "ready" }>;
        const target = op.confirmation.target;
        const displayName = findUserDisplayNameById(this.env.DB, userId).then(
          (name) => name ?? defaultDisplayName(userId),
        );
        if (target.kind === "create") {
          const [name, creation] = await Promise.all([
            displayName,
            reserveRoomCreation(
              this.env.DB,
              userId,
              target.input.requestId,
              target.input.name,
            ),
          ]);
          await completeRoomCreation(this.env.DB, creation, async () => {
            const result = await this.room(creation.room_id).initializeCreation(
              creationIdentity(creation),
              name,
              creation.name,
            );
            if (result === "closed") throw new CreationGone();
          });
          result = {
            kind: "ready",
            roomId: creation.room_id,
            inviteCode: creation.invite_code,
          };
        } else {
          const name = await displayName;
          const room = op.destination;
          if (!room) throw new Error("移動先を確認できません。");
          const stub = this.room(room.roomId);
          const admission = await this.admission(userId, op);
          if (admission.kind === "rejected")
            return await this.finishFailure(
              userId,
              op,
              admission.reason,
              admission.error,
            );
          const joined = await stub.commitParticipation(
            userId,
            name,
            id,
            op.generation ?? 0,
          );
          if (joined !== "ok")
            throw new Error(
              "移動先の参加結果を確認できません。同じ操作を再試行してください。",
            );
          result = { kind: "ready", roomId: room.roomId };
        }
        return await this.finishReady(userId, op, result);
      }
      return this.pending(op);
    } catch (cause) {
      const known = creationFailure(cause);
      if (known?.kind === "rejected") {
        try {
          return await this.finishFailure(
            userId,
            op,
            known.reason,
            known.error,
          );
        } catch {
          return this.pending(op);
        }
      }
      const result = this.pending(op);
      if (result.kind === "pending")
        result.error = cause instanceof Error ? cause.message : result.error;
      return result;
    }
  }
}
