import { isSharingStep } from "../../contracts/phase";
import type { SharingState } from "../../contracts/room-protocol";
import { canReclaimSharingTurn } from "../../contracts/sharing-reclaim";
import { armSharingDoneNotice } from "./advance-notice";
import { syncRoomAlarm } from "./alarms";
import {
  type HandlerCtx,
  type MessageHandlers,
  runAuthorizedMutationTransaction,
} from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase";
import {
  getSharingState,
  isPresenting,
  passDepartedPresenters,
  saveSharingState,
} from "./sharing-state";
import { getTimerState, saveTimerState } from "./timer";

export function broadcastSharing(
  ctx: Pick<HandlerCtx, "sql" | "broadcaster">,
): void {
  const sharing = getSharingState(ctx.sql);
  // 番が終わって聞く人に戻った人のカーソルを、次に動くのを待たずに消す。
  if (isSharingStep(getPhase(ctx.sql)))
    ctx.broadcaster.hideCursors((userId) => !isPresenting(ctx.sql, userId));
  if (sharing)
    ctx.broadcaster.broadcastToAll({
      type: "sharing:updated",
      sharing,
      timer: getTimerState(ctx.sql),
      serverNow: Date.now(),
    });
}

function controllableState(
  ctx: HandlerCtx,
  revision: string,
  // 交代の予告中（次の人の発表が始まる前）の操作も受けるか。
  { allowsPending = false }: { allowsPending?: boolean } = {},
): SharingState | null {
  const phase = getPhase(ctx.sql);
  const state = getSharingState(ctx.sql);
  if (!isMember(ctx.sql, ctx.userId) || !isSharingStep(phase)) {
    ctx.reply({
      type: "error",
      code: "forbidden",
      message: "共有の操作は共有ステップの参加者が行えます。",
    });
    return null;
  }
  // 認証済みメンバーの古い要求は権限判定より先に現在状態へ収束させる。
  if (
    !state ||
    state.revision !== revision ||
    (state.startsAt !== null && !allowsPending)
  ) {
    if (state)
      ctx.reply({
        type: "sharing:updated",
        sharing: state,
        timer: getTimerState(ctx.sql),
        serverNow: Date.now(),
      });
    return null;
  }
  return state;
}

// 記録済みの結果から次の発表者を決めて保存する。
function saveNextTurn(sql: SqlStorage, state: SharingState): void {
  state.revision = crypto.randomUUID();
  passDepartedPresenters(sql, state.order, state.results);
  state.currentIndex =
    state.results.length < state.order.length ? state.results.length : null;
  state.status = state.currentIndex === null ? "complete" : "active";
  state.startsAt = state.currentIndex === null ? null : Date.now() + 2000;
  saveSharingState(sql, state);
  // 最後の番が終わって一巡したら、次のステップへの予告を出す印を付ける。
  if (state.status === "complete") armSharingDoneNotice(sql, state.revision);
  const timer = getTimerState(sql);
  saveTimerState(
    sql,
    state.status === "complete"
      ? {
          status: "ended",
          durationMs:
            timer.status === "idle" ? state.durationMs : timer.durationMs,
          ...(timer.status !== "idle" && timer.extensionUsed
            ? { extensionUsed: true }
            : {}),
        }
      : { status: "idle" },
  );
}

// 発表中（開始待ちを含む）の参加者が在籍を外れたら、パスとして次へ進める。
// 在籍削除と同じ同期transactionの中で呼び、アラームと配信は呼び出し側が行う。
export function passDepartedPresenter(
  sql: SqlStorage,
  userId: string,
): boolean {
  const state = getSharingState(sql);
  const phase = getPhase(sql);
  if (
    !isSharingStep(phase) ||
    state?.status !== "active" ||
    state.currentIndex === null ||
    state.order[state.currentIndex]?.userId !== userId
  )
    return false;
  state.results.push("passed");
  saveNextTurn(sql, state);
  return true;
}

async function commitTurn(
  ctx: HandlerCtx,
  state: SharingState,
  outcome?: "done" | "passed",
): Promise<boolean> {
  const previousRevision = state.revision;
  // SQLite-backed DOではSQLとアラームを同じtransactionに含められる。
  // 予約失敗時にも発表者だけが進まないよう、通知はコミット後に限定する。
  const committed = await runAuthorizedMutationTransaction(ctx, async () => {
    const current = controllableState(ctx, previousRevision);
    if (!current) return false;
    if (
      outcome === "done" &&
      (current.currentIndex === null ||
        current.order[current.currentIndex]?.userId !== ctx.userId)
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "発表者本人が完了を操作してください。",
      });
      return false;
    }
    // 今の発表者のパスは、離席に備えて参加者なら計時中でも行える。
    saveNextTurn(ctx.sql, state);
    await syncRoomAlarm(ctx.storage, ctx.sql);
    return true;
  });
  if (committed) broadcastSharing(ctx);
  return committed;
}

export const sharingHandlers: MessageHandlers<
  "sharing:start" | "sharing:advance" | "sharing:reclaim"
> = {
  "sharing:start": async (ctx, message) => {
    const state = controllableState(ctx, message.revision);
    if (!state || (state.status !== "ready" && state.status !== "complete"))
      return;
    if (state.status === "complete") state.results = [];
    state.durationMs = message.durationMs;
    await commitTurn(ctx, state);
  },
  "sharing:advance": async (ctx, message) => {
    const state = controllableState(ctx, message.revision);
    if (state?.status !== "active") return;
    state.results.push(message.outcome);
    await commitTurn(ctx, state, message.outcome);
  },
  // 「次の人へ」を押し間違えた本人が、自分の番の予告からやり直す。
  "sharing:reclaim": async (ctx, message) => {
    const committed = await runAuthorizedMutationTransaction(ctx, async () => {
      const state = controllableState(ctx, message.revision, {
        allowsPending: true,
      });
      if (!state) return false;
      if (
        !canReclaimSharingTurn({
          sharing: state,
          timer: getTimerState(ctx.sql),
          userId: ctx.userId,
          now: Date.now(),
        })
      ) {
        ctx.reply({
          type: "error",
          code: "forbidden",
          message: "自分の番に戻せるのは、終えた直後の本人だけです。",
        });
        return false;
      }
      state.results.pop();
      saveNextTurn(ctx.sql, state);
      await syncRoomAlarm(ctx.storage, ctx.sql);
      return true;
    });
    if (committed) broadcastSharing(ctx);
  },
};

export async function startPendingSharingTurn(
  ctx: Pick<HandlerCtx, "sql" | "storage" | "broadcaster">,
): Promise<boolean> {
  const sharing = getSharingState(ctx.sql);
  if (!sharing || sharing.startsAt === null) return false;
  if (sharing.startsAt > Date.now()) {
    await syncRoomAlarm(ctx.storage, ctx.sql);
    return true;
  }
  const serverNow = Date.now();
  const timer = {
    status: "running" as const,
    durationMs: sharing.durationMs,
    endsAt: serverNow + sharing.durationMs,
  };
  sharing.startsAt = null;
  await ctx.storage.transaction(async () => {
    saveSharingState(ctx.sql, sharing);
    saveTimerState(ctx.sql, timer);
    await syncRoomAlarm(ctx.storage, ctx.sql);
  });
  broadcastSharing(ctx);
  return true;
}
