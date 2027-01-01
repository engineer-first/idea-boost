// 受け取った操作を、それぞれの処理へ渡す前に断る 1 か所。次の順に確かめる。
// 1. 参加の確認（ParticipationCheck）… 本人のアカウントが、今もこのルームの参加者か
// 2. 在籍（outsiderReply）… このルームに在籍しているか
// 3. 今受けてよいか（checkMessage）… 終わったルーム・タイマー・採用確定・工程・グループの固定
// 結果の照会（STATUS）と、共有・取り下げの再送は、2 の後に前の結果を答えて終わる（message-handling.ts）。
// 操作ごとの決まりは message-rules.ts の MESSAGE_RULES に書く。
// 付箋の作者と公開範囲は、付箋を読む各処理が visibility.ts を通して確かめる。
import { isGroupingLockedStep } from "../../contracts/flow-steps";
import type { RoomPhase } from "../../contracts/phase";
import type {
  ClientMessage,
  ServerMessage,
} from "../../contracts/room-protocol";
import { namedDurableObject } from "../lib/durable-object-location";
import { isRoomClosed } from "./completed-rooms";
import { isDecisionLocked } from "./decisions";
import { getFlowSteps } from "./flow-steps";
import { isMember } from "./members";
import {
  getBoardMutationForbiddenMessage,
  isTimerExemptPersonalNoteMutation,
  optimisticOperationIdOf,
  ruleOf,
} from "./message-rules";
import { isReleasedBeforeStepAdvance } from "./move-operations";
import { getPhase } from "./phase-store";
import { getStartPhase } from "./start-phase-store";
import { getTimerState } from "./timer";

export class ParticipationCheck {
  // ディレクトリに公開済みの同一roomIdがある事実のみ。操作権は毎回AccountDOで確認する。
  private directoryRoomId?: string;

  constructor(
    private readonly sql: SqlStorage,
    private readonly env: () => Pick<Env, "DB" | "ACCOUNT_DO">,
  ) {}

  /** 在籍していない人は 2 が断る。終わったルームは盤面を変えられないので確かめない。 */
  async mayOperate(userId: string): Promise<boolean> {
    if (!isMember(this.sql, userId) || isRoomClosed(this.sql)) return true;
    const identity = this.sql
      .exec("SELECT room_id FROM shared_outcome_identity WHERE id=1")
      .toArray()[0];
    if (!identity?.room_id) return true;
    try {
      const env = this.env();
      const roomId = String(identity.room_id);
      if (
        this.directoryRoomId !== roomId &&
        (await env.DB.prepare("SELECT 1 FROM rooms WHERE id=?")
          .bind(roomId)
          .first())
      )
        this.directoryRoomId = roomId;
      // 直接構築する内部fixtureはディレクトリを持たない。
      return (
        this.directoryRoomId !== roomId ||
        (await namedDurableObject(env.ACCOUNT_DO, userId).mayOperate(
          userId,
          roomId,
        ))
      );
    } catch {
      // 通信不明では変更を拒否し、WSを維持して再試行できるようにする。
      return false;
    }
  }
}

function withOperationId(
  message: ClientMessage,
  error: Extract<ServerMessage, { type: "error" }>,
): ServerMessage {
  const operationId = optimisticOperationIdOf(message);
  return operationId === undefined ? error : { ...error, operationId };
}

/** 参加の確認ができなかったときの応答。 */
export function unconfirmedReply(message: ClientMessage): ServerMessage {
  // 検索は何も変えないので、断ったことを帯で知らせず「見つからない」にする。
  if (message.type === "note:search-near")
    return {
      type: "note:search-near:result",
      requestId: message.requestId,
      noteIds: [],
    };
  return withOperationId(message, {
    type: "error",
    code: "forbidden",
    kind: "failure",
    message:
      "参加状況を確認できません。ホームからルームを開き直して確認できます。",
  });
}

/** 在籍していない人への応答。照会と逆操作は、存在・所有・内容を一切返さない終端にする。 */
export function outsiderReply(message: ClientMessage): ServerMessage {
  switch (message.type) {
    // 失効した接続の新しい逆操作は専用の終端を返す。
    case "note:move:inverse":
      return {
        type: "note:move:result",
        operationId: message.operationId,
        status: "rejected",
        reason: "ルームに参加していません。",
      };
    case "note:share:status":
      return {
        type: "note:share:result",
        operationId: message.operationId,
        status: "unknown",
      };
    // 除外・期限削除後も結果不明を終端にする。
    case "note:move:status":
      return {
        type: "note:move:result",
        operationId: message.operationId,
        status: "unknown",
      };
    default:
      return withOperationId(message, {
        type: "error",
        code: "forbidden",
        message: "ルームに参加していません。",
      });
  }
}

/** 在籍者の操作を今受けてよいか。断るなら理由を、受けるなら判定に使った工程を返す。 */
export function checkMessage(
  sql: SqlStorage,
  message: ClientMessage,
): { refusal: string } | { refusal: null; phase: RoomPhase } {
  const rule = ruleOf(message);
  if (!rule.afterClose && isRoomClosed(sql))
    return { refusal: "完了したルームは変更できません。" };
  const phase = getPhase(sql);
  // 断る理由を自分で保存する操作は、処理が現在の認可を確かめ、拒否も照会できる結果として残す。
  if (!rule.changesBoard || rule.savesRefusal) return { refusal: null, phase };
  if (
    !rule.withoutTimer &&
    !isTimerExemptPersonalNoteMutation(phase, message, getStartPhase(sql)) &&
    !["running", "ended"].includes(getTimerState(sql).status) &&
    // ステップが進む直前に離した移動は、進んだ直後に限り保存する（#1442）。
    !isReleasedBeforeStepAdvance(sql, message)
  )
    return {
      refusal: "タイマーが動作していないため、ボードを操作できません。",
    };
  if (
    phase.kind === "step" &&
    !rule.afterDecision &&
    isDecisionLocked(sql, phase)
  )
    return { refusal: "採用確定後はボードを変更できません。" };
  const forbidden = getBoardMutationForbiddenMessage(phase, message);
  if (forbidden) return { refusal: forbidden };
  // 同じフェーズで投票・2軸・決定を通った後の整理では、票と決定が指す物を変えないよう、
  // グループの中身と名前を変えない。本流のグループは近さで決まるので、付箋の移動も受けない。
  if (rule.changesGroups && isGroupingLockedStep(phase, getFlowSteps(sql)))
    return { refusal: "投票の後の整理では、グループを変えられません。" };
  return { refusal: null, phase };
}
