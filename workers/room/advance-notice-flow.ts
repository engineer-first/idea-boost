// 次のステップ・決選投票・完了の予告の流れ。始める、今の状態に合わせて取り消す、時間が来たら確定へ渡す。
// 予告の保存と配信は advance-notice.ts。
import { DEMO_NOTICE_MS } from "../../contracts/demo-room";
import { isSharingStep, isVotingStep } from "../../contracts/phase";
import {
  ADVANCE_NOTICE_MS,
  type AdvanceNotice,
  type AdvanceNoticeEndReason,
} from "../../contracts/room-protocol";
import { commitAdvance } from "./advance-commit";
import {
  getAdvanceBlock,
  getRunoffBlock,
  isSoloVoting,
  isVotingSettled,
} from "./advance-conditions";
import {
  broadcastAdvanceNotice,
  clearAdvanceNotice,
  getAdvanceNotice,
  isVotesNoticeHeld,
  listRunoffCandidateIds,
  saveAdvanceNotice,
  saveRunoffNotice,
  takeSharingDoneNotice,
} from "./advance-notice";
import { syncRoomAlarm } from "./alarms";
import { isRoomClosed } from "./completed-rooms";
import { isDemoRoom } from "./demo-room-store";
import type { HandlerCtx } from "./handler-context";
import { isMember } from "./members";
import { canPublishOutcome } from "./outcome-publish";
import { commitRunoff } from "./phase-restart";
import { getPhase, getPhaseRevision } from "./phase-store";
import { listConnectedMemberIds } from "./progress";
import { getSharingState } from "./sharing-state";
import { getTimerState } from "./timer";

export async function startAdvanceNotice(
  ctx: Pick<HandlerCtx, "sql" | "storage" | "broadcaster">,
  trigger: AdvanceNotice["trigger"],
  initiatorUserId: string | null,
  runoffCandidateIds?: readonly string[],
  completes = false,
): Promise<void> {
  // 予告の長さは、きっかけ・ステップ・移動先によらず ADVANCE_NOTICE_MS の 1 つだけ。
  // 展示のデモだけは待ち時間を短くする。
  const now = Date.now();
  const notice: AdvanceNotice = {
    noticeId: crypto.randomUUID(),
    phaseRevision: getPhaseRevision(ctx.sql),
    trigger,
    initiatorUserId,
    endsAt: now + (isDemoRoom(ctx.sql) ? DEMO_NOTICE_MS : ADVANCE_NOTICE_MS),
    durationMs: ADVANCE_NOTICE_MS,
    ...(runoffCandidateIds ? { runoff: true as const } : {}),
    ...(completes ? { completes: true as const } : {}),
  };
  if (runoffCandidateIds)
    ctx.storage.transactionSync(() =>
      saveRunoffNotice(ctx.sql, notice, runoffCandidateIds),
    );
  else saveAdvanceNotice(ctx.sql, notice);
  await syncRoomAlarm(ctx.storage, ctx.sql);
  ctx.broadcaster.broadcastToAll({
    type: "phase:notice",
    notice,
    serverNow: now,
  });
}

async function cancelAdvanceNotice(
  ctx: Pick<HandlerCtx, "sql" | "storage" | "broadcaster">,
  reason?: AdvanceNoticeEndReason,
): Promise<void> {
  if (!clearAdvanceNotice(ctx.sql)) return;
  await syncRoomAlarm(ctx.storage, ctx.sql);
  if (reason) broadcastAdvanceNotice(ctx.broadcaster, null, reason);
}

// 予告を、いまの共有状態に合わせる。クライアントの操作・接続の増減・alarm の
// たびに呼び、次を1か所で決める。
// - 条件を満たさなくなった予告、延長された時間切れの予告、見る人がいない予告を消す。
//   自動で出した予告（投票がそろった・時間切れ）は、投票がそろわなくなっても消す。
//   人が押した予告は、票が残っている人がいても続ける（ADR 0069）
// - 最後の1票で全員の投票がそろった時（votesJustCompleted）に予告を出す。
//   接続中が1人でも予告を出す（次へ進む前に必ず止められるようにする）
// - 時間切れで、工程固有の条件を満たしていれば予告を出す（共有の工程を除く）。
//   投票のステップは、投票がそろうまで時間切れでは出さない
// 工程を進めたときは true を返す。
export async function reconcileAdvanceNotice(
  ctx: HandlerCtx,
  options: { votesJustCompleted?: boolean } = {},
): Promise<boolean> {
  const phase = getPhase(ctx.sql);
  const connected = listConnectedMemberIds(ctx.sql, ctx.broadcaster);
  const timer = getTimerState(ctx.sql);
  const blocked = getAdvanceBlock(ctx, phase) !== null;
  const votingSettled = isVotingSettled(ctx, phase);
  const notice = getAdvanceNotice(ctx.sql);
  if (notice) {
    // 決選投票と完了の予告は、次のステップへ進む条件ではなく、それぞれを始められる条件で見る。
    const noticeBlocked = notice.completes
      ? !canPublishOutcome(ctx.sql, phase)
      : notice.runoff
        ? getRunoffBlock(ctx, phase, listRunoffCandidateIds(ctx.sql)) !== null
        : blocked;
    // 全員が切断した予告は、知らせる相手がいないので理由を配らずに消す。
    if (connected.length === 0 || isRoomClosed(ctx.sql))
      await cancelAdvanceNotice(ctx);
    else if (notice.trigger === "timer" && timer.status !== "ended")
      await cancelAdvanceNotice(ctx, "extended");
    // 押した人がルームから外れたら、その人の要求は取り下げたものとして扱う。
    else if (
      notice.initiatorUserId !== null &&
      !isMember(ctx.sql, notice.initiatorUserId)
    )
      await cancelAdvanceNotice(ctx, "withdrawn");
    else if (noticeBlocked || (notice.trigger !== "member" && !votingSettled))
      await cancelAdvanceNotice(ctx, "unmet");
    else return false;
  }
  if (
    blocked ||
    !votingSettled ||
    connected.length === 0 ||
    phase.kind !== "step"
  )
    return false;
  if (
    options.votesJustCompleted &&
    // 展示のデモは、票が入ったところを見せてから進行役が進める。
    !isDemoRoom(ctx.sql) &&
    isVotingStep(phase) &&
    !isVotesNoticeHeld(ctx.sql, getPhaseRevision(ctx.sql))
  ) {
    await startAdvanceNotice(ctx, "votes", null);
    return false;
  }
  // 共有のステップで最後の人の発表が終わったら、誰も押さなくても予告を出す。
  // 一巡した時に付けた印を消して出すので、止めた後・入り直しでは出し直さない。
  // 1 人のルーム（入った時点で一巡したことにする）と巻き戻しでは印が無いので出さない。
  if (isSharingStep(phase)) {
    const sharing = getSharingState(ctx.sql);
    if (
      sharing?.status === "complete" &&
      takeSharingDoneNotice(ctx.sql, sharing.revision)
    ) {
      await startAdvanceNotice(ctx, "sharing", null);
      return false;
    }
  }
  // 1 人の投票の時間切れの予告は「まって！」でも止められる（ADR 0037 の 1 人の例外）。
  // 止めた後は自動で出し直さず、本人の「次のステップへ」で進む。
  if (
    timer.status === "ended" &&
    isSoloVoting(phase, connected) &&
    isVotesNoticeHeld(ctx.sql, getPhaseRevision(ctx.sql))
  )
    return false;
  // 共有の時間切れは発表者の交代に使う（sharing.ts）。工程は進めない。
  // 展示のデモは、説明している間に勝手に進まないよう、時間切れでは進めない。
  if (timer.status === "ended" && !isSharingStep(phase) && !isDemoRoom(ctx.sql))
    await startAdvanceNotice(ctx, "timer", null);
  return false;
}

// 完了の予告を始める（ADR 0072）。予告を見る人がいない（接続中が0人の）ときは false を返し、
// 呼び出し元がそのまま完了する。予告中の2回目は予告を作り直さない（残り時間を延ばさない）。
export async function startCompletionNotice(ctx: HandlerCtx): Promise<boolean> {
  if (getAdvanceNotice(ctx.sql)) return true;
  if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0)
    return false;
  if (ctx.authorizeMutation?.() === false) {
    ctx.broadcaster.authorize(ctx.ws);
    return true;
  }
  await startAdvanceNotice(ctx, "member", ctx.userId, undefined, true);
  return true;
}

// 完了の予告の時間が過ぎていれば、予告を消してその予告を返す。完了（成果の保全と全員への配信）は
// room-upkeep.ts が行う。条件を満たさなくなっていれば、完了せずに予告だけを消す。
export async function takeDueCompletionNotice(
  ctx: HandlerCtx,
  now: number = Date.now(),
): Promise<AdvanceNotice | null> {
  const notice = getAdvanceNotice(ctx.sql);
  if (!notice?.completes || notice.endsAt > now) return null;
  if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0) {
    await cancelAdvanceNotice(ctx);
    return null;
  }
  if (
    notice.phaseRevision !== getPhaseRevision(ctx.sql) ||
    !canPublishOutcome(ctx.sql, getPhase(ctx.sql))
  ) {
    await cancelAdvanceNotice(ctx, "unmet");
    return null;
  }
  clearAdvanceNotice(ctx.sql);
  return notice;
}

// 予告の時間が過ぎていれば、通常の進行と同じ確定前検査を通して工程を進める。
export async function completeDueAdvanceNotice(
  ctx: HandlerCtx,
  now: number = Date.now(),
): Promise<boolean> {
  const notice = getAdvanceNotice(ctx.sql);
  if (!notice || notice.completes || notice.endsAt > now) return false;
  const phase = getPhase(ctx.sql);
  // 切断の通知が届かないまま誰もいなくなったルームは進めない（reconcile と同じ決まり）。
  if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0) {
    await cancelAdvanceNotice(ctx);
    return false;
  }
  const runoffCandidateIds = notice.runoff
    ? listRunoffCandidateIds(ctx.sql)
    : null;
  if (
    notice.phaseRevision !== getPhaseRevision(ctx.sql) ||
    (runoffCandidateIds
      ? getRunoffBlock(ctx, phase, runoffCandidateIds)
      : getAdvanceBlock(ctx, phase)) !== null ||
    // 自動で出した予告は、投票がそろっていなければ進めない（人が押した予告は進める）。
    (notice.trigger !== "member" && !isVotingSettled(ctx, phase))
  ) {
    await cancelAdvanceNotice(ctx, "unmet");
    return false;
  }
  const committed = runoffCandidateIds
    ? await commitRunoff(ctx, phase, notice.phaseRevision, runoffCandidateIds)
    : await commitAdvance(ctx, phase, notice.phaseRevision);
  // 確定できなかった予告を残すと alarm が繰り返されるので、必ず消す。
  if (!committed) await cancelAdvanceNotice(ctx, "unmet");
  return committed;
}
