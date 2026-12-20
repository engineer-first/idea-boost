import { isSharingStep, type RoomPhase } from "../../contracts/phase";
import {
  type ProtocolMember,
  type SharingState,
  SharingStateSchema,
} from "../../contracts/room-protocol";
import { changedStepMinutesOf } from "../../contracts/step-minutes";
import { isMember, listMembers } from "./members";
import {
  getStepMinutes,
  SHARING_TURN_MS_PER_STEP_MINUTE,
} from "./step-minutes";

export function getSharingState(sql: SqlStorage): SharingState | null {
  const row = sql
    .exec("SELECT state_json FROM sharing_state WHERE id = 1")
    .toArray()[0];
  return row
    ? SharingStateSchema.parse(JSON.parse(String(row.state_json)))
    : null;
}

/**
 * 共有のステップで、ほかの人にカーソルを見せる人か。今の発表者（交代の予告中を含む）だけ。
 * 聞く人のカーソルがリアクションのボタンへ向かう・消える動きから、誰が押したかが分かってしまうため。
 */
export function isPresenting(sql: SqlStorage, userId: string): boolean {
  const sharing = getSharingState(sql);
  return (
    sharing?.status === "active" &&
    sharing.currentIndex !== null &&
    sharing.order[sharing.currentIndex]?.userId === userId
  );
}

export function saveSharingState(sql: SqlStorage, state: SharingState): void {
  sql.exec(
    "INSERT INTO sharing_state (id, state_json) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json",
    JSON.stringify(state),
  );
}

const DEFAULT_SHARING_TURN_MS = 180_000;

// 共有ステップに入るたびに、待機室で決めた時間から発表1人分を決め直す。
// 変えていなければ既定の 3 分。前の共有ステップや書き直し前に変えた発表時間は持ち越さない。
function sharingTurnDurationMs(sql: SqlStorage, phase: RoomPhase): number {
  if (phase.kind !== "step") return DEFAULT_SHARING_TURN_MS;
  const minutes = changedStepMinutesOf(getStepMinutes(sql), phase);
  return minutes
    ? minutes * SHARING_TURN_MS_PER_STEP_MINUTE
    : DEFAULT_SHARING_TURN_MS;
}

export function resetSharingForPhase(
  sql: SqlStorage,
  phase: RoomPhase,
  startFirstTurn: boolean = false,
): void {
  const previous = getSharingState(sql);
  const sharing = isSharingStep(phase);
  if (!sharing && !previous) return;
  let order = previous?.order ?? [];
  if (sharing && order.length === 0) {
    order = listMembers(sql);
    // 全員を同じ抽選に含め、初回の共有入場時だけ順番を決める。
    for (let index = order.length - 1; index > 0; index--) {
      const target = Math.floor(Math.random() * (index + 1));
      [order[index], order[target]] = [order[target], order[index]];
    }
  }
  const passed: SharingState["results"] = [];
  if (sharing && startFirstTurn) passDepartedPresenters(sql, order, passed);
  // 前進は在籍者だけが送れ、在籍者は必ず順番に入るので全員退出済みは起きない。
  // 万一の空振りは ready に戻し、従来の開始操作で一巡を完了できる。
  const startsFirstTurn =
    sharing && startFirstTurn && passed.length < order.length;
  saveSharingState(sql, {
    revision: crypto.randomUUID(),
    order,
    status: startsFirstTurn ? "active" : sharing ? "ready" : "inactive",
    currentIndex: startsFirstTurn ? passed.length : null,
    results: startsFirstTurn ? passed : [],
    durationMs: sharing
      ? sharingTurnDurationMs(sql, phase)
      : (previous?.durationMs ?? DEFAULT_SHARING_TURN_MS),
    startsAt: startsFirstTurn ? Date.now() + 2000 : null,
  });
}

// 接続中が 1 人のルームは発表を待たずに一巡したことにする（ADR 0037 の 1 人の例外）。
// 書いた付箋は共有に入った時点で盤面へ出している（shareAiNotesOnStepEntry）。
export function completeSharingWithoutTurns(sql: SqlStorage): void {
  const state = getSharingState(sql);
  if (!state || state.status === "inactive") return;
  saveSharingState(sql, {
    ...state,
    revision: crypto.randomUUID(),
    status: "complete",
    currentIndex: null,
    results: state.order.map(() => "done" as const),
    startsAt: null,
  });
}

// 退出済みの人の番は待っても始まらないため、パスとして記録して飛ばす。
export function passDepartedPresenters(
  sql: SqlStorage,
  order: SharingState["order"],
  results: SharingState["results"],
): void {
  while (
    results.length < order.length &&
    !isMember(sql, order[results.length].userId)
  )
    results.push("passed");
}

export function appendSharingMember(
  sql: SqlStorage,
  member: ProtocolMember,
): boolean {
  const state = getSharingState(sql);
  if (!state) return false;
  const index = state.order.findIndex(({ userId }) => userId === member.userId);
  if (index >= 0) {
    if (state.order[index].name === member.name) return false;
    state.order[index] = member;
  } else {
    state.order.push(member);
    // 一巡後の途中参加も参加者が明示的に開始する。
    if (state.status === "complete") state.status = "ready";
  }
  saveSharingState(sql, state);
  return true;
}
