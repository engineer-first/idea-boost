import {
  PARTICIPATION_RESERVATION_MS,
  type ParticipationSource,
} from "../../contracts/room-participation";
import type { RoomBroadcaster } from "./broadcast";
import { mayEnterContinuation } from "./canvas-continuation";
import { isRoomClosed } from "./completed-rooms";
import { isEntryLocked } from "./entry-lock";
import { appendFreePresentationMember } from "./free-presentation";
import { findMember, isMember, upsertMember } from "./members";
import { getPendingPhaseTransition } from "./phase-store";
import { broadcastSharing } from "./sharing";
import { appendSharingMember } from "./sharing-state";

export type ParticipationAcceptance =
  "ok" | "room-full" | "room-closed" | "room-locked";

export type LeaveForParticipationResult =
  "left" | "disbanded" | "changed" | "busy" | "reservation-expired";

type ReservationScope = {
  storage: DurableObjectStorage;
  broadcaster: RoomBroadcaster;
  /** 使われていない期限の切れたルームを閉じたうえで、新しい人を入れてよいか。 */
  isJoinable: () => boolean;
  /** 成果の期限まで含めて、今もこのルームの参加者か。 */
  isMember: (userId: string) => boolean;
  /** 見返しの権利を残して退出させる。beforeRemove は在籍の削除と同じ transaction で動く。 */
  leaveMember: (userId: string, beforeRemove: () => void) => void;
  flushLeave: () => Promise<void>;
};

export class ParticipationReservations {
  constructor(private readonly scope: ReservationScope) {}

  private get sql(): SqlStorage {
    return this.scope.storage.sql;
  }

  preview(
    userId: string,
    roomId: string,
    inviteCode: string,
  ): ParticipationSource | null {
    if (!this.scope.isMember(userId) || isRoomClosed(this.sql)) return null;
    const identity = this.sql
      .exec("SELECT room_name FROM shared_outcome_identity WHERE id=1")
      .toArray()[0];
    return {
      roomId,
      inviteCode,
      name: String(identity?.room_name || `ルーム ${inviteCode}`),
      action: "leave",
    };
  }

  /** 新しく入れてよいか。在籍している人と、前に色を割り当てた人は人数の上限に数え直さない。 */
  canAccept(userId: string): ParticipationAcceptance {
    if (!this.scope.isJoinable()) return "room-closed";
    if (isMember(this.sql, userId)) return "ok";
    // 続きのルームは、元の成果を見返せる人だけが入れる（招待コードでも同じ、ADR 0044）。
    if (!mayEnterContinuation(this.sql, userId)) return "room-locked";
    // 締め切り後は、在籍していない人（退出した人を含む）を新しく入れない。
    if (isEntryLocked(this.sql)) return "room-locked";
    const assigned = this.sql
      .exec("SELECT 1 FROM member_color_assignments WHERE user_id=?", userId)
      .toArray().length;
    return assigned ||
      Number(
        this.sql
          .exec("SELECT COUNT(*) AS n FROM member_color_assignments")
          .one().n,
      ) < 20
      ? "ok"
      : "room-full";
  }

  reserve(
    userId: string,
    operationId: string,
    generation: number,
  ): ParticipationAcceptance | "stale" {
    return this.scope.storage.transactionSync(() => {
      this.sql.exec(
        "DELETE FROM room_participation_reservations WHERE expires_at<=?",
        Date.now(),
      );
      const fence = this.sql
        .exec(
          "SELECT generation,operation_id FROM room_participation_fences WHERE user_id=?",
          userId,
        )
        .toArray()[0];
      if (
        fence &&
        (Number(fence.generation) > generation ||
          (Number(fence.generation) === generation &&
            fence.operation_id !== operationId))
      )
        return "stale";
      const accepted = this.canAccept(userId);
      if (accepted !== "ok") return accepted;
      const ownsColor = this.sql
        .exec("SELECT 1 FROM member_color_assignments WHERE user_id=?", userId)
        .toArray().length;
      const occupied =
        Number(
          this.sql
            .exec("SELECT COUNT(*) AS n FROM member_color_assignments")
            .one().n,
        ) +
        Number(
          this.sql
            .exec(
              "SELECT COUNT(*) AS n FROM room_participation_reservations r WHERE user_id<>? AND NOT EXISTS(SELECT 1 FROM member_color_assignments c WHERE c.user_id=r.user_id)",
              userId,
            )
            .one().n,
        );
      if (!ownsColor && occupied >= 20) return "room-full";
      this.sql.exec(
        "INSERT INTO room_participation_reservations(user_id,operation_id,generation,expires_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET operation_id=excluded.operation_id,generation=excluded.generation,expires_at=excluded.expires_at",
        userId,
        operationId,
        generation,
        Date.now() + PARTICIPATION_RESERVATION_MS,
      );
      this.sql.exec(
        "INSERT INTO room_participation_fences(user_id,generation,operation_id) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET generation=excluded.generation,operation_id=excluded.operation_id,joined=0 WHERE generation<excluded.generation",
        userId,
        generation,
        operationId,
      );
      return "ok";
    });
  }

  admission(
    userId: string,
    operationId: string,
    generation: number,
  ): "joined" | "prepared" | "stale" | "missing" {
    const fence = this.sql
      .exec(
        "SELECT generation,operation_id,joined FROM room_participation_fences WHERE user_id=?",
        userId,
      )
      .toArray()[0];
    if (!fence) return "missing";
    if (fence.generation !== generation || fence.operation_id !== operationId)
      return "stale";
    if (fence.joined === 1) return "joined";
    return this.expiresAt(userId, operationId, generation) !== null
      ? "prepared"
      : "missing";
  }

  expiresAt(
    userId: string,
    operationId: string,
    generation: number,
  ): number | null {
    const row = this.sql
      .exec(
        "SELECT expires_at FROM room_participation_reservations WHERE user_id=? AND operation_id=? AND generation=? AND expires_at>?",
        userId,
        operationId,
        generation,
        Date.now(),
      )
      .toArray()[0];
    return row ? Number(row.expires_at) : null;
  }

  async cancel(
    userId: string,
    operationId: string,
    generation: number,
  ): Promise<void> {
    // 取消しも単調なfenceとして残し、先に照合したreceiptの後に届く旧RPCを拒否する。
    this.scope.storage.transactionSync(() => {
      this.release(userId, operationId);
      const fence = this.sql
        .exec(
          "SELECT generation FROM room_participation_fences WHERE user_id=?",
          userId,
        )
        .toArray()[0];
      if (!fence || Number(fence.generation) <= generation)
        this.sql.exec(
          "INSERT INTO room_participation_fences(user_id,generation,operation_id,joined) VALUES(?,?,?,0) ON CONFLICT(user_id) DO UPDATE SET generation=excluded.generation,operation_id=excluded.operation_id,joined=0",
          userId,
          generation + 1,
          `cancel:${operationId}`,
        );
    });
    await this.scope.storage.sync();
  }

  /** 予約を外す。世代は残す。 */
  release(userId: string, operationId: string): void {
    this.sql.exec(
      "DELETE FROM room_participation_reservations WHERE user_id=? AND operation_id=?",
      userId,
      operationId,
    );
  }

  async commit(
    userId: string,
    name: string,
    operationId: string,
    generation: number,
  ): Promise<"ok" | "stale" | "unavailable"> {
    const fence = this.sql
      .exec(
        "SELECT generation,operation_id,joined FROM room_participation_fences WHERE user_id=?",
        userId,
      )
      .toArray()[0];
    if (
      !fence ||
      fence.generation !== generation ||
      fence.operation_id !== operationId
    )
      return "stale";
    // 再送では会員を再作成しない。退出・除外後もreceiptは操作の終端として残る。
    if (fence.joined === 1) return "ok";
    const reservation = this.sql
      .exec(
        "SELECT expires_at FROM room_participation_reservations WHERE user_id=? AND operation_id=?",
        userId,
        operationId,
      )
      .toArray()[0];
    if (
      !reservation ||
      Number(reservation.expires_at) <= Date.now() ||
      !this.scope.isJoinable() ||
      // 予約の後に締め切られたら、まだ在籍していない人は確定させない。
      (isEntryLocked(this.sql) && !isMember(this.sql, userId)) ||
      // 予約の後に元の成果を見返せなくなった人も確定させない（ADR 0044）。
      (!mayEnterContinuation(this.sql, userId) && !isMember(this.sql, userId))
    )
      return "unavailable";
    const result = this.scope.storage.transactionSync(() => {
      const joined = upsertMember(
        this.sql,
        this.scope.broadcaster,
        userId,
        name,
      );
      if (!joined.ok) return "unavailable" as const;
      this.sql.exec(
        "UPDATE room_participation_fences SET joined=1 WHERE user_id=?",
        userId,
      );
      this.release(userId, operationId);
      return "ok" as const;
    });
    const member = result === "ok" ? findMember(this.sql, userId) : null;
    if (member && appendSharingMember(this.sql, member))
      broadcastSharing({ sql: this.sql, broadcaster: this.scope.broadcaster });
    if (member)
      appendFreePresentationMember(this.sql, this.scope.broadcaster, member);
    await this.scope.storage.sync();
    return result;
  }

  receipt(userId: string, operationId: string): "left" | "disbanded" | null {
    const row = this.sql
      .exec(
        "SELECT result FROM room_participation_receipts WHERE operation_id=? AND user_id=?",
        operationId,
        userId,
      )
      .toArray()[0];
    return row ? (row.result as "left" | "disbanded") : null;
  }

  async leaveFor(
    userId: string,
    operationId: string,
    expected: ParticipationSource,
    generation: number,
    destinationLeaseExpiresAt?: number,
  ): Promise<LeaveForParticipationResult> {
    const receipt = this.receipt(userId, operationId);
    if (receipt) {
      await this.scope.storage.sync();
      await this.scope.flushLeave();
      return receipt;
    }
    const fence = this.sql
      .exec(
        "SELECT generation FROM room_participation_fences WHERE user_id=?",
        userId,
      )
      .toArray()[0];
    if (fence && Number(fence.generation) > generation) return "changed";
    if (
      destinationLeaseExpiresAt !== undefined &&
      Date.now() >= destinationLeaseExpiresAt
    )
      return "reservation-expired";
    const current = this.preview(userId, expected.roomId, expected.inviteCode);
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "changed";
    if (getPendingPhaseTransition(this.sql)) return "busy";
    // 閲覧権・在籍・receiptを同じ同期transactionで確定する。
    this.scope.leaveMember(userId, () => {
      this.sql.exec(
        "INSERT INTO room_participation_receipts(operation_id,user_id,result) VALUES(?,?,'left')",
        operationId,
        userId,
      );
    });
    await this.scope.storage.sync();
    await this.scope.flushLeave();
    return "left";
  }
}
