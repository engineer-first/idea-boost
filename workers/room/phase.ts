// 進行操作（開始・次へ・予告の取り消し・やり直し・決選投票）の受け口。判定は advance-conditions.ts、
// 予告は advance-notice-flow.ts、移行の確定は advance-commit.ts、やり直しの確定は phase-restart.ts。
import { firstFlowPhase } from "../../contracts/flow-steps";
import { isLobby, type RoomPhase } from "../../contracts/phase";
import { commitAdvance } from "./advance-commit";
import {
  getAdvanceBlock,
  getRunoffBlock,
  isSoloVoting,
} from "./advance-conditions";
import {
  broadcastAdvanceNotice,
  clearAdvanceNotice,
  getAdvanceNotice,
  holdVotesNotice,
} from "./advance-notice";
import { startAdvanceNotice } from "./advance-notice-flow";
import { syncRoomAlarm } from "./alarms";
import { getBoardMode } from "./board-mode-store";
import { getFlowSteps, hasArrangedFlowSteps } from "./flow-steps";
import {
  type HandlerCtx,
  type MessageHandlers,
  replyForbidden,
} from "./handler-context";
import { broadcastPhaseUpdated } from "./phase-broadcast";
import { commitRunoff, restartPhase } from "./phase-restart";
import { getPhase, matchesExpectedPhase, savePhase } from "./phase-store";
import { listConnectedMemberIds } from "./progress";
import { recordProgressTransition } from "./progress-history";
import { getStartPhase } from "./start-phase-store";

export async function completeExpiredPhaseTransition(
  ctx: HandlerCtx,
): Promise<void> {
  ctx.sql.exec("DELETE FROM pending_phase_transition WHERE id = 1");
  await syncRoomAlarm(ctx.storage, ctx.sql);
}

// フェーズ進行は在籍者が行える。
export const phaseHandlers: MessageHandlers<
  | "start_phase"
  | "phase:next"
  | "phase:hold"
  | "phase:ready"
  | "phase:restart-writing"
  | "phase:revote"
  | "phase:runoff"
> = {
  // ロビー → Step 1-1（ボード開始）。在籍メンバーが開始できる。
  start_phase: (ctx, _message) => {
    if (!isLobby(getPhase(ctx.sql))) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "すでに開始済みです。",
      });
      return;
    }
    // フリーボードを選んだルームは、1-1 ではなくフリーボードに入る。
    // アイデアから始めるルームは、課題と問いのフェーズを通らず 3-1 に入る。
    const firstStep: RoomPhase =
      getBoardMode(ctx.sql) === "free"
        ? { kind: "free" }
        : hasArrangedFlowSteps(ctx.sql)
          ? firstFlowPhase(getFlowSteps(ctx.sql))
          : { kind: "step", phase: getStartPhase(ctx.sql), step: 1 };
    ctx.storage.transactionSync(() => {
      recordProgressTransition(ctx.sql, getPhase(ctx.sql), firstStep, "next");
      savePhase(ctx.sql, firstStep);
    });
    broadcastPhaseUpdated(ctx, firstStep);
  },

  // 完了の表明は廃止した（ADR 0037）。開いたままの旧クライアントが送っても
  // 状態を変えず、エラーも返さない。
  "phase:ready": () => {},

  // 現在のステップ → 次のステップ。工程固有の条件を満たしていれば誰でも送れる。
  // 接続中が1人でも予告を始める（1人で使うときも「まって！」で止められるように）。
  // 予告を見る人がいない（接続中が0人の）ときだけ、予告なしで進める。
  "phase:next": async (ctx, message) => {
    const current = getPhase(ctx.sql);
    if (!matchesExpectedPhase(ctx, message)) {
      replyForbidden(ctx);
      return;
    }
    const blocked = getAdvanceBlock(ctx, current);
    if (blocked) {
      // 最終ステップなど進む先が無いときは、何も配らずに終える。
      if (blocked.message)
        ctx.reply({
          type: "error",
          code: "forbidden",
          message: blocked.message,
        });
      return;
    }
    // 予告中の2回目は予告を作り直さない（残り時間を延ばさない）。
    if (getAdvanceNotice(ctx.sql)) return;
    if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0) {
      await commitAdvance(ctx, current, message.expectedRevision);
      return;
    }
    // 前段の非同期待機の間に期限・在籍が失われた要求では、予告を始めない。
    if (ctx.authorizeMutation?.() === false) {
      ctx.broadcaster.authorize(ctx.ws);
      return;
    }
    await startAdvanceNotice(ctx, "member", ctx.userId);
  },

  // 予告の取り消し。押した本人もほかの人も「まって！」で同じ要求を送る。
  "phase:hold": async (ctx, message) => {
    const notice = getAdvanceNotice(ctx.sql);
    // 時間切れの予告は「＋1分」（timer:extend）でだけ止められる。
    // 1 人の投票だけは「まって！」でも止められる（ADR 0037 の 1 人の例外）。
    if (
      !notice ||
      notice.noticeId !== message.noticeId ||
      (notice.trigger === "timer" &&
        !isSoloVoting(
          getPhase(ctx.sql),
          listConnectedMemberIds(ctx.sql, ctx.broadcaster),
        ))
    ) {
      replyForbidden(ctx);
      return;
    }
    if (ctx.authorizeMutation?.() === false) {
      ctx.broadcaster.authorize(ctx.ws);
      return;
    }
    ctx.storage.transactionSync(() => {
      clearAdvanceNotice(ctx.sql);
      if (notice.trigger === "votes" || notice.trigger === "timer")
        holdVotesNotice(ctx.sql, notice.phaseRevision);
    });
    await syncRoomAlarm(ctx.storage, ctx.sql);
    // 止めた人は配らない。押した本人がやめたことだけは理由で区別する。
    broadcastAdvanceNotice(
      ctx.broadcaster,
      null,
      notice.initiatorUserId === ctx.userId ? "withdrawn" : "held",
    );
  },
  "phase:restart-writing": (ctx, message) => restartPhase(ctx, message, false),
  "phase:revote": (ctx, message) => restartPhase(ctx, message, true),

  // 決選投票。選んだ付箋だけで投票し直す前に、次のステップへ進むときと同じ予告を出す。
  // 予告の時間が過ぎたら completeDueAdvanceNotice が commitRunoff で確定する。
  "phase:runoff": async (ctx, message) => {
    const current = getPhase(ctx.sql);
    if (
      !matchesExpectedPhase(ctx, message) ||
      getAdvanceNotice(ctx.sql) !== null ||
      getRunoffBlock(ctx, current, message.candidateNoteIds) !== null
    ) {
      replyForbidden(ctx);
      return;
    }
    if (ctx.authorizeMutation?.() === false) {
      ctx.broadcaster.authorize(ctx.ws);
      return;
    }
    // 予告を見る人がいない（接続中が0人の）ときは、次のステップへ進むときと同じく予告なしで確定する。
    if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0) {
      await commitRunoff(ctx, current, message.expectedRevision, [
        ...message.candidateNoteIds,
      ]);
      return;
    }
    await startAdvanceNotice(ctx, "member", ctx.userId, [
      ...message.candidateNoteIds,
    ]);
  },
};
