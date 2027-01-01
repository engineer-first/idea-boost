import { syncRoomAlarm } from "./alarms";
import type { RoomBroadcaster, SocketAttachment } from "./broadcast";
import {
  broadcastIdeaMapState,
  buildIdeaMapServerState,
  isIdeaMapVisiblePhase,
} from "./idea-map";
import { isMember } from "./members";
import { releaseConnectionMoves, syncMovePresence } from "./move-store";
import { broadcastNoteUpdated, findNote } from "./notes";
import { getPhase, getPhaseRevision } from "./phase-store";
import { broadcastProgress, syncProgressConnectedUsers } from "./progress";
import type { RoomClosing } from "./room-closing";
import type { RoomUpkeep } from "./room-upkeep";
import { releaseSharingGuideWait } from "./sharing";

type ConnectionScope = {
  storage: DurableObjectStorage;
  broadcaster: RoomBroadcaster;
  closing: RoomClosing;
  upkeep: RoomUpkeep;
  preserveSharedOutcome: () => Promise<void>;
  waitUntil: (promise: Promise<unknown>) => void;
};

/** 切れた接続が持っていた物を外し、残った人へ知らせる。同じ接続で 2 度呼ばれても共有状態を消さない。 */
export async function cleanUpConnection(
  scope: ConnectionScope,
  ws: WebSocket,
): Promise<void> {
  const { storage, broadcaster } = scope;
  const { sql } = storage;
  // メンバーシップ自体は REST leave まで維持するが、一時カーソルと
  // 付箋の移動者表示は切断時に消す。
  const previousAttachment =
    ws.deserializeAttachment() as SocketAttachment | null;
  // closeイベントの再到達より前に接続単位の所有権を外す。
  // 同じ本人の新接続には触れず、二重cleanupも共有状態を消さない。
  scope.closing.syncIdleDeadline(ws);
  scope.waitUntil(syncRoomAlarm(storage, sql));
  if (!previousAttachment) return;
  const followingPresenterUserId = previousAttachment.followingPresenterUserId;
  const {
    moveConnectionId: _connectionId,
    activeMoveOperationId: _operationId,
    moverHidden: _moverHidden,
    movePreviewSequence: _sequence,
    hasCursor: _cursor,
    activeDrag: _drag,
    followingPresenterUserId: _followingPresenterUserId,
    sharingGuideRevision,
    touchWriting,
    ...identity
  } = previousAttachment;
  ws.serializeAttachment(identity);
  if (sharingGuideRevision)
    await releaseSharingGuideWait({ sql, storage, broadcaster }, ws);
  if (touchWriting)
    broadcaster.setTouchWriting(ws, null, (viewerId) =>
      isMember(sql, viewerId),
    );
  if (followingPresenterUserId) {
    broadcaster.broadcastPresenterFollowStatus(followingPresenterUserId);
  }
  if (previousAttachment?.moveConnectionId) {
    releaseConnectionMoves(sql, previousAttachment.moveConnectionId);
    syncMovePresence(sql, broadcaster);
    // close対象は一覧から消えていることがある。他接続のretire件数によらず
    // この操作自身を終了する。重複通知もoperation IDで安全に除去できる。
    if (previousAttachment.activeMoveOperationId) {
      broadcaster.broadcastMoveEnded(
        previousAttachment.activeMoveOperationId,
        (viewerId) => isMember(sql, viewerId),
      );
      if (
        !previousAttachment.moverHidden &&
        !broadcaster.hasOtherDragForUser(previousAttachment.userId, ws)
      )
        broadcaster.broadcastToAll({
          type: "cursor:drag-ended",
          userId: previousAttachment.userId,
        });
      broadcastIdeaMapState(sql, broadcaster);
    }
  }
  if (previousAttachment?.activeDrag)
    sql.exec(
      "DELETE FROM legacy_note_drag_leases WHERE user_id=?1 AND drag_id=?2",
      previousAttachment.userId,
      previousAttachment.activeDrag.dragId,
    );

  const progressConnectionsChanged = syncProgressConnectedUsers(
    sql,
    broadcaster,
  );
  if (previousAttachment?.moveConnectionId || previousAttachment?.activeDrag)
    scope.waitUntil(syncRoomAlarm(storage, sql));
  if (previousAttachment?.hasCursor || previousAttachment?.activeDrag) {
    const active = previousAttachment.activeDrag;
    const attachment = previousAttachment;
    if (active) {
      const row = findNote(sql, active.noteId);
      if (row?.visibility === "shared") {
        // 終了メッセージが届かない切断でも、最後に受理した座標を保全する。
        await scope.preserveSharedOutcome();
        broadcastNoteUpdated(sql, broadcaster, row);
      }
      if (isIdeaMapVisiblePhase(getPhase(sql))) {
        broadcaster.broadcastToAll(buildIdeaMapServerState(sql, broadcaster));
      }
    }
    if (broadcaster.hasOtherPresenceForUser(attachment.userId, ws)) {
      if (active && !broadcaster.hasOtherDragForUser(attachment.userId, ws)) {
        broadcaster.broadcastToAllExcept(
          { type: "cursor:drag-ended", userId: attachment.userId },
          attachment.userId,
        );
      }
      return;
    }
    broadcaster.broadcastToAllExcept(
      { type: "cursor:left", userId: attachment.userId },
      attachment.userId,
    );
  }
  if (progressConnectionsChanged)
    broadcastProgress(sql, broadcaster, getPhase(sql), getPhaseRevision(sql));
  await scope.upkeep.advanceSharingAfterExtendedTimer();
  await scope.upkeep.reconcileAdvanceNotice();
}

/** 終わりの知らせが届かないまま期限の切れたドラッグを外し、全員の画面から移動者の表示を消す。 */
export function expireDrags(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
): void {
  const expiredDrags = broadcaster.expireActiveDrags();
  sql.exec(
    "DELETE FROM legacy_note_drag_leases WHERE lease_until<=?1",
    Date.now(),
  );
  for (const drag of expiredDrags)
    if (!broadcaster.hasOtherDragForUser(drag.attachment.userId, drag.socket))
      broadcaster.broadcastToAll({
        type: "cursor:drag-ended",
        userId: drag.attachment.userId,
      });
  if (expiredDrags.length > 0) broadcastIdeaMapState(sql, broadcaster);
}
