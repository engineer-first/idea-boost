import { isSharingStep } from "../../contracts/phase";
import {
  SHARING_GUIDE_WAIT_MAX_MS,
  type SharingState,
} from "../../contracts/room-protocol";
import { canWaitForSharingGuide } from "../../contracts/sharing-guide";
import { canReclaimSharingTurn } from "../../contracts/sharing-reclaim";
import { armSharingDoneNotice } from "./advance-notice";
import { syncRoomAlarm } from "./alarms";
import type { SocketAttachment } from "./broadcast";
import {
  type HandlerCtx,
  type MessageHandlers,
  runAuthorizedMutationTransaction,
} from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";
import {
  getSharingState,
  passDepartedPresenters,
  saveSharingState,
} from "./sharing-state";
import { getTimerState, saveTimerState } from "./timer";

// 発表を始める前の予告の長さ。
const TURN_NOTICE_MS = 2000;

export function broadcastSharing(
  ctx: Pick<HandlerCtx, "sql" | "broadcaster">,
): void {
  const sharing = getSharingState(ctx.sql);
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
  state.startsAt =
    state.currentIndex === null ? null : Date.now() + TURN_NOTICE_MS;
  // 待っている途中の記録だけを消す。待ち終えた印と上限は残し、番が移っても戻っても待たせ直さない。
  if (state.guide === "reading") delete state.guide;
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

type SharingScope = Pick<HandlerCtx, "sql" | "storage" | "broadcaster">;

async function saveStart(
  ctx: SharingScope,
  sharing: SharingState,
): Promise<void> {
  await ctx.storage.transaction(async () => {
    saveSharingState(ctx.sql, sharing);
    await syncRoomAlarm(ctx.storage, ctx.sql);
  });
  broadcastSharing(ctx);
}

// 案内を読んでいる人がもういなければ、上限を待たずに始める。閉じた時と、接続が切れた時に呼ぶ。
export async function releaseSharingGuideWait(
  ctx: SharingScope,
  closing?: WebSocket,
): Promise<void> {
  const sharing = getSharingState(ctx.sql);
  if (sharing?.guide !== "reading") return;
  if (
    ctx.broadcaster.isReadingSharingGuide(
      sharing.revision,
      (userId) => isMember(ctx.sql, userId),
      closing,
    )
  )
    return;
  // 印は残さない。先に閉じた人の知らせの後に、まだ読んでいる人の知らせが届いても待てるようにする。
  const { guide: _reading, ...rest } = sharing;
  await saveStart(ctx, { ...rest, startsAt: Date.now() + TURN_NOTICE_MS });
}

export const sharingHandlers: MessageHandlers<
  "sharing:start" | "sharing:advance" | "sharing:reclaim" | "sharing:guide"
> = {
  // 番が進んだ後などの行き違いは、知らせても本人にできることが無いので黙って捨てる。
  "sharing:guide": async (ctx, message) => {
    const sharing = getSharingState(ctx.sql);
    if (
      !isMember(ctx.sql, ctx.userId) ||
      !isSharingStep(getPhase(ctx.sql)) ||
      !canWaitForSharingGuide(sharing) ||
      sharing.revision !== message.revision
    )
      return;
    const { sharingGuideRevision: _previous, ...attachment } =
      (ctx.ws.deserializeAttachment() as SocketAttachment | null) ?? {
        userId: ctx.userId,
      };
    ctx.ws.serializeAttachment({
      ...attachment,
      ...(message.reading ? { sharingGuideRevision: message.revision } : {}),
    } satisfies SocketAttachment);
    if (!message.reading) {
      await releaseSharingGuideWait(ctx);
      return;
    }
    if (sharing.guide === "reading") return;
    const guideUntil =
      sharing.guideUntil ?? Date.now() + SHARING_GUIDE_WAIT_MAX_MS;
    if (guideUntil <= Date.now()) return;
    await saveStart(ctx, {
      ...sharing,
      guide: "reading",
      guideUntil,
      startsAt: guideUntil,
    });
  },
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
  ctx: SharingScope,
): Promise<boolean> {
  const sharing = getSharingState(ctx.sql);
  if (!sharing || sharing.startsAt === null) return false;
  if (sharing.startsAt > Date.now()) {
    await syncRoomAlarm(ctx.storage, ctx.sql);
    return true;
  }
  // 上限まで待った。いつもの予告を出してから1人目の発表を始める。
  if (sharing.guide === "reading") {
    await saveStart(ctx, {
      ...sharing,
      guide: "done",
      startsAt: Date.now() + TURN_NOTICE_MS,
    });
    return true;
  }
  const serverNow = Date.now();
  const timer = {
    status: "running" as const,
    durationMs: sharing.durationMs,
    endsAt: serverNow + sharing.durationMs,
  };
  sharing.startsAt = null;
  sharing.guide = "done";
  await ctx.storage.transaction(async () => {
    saveSharingState(ctx.sql, sharing);
    saveTimerState(ctx.sql, timer);
    await syncRoomAlarm(ctx.storage, ctx.sql);
  });
  broadcastSharing(ctx);
  return true;
}
