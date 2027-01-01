// 自分の移動を元に戻す。ほかの人がその付箋やグループを変えていたら戻さない（版で確かめる）。
// 断った理由も結果として保存し、照会（note:move:status）に同じ答えを返す。
import { notePhaseOf } from "../../contracts/phase";
import type { MoveReceipt } from "../../contracts/room-protocol";
import { isFreeBoardGroupingFrozen, listGroups } from "./groups";
import type { MessageHandlers } from "./handler-context";
import { logMoveFailure, type MoveFailureKind } from "./move-failure-log";
import {
  advanceHistory,
  broadcastMoved,
  expectedFrom,
  groupVersions,
  positionOf,
  requiredNote,
  sameGroup,
} from "./move-receipt";
import {
  mayMoveNotes,
  movesTooOften,
  rejectMove,
  usesIdeaMapCoordinates,
} from "./move-rules";
import {
  expireMoveOperations,
  finishMove,
  type HistoryExpected,
  hasMoveLock,
  MOVE_LEASE_MS,
  moveConnectionId,
  moveRevisions,
  rawMoveResult,
  readMove,
  visibleMoveResult,
} from "./move-store";
import { findNote } from "./notes";
import { getPhase, getPhaseRevision } from "./phase-store";
import { getTimerState } from "./timer";

export const undoMove: MessageHandlers<"note:move:inverse">["note:move:inverse"] =
  (ctx, message) => {
    expireMoveOperations(ctx.sql);
    const previous = readMove(ctx.sql, message.operationId);
    if (previous) {
      const saved = JSON.parse(previous.request_json) as {
        inverse?: typeof message;
      };
      if (
        previous.user_id !== ctx.userId ||
        JSON.stringify(saved.inverse) !== JSON.stringify(message)
      )
        rejectMove(ctx, message.operationId, {
          operation: "inverse",
          kind: "invalid-request",
        });
      else ctx.reply(visibleMoveResult(ctx, previous));
      return;
    }
    const source = readMove(ctx.sql, message.sourceOperationId);
    const sourceReceipt =
      source?.state === "accepted" ? rawMoveResult(source).receipt : undefined;
    const sourceRequest = source
      ? (JSON.parse(source.request_json) as {
          historyExpected?: HistoryExpected;
        })
      : null;
    const expected = sourceRequest?.historyExpected;
    const phase = getPhase(ctx.sql);
    const revisions = moveRevisions(ctx.sql);
    const currentGroupVersions = groupVersions(ctx.sql);
    const denied = (
      kind: MoveFailureKind,
      reason = "ほかの人の変更があるため、この移動は戻せません",
    ) => {
      logMoveFailure({ operation: "inverse", kind });
      // 拒否も保存し、結果照会で同じ要求の終端を返す。本文/対象は返信しない。
      ctx.sql.exec(
        "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at) VALUES (?1,?2,?3,?4,'rejected',0,?5)",
        message.operationId,
        ctx.userId,
        moveConnectionId(ctx),
        JSON.stringify({ inverse: message }),
        Date.now(),
      );
      finishMove(ctx.sql, message.operationId, {
        type: "note:move:result",
        operationId: message.operationId,
        status: "rejected",
        reason,
      });
      const saved = readMove(ctx.sql, message.operationId);
      if (saved) ctx.reply(visibleMoveResult(ctx, saved));
    };
    if (
      getTimerState(ctx.sql).status !== "running" &&
      getPhase(ctx.sql).kind !== "free"
    ) {
      denied(
        "timer-stopped",
        "タイマーが動作していないため、ボードを操作できません。",
      );
      return;
    }
    const tooOften = movesTooOften(ctx);
    const sameTargets =
      expected &&
      message.expectedTargets.length === expected.targets.length &&
      new Set(message.expectedTargets.map((t) => t.noteId)).size ===
        expected.targets.length &&
      expected.targets.every((target) =>
        message.expectedTargets.some(
          (item) =>
            item.noteId === target.noteId &&
            item.positionRevision === target.positionRevision &&
            item.visibilityRevision === target.visibilityRevision,
        ),
      );
    if (tooOften) {
      denied("rate-limited");
      return;
    }
    if (
      !sourceReceipt?.changed ||
      source?.user_id !== ctx.userId ||
      !expected ||
      !sameTargets
    ) {
      denied("invalid-request");
      return;
    }
    if (source.connection_id !== moveConnectionId(ctx)) {
      denied("other-connection");
      return;
    }
    if (!mayMoveNotes(ctx) || notePhaseOf(phase) === null) {
      denied("not-permitted");
      return;
    }
    const sourceFailure: MoveFailureKind | null =
      sourceReceipt.phaseRevision !== getPhaseRevision(ctx.sql)
        ? "phase-revision"
        : sourceReceipt.mapRevision !== revisions.mapRevision
          ? "map-revision"
          : sourceReceipt.coordinateSpace !==
              (usesIdeaMapCoordinates(phase) ? "map" : "canvas")
            ? "coordinate-space"
            : null;
    if (sourceFailure) {
      denied(sourceFailure);
      return;
    }
    if (
      !Object.entries(expected.groups).every(
        ([id, revision]) => (currentGroupVersions[id] ?? 0) === revision,
      ) ||
      listGroups(ctx.sql).some(
        (group) =>
          group.noteIds.some((id) =>
            expected.targets.some((target) => target.noteId === id),
          ) && !(group.id in expected.groups),
      )
    ) {
      denied("history-conflict");
      return;
    }
    const affected = expected.targets.map((target) =>
      findNote(ctx.sql, target.noteId),
    );
    for (const [index, row] of affected.entries()) {
      const kind: MoveFailureKind | null =
        row?.visibility !== "shared" || row.phase !== notePhaseOf(phase)
          ? "note-unavailable"
          : (row.position_revision ?? 0) !==
                expected.targets[index].positionRevision ||
              (row.visibility_revision ?? 0) !==
                expected.targets[index].visibilityRevision
            ? "note-revision"
            : hasMoveLock(ctx.sql, row.id)
              ? "note-locked"
              : ctx.broadcaster.findActiveDrag(row.id)
                ? "note-dragging"
                : null;
      if (kind) {
        denied(kind);
        return;
      }
    }
    if (
      !sourceReceipt.after.every((target) => {
        const row = findNote(ctx.sql, target.noteId);
        return row && row.x === target.x && row.y === target.y;
      })
    ) {
      denied("history-conflict");
      return;
    }
    // フリーボードでグループ分けを切っている間は、付箋の位置だけを戻し、見えないグループは変えない。
    const keepGroups = isFreeBoardGroupingFrozen(ctx.sql);
    const currentGroups = listGroups(ctx.sql);
    if (
      !keepGroups &&
      (!sourceReceipt.groupsAfter.every((group) =>
        currentGroups.some((current) => sameGroup(group, current)),
      ) ||
        sourceReceipt.groupsBefore.some(
          (group) =>
            !sourceReceipt.groupsAfter.some((g) => g.id === group.id) &&
            currentGroups.some((g) => g.id === group.id),
        ))
    ) {
      denied("history-conflict");
      return;
    }
    let receipt: MoveReceipt;
    try {
      receipt = ctx.storage.transactionSync(() => {
        // 全影響対象のlockは同transactionで取得し、rollbackなら1枚も復帰しない。
        ctx.sql.exec(
          "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at) VALUES (?1,?2,?3,?4,'active',?5,?6)",
          message.operationId,
          ctx.userId,
          moveConnectionId(ctx),
          JSON.stringify({ inverse: message }),
          Date.now() + MOVE_LEASE_MS,
          Date.now(),
        );
        for (const target of expected.targets)
          ctx.sql.exec(
            "INSERT INTO note_move_locks(note_id,operation_id) VALUES (?1,?2)",
            target.noteId,
            message.operationId,
          );
        const before = sourceReceipt.after.map((target) =>
          positionOf(requiredNote(ctx.sql, target.noteId)),
        );
        const affectedBefore = affected.map((row) =>
          positionOf(requiredNote(ctx.sql, row?.id ?? "")),
        );
        const groupVersionsBefore = groupVersions(ctx.sql);
        for (const target of sourceReceipt.before)
          ctx.sql.exec(
            "UPDATE notes SET x=?2,y=?3,updated_at=?4 WHERE id=?1",
            target.noteId,
            target.x,
            target.y,
            new Date().toISOString(),
          );
        for (const group of keepGroups ? [] : sourceReceipt.groupsAfter)
          ctx.sql.exec("DELETE FROM groups WHERE id=?1", group.id);
        for (const group of keepGroups ? [] : sourceReceipt.groupsBefore)
          ctx.sql.exec(
            "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,?2,?3,?4,?5)",
            group.id,
            group.name,
            JSON.stringify(group.noteIds),
            group.createdAt,
            new Date().toISOString(),
          );
        const result: MoveReceipt = {
          operationId: message.operationId,
          phaseRevision: sourceReceipt.phaseRevision,
          coordinateSpace: sourceReceipt.coordinateSpace,
          before,
          after: sourceReceipt.before.map((target) =>
            positionOf(requiredNote(ctx.sql, target.noteId)),
          ),
          groupsBefore: keepGroups ? [] : sourceReceipt.groupsAfter,
          groupsAfter: keepGroups
            ? []
            : listGroups(ctx.sql).filter((group) =>
                sourceReceipt.groupsBefore.some((g) => g.id === group.id),
              ),
          groupRevisionBefore: revisions.groupRevision,
          groupRevisionAfter: moveRevisions(ctx.sql).groupRevision,
          mapRevision: sourceReceipt.mapRevision,
          affected: expected.targets.map((target) => {
            const row = requiredNote(ctx.sql, target.noteId);
            return {
              noteId: row.id,
              positionRevision: row.position_revision ?? 0,
              visibilityRevision: row.visibility_revision ?? 0,
            };
          }),
          changed: true,
        };
        advanceHistory(ctx, affectedBefore, result, groupVersionsBefore);
        ctx.sql.exec(
          "UPDATE note_move_operations SET request_json=?2 WHERE operation_id=?1",
          message.operationId,
          JSON.stringify({
            inverse: message,
            historyExpected: expectedFrom(ctx.sql, result),
          }),
        );
        finishMove(ctx.sql, message.operationId, {
          type: "note:move:result",
          operationId: message.operationId,
          status: "accepted",
          receipt: result,
        });
        return result;
      });
    } catch {
      denied("save-failed");
      return;
    }
    broadcastMoved(ctx, receipt);
    const saved = readMove(ctx.sql, message.operationId);
    if (saved) ctx.reply(visibleMoveResult(ctx, saved));
    ctx.onSharedDragEnd?.();
  };
