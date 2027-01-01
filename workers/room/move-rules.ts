// 付箋を動かしてよいか（在籍・工程・1 分の上限）と、断るときの返事。
import {
  isIdeaDecisionStep,
  isIdeaMappingStep,
  isIdeaSharingStep,
  notePhaseOf,
} from "../../contracts/phase";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx } from "./handler-context";
import { isMember } from "./members";
import { getBoardMutationForbiddenMessage } from "./message-rules";
import {
  logMoveFailure,
  type MoveFailure,
  type MoveFailureKind,
} from "./move-failure-log";
import { finishMove, type MoveResult, syncMovePresence } from "./move-store";
import { getPhase } from "./phase-store";

// 1ユーザーが1分間に開始できる移動（Undo/Redoを含む）の上限。
// 短い移動を続けて並べ替える操作では1分60回を超えるため、人の操作では
// 届かない毎秒10回を上限にし、機械的な大量送信だけを止める。
export const MOVE_OPERATIONS_PER_MINUTE = 600;

/** この人の移動が、1 分の上限に届いているか。 */
export function movesTooOften(ctx: HandlerCtx): boolean {
  const recent = Number(
    ctx.sql
      .exec(
        "SELECT COUNT(*) AS count FROM note_move_operations WHERE user_id=?1 AND created_at>?2",
        ctx.userId,
        Date.now() - 60_000,
      )
      .one().count,
  );
  return recent >= MOVE_OPERATIONS_PER_MINUTE;
}

// 断った理由を、利用者に分かる短い言葉にする。画面は相手との重なりなら最新の版で送り直し、
// 送り直しても動かせなかったときだけこの文を出す。
function rejectReason(kind: MoveFailureKind): string {
  switch (kind) {
    case "note-unavailable":
    case "note-revision":
    case "note-dragging":
    case "note-locked":
    case "lock-lost":
      return "ほかの人の操作と重なり、付箋を動かせませんでした";
    case "phase-revision":
    case "map-revision":
    case "coordinate-space":
      return "ステップが変わったため、付箋を動かせませんでした";
    default:
      return "付箋を動かせませんでした";
  }
}

export function rejectMove(
  ctx: HandlerCtx,
  operationId: string,
  failure: MoveFailure,
  reason = rejectReason(failure.kind),
  existing = false,
): void {
  logMoveFailure(failure);
  const result: MoveResult = {
    type: "note:move:result",
    operationId,
    status: "rejected",
    reason,
  };
  if (existing) {
    finishMove(ctx.sql, operationId, result);
    syncMovePresence(ctx.sql, ctx.broadcaster);
  }
  ctx.reply(result);
}

export function mayMoveNotes(ctx: HandlerCtx): boolean {
  const phase = getPhase(ctx.sql);
  return (
    !isRoomClosed(ctx.sql) &&
    isMember(ctx.sql, ctx.userId) &&
    !getBoardMutationForbiddenMessage(phase, {
      type: "note:move",
      noteId: "",
      x: 0,
      y: 0,
    }) &&
    // 流れに沿うステップと、フリーボード（付箋は 3 の段に置く）で動かせる。
    notePhaseOf(phase) !== null
  );
}

export function usesIdeaMapCoordinates(
  phase: ReturnType<typeof getPhase>,
): boolean {
  return (
    isIdeaSharingStep(phase) ||
    isIdeaMappingStep(phase) ||
    isIdeaDecisionStep(phase)
  );
}
