// ルームの作成。同じ作成の要求が何度届いても、遅れて届いても、ルームを 1 つだけ作る。
// 作ったか・取り消したかの印（room_creation_marker）をここだけが書く（閉じるときの印は room-closing.ts）。
import {
  type CreationIdentity,
  type CreationInspection,
  creationIssuedAt,
  ROOM_CREATION_FUTURE_MS,
  ROOM_CREATION_WINDOW_MS,
} from "../../contracts/room-creation";
import { syncRoomAlarm } from "./alarms";
import type { RoomBroadcaster } from "./broadcast";
import { isRoomClosed } from "./completed-rooms";
import { upsertMember } from "./members";
import { savePhase } from "./phase-store";
import type { RoomClosing } from "./room-closing";
import type { SharedOutcomeStorage } from "./shared-outcome-storage";
import { readOutcomeState } from "./shared-outcomes";

type CreationScope = {
  storage: DurableObjectStorage;
  broadcaster: RoomBroadcaster;
  closing: RoomClosing;
  outcomes: SharedOutcomeStorage;
  disband: () => Promise<unknown>;
};

export class RoomCreation {
  constructor(private readonly scope: CreationScope) {}

  private get sql(): SqlStorage {
    return this.scope.storage.sql;
  }

  /** この人が作り終えた、閉じても期限切れでもないルームか。違えば例外にする。 */
  requireCreated(hostId: string): void {
    const marker = this.sql
      .exec<{ host_id: string }>(
        "SELECT host_id FROM room_creation_marker WHERE id=1",
      )
      .toArray()[0];
    if (
      !marker ||
      marker.host_id !== hostId ||
      isRoomClosed(this.sql) ||
      (readOutcomeState(this.sql)?.expires_at ?? Infinity) <= Date.now()
    )
      throw new Error("終了したルーム、または旧作成プロトコルです。");
  }

  /** 作る。期限を過ぎた要求と、取り消した後に届いた要求では作らない。 */
  async initialize(
    identity: CreationIdentity,
    hostName?: string,
    name?: string,
  ): Promise<CreationInspection> {
    const result = this.decide(identity, false, hostName, name);
    await this.scope.storage.sync();
    if (result === "ready") {
      this.scope.closing.syncIdleDeadline();
      await syncRoomAlarm(this.scope.storage, this.sql);
      await this.scope.outcomes.flushSharedOutcome();
    }
    return result;
  }

  /** 作らずに、作り終えたかを答える。期限を過ぎていれば、後から作れないよう閉じた印を残す。 */
  async inspectOrCloseExpired(
    identity: CreationIdentity,
  ): Promise<CreationInspection> {
    const result = this.decide(identity, true);
    await this.scope.storage.sync();
    return result;
  }

  /** 作成を取り消す。作り終えていたルームは閉じる（完了した成果は残す）。 */
  async closeForParticipation(identity: CreationIdentity): Promise<void> {
    this.scope.storage.transactionSync(() => {
      const marker = this.sql
        .exec(
          "SELECT host_id,request_id,room_id FROM room_creation_marker WHERE id=1",
        )
        .toArray()[0];
      if (
        marker &&
        (marker.host_id !== identity.creator ||
          (marker.request_id !== null &&
            (marker.request_id !== identity.requestId ||
              marker.room_id !== identity.roomId)))
      )
        throw new Error("作成identityが一致しません。");
      if (
        !marker &&
        (this.sql.exec("SELECT 1 FROM members LIMIT 1").toArray().length ||
          readOutcomeState(this.sql))
      )
        throw new Error("既存ルームの作成は取り消せません。");
      this.sql.exec(
        "INSERT INTO room_creation_marker(id,host_id,closed,request_id,room_id,expires_at) VALUES(1,?,1,?,?,?) ON CONFLICT(id) DO UPDATE SET closed=1",
        identity.creator,
        identity.requestId,
        identity.roomId,
        identity.expiresAt,
      );
    });
    // 取消のclosed markerが遅延initializeを止める。完了成果の閲覧権はdisbandが維持する。
    await this.scope.disband();
    await this.scope.storage.sync();
  }

  private decide(
    identity: CreationIdentity,
    closeOnly: boolean,
    hostName?: string,
    name?: string,
  ): CreationInspection {
    return this.scope.storage.transactionSync(() => {
      const issued = creationIssuedAt(identity.requestId);
      if (
        issued !== null &&
        ((!identity.legacy &&
          identity.expiresAt !== issued + ROOM_CREATION_WINDOW_MS) ||
          (!identity.legacy && issued > Date.now() + ROOM_CREATION_FUTURE_MS))
      )
        throw new Error("作成期限が不正です。");
      const marker = this.sql
        .exec<{
          host_id: string;
          request_id: string | null;
          room_id: string | null;
          expires_at: number | null;
          closed: number;
        }>("SELECT * FROM room_creation_marker WHERE id=1")
        .toArray()[0];
      if (marker) {
        if (
          marker.host_id !== identity.creator ||
          (marker.request_id !== null &&
            (marker.request_id !== identity.requestId ||
              marker.room_id !== identity.roomId ||
              marker.expires_at !== identity.expiresAt))
        )
          throw new Error("作成identityが一致しません。");
        if (
          marker.closed === 1 ||
          isRoomClosed(this.sql) ||
          (readOutcomeState(this.sql)?.expires_at ?? Infinity) <= Date.now()
        )
          return "closed";
        // 旧markerは既存初期化の事実のみ引き継ぐ。状態は書き直さない。
        if (marker.request_id === null)
          this.sql.exec(
            "UPDATE room_creation_marker SET request_id=?,room_id=?,expires_at=? WHERE id=1",
            identity.requestId,
            identity.roomId,
            identity.expiresAt,
          );
        return "ready";
      }
      // 旧ルームのstateありmarkerなしを空ルームと解釈しない。
      if (
        this.sql.exec("SELECT 1 FROM members LIMIT 1").toArray().length ||
        readOutcomeState(this.sql) ||
        Number(
          this.sql
            .exec("SELECT phase_revision FROM room_state WHERE id=1")
            .one().phase_revision,
        ) > 0 ||
        this.sql.exec("SELECT 1 FROM notes LIMIT 1").toArray().length > 0 ||
        isRoomClosed(this.sql)
      )
        throw new Error("既存ルームは再初期化できません。");
      if (Date.now() >= identity.expiresAt) {
        this.sql.exec(
          "INSERT INTO room_creation_marker(id,host_id,closed,request_id,room_id,expires_at) VALUES(1,?,1,?,?,?)",
          identity.creator,
          identity.requestId,
          identity.roomId,
          identity.expiresAt,
        );
        return "closed";
      }
      if (closeOnly) return "pending";
      const member = upsertMember(
        this.sql,
        this.scope.broadcaster,
        identity.creator,
        hostName,
      );
      if (!member.ok) throw new Error("作成者を登録できません。");
      savePhase(this.sql, { kind: "lobby" });
      this.scope.outcomes.initializeSharedOutcomeState(identity.roomId, name);
      this.sql.exec(
        "INSERT INTO room_creation_marker(id,host_id,request_id,room_id,expires_at) VALUES(1,?,?,?,?)",
        identity.creator,
        identity.requestId,
        identity.roomId,
        identity.expiresAt,
      );
      if (Date.now() >= identity.expiresAt)
        throw new Error("作成受付の期限が過ぎました。");
      return "ready";
    });
  }
}
