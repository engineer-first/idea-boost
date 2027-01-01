// 付箋を決まった位置へまとめて置き、分類を差し替える操作を、1回の移動として記録する。
// 「AI でグループ分け」の当てはめに使う。receipt と逆操作の期待版を移動と同じ形で保存し、
// 既存の note:move:inverse（移動を元に戻す）で押す前の位置と分類へ戻せるようにする。
// 受け付けなければ理由を返し、何も変えない。
import type { PersistentGroup } from "../../contracts/grouping";
import { notePhaseOf } from "../../contracts/phase";
import type { MoveReceipt } from "../../contracts/room-protocol";
import {
  canViewBoardGroup,
  listGroups,
  listPhaseGroups,
  saveGroups,
} from "./groups";
import type { HandlerCtx } from "./handler-context";
import { logMoveFailure, type MoveFailureKind } from "./move-failure-log";
import {
  advanceHistory,
  broadcastMoved,
  changedGroups,
  expectedFrom,
  groupVersions,
  InvisibleGroupSideEffect,
  positionOf,
  requiredNote,
} from "./move-receipt";
import { mayMoveNotes, usesIdeaMapCoordinates } from "./move-rules";
import {
  hasMoveLock,
  type MoveResult,
  moveConnectionId,
  moveRevisions,
  readMove,
  visibleMoveResult,
} from "./move-store";
import { findNote, type NoteRow } from "./notes";
import { getPhase, getPhaseRevision } from "./phase-store";

export function placeNotesAsMove(
  ctx: HandlerCtx,
  operationId: string,
  request: Record<string, unknown>,
  placements: Map<string, { x: number; y: number }>,
  nextGroups: () => PersistentGroup[],
): MoveResult {
  const rejected = (kind: MoveFailureKind, reason: string): MoveResult => {
    logMoveFailure({ operation: "place", kind });
    return {
      type: "note:move:result",
      operationId,
      status: "rejected",
      reason,
    };
  };
  const phase = getPhase(ctx.sql);
  if (!mayMoveNotes(ctx) || notePhaseOf(phase) === null)
    return rejected("not-permitted", "今はボードを操作できません。");
  const rows: NoteRow[] = [];
  for (const id of placements.keys()) {
    const row = findNote(ctx.sql, id);
    if (row?.visibility !== "shared" || row.phase !== notePhaseOf(phase))
      return rejected(
        "note-unavailable",
        "付箋が変わったため並べ替えられませんでした。もう一度押してください。",
      );
    if (hasMoveLock(ctx.sql, row.id) || ctx.broadcaster.findActiveDrag(row.id))
      return rejected(
        "note-locked",
        "ほかの人が付箋を動かしているため、今は並べ替えられません。少し待ってから押してください。",
      );
    rows.push(row);
  }
  const revisions = moveRevisions(ctx.sql);
  const groupsBefore = listGroups(ctx.sql);
  const groupVersionsBefore = groupVersions(ctx.sql);
  const before = rows.map(positionOf);
  let receipt: MoveReceipt;
  try {
    receipt = ctx.storage.transactionSync(() => {
      const now = new Date().toISOString();
      for (const row of rows) {
        const target = placements.get(row.id);
        if (target && (target.x !== row.x || target.y !== row.y))
          ctx.sql.exec(
            "UPDATE notes SET x=?2,y=?3,updated_at=?4 WHERE id=?1",
            row.id,
            target.x,
            target.y,
            now,
          );
      }
      // 整理のステップでは、そのフェーズのグループだけを置き換える（フリーボードは全体）。
      saveGroups(
        ctx.storage,
        nextGroups(),
        phase.kind === "step"
          ? listPhaseGroups(ctx.sql, phase.phase)
          : listGroups(ctx.sql),
      );
      const after = rows.map((row) =>
        positionOf(requiredNote(ctx.sql, row.id)),
      );
      const changes = changedGroups(groupsBefore, listGroups(ctx.sql));
      // 押した人に見えない分類を巻き込むなら、位置も含めて取り消す（移動の確定と同じ）。
      if (
        ![...changes.before, ...changes.after].every(
          (group) =>
            canViewBoardGroup(ctx.sql, ctx.userId, group, phase) &&
            group.noteIds.every(
              (id) => findNote(ctx.sql, id)?.visibility === "shared",
            ),
        )
      )
        throw new InvisibleGroupSideEffect();
      const moved = after.filter((item, index) => {
        const previous = before[index];
        return item.x !== previous.x || item.y !== previous.y;
      });
      const changed =
        moved.length > 0 ||
        changes.before.length > 0 ||
        changes.after.length > 0;
      const affectedIds = new Set([
        ...rows.map((row) => row.id),
        ...changes.before.flatMap((group) => group.noteIds),
        ...changes.after.flatMap((group) => group.noteIds),
      ]);
      const result: MoveReceipt = {
        operationId,
        phaseRevision: getPhaseRevision(ctx.sql),
        coordinateSpace: usesIdeaMapCoordinates(phase) ? "map" : "canvas",
        before,
        after,
        groupsBefore: changes.before,
        groupsAfter: changes.after,
        groupRevisionBefore: revisions.groupRevision,
        groupRevisionAfter: moveRevisions(ctx.sql).groupRevision,
        mapRevision: revisions.mapRevision,
        affected: [...affectedIds].flatMap((id) => {
          const row = findNote(ctx.sql, id);
          return row
            ? [
                {
                  noteId: row.id,
                  positionRevision: row.position_revision ?? 0,
                  visibilityRevision: row.visibility_revision ?? 0,
                },
              ]
            : [];
        }),
        changed,
      };
      if (changed)
        advanceHistory(
          ctx,
          result.affected.map(
            (target) =>
              before.find((item) => item.noteId === target.noteId) ??
              positionOf(requiredNote(ctx.sql, target.noteId)),
          ),
          result,
          groupVersionsBefore,
        );
      const accepted: MoveResult = {
        type: "note:move:result",
        operationId,
        status: "accepted",
        receipt: result,
      };
      ctx.sql.exec(
        "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at,result_json) VALUES (?1,?2,?3,?4,'accepted',0,?5,?6)",
        operationId,
        ctx.userId,
        moveConnectionId(ctx),
        JSON.stringify({
          ...request,
          historyExpected: expectedFrom(ctx.sql, result),
        }),
        Date.now(),
        JSON.stringify(accepted),
      );
      return result;
    });
  } catch (error) {
    if (error instanceof InvisibleGroupSideEffect)
      return rejected(
        "invisible-group",
        "見えない付箋を含むグループがあるため、並べ替えられませんでした。",
      );
    return rejected(
      "save-failed",
      "並べ替えを保存できませんでした。もう一度押してください。",
    );
  }
  if (receipt.changed) {
    broadcastMoved(ctx, receipt);
  }
  const saved = readMove(ctx.sql, operationId);
  return saved
    ? visibleMoveResult(ctx, saved)
    : { type: "note:move:result", operationId, status: "accepted", receipt };
}

// 同じ操作IDの結果が既にあれば返す（押し直し・再送で二重に当てはめない）。
export function storedMoveResult(
  ctx: HandlerCtx,
  operationId: string,
): MoveResult | null {
  const op = readMove(ctx.sql, operationId);
  if (!op) return null;
  // ほかの人の操作は、あるかどうかも見せない（移動の結果照会と同じ）。
  if (op.user_id !== ctx.userId)
    return { type: "note:move:result", operationId, status: "unknown" };
  return visibleMoveResult(ctx, op);
}
