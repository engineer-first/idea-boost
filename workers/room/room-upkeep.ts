// 操作や接続の変化の後と alarm で、進行を今の共有状態に合わせる後始末。
// 予告を合わせる・延長の切れた発表を交代する・完了を確定する・期限の切れた記録を消す。
import { isSharingStep } from "../../contracts/phase";
import type { ServerMessage } from "../../contracts/room-protocol";
import { broadcastAdvanceNotice } from "./advance-notice";
import {
  completeDueAdvanceNotice,
  reconcileAdvanceNotice,
  takeDueCompletionNotice,
} from "./advance-notice-flow";
import { syncRoomAlarm } from "./alarms";
import type { RoomBroadcaster } from "./broadcast";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx } from "./handler-context";
import { syncMovePresence } from "./move-operations";
import { completeExpiredPhaseTransition } from "./phase";
import { getPhase, getPhaseRevision } from "./phase-store";
import { readOutcomeState } from "./shared-outcomes";
import { sharingHandlers, startPendingSharingTurn } from "./sharing";
import { getSharingState } from "./sharing-state";
import { getTimerState, handleTimerAlarm } from "./timer";

export const OUTCOME_PRESERVE_FAILED = {
  type: "error",
  code: "invalid-message",
  kind: "failure",
  message:
    "完了時点の内容を保全できませんでした。接続を確認してもう一度お試しください。",
} as const satisfies ServerMessage;

/** 後始末に要る物。保全と記録は RoomDO の入口を通す（テストと検証用の RoomDO が差し替えるため）。 */
type UpkeepScope = {
  storage: DurableObjectStorage;
  broadcaster: RoomBroadcaster;
  /** クライアントの要求ではない内部操作の context。期限・在籍の再検査（authorizeMutation）も返信も付けない。 */
  internalCtx: (userId?: string) => HandlerCtx;
  recordSharedActivity: () => Promise<void>;
  preserveSharedOutcome: (
    confirmed?: boolean,
    now?: number,
    participantCompletion?: boolean,
  ) => Promise<void>;
  flushSharedOutcome: () => Promise<void>;
};

export class RoomUpkeep {
  constructor(private readonly scope: UpkeepScope) {}

  private get sql(): SqlStorage {
    return this.scope.storage.sql;
  }

  /** alarm で、時間の来た物（発表の開始・予告・タイマー）を進める。終わったルームでは残った予約を止める。 */
  async onAlarm(): Promise<void> {
    if (isRoomClosed(this.sql)) {
      // 導入前の完了では fixCompletion を通っていないため、残った進行予約も止める。
      this.scope.storage.transactionSync(() => {
        this.sql.exec("DELETE FROM pending_phase_transition");
        this.sql.exec("DELETE FROM advance_notice");
        this.sql.exec("DELETE FROM sharing_state");
        this.sql.exec("DELETE FROM free_presentation");
        this.sql.exec("DELETE FROM free_investment_entries");
        this.sql.exec("DELETE FROM free_investment_eligible");
        this.sql.exec("DELETE FROM free_investment_departed");
        this.sql.exec(
          "UPDATE timer_state SET status='idle',ends_at=NULL,remaining_ms=NULL,duration_ms=NULL WHERE id=1",
        );
      });
      await this.scope.flushSharedOutcome();
      await syncRoomAlarm(this.scope.storage, this.sql);
      return;
    }
    await startPendingSharingTurn({
      sql: this.sql,
      storage: this.scope.storage,
      broadcaster: this.scope.broadcaster,
    });
    // 予告の時間が過ぎていれば工程を進める。進んだ工程ではタイマーは idle に戻る。
    const internalCtx = this.scope.internalCtx();
    const completion = await takeDueCompletionNotice(internalCtx);
    if (completion) {
      if (await this.publishOutcome()) return;
      // 保全できなかったときは予告だけが消え、もう一度押せる。理由は押した人にだけ返す。
      broadcastAdvanceNotice(this.scope.broadcaster, null, "unmet");
      if (completion.initiatorUserId)
        this.scope.broadcaster.sendToUser(
          completion.initiatorUserId,
          OUTCOME_PRESERVE_FAILED,
        );
    }
    if (await completeDueAdvanceNotice(internalCtx)) await this.recordAdvance();
    await handleTimerAlarm(this.sql, this.scope.broadcaster);
    await this.advanceSharingAfterExtendedTimer();
    await this.reconcileAdvanceNotice();
    await this.scope.flushSharedOutcome();
    await syncRoomAlarm(this.scope.storage, this.sql);
  }

  // 予告を今の共有状態に合わせる（advance-notice-flow.ts）。クライアントの要求ではない内部操作
  // として呼ぶので、期限・在籍の再検査（authorizeMutation）は付けない。
  async reconcileAdvanceNotice(
    options: { votesJustCompleted?: boolean } = {},
  ): Promise<boolean> {
    if (isRoomClosed(this.sql)) return false;
    const advanced = await reconcileAdvanceNotice(
      this.scope.internalCtx(),
      options,
    );
    if (advanced) await this.recordAdvance();
    return advanced;
  }

  // 同じ瞬間の盤面と再試行情報を永続化してから、完了を全員へ配る。保全できなければ false。
  async publishOutcome(): Promise<boolean> {
    try {
      await this.scope.preserveSharedOutcome(true, Date.now(), true);
    } catch {
      return false;
    }
    syncMovePresence(this.sql, this.scope.broadcaster);
    this.scope.broadcaster.broadcastToAll({
      type: "outcome:published",
      published: true,
    });
    return true;
  }

  // 工程が進んだ後の、共有の活動の記録と成果の保全。
  async recordAdvance(): Promise<void> {
    await this.scope.recordSharedActivity();
    try {
      await this.scope.preserveSharedOutcome();
    } catch {
      /* 工程の履歴は遷移と同じtransactionで保全済み。 */
    }
  }

  // 共有で延長した1分が終わったら、発表者を交代する。工程は進めない
  // （共有以外の工程の時間切れは、予告を経て進む）。
  async advanceSharingAfterExtendedTimer(): Promise<boolean> {
    const timer = getTimerState(this.sql);
    const phase = getPhase(this.sql);
    if (
      isRoomClosed(this.sql) ||
      !isSharingStep(phase) ||
      timer.status !== "ended" ||
      !timer.extensionUsed
    )
      return false;

    const sharing = getSharingState(this.sql);
    if (sharing?.status !== "active" || sharing.currentIndex === null)
      return false;
    const presenter = sharing.order[sharing.currentIndex];
    if (!presenter) return false;
    // 期限到来はRoomDOの内部操作として、通常の交代と同じ検査を通す。
    await sharingHandlers["sharing:advance"](
      this.scope.internalCtx(presenter.userId),
      {
        type: "sharing:advance",
        revision: sharing.revision,
        outcome: "done",
      },
    );
    if (getSharingState(this.sql)?.revision === sharing.revision) return false;
    await this.recordAdvance();
    return true;
  }

  /** 期限の切れた記録と、旧デプロイの進行予約を片づける。消し終えられず、操作を受けてはいけないときは false。 */
  async processExpiredTransition(): Promise<boolean> {
    const outcome = readOutcomeState(this.sql);
    if (outcome && outcome.expires_at <= Date.now()) {
      // 期限後の再開が未削除の過去記録を延命しないよう、共有操作より先に削除する。
      await this.scope.flushSharedOutcome();
      const remaining = readOutcomeState(this.sql);
      if (
        remaining?.saved_json ||
        remaining?.pending_json ||
        this.sql.exec("SELECT 1 FROM progress_history LIMIT 1").toArray()
          .length > 0
      )
        return false;
    }
    if (isRoomClosed(this.sql)) return true;
    const before = getPhaseRevision(this.sql);
    try {
      await completeExpiredPhaseTransition(this.scope.internalCtx());
    } catch {
      this.sql.exec("DELETE FROM pending_phase_transition WHERE id=1");
      this.scope.broadcaster.broadcastToAll({
        type: "error",
        code: "invalid-message",
        kind: "failure",
        message: "進行の記録を保存できませんでした。もう一度お試しください。",
      });
      await syncRoomAlarm(this.scope.storage, this.sql);
      return true;
    }
    if (getPhaseRevision(this.sql) !== before) await this.recordAdvance();
    return true;
  }
}
