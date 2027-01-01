// フリーボードの発表（ADR 0048）。本流の共有のステップ（sharing.ts）とは別に持ち、そちらのふるまいは変えない。
// - 誰でも右上の欄から始められ、順番はくじ。まだ発表していない人だけ並べ替えられる。
// - 終えるのは発表者本人。発表者がいない・終え忘れたときに止まらないよう、ほかの人は次へ送れる（送られた番として残る）。
// - 抜けた人の番は飛ばし、入った人は最後に並ぶ。誰でもいつでもやめられる。
// - タイマーを使っていれば、次の人の番で同じ長さで計り直す（1 人 3 分などは今のタイマーで決める）。
import {
  FREE_PRESENTATION_ORDER_MAX,
  type FreePresentationEntry,
  type FreePresentationState,
  FreePresentationStateSchema,
} from "../../contracts/free-presentation";
import type { TimerState } from "../../contracts/room-protocol";
import { syncRoomAlarm } from "./alarms";
import type { RoomBroadcaster } from "./broadcast";
import {
  broadcastInvestmentResult,
  clearInvestment,
  finalizeInvestment,
  freeInvestmentHandlers,
  isInvesting,
  openInvestmentCase,
} from "./free-investment";
import {
  type HandlerCtx,
  type MessageHandlers,
  replyForbidden,
} from "./handler-context";
import { isMember, listMembers } from "./members";
import { getPhase } from "./phase-store";
import { getTimerState, saveTimerState } from "./timer";

export function getFreePresentation(
  sql: SqlStorage,
): FreePresentationState | null {
  const row = sql
    .exec("SELECT state_json FROM free_presentation WHERE id = 1")
    .toArray()[0];
  if (!row) return null;
  const parsed = FreePresentationStateSchema.safeParse(
    JSON.parse(String(row.state_json)),
  );
  return parsed.success ? parsed.data : null;
}

function save(sql: SqlStorage, state: FreePresentationState): void {
  sql.exec(
    "INSERT INTO free_presentation (id, state_json) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json",
    JSON.stringify(state),
  );
}

/** 今の発表者。発表していないか、全員の番が終わっていれば null。 */
export function currentFreePresenterId(sql: SqlStorage): string | null {
  const state = getFreePresentation(sql);
  if (state?.status !== "active" || state.currentIndex === null) return null;
  return state.order[state.currentIndex]?.userId ?? null;
}

function broadcast(
  broadcaster: RoomBroadcaster,
  presentation: FreePresentationState | null,
): void {
  broadcaster.broadcastToAll({
    type: "free-presentation:updated",
    presentation,
  });
}

// 終わった番の次から、在籍している人の番を探す。抜けた人の番は送られた番として飛ばす。
function moveToNextTurn(sql: SqlStorage, state: FreePresentationState): void {
  while (
    state.results.length < state.order.length &&
    !isMember(sql, state.order[state.results.length].userId)
  )
    state.results.push("passed");
  state.currentIndex =
    state.results.length < state.order.length ? state.results.length : null;
  state.status = state.currentIndex === null ? "finished" : "active";
  state.revision = crypto.randomUUID();
}

// タイマーを使っていたら、次の人の番で同じ長さで計り直す。使っていない（idle）なら触らない。
// 保存だけを行い、計り直した状態を返す。alarm の同期と配信は呼び出し側が行う。
function restartTimerStateForTurn(sql: SqlStorage): TimerState | null {
  const timer = getTimerState(sql);
  if (timer.status === "idle") return null;
  const next = {
    status: "running" as const,
    durationMs: timer.durationMs,
    endsAt: Date.now() + timer.durationMs,
  };
  saveTimerState(sql, next);
  return next;
}

async function restartTimerForTurn(
  ctx: Pick<HandlerCtx, "sql" | "storage" | "broadcaster">,
): Promise<void> {
  const timer = restartTimerStateForTurn(ctx.sql);
  if (!timer) return;
  await syncRoomAlarm(ctx.storage, ctx.sql);
  ctx.broadcaster.broadcastToAll({
    type: "timer:updated",
    timer,
    serverNow: Date.now(),
  });
}

function mayOperate(ctx: HandlerCtx): boolean {
  if (
    ctx.authorizeMutation?.() === false ||
    !isMember(ctx.sql, ctx.userId) ||
    getPhase(ctx.sql).kind !== "free"
  ) {
    replyForbidden(ctx);
    return false;
  }
  return true;
}

// 古い画面からの操作は動かさず、今の状態を本人へ送り返して揃える。
function currentFor(
  ctx: HandlerCtx,
  revision: string,
): FreePresentationState | null {
  const state = getFreePresentation(ctx.sql);
  if (state?.status === "active" && state.revision === revision) return state;
  ctx.reply({ type: "free-presentation:updated", presentation: state });
  return null;
}

function replyInvalid(ctx: HandlerCtx, message: string): void {
  ctx.reply({ type: "error", code: "invalid-message", message });
}

function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const target = Math.floor(Math.random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

type Handled =
  | "free-investment:set"
  | "free-investment:close"
  | "free-presentation:start"
  | "free-presentation:reorder"
  | "free-presentation:advance"
  | "free-presentation:stop";

export const freePresentationHandlers: MessageHandlers<Handled> = {
  "free-presentation:start": (ctx, message) => {
    if (!mayOperate(ctx)) return;
    const existing = getFreePresentation(ctx.sql);
    // 発表中に押されても今の発表を崩さない。全員の番が終わった後は、始め直せる。
    if (existing?.status === "active") return;
    // 最後の案の投資を締め切る前に始め直すと、入れた額が黙って消える。先に締め切ってもらう。
    if (isInvesting(existing)) {
      replyForbidden(ctx);
      return;
    }
    // 前の投資の結果は、次の発表を始めるまで見返せる。始めたら消す。
    if (clearInvestment(ctx.sql))
      broadcastInvestmentResult(ctx.broadcaster, null);
    const order: FreePresentationEntry[] = shuffled(
      listMembers(ctx.sql).map(({ userId, name }) => ({ userId, name })),
    );
    const state: FreePresentationState = {
      id: crypto.randomUUID(),
      revision: crypto.randomUUID(),
      status: "active",
      order,
      currentIndex: 0,
      results: [],
      ...(message.investBudget
        ? {
            invest: {
              budget: message.investBudget,
              openIndex: null,
              closed: false,
            },
          }
        : {}),
    };
    save(ctx.sql, state);
    broadcast(ctx.broadcaster, state);
  },

  "free-presentation:reorder": (ctx, message) => {
    if (!mayOperate(ctx)) return;
    const state = currentFor(ctx, message.revision);
    if (!state || state.currentIndex === null) return;
    // 今の発表者と終わった人は動かさない。まだの人を、過不足なく並べ替えたものだけ受ける。
    const fixed = state.order.slice(0, state.currentIndex + 1);
    const waiting = state.order.slice(state.currentIndex + 1);
    const byId = new Map(waiting.map((entry) => [entry.userId, entry]));
    const reordered = message.order.map((userId) => byId.get(userId));
    if (
      message.order.length !== waiting.length ||
      new Set(message.order).size !== message.order.length ||
      reordered.some((entry) => entry === undefined)
    ) {
      replyInvalid(ctx, "まだ発表していない人だけを並べ替えてください。");
      return;
    }
    state.order = [...fixed, ...(reordered as FreePresentationEntry[])];
    state.revision = crypto.randomUUID();
    save(ctx.sql, state);
    broadcast(ctx.broadcaster, state);
  },

  "free-presentation:advance": async (ctx, message) => {
    if (!mayOperate(ctx)) return;
    const state = currentFor(ctx, message.revision);
    if (!state || state.currentIndex === null) return;
    const presenterId = state.order[state.currentIndex]?.userId;
    // 終えるのは発表者本人。ほかの人は次へ送る（送られた番として残る）。
    if (message.outcome === "done" && presenterId !== ctx.userId) {
      replyForbidden(ctx);
      return;
    }
    const finishedIndex = state.currentIndex;
    state.results.push(message.outcome);
    // 発表を終えた案への投資を開く（前の案はこれで締め切り）。送られた番には開かない。
    if (message.outcome === "done")
      openInvestmentCase(ctx.sql, state, finishedIndex);
    moveToNextTurn(ctx.sql, state);
    save(ctx.sql, state);
    broadcast(ctx.broadcaster, state);
    if (state.status === "active") await restartTimerForTurn(ctx);
  },

  "free-presentation:stop": (ctx, message) => {
    if (!mayOperate(ctx)) return;
    const state = getFreePresentation(ctx.sql);
    // 始め直した後に、前の発表を見ていた画面からやめても消さない。
    if (!state || state.id !== message.presentationId) return;
    // 途中でやめても、入れた額は捨てず、締め切った案の合計を出す。
    const result = finalizeInvestment(ctx.sql, state);
    ctx.sql.exec("DELETE FROM free_presentation");
    broadcast(ctx.broadcaster, null);
    if (result) broadcastInvestmentResult(ctx.broadcaster, result);
  },
  ...freeInvestmentHandlers({
    getState: getFreePresentation,
    saveState: save,
    broadcastState: broadcast,
  }),
};

/** 発表中に入った人を順番の最後に入れて配る。順番に入っていれば何もしない。 */
export function appendFreePresentationMember(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  member: FreePresentationEntry,
): void {
  const state = getFreePresentation(sql);
  if (state?.status !== "active" || getPhase(sql).kind !== "free") return;
  if (state.order.some((entry) => entry.userId === member.userId)) return;
  // 抜けた人の行も順番に残るので、入れ替わりが続くと上限に届く。届いたら足さない（読めない形で保存しない）。
  if (state.order.length >= FREE_PRESENTATION_ORDER_MAX) return;
  state.order.push({ userId: member.userId, name: member.name });
  state.revision = crypto.randomUUID();
  save(sql, state);
  broadcast(broadcaster, state);
}

/**
 * 抜けた人を発表の順番に反映する。在籍削除と同じ transaction の中で呼ぶ。
 * - 名前は順番から消す（行と番の結果は残す）。抜けた後の退会はこのルームに届かないことがあるので、抜けた時点で消す。
 * - 今の発表者なら、送られた番として次へ進め、タイマーを使っていれば計り直す。
 * 配るのは呼び出し側が本人の接続を閉じた後に行う（changed で発表、timer で計り直したタイマー）。
 */
export function departFreePresenter(
  sql: SqlStorage,
  userId: string,
): { changed: boolean; timer: TimerState | null } {
  const state = getFreePresentation(sql);
  if (!state) return { changed: false, timer: null };
  let changed = false;
  for (const entry of state.order) {
    if (entry.userId !== userId || entry.name === "") continue;
    entry.name = "";
    changed = true;
  }
  let timer: TimerState | null = null;
  if (
    state.status === "active" &&
    state.currentIndex !== null &&
    state.order[state.currentIndex]?.userId === userId
  ) {
    state.results.push("passed");
    moveToNextTurn(sql, state);
    changed = true;
    if (state.status === "active") timer = restartTimerStateForTurn(sql);
  }
  if (!changed) return { changed: false, timer: null };
  state.revision = crypto.randomUUID();
  save(sql, state);
  return { changed, timer };
}

export function broadcastFreePresentation(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
): void {
  broadcast(broadcaster, getFreePresentation(sql));
}
