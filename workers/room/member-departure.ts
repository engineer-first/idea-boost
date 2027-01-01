// 参加者が抜ける・外される・退会するときの処理。在籍を外し、接続を閉じ、発表の番や
// フォローなど、その人を待っていた物を残った人だけで進むようにする。
import type { LeaveOutcomeAccess } from "../../contracts/completed-rooms";
import {
  WS_CLOSE_LEFT_ROOM,
  WS_CLOSE_LEFT_ROOM_REASON,
  WS_CLOSE_REMOVED_FROM_ROOM_REASON,
} from "../../contracts/room-protocol";
import { forgetAiSeatOwner, suspendAiSeat } from "./ai-seats";
import { syncRoomAlarm } from "./alarms";
import type { RoomBroadcaster, SocketAttachment } from "./broadcast";
import { isContinuationRoom } from "./canvas-continuation";
import {
  type CompletedRoomStorage,
  isRoomClosed,
  readCompletion,
} from "./completed-rooms";
import {
  broadcastInvestmentResult,
  forgetInvestmentPresenterName,
  forgetInvestor,
} from "./free-investment";
import {
  broadcastFreePresentation,
  departFreePresenter,
} from "./free-presentation";
import { buildIdeaMapServerState, isIdeaMapVisiblePhase } from "./idea-map";
import { isMember, listMembers, removeMember } from "./members";
import { syncMovePresence } from "./move-store";
import { broadcastNoteUpdated, findNote } from "./notes";
import { getPhase, getPhaseRevision } from "./phase-store";
import { broadcastProgress, syncProgressConnectedUsers } from "./progress";
import type { RoomClosing } from "./room-closing";
import type { RoomUpkeep } from "./room-upkeep";
import { readOutcomeState } from "./shared-outcomes";
import {
  broadcastSharing,
  passDepartedPresenter,
  releaseSharingGuideWait,
} from "./sharing";

type DepartureScope = {
  storage: DurableObjectStorage;
  broadcaster: RoomBroadcaster;
  completed: CompletedRoomStorage;
  upkeep: RoomUpkeep;
  closing: RoomClosing;
  /** 部屋の接続だけ（PRD の同時編集の接続は含めない）。 */
  roomSockets: () => WebSocket[];
  preserveSharedOutcome: () => Promise<void>;
  waitUntil: (promise: Promise<unknown>) => void;
};

export class MemberDeparture {
  constructor(private readonly scope: DepartureScope) {}

  private get sql(): SqlStorage {
    return this.scope.storage.sql;
  }

  /** 在籍を外し、接続を閉じ、残った人へ知らせる。await を挟まないので、途中に別の要求は入らない。 */
  leave(
    userId: string,
    outcomeAccess: LeaveOutcomeAccess,
    beforeRemove?: () => void,
    removedByUserId?: string,
  ): void {
    if (!isMember(this.sql, userId)) return;
    let presenterPassed = false;
    let freePresentation: ReturnType<typeof departFreePresenter> = {
      changed: false,
      timer: null,
    };
    let investmentResult: ReturnType<typeof forgetInvestmentPresenterName> =
      null;
    this.scope.storage.transactionSync(() => {
      const completion = readCompletion(this.sql);
      if (outcomeAccess === "discard")
        this.scope.completed.revokeViewer(userId);
      if (
        !completion &&
        outcomeAccess === "retain" &&
        !isRoomClosed(this.sql) &&
        (readOutcomeState(this.sql)?.expires_at ?? 0) > Date.now()
      )
        this.sql.exec(
          "INSERT INTO retained_outcome_participants(user_id) VALUES(?) ON CONFLICT(user_id) DO NOTHING",
          userId,
        );
      else
        this.sql.exec(
          "DELETE FROM retained_outcome_participants WHERE user_id=?",
          userId,
        );
      beforeRemove?.();
      removeMember(this.sql, userId);
      suspendAiSeat(this.sql, userId);
      // 依頼文の雛形の、自分だけの下書き（ADR 0047）。抜けた後の退会はこのルームに届かないことがあるので、ここで消す。
      // 一区切りの案内を見た印は、別のルームに移って盤面に戻っても出さないよう残す（退会は元の成果から届ける）。
      this.sql.exec("DELETE FROM stitch_prompt_drafts WHERE user_id=?", userId);
      // 発表中の人が抜けても共有が止まらないよう、同じtransactionで交代する。
      presenterPassed = passDepartedPresenter(this.sql, userId);
      // フリーボードの発表も、発表中の人が抜けたら次へ送り、順番から名前を消す（ADR 0048）。
      freePresentation = departFreePresenter(this.sql, userId);
      // 締め切った投資の結果からも、抜けた発表者の名前を消す（ADR 0049）。
      investmentResult = forgetInvestmentPresenterName(this.sql, userId);
      // 投資の途中の額は、本人とつながらない形にして合計に残す（ADR 0049）。
      forgetInvestor(this.sql, userId);
    });
    const progressConnectionsChanged = syncProgressConnectedUsers(
      this.sql,
      this.scope.broadcaster,
    );
    syncMovePresence(this.sql, this.scope.broadcaster);
    const retiredSharedNotes = new Set<string>();
    const followedPresenterIds = new Set<string>();
    let hadPresence = false;
    let hadTouchWriting = false;
    for (const socket of this.scope.roomSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (attachment?.userId !== userId) continue;

      hadTouchWriting ||= attachment.touchWriting !== undefined;
      // attachmentを削除する前に、フォロー先の発表者IDを退避する。
      if (attachment.followingPresenterUserId) {
        followedPresenterIds.add(attachment.followingPresenterUserId);
      }

      hadPresence ||= Boolean(attachment.hasCursor || attachment.activeDrag);
      const active = this.scope.broadcaster.retireActiveDrag(socket);
      if (active) retiredSharedNotes.add(active.noteId);
      // closeイベントの到着・同じIDの再参加を待たずに旧タブを無効にする。
      socket.serializeAttachment(null);
      try {
        socket.close(
          WS_CLOSE_LEFT_ROOM,
          removedByUserId
            ? WS_CLOSE_REMOVED_FROM_ROOM_REASON
            : WS_CLOSE_LEFT_ROOM_REASON,
        );
      } catch {
        // 既に閉じている接続も会員削除を妨げない。
      }
    }
    this.scope.broadcaster.broadcastToAllExcept(
      removedByUserId
        ? { type: "member_left", userId, removedByUserId }
        : { type: "member_left", userId },
      userId,
    );
    // 本人の接続を閉じた後に、残った参加者へ交代を知らせる。
    if (presenterPassed)
      broadcastSharing({ sql: this.sql, broadcaster: this.scope.broadcaster });
    if (freePresentation.changed)
      broadcastFreePresentation(this.sql, this.scope.broadcaster);
    if (investmentResult)
      broadcastInvestmentResult(this.scope.broadcaster, investmentResult);
    // 計り直したタイマーの alarm は、続く flush で合わせる。
    if (freePresentation.timer)
      this.scope.broadcaster.broadcastToAll({
        type: "timer:updated",
        timer: freePresentation.timer,
        serverNow: Date.now(),
      });
    // 抜けた人が書いていた、触れる画面案の印を残った人の画面から外す。
    if (hadTouchWriting)
      this.scope.broadcaster.broadcastTouchWritings((viewerId) =>
        isMember(this.sql, viewerId),
      );
    // 退出によってフォロー接続がなくなった発表者へ状態を再通知する。
    for (const presenterUserId of followedPresenterIds) {
      this.scope.broadcaster.broadcastPresenterFollowStatus(presenterUserId);
    }
    if (progressConnectionsChanged)
      broadcastProgress(
        this.sql,
        this.scope.broadcaster,
        getPhase(this.sql),
        getPhaseRevision(this.sql),
      );
    for (const noteId of retiredSharedNotes) {
      const row = findNote(this.sql, noteId);
      if (row?.visibility === "shared")
        broadcastNoteUpdated(this.sql, this.scope.broadcaster, row);
    }
    if (hadPresence)
      this.scope.broadcaster.broadcastToAllExcept(
        { type: "cursor:left", userId },
        userId,
      );
    if (retiredSharedNotes.size > 0) {
      this.scope.waitUntil(this.scope.preserveSharedOutcome());
      if (isIdeaMapVisiblePhase(getPhase(this.sql)))
        this.scope.broadcaster.broadcastToAll(
          buildIdeaMapServerState(this.sql, this.scope.broadcaster),
        );
    }
    // 本人の接続は先に退出として閉じる。このメソッドはawaitを挟まないため、
    // 最後の在籍削除から閉鎖まで別の参加要求は入り込まない。
    // 続きのルームは全員が抜けても閉じず、元の成果の見返し期限まで板を残す（ADR 0044）。
    if (
      !isRoomClosed(this.sql) &&
      listMembers(this.sql).length === 0 &&
      !isContinuationRoom(this.sql)
    )
      this.scope.closing.closeRoom();
  }

  /** 退会した本人とつながる物を、このルームから消す。共有した付箋・票・決定は残す。 */
  forget(userId: string): void {
    this.scope.storage.transactionSync(() => {
      this.scope.completed.revokeViewer(userId);
      this.sql.exec(
        "DELETE FROM retained_outcome_participants WHERE user_id=?",
        userId,
      );
      this.sql.exec(
        "DELETE FROM notes WHERE author_id=? AND visibility='private'",
        userId,
      );
      this.sql.exec("DELETE FROM member_display_names WHERE user_id=?", userId);
      // つないだ AI の席は付箋の印のために残し、本人とのつながりだけを切る（ADR 0055）。
      forgetAiSeatOwner(this.sql, userId);
      // 本人が消した付箋の控え。戻せるのは本人だけなので、退会したら残さない。
      this.sql.exec("DELETE FROM deleted_notes WHERE deleted_by=?", userId);
      // 付箋のコメントは付箋の中身として残し、本人とのつながりだけを切る（ADR 0070）。
      this.sql.exec(
        "UPDATE note_comments SET author_id='' WHERE author_id=?",
        userId,
      );
      // 依頼文の雛形の、自分だけの下書き（ADR 0047）。
      this.sql.exec("DELETE FROM stitch_prompt_drafts WHERE user_id=?", userId);
      // 自分の AI へのカードの依頼。本人にだけ見える（ADR 0075）。
      this.sql.exec("DELETE FROM ai_card_requests WHERE user_id=?", userId);
      // 一区切りの案内を見た印。退会したら残さない。
      this.sql.exec("DELETE FROM outcome_break_seen WHERE user_id=?", userId);
      // 発表ごとの投資の途中の額は、本人とつながらない形にして合計に残す（ADR 0049）。
      forgetInvestor(this.sql, userId);
      // 成果から続けたルームの、入れる人の写しと受付の作った人からも外す（ADR 0044）。
      this.sql.exec(
        "DELETE FROM room_continuation_viewers WHERE user_id=?",
        userId,
      );
      this.sql.exec(
        "UPDATE outcome_continuation SET creator_id='' WHERE creator_id=?",
        userId,
      );
    });
  }

  /** 退出の後に、期限・予告・案内待ち・alarm を今の参加者に合わせる。 */
  async flush(): Promise<void> {
    this.scope.closing.syncIdleDeadline();
    await this.scope.completed.flush();
    // 案内を読んでいた人が抜けたら、その人を待ち続けない。
    await releaseSharingGuideWait({
      sql: this.sql,
      storage: this.scope.storage,
      broadcaster: this.scope.broadcaster,
    });
    await this.scope.upkeep.advanceSharingAfterExtendedTimer();
    await this.scope.upkeep.reconcileAdvanceNotice();
    await syncRoomAlarm(this.scope.storage, this.sql);
  }
}
