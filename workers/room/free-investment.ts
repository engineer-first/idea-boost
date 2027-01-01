// フリーボードの発表ごとの投資（ADR 0049）。真実は RoomDO の表にある。
// - 途中の額（free_investment_entries）は本人にだけ返し、ほかの人の額も案ごとの合計も返さない。
// - 発表が終わった（done）案を開き、次の案が開くと前の案は締め切り。パスされた番は開かない。
// - 全部締め切ったら、案ごとの合計だけを結果（free_investment_result）に残し、個人の額は消す。
import {
  type FreeInvestmentEntry,
  type FreeInvestmentResult,
  FreeInvestmentResultSchema,
  type FreeInvestmentTotal,
} from "../../contracts/free-investment";
import type { FreePresentationState } from "../../contracts/free-presentation";
import type { RoomBroadcaster } from "./broadcast";
import {
  type HandlerCtx,
  type MessageHandlers,
  replyForbidden,
} from "./handler-context";
import { isMember, listMembers } from "./members";
import { getPhase } from "./phase-store";

/** 本人が今の投資で入れた額。 */
export function myInvestments(
  sql: SqlStorage,
  userId: string,
): FreeInvestmentEntry[] {
  return sql
    .exec(
      "SELECT turn_index, amount FROM free_investment_entries WHERE investor_id=? ORDER BY turn_index",
      userId,
    )
    .toArray()
    .map((row) => ({
      turnIndex: Number(row.turn_index),
      amount: Number(row.amount),
    }));
}

/** 今開いている案に入れられる人か。案が開いた時点でいて、発表した本人でない。 */
export function isInvestmentEligible(sql: SqlStorage, userId: string): boolean {
  return (
    sql
      .exec("SELECT 1 FROM free_investment_eligible WHERE user_id=?", userId)
      .toArray().length > 0
  );
}

export function getInvestmentResult(
  sql: SqlStorage,
): FreeInvestmentResult | null {
  const row = sql
    .exec("SELECT result_json FROM free_investment_result WHERE id = 1")
    .toArray()[0];
  if (!row) return null;
  const parsed = FreeInvestmentResultSchema.safeParse(
    JSON.parse(String(row.result_json)),
  );
  return parsed.success ? parsed.data : null;
}

/** 途中の額・投資できる人・結果をすべて消す。次の発表を始めるときに呼ぶ。消した結果があれば true。 */
export function clearInvestment(sql: SqlStorage): boolean {
  const hadResult = getInvestmentResult(sql) !== null;
  sql.exec("DELETE FROM free_investment_entries");
  sql.exec("DELETE FROM free_investment_eligible");
  sql.exec("DELETE FROM free_investment_departed");
  sql.exec("DELETE FROM free_investment_result");
  return hadResult;
}

/**
 * 投資の途中で抜けた・退会した人の額を、本人とつながらない形にする（額は合計に残す）。
 * 抜けた後の退会はこのルームに届かないことがあるので、抜けた時点で行う。
 * 入り直して持ち金を使い直さないよう、この回の残りの案には入れない。
 */
export function forgetInvestor(sql: SqlStorage, userId: string): void {
  const investing =
    sql.exec("SELECT 1 FROM free_investment_eligible").toArray().length > 0 ||
    sql.exec("SELECT 1 FROM free_investment_entries").toArray().length > 0;
  sql.exec(
    "UPDATE free_investment_entries SET investor_id=? WHERE investor_id=?",
    crypto.randomUUID(),
    userId,
  );
  sql.exec("DELETE FROM free_investment_eligible WHERE user_id=?", userId);
  if (investing)
    sql.exec(
      "INSERT INTO free_investment_departed(user_id) VALUES(?) ON CONFLICT(user_id) DO NOTHING",
      userId,
    );
}

/**
 * 抜けた発表者の名前を、締め切った結果から消す（発表の順番と同じく、抜けた時点で消す。ADR 0048）。
 * 変えた結果を返す。配るのは呼び出し側が本人の接続を閉じた後に行う。
 */
export function forgetInvestmentPresenterName(
  sql: SqlStorage,
  userId: string,
): FreeInvestmentResult | null {
  const result = getInvestmentResult(sql);
  if (!result) return null;
  let changed = false;
  for (const total of result.totals) {
    if (total.presenterUserId !== userId || total.name === "") continue;
    total.name = "";
    changed = true;
  }
  if (!changed) return null;
  sql.exec(
    "UPDATE free_investment_result SET result_json=? WHERE id=1",
    JSON.stringify(result),
  );
  return result;
}

/** 投資の途中か（開いた案があり、まだ締め切っていない）。 */
export function isInvesting(state: FreePresentationState | null): boolean {
  return Boolean(state?.invest && !state.invest.closed);
}

/**
 * 発表が終わった案（index）を開く。前の案はこれで締め切りになる。
 * 投資できるのは、案が開いた時点の参加者で、発表した本人は入れない。
 */
export function openInvestmentCase(
  sql: SqlStorage,
  state: FreePresentationState,
  index: number,
): void {
  if (!state.invest || state.invest.closed) return;
  state.invest = { ...state.invest, openIndex: index };
  const presenterId = state.order[index]?.userId;
  sql.exec("DELETE FROM free_investment_eligible");
  const departed = new Set(
    sql
      .exec("SELECT user_id FROM free_investment_departed")
      .toArray()
      .map((row) => String(row.user_id)),
  );
  for (const member of listMembers(sql)) {
    if (member.userId === presenterId || departed.has(member.userId)) continue;
    sql.exec(
      "INSERT INTO free_investment_eligible(user_id) VALUES(?)",
      member.userId,
    );
  }
}

/**
 * 投資を締め切り、案ごとの合計だけを結果に残して、個人の額を消す。
 * 開いた案（終えた番）ごとに合計を出し、入れた人がいなければ 0。抜けた人が入れた額も合計に残す。
 * 締め切った結果を返す（投資の途中でなければ null）。state.invest は締め切った形に書き換える（保存は呼び出し側）。
 */
export function finalizeInvestment(
  sql: SqlStorage,
  state: FreePresentationState,
): FreeInvestmentResult | null {
  if (!state.invest || state.invest.closed) return null;
  const sums = new Map<number, number>();
  for (const row of sql
    .exec(
      "SELECT turn_index, SUM(amount) AS total FROM free_investment_entries GROUP BY turn_index",
    )
    .toArray())
    sums.set(Number(row.turn_index), Number(row.total));
  const totals: FreeInvestmentTotal[] = [];
  state.results.forEach((result, index) => {
    if (result !== "done") return;
    const entry = state.order[index];
    if (!entry) return;
    const imageIds = sql
      .exec(
        "SELECT id FROM board_images WHERE created_by=? AND deleted_at IS NULL ORDER BY seq LIMIT 100",
        entry.userId,
      )
      .toArray()
      .map((row) => String(row.id));
    totals.push({
      turnIndex: index,
      presenterUserId: entry.userId,
      name: entry.name,
      amount: sums.get(index) ?? 0,
      imageIds,
    });
  });
  const result: FreeInvestmentResult = {
    presentationId: state.id,
    budget: state.invest.budget,
    closedAt: Date.now(),
    totals,
  };
  sql.exec("DELETE FROM free_investment_entries");
  sql.exec("DELETE FROM free_investment_eligible");
  sql.exec("DELETE FROM free_investment_departed");
  sql.exec(
    "INSERT INTO free_investment_result(id, result_json) VALUES(1, ?1) ON CONFLICT(id) DO UPDATE SET result_json = excluded.result_json",
    JSON.stringify(result),
  );
  state.invest = { ...state.invest, openIndex: null, closed: true };
  return result;
}

export function broadcastInvestmentResult(
  broadcaster: RoomBroadcaster,
  result: FreeInvestmentResult | null,
): void {
  broadcaster.broadcastToAll({ type: "free-investment:result", result });
}

/** 締め切る・額を入れる操作は、メンバーがフリーボードの間に行う。 */
function mayInvest(ctx: HandlerCtx): boolean {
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

type InvestHandlers = {
  getState: (sql: SqlStorage) => FreePresentationState | null;
  saveState: (sql: SqlStorage, state: FreePresentationState) => void;
  broadcastState: (
    broadcaster: RoomBroadcaster,
    state: FreePresentationState | null,
  ) => void;
};

export function freeInvestmentHandlers({
  getState,
  saveState,
  broadcastState,
}: InvestHandlers): MessageHandlers<
  "free-investment:set" | "free-investment:close"
> {
  return {
    "free-investment:set": (ctx, message) => {
      if (!mayInvest(ctx)) return;
      const state = getState(ctx.sql);
      const invest = state?.invest;
      const eligible = isInvestmentEligible(ctx.sql, ctx.userId);
      // 開いている案にだけ、案が開いた時点の参加者が入れられる。自分の案は入れられない。
      if (
        !state ||
        state.id !== message.presentationId ||
        !invest ||
        invest.closed ||
        invest.openIndex !== message.turnIndex ||
        state.order[message.turnIndex]?.userId === ctx.userId ||
        !eligible
      ) {
        replyForbidden(ctx);
        return;
      }
      const others = myInvestments(ctx.sql, ctx.userId)
        .filter((entry) => entry.turnIndex !== message.turnIndex)
        .reduce((sum, entry) => sum + entry.amount, 0);
      // 持ち金を超えて入れられない。余らせるのはよい。
      if (others + message.amount > invest.budget) {
        replyForbidden(ctx);
        return;
      }
      if (message.amount === 0)
        ctx.sql.exec(
          "DELETE FROM free_investment_entries WHERE turn_index=? AND investor_id=?",
          message.turnIndex,
          ctx.userId,
        );
      else
        ctx.sql.exec(
          "INSERT INTO free_investment_entries(turn_index, investor_id, amount) VALUES(?, ?, ?) ON CONFLICT(turn_index, investor_id) DO UPDATE SET amount = excluded.amount",
          message.turnIndex,
          ctx.userId,
          message.amount,
        );
      ctx.broadcaster.sendToUser(ctx.userId, {
        type: "free-investment:mine",
        presentationId: state.id,
        entries: myInvestments(ctx.sql, ctx.userId),
      });
    },

    "free-investment:close": (ctx, message) => {
      if (!mayInvest(ctx)) return;
      const state = getState(ctx.sql);
      // 最後の案は、全員の番が終わってから締め切る。途中でやめるときは「発表をやめる」で締め切る。
      if (
        !state ||
        state.id !== message.presentationId ||
        !isInvesting(state) ||
        state.status !== "finished"
      ) {
        replyForbidden(ctx);
        return;
      }
      const result = finalizeInvestment(ctx.sql, state);
      state.revision = crypto.randomUUID();
      saveState(ctx.sql, state);
      broadcastState(ctx.broadcaster, state);
      broadcastInvestmentResult(ctx.broadcaster, result);
    },
  };
}
