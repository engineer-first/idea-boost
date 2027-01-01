// 付箋をまとめて動かす操作（始める・途中・確定・取り消し・照会）。未確定座標はDBへ保存しない。
// 固定集合・版・lock・receiptをDO SQLiteで所有する。
// - move-store.ts … 1 回ずつの記録と、動かしている間の占有
// - move-rules.ts … 動かしてよいかと、断るときの返事
// - move-receipt.ts … 確定した移動の控えと、見てよい人だけへの知らせ
// - move-inverse.ts … 元に戻す
// - place-notes.ts … 決まった位置へまとめて置く（AI でグループ分け・整列）
import { CANVAS_COORDINATE_LIMIT } from "../../contracts/board";
import { reorganizeGroups } from "../../contracts/grouping";
import {
  isCursorSharingAllowed,
  isGroupingStep,
  notePhaseOf,
} from "../../contracts/phase";
import type { MoveReceipt } from "../../contracts/room-protocol";
import type { SocketAttachment } from "./broadcast";
import { isRoomClosed } from "./completed-rooms";
import {
  canViewBoardGroup,
  listGroups,
  listPhaseGroups,
  regroupFreeBoardAfterMove,
  saveGroups,
} from "./groups";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { broadcastIdeaMapState, isIdeaMapVisiblePhase } from "./idea-map";
import { isMember } from "./members";
import {
  logMoveFailure,
  type MoveFailureKind,
  type MoveFailureOperation,
} from "./move-failure-log";
import { undoMove } from "./move-inverse";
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
import {
  mayMoveNotes,
  movesTooOften,
  rejectMove,
  usesIdeaMapCoordinates,
} from "./move-rules";
import {
  expireMoveOperations,
  finishMove,
  MOVE_LEASE_MS,
  type MoveOperation,
  moveConnectionId,
  moveRevisions,
  readMove,
  type StoredMoveRequest,
  syncMovePresence,
  visibleMoveResult,
} from "./move-store";
import {
  findNote,
  listSharedNotes,
  type NoteRow,
  nextStackOrder,
  toProtocolNotes,
} from "./notes";
import { getPhase, getPhaseRevision } from "./phase-store";

// 受け付けられなければ、記録する理由の種類を返す。
function validate(
  ctx: HandlerCtx,
  request: StoredMoveRequest,
): NoteRow[] | MoveFailureKind {
  const { start } = request;
  const phase = getPhase(ctx.sql);
  const revisions = moveRevisions(ctx.sql);
  if (!mayMoveNotes(ctx) || notePhaseOf(phase) === null) return "not-permitted";
  if (start.expectedPhaseRevision !== getPhaseRevision(ctx.sql))
    return "phase-revision";
  if (start.expectedMapRevision !== revisions.mapRevision)
    return "map-revision";
  if (
    start.coordinateSpace !== (usesIdeaMapCoordinates(phase) ? "map" : "canvas")
  )
    return "coordinate-space";
  const rows: NoteRow[] = [];
  for (const target of start.targets) {
    const row = findNote(ctx.sql, target.noteId);
    if (row?.visibility !== "shared" || row.phase !== notePhaseOf(phase))
      return "note-unavailable";
    if (
      (row.position_revision ?? 0) !== target.positionRevision ||
      (row.visibility_revision ?? 0) !== target.visibilityRevision
    )
      return "note-revision";
    if (ctx.broadcaster.findActiveDrag(row.id)) return "note-dragging";
    rows.push(row);
  }
  return rows;
}

function activeOperation(
  ctx: HandlerCtx,
  id: string,
  operation: MoveFailureOperation,
): { op: MoveOperation; request: StoredMoveRequest; rows: NoteRow[] } | null {
  expireMoveOperations(ctx.sql);
  const op = readMove(ctx.sql, id);
  if (!op || op.user_id !== ctx.userId) {
    ctx.reply({ type: "note:move:result", operationId: id, status: "unknown" });
    return null;
  }
  if (op.state !== "active") {
    ctx.reply(visibleMoveResult(ctx, op));
    return null;
  }
  if (op.connection_id !== moveConnectionId(ctx)) {
    rejectMove(
      ctx,
      id,
      { operation, kind: "other-connection" },
      "別の接続からこの移動を確定できません。",
    );
    return null;
  }
  const request = JSON.parse(op.request_json) as StoredMoveRequest;
  const rows = validate(ctx, request);
  const locks = ctx.sql
    .exec("SELECT note_id FROM note_move_locks WHERE operation_id=?1", id)
    .toArray();
  const lockLost =
    locks.length !== request.start.targets.length ||
    !request.start.targets.every((target) =>
      locks.some((lock) => lock.note_id === target.noteId),
    );
  if (typeof rows === "string" || lockLost) {
    rejectMove(
      ctx,
      id,
      { operation, kind: typeof rows === "string" ? rows : "lock-lost" },
      undefined,
      true,
    );
    return null;
  }
  return { op, request, rows };
}

function startFailure(
  ctx: HandlerCtx,
  rows: NoteRow[] | MoveFailureKind,
  checks: { rateLimited: boolean; duplicated: boolean },
): MoveFailureKind | null {
  if (checks.rateLimited) return "rate-limited";
  if (checks.duplicated) return "invalid-request";
  if (typeof rows === "string") return rows;
  return rows.some(
    (row) =>
      ctx.sql
        .exec("SELECT 1 FROM note_move_locks WHERE note_id=?1", row.id)
        .toArray().length > 0,
  )
    ? "note-locked"
    : null;
}

function clampDelta(
  rows: NoteRow[],
  delta: { x: number; y: number },
  map: boolean,
): { x: number; y: number } {
  const min = map ? 0 : -CANVAS_COORDINATE_LIMIT;
  const max = map ? 100 : CANVAS_COORDINATE_LIMIT;
  return {
    x: Math.max(
      min - Math.min(...rows.map((r) => r.x)),
      Math.min(max - Math.max(...rows.map((r) => r.x)), delta.x),
    ),
    y: Math.max(
      min - Math.min(...rows.map((r) => r.y)),
      Math.min(max - Math.max(...rows.map((r) => r.y)), delta.y),
    ),
  };
}

export const moveHandlers: MessageHandlers<
  | "note:move:start"
  | "note:move:preview"
  | "note:move:cancel"
  | "note:move:commit"
  | "note:move:status"
  | "note:move:inverse"
> = {
  "note:move:inverse": undoMove,
  "note:move:start": (ctx, message) => {
    expireMoveOperations(ctx.sql);
    const previous = readMove(ctx.sql, message.operationId);
    if (previous) {
      if (previous.user_id !== ctx.userId) {
        rejectMove(ctx, message.operationId, {
          operation: "start",
          kind: "invalid-request",
        });
        return;
      }
      if (previous.state === "active") {
        const kind: MoveFailureKind | null =
          previous.connection_id !== moveConnectionId(ctx)
            ? "other-connection"
            : JSON.stringify(
                  (JSON.parse(previous.request_json) as StoredMoveRequest)
                    .start,
                ) !== JSON.stringify(message)
              ? "invalid-request"
              : null;
        if (kind) {
          rejectMove(ctx, message.operationId, { operation: "start", kind });
          return;
        }
      }
      ctx.reply(visibleMoveResult(ctx, previous));
      return;
    }
    // 一接続は一つの固定集合だけを所有する。attachmentの上書きで旧previewを孤立させない。
    syncMovePresence(ctx.sql, ctx.broadcaster);
    const attached = ctx.ws.deserializeAttachment() as SocketAttachment;
    if (attached.activeMoveOperationId) {
      rejectMove(ctx, message.operationId, {
        operation: "start",
        kind: "connection-busy",
      });
      return;
    }
    const rateLimited = movesTooOften(ctx);
    const unique = new Set(message.targets.map((t) => t.noteId));
    const request: StoredMoveRequest = { start: message, before: [] };
    const rows = validate(ctx, request);
    const failure = startFailure(ctx, rows, {
      rateLimited,
      duplicated: unique.size !== message.targets.length,
    });
    if (failure || typeof rows === "string") {
      rejectMove(ctx, message.operationId, {
        operation: "start",
        kind: failure ?? "invalid-request",
      });
      return;
    }
    request.before = rows.map(positionOf);
    ctx.storage.transactionSync(() => {
      ctx.sql.exec(
        "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at) VALUES (?1,?2,?3,?4,'active',?5,?6)",
        message.operationId,
        ctx.userId,
        moveConnectionId(ctx),
        JSON.stringify(request),
        Date.now() + MOVE_LEASE_MS,
        Date.now(),
      );
      for (const row of rows)
        ctx.sql.exec(
          "INSERT INTO note_move_locks(note_id,operation_id) VALUES (?1,?2)",
          row.id,
          message.operationId,
        );
    });
    ctx.ws.serializeAttachment({
      ...(ctx.ws.deserializeAttachment() as SocketAttachment),
      activeMoveOperationId: message.operationId,
      // 前のステップ（投票など）で離した分を進んだ直後に受けるときも、隠したままにする。
      ...(message.releasedPhaseRevision !== undefined ||
      !isCursorSharingAllowed(getPhase(ctx.sql))
        ? { moverHidden: true as const }
        : {}),
    } satisfies SocketAttachment);
    if (isIdeaMapVisiblePhase(getPhase(ctx.sql)))
      broadcastIdeaMapState(ctx.sql, ctx.broadcaster);
    ctx.reply({
      type: "note:move:result",
      operationId: message.operationId,
      status: "active",
    });
  },
  "note:move:preview": (ctx, message) => {
    const active = activeOperation(ctx, message.operationId, "preview");
    if (!active) {
      syncMovePresence(ctx.sql, ctx.broadcaster);
      return;
    }
    ctx.sql.exec(
      "UPDATE note_move_operations SET lease_until=?2 WHERE operation_id=?1",
      message.operationId,
      Date.now() + MOVE_LEASE_MS,
    );
    const attachment = ctx.ws.deserializeAttachment() as SocketAttachment;
    const sequence = (attachment.movePreviewSequence ?? 0) + 1;
    ctx.ws.serializeAttachment({
      ...attachment,
      movePreviewSequence: sequence,
    } satisfies SocketAttachment);
    const delta = clampDelta(
      active.rows,
      message.delta,
      active.request.start.coordinateSpace === "map",
    );
    ctx.broadcaster.broadcastMovePreview(
      {
        type: "notes:move-preview",
        operationId: message.operationId,
        // カーソルを見せないステップ（投票など）では、だれが動かしているかも載せない。
        userId: attachment.moverHidden ? message.operationId : ctx.userId,
        phaseRevision: active.request.start.expectedPhaseRevision,
        sequence,
        leaseMs: MOVE_LEASE_MS,
        positions: active.rows.map((row) => ({
          noteId: row.id,
          x: row.x + delta.x,
          y: row.y + delta.y,
          positionRevision: row.position_revision ?? 0,
          visibilityRevision: row.visibility_revision ?? 0,
        })),
      },
      toProtocolNotes(ctx.sql, active.rows, ctx.userId),
      (viewerId) => isMember(ctx.sql, viewerId),
      ctx.ws,
    );
  },
  "note:move:cancel": (ctx, message) => {
    expireMoveOperations(ctx.sql);
    const op = readMove(ctx.sql, message.operationId);
    if (!op || op.user_id !== ctx.userId) {
      ctx.reply({
        type: "note:move:result",
        operationId: message.operationId,
        status: "unknown",
      });
      return;
    }
    if (op.state === "active" && op.connection_id === moveConnectionId(ctx)) {
      finishMove(ctx.sql, message.operationId, {
        type: "note:move:result",
        operationId: message.operationId,
        status: "cancelled",
      });
      if (message.reason)
        logMoveFailure(
          { operation: "cancel", kind: message.reason },
          "cancelled",
        );
    }
    syncMovePresence(ctx.sql, ctx.broadcaster);
    ctx.reply(
      visibleMoveResult(ctx, readMove(ctx.sql, message.operationId) ?? op),
    );
  },
  "note:move:status": (ctx, message) => {
    expireMoveOperations(ctx.sql);
    let op = readMove(ctx.sql, message.operationId);
    if (
      op?.user_id === ctx.userId &&
      op.state === "active" &&
      isRoomClosed(ctx.sql)
    ) {
      finishMove(ctx.sql, message.operationId, {
        type: "note:move:result",
        operationId: message.operationId,
        status: "cancelled",
      });
      op = readMove(ctx.sql, message.operationId);
    }
    syncMovePresence(ctx.sql, ctx.broadcaster);
    ctx.reply(
      op?.user_id === ctx.userId
        ? visibleMoveResult(ctx, op)
        : {
            type: "note:move:result",
            operationId: message.operationId,
            status: "unknown",
          },
    );
  },
  "note:move:commit": (ctx, message) => {
    const active = activeOperation(ctx, message.operationId, "commit");
    if (!active) return;
    const { request, rows } = active;
    const delta = clampDelta(
      rows,
      message.delta,
      request.start.coordinateSpace === "map",
    );
    const changed = delta.x !== 0 || delta.y !== 0;
    // 分類は他の付箋の移動でも変わる。ドロップ時の最新分類を同じtransactionで再編する。
    const groupRevisionBefore = moveRevisions(ctx.sql).groupRevision;
    const groupsBefore = listGroups(ctx.sql);
    const groupVersionsBefore = groupVersions(ctx.sql);
    const movedBefore = new Map(rows.map((row) => [row.id, positionOf(row)]));
    let receipt: MoveReceipt;
    try {
      receipt = ctx.storage.transactionSync(() => {
        if (changed) {
          const now = new Date().toISOString();
          // 集合内の相対stack順を保ち、一操作につき一度だけ前面化する。
          for (const row of [...rows].sort(
            (a, b) => a.stack_order - b.stack_order || a.id.localeCompare(b.id),
          ))
            ctx.sql.exec(
              "UPDATE notes SET x=?2,y=?3,stack_order=?4,updated_at=?5 WHERE id=?1",
              row.id,
              row.x + delta.x,
              row.y + delta.y,
              nextStackOrder(ctx.sql),
              now,
            );
          const current = getPhase(ctx.sql);
          // 整理のステップのフェーズの付箋とグループだけをまとめ直す（ほかのフェーズは残す）。
          if (isGroupingStep(current) && current.kind === "step") {
            const scope = listPhaseGroups(ctx.sql, current.phase);
            saveGroups(
              ctx.storage,
              reorganizeGroups(listSharedNotes(ctx.sql, current.phase), scope),
              scope,
            );
          }
          // フリーボードは所属で持つ。グループの枠へ落とせば入り、枠の外へ出せば抜ける。
          if (current.kind === "free") regroupFreeBoardAfterMove(ctx, rows);
        }
        const after = rows.map((row) =>
          positionOf(findNote(ctx.sql, row.id) ?? row),
        );
        const changes = changedGroups(groupsBefore, listGroups(ctx.sql));
        // 不可視な分類を副作用で変更する場合は位置も含めて全rollback。
        if (
          ![...changes.before, ...changes.after].every(
            (group) =>
              canViewBoardGroup(
                ctx.sql,
                ctx.userId,
                group,
                getPhase(ctx.sql),
              ) &&
              group.noteIds.every(
                (id) => findNote(ctx.sql, id)?.visibility === "shared",
              ),
          )
        )
          throw new InvisibleGroupSideEffect();
        const affectedIds = new Set([
          ...rows.map((row) => row.id),
          ...changes.before.flatMap((group) => group.noteIds),
          ...changes.after.flatMap((group) => group.noteIds),
        ]);
        const result: MoveReceipt = {
          operationId: message.operationId,
          phaseRevision: request.start.expectedPhaseRevision,
          coordinateSpace: request.start.coordinateSpace,
          before: request.before,
          after,
          groupsBefore: changes.before,
          groupsAfter: changes.after,
          groupRevisionBefore,
          groupRevisionAfter: moveRevisions(ctx.sql).groupRevision,
          mapRevision: request.start.expectedMapRevision,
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
            // 分類の再編成では付箋の版は変わらない。移動対象以外は
            // 差分で確定した影響対象だけ読み、移動前と同じ版を使う。
            result.affected.map(
              (target) =>
                movedBefore.get(target.noteId) ??
                positionOf(requiredNote(ctx.sql, target.noteId)),
            ),
            result,
            groupVersionsBefore,
          );
        request.historyExpected = expectedFrom(ctx.sql, result);
        ctx.sql.exec(
          "UPDATE note_move_operations SET request_json=?2 WHERE operation_id=?1",
          message.operationId,
          JSON.stringify(request),
        );
        finishMove(ctx.sql, message.operationId, {
          type: "note:move:result",
          operationId: message.operationId,
          status: "accepted",
          receipt: result,
        });
        return result;
      });
    } catch (error) {
      rejectMove(
        ctx,
        message.operationId,
        {
          operation: "commit",
          kind:
            error instanceof InvisibleGroupSideEffect
              ? "invisible-group"
              : "save-failed",
        },
        "移動を保存できませんでした。もう一度操作してください。",
        true,
      );
      return;
    }
    broadcastMoved(ctx, receipt, () =>
      syncMovePresence(ctx.sql, ctx.broadcaster),
    );
    const saved = readMove(ctx.sql, message.operationId);
    if (saved) ctx.reply(visibleMoveResult(ctx, saved));
    if (changed) ctx.onSharedDragEnd?.();
  },
};
