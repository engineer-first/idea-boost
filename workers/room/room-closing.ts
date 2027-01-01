// ルームを閉じる処理と、使われていないルームの期限。閉じるときに消す物の一覧はここだけに書く。
import {
  WS_CLOSE_ROOM_DISBANDED,
  WS_CLOSE_ROOM_DISBANDED_REASON,
} from "../../contracts/room-protocol";
import { syncRoomAlarm } from "./alarms";
import type { RoomBroadcaster, SocketAttachment } from "./broadcast";
import { continuationExpiresAt } from "./canvas-continuation";
import { isRoomClosed } from "./completed-rooms";
import { isMember } from "./members";

type ClosingScope = {
  storage: DurableObjectStorage;
  broadcaster: RoomBroadcaster;
  /** 部屋の接続だけ（PRD の同時編集の接続は含めない）。 */
  roomSockets: () => WebSocket[];
  waitUntil: (promise: Promise<unknown>) => void;
};

export class RoomClosing {
  constructor(private readonly scope: ClosingScope) {}

  private get sql(): SqlStorage {
    return this.scope.storage.sql;
  }

  // 閉鎖と在籍消去は、参加要求と競合しないようawaitより前に確定する。
  closeRoom(operationId?: string, byUserId?: string): void {
    for (const socket of this.scope.roomSockets()) {
      try {
        socket.close(WS_CLOSE_ROOM_DISBANDED, WS_CLOSE_ROOM_DISBANDED_REASON);
      } catch {
        // 既に閉じている等のエラーは握りつぶす
      }
    }
    // 保全済みデータと outbox は解散後も維持し、自動再試行を継続する。
    this.scope.storage.transactionSync(() => {
      if (operationId && byUserId)
        this.sql.exec(
          "INSERT INTO room_participation_receipts(operation_id,user_id,result) VALUES(?,?,'disbanded')",
          operationId,
          byUserId,
        );
      this.sql.exec("DELETE FROM room_idle_deadline");
      // 成果未初期化でも、閉鎖と参加状態の消去を同時に永続化する。
      this.sql.exec("UPDATE room_creation_marker SET closed=1 WHERE id=1");
      this.sql.exec(
        "UPDATE shared_outcome_identity SET disbanded = 1 WHERE id = 1",
      );
      for (const table of [
        "notes",
        "members",
        "retained_outcome_participants",
        "groups",
        "decisions",
        "note_votes",
        "note_vote_stickers",
        "note_previous_votes",
        "runoff_candidates",
        "note_comments",
        "note_content_receipts",
        "used_note_drag_ids",
        "legacy_note_drag_leases",
        "note_move_locks",
        "note_move_operations",
        "note_share_operations",
        "member_avatar_assignments",
        "member_color_assignments",
        "member_display_names",
        "member_account_name_revisions",
        "pending_phase_transition",
        "sharing_state",
        "phase_rollback_checkpoints",
        "recipe_consultations",
        "writing_interviews",
        // writing_interviews の元の表（写した後も行が残っている）。
        "perspective_questions",
        "auto_groupings",
        "near_note_searches",
        "word_swaps",
        "ai_requests",
        "ai_listeners",
        "board_strokes",
        "board_shapes",
        "board_branches",
        "note_content_history",
        "deleted_notes",
        // 成果から続けたルームの、引き継いだ決定の写しと入れる人（ADR 0044）。
        "room_continuation",
        "room_continuation_viewers",
        "board_images",
        "board_image_counter",
        "stitch_prompt_drafts",
        "stitch_prompt_examples",
        "outcome_break_seen",
        "free_presentation",
        "free_investment_entries",
        "free_investment_eligible",
        "free_investment_result",
        "free_investment_departed",
        "continuation_board_positions",
        "touch_screens",
        "ai_card_requests",
      ]) {
        const exists = this.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
            table,
          )
          .toArray().length;
        if (exists) this.sql.exec(`DELETE FROM ${table}`);
      }
      this.sql.exec(
        "UPDATE timer_state SET status = 'idle', ends_at = NULL, remaining_ms = NULL, duration_ms = NULL WHERE id = 1",
      );
      // D1削除失敗時の本人による解散再試行に使う。期限後の完全削除で消去する。
      // 閉鎖済みのDOではこのIDから操作権を復活させない。
    });
  }

  closeExpiredIdleRoom(): void {
    const idle = this.sql
      .exec("SELECT expires_at FROM room_idle_deadline WHERE id=1")
      .toArray()[0];
    if (
      typeof idle?.expires_at !== "number" ||
      idle.expires_at > Date.now() ||
      isRoomClosed(this.sql)
    )
      return;
    this.syncIdleDeadline();
    if (
      this.sql
        .exec(
          "SELECT 1 FROM room_idle_deadline WHERE expires_at<=?",
          Date.now(),
        )
        .toArray().length > 0
    ) {
      this.closeRoom();
      this.scope.waitUntil(syncRoomAlarm(this.scope.storage, this.sql));
    }
  }

  syncIdleDeadline(exclude?: WebSocket): void {
    if (isRoomClosed(this.sql)) {
      this.sql.exec("DELETE FROM room_idle_deadline");
      return;
    }
    // 続きのルームは使っていない間も閉じず、元の成果の見返し期限で閉じる（ADR 0044）。
    const continuationDeadline = continuationExpiresAt(this.sql);
    if (continuationDeadline !== null) {
      this.sql.exec(
        "INSERT INTO room_idle_deadline(id,expires_at) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET expires_at=excluded.expires_at",
        continuationDeadline,
      );
      return;
    }
    const connected = this.scope.roomSockets().some((socket) => {
      if (socket === exclude || !this.scope.broadcaster.isAuthorized(socket))
        return false;
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      return attachment !== null && isMember(this.sql, attachment.userId);
    });
    if (connected) this.sql.exec("DELETE FROM room_idle_deadline");
    else if (
      this.sql.exec("SELECT 1 FROM members LIMIT 1").toArray().length > 0
    )
      this.sql.exec(
        "INSERT INTO room_idle_deadline(id,expires_at) VALUES(1,?) ON CONFLICT(id) DO NOTHING",
        Date.now() + 24 * 60 * 60 * 1000,
      );
  }
}
