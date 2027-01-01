// 完了した成果と、そこから「キャンバスで続ける」ルームをつなぐ（ADR 0044）。
// 続きのルームは成果 1 つに 1 つだけ。元の成果の側と、続きのルームの側の両方の RoomDO が使う。
// 札の並べ方と、ほとんどの表の読み書きは canvas-continuation.ts。
import { CONTINUATION_NAME_SUFFIX } from "../../contracts/canvas-continuation";
import { isLobby, type RoomPhase } from "../../contracts/phase";
import { ROOM_CREATION_NAME_MAX } from "../../contracts/room-creation";
import { syncRoomAlarm } from "./alarms";
import {
  attachContinuation,
  type ContinuationClaim,
  type ContinuationSeed,
  claimContinuation,
  isContinuationRoom,
  readContinuation,
  takeOverContinuation,
  writeContinuation,
} from "./canvas-continuation";
import {
  type CompletedRoomStorage,
  isRoomClosed,
  readCompletion,
} from "./completed-rooms";
import { getDemoTheme } from "./demo-room-store";
import { getPhase, savePhase } from "./phase-store";
import { recordProgressTransition } from "./progress-history";
import type { RoomClosing } from "./room-closing";
import { getRoomName } from "./room-name";
import type { SharedOutcomeStorage } from "./shared-outcome-storage";

type ContinuationScope = {
  storage: DurableObjectStorage;
  completed: CompletedRoomStorage;
  outcomes: SharedOutcomeStorage;
  closing: RoomClosing;
  isJoinable: () => boolean;
  closeRoom: () => void;
  refreshSnapshots: () => void;
};

export class ContinuationLink {
  constructor(private readonly scope: ContinuationScope) {}

  private get sql(): SqlStorage {
    return this.scope.storage.sql;
  }

  /** 元の成果の側。見返せる人の押下を受け付け、続きのルームを 1 つだけ作る順番を決める。 */
  async claim(userId: string): Promise<ContinuationClaim> {
    const result = this.scope.storage.transactionSync(() =>
      claimContinuation(this.sql, userId, this.seed(userId)),
    );
    await this.scope.storage.sync();
    return result;
  }

  /** 元の成果の側。途中で止まった作成を、次に押した人が引き継ぐ。 */
  async takeOver(
    userId: string,
    staleRequestId: string,
  ): Promise<string | null> {
    if (!this.seed(userId)) return null;
    const result = this.scope.storage.transactionSync(() =>
      takeOverContinuation(this.sql, userId, staleRequestId),
    );
    await this.scope.storage.sync();
    return result;
  }

  /** 元の成果の側。作り終えた続きのルームを結び付ける。 */
  async attach(
    requestId: string,
    roomId: string,
    inviteCode: string,
  ): Promise<{ roomId: string; inviteCode: string } | null> {
    if (!readCompletion(this.sql)) return null;
    const result = this.scope.storage.transactionSync(() =>
      attachContinuation(this.sql, requestId, roomId, inviteCode),
    );
    await this.scope.storage.sync();
    return result;
  }

  // 決めた課題・問い・アイデアと、見返せる人・期限。見返せない人には null。
  private seed(userId: string): ContinuationSeed | null {
    const viewer = this.scope.completed.viewer(userId);
    const viewers = this.scope.completed.liveViewers();
    if (!viewer || !viewers) return null;
    const name = getRoomName(this.sql)?.trim() || "キャンバス";
    return {
      originRoomId: viewer.roomId,
      originExpiresAt: viewer.expiresAt,
      name: `${name.slice(0, ROOM_CREATION_NAME_MAX - CONTINUATION_NAME_SUFFIX.length)}${CONTINUATION_NAME_SUFFIX}`,
      cards: viewer.decisions
        .filter(
          (decision): decision is typeof decision & { phase: 1 | 2 | 3 } =>
            decision.phase === 1 ||
            decision.phase === 2 ||
            decision.phase === 3,
        )
        .map((decision) => ({
          phase: decision.phase,
          content: decision.content,
        })),
      viewers: viewers.userIds,
      demoTheme: getDemoTheme(this.sql) ?? undefined,
    };
  }

  /**
   * 続きのルームの側。作ったばかりのルームを、決めた 3 件の札だけを置いたフリーボードにする。
   * 開始待ちを飛ばしてフリーボードから始める。何度呼んでも同じ結果になる。
   */
  async setup(seed: ContinuationSeed): Promise<boolean> {
    if (!this.scope.isJoinable()) return false;
    const written = this.scope.storage.transactionSync(() => {
      if (!writeContinuation(this.sql, seed)) return false;
      this.sql.exec(
        "INSERT INTO board_mode(id, mode) VALUES(1, 'free') ON CONFLICT(id) DO UPDATE SET mode = excluded.mode",
      );
      // フリーボードで書くのは吹き出し。
      this.sql.exec(
        "INSERT INTO note_style(id, style) VALUES(1, 'bubble') ON CONFLICT(id) DO UPDATE SET style = excluded.style",
      );
      const phase = getPhase(this.sql);
      if (isLobby(phase)) {
        const free: RoomPhase = { kind: "free" };
        recordProgressTransition(this.sql, phase, free, "next");
        savePhase(this.sql, free);
      }
      return true;
    });
    if (written) {
      this.scope.closing.syncIdleDeadline();
      await this.scope.storage.sync();
      await syncRoomAlarm(this.scope.storage, this.sql);
      this.scope.refreshSnapshots();
    }
    if (isContinuationRoom(this.sql)) {
      await this.scope.outcomes.recordContinuationOrigin();
      return true;
    }
    return false;
  }

  /** 元の成果を消したときに、続きのルームも閉じる。 */
  async closeWithOrigin(originRoomId: string): Promise<void> {
    if (readContinuation(this.sql)?.originRoomId !== originRoomId) return;
    if (!isRoomClosed(this.sql)) this.scope.closeRoom();
    await this.scope.storage.sync();
    await syncRoomAlarm(this.scope.storage, this.sql);
  }

  /** 元の成果の側。続きのルームへ入るときに、成果が残っていて本人が見返せるかを答える。 */
  access(userId: string): "ok" | "gone" | "forbidden" {
    if (!this.scope.completed.liveViewers()) return "gone";
    return this.scope.completed.viewer(userId) ? "ok" : "forbidden";
  }

  /** 元の成果の側。閉じてしまった続きのルームを外し、次に押した人が作り直せるようにする。 */
  async detach(roomId: string): Promise<void> {
    this.sql.exec("DELETE FROM outcome_continuation WHERE room_id=?", roomId);
    await this.scope.storage.sync();
  }
}
