// 付箋の移動 1 回ずつの記録と、動かしている間の付箋の占有（note_move_operations・note_move_locks）。
// 誰のどの接続が持つか・期限・結果をここに保存し、途中の座標は保存しない。
// 動かす・確定する処理は move-operations.ts、元に戻すのは move-inverse.ts、まとめて置くのは place-notes.ts。
import { notePhaseOf } from "../../contracts/phase";
import type {
  ClientMessage,
  MoveReceipt,
  ServerMessage,
} from "../../contracts/room-protocol";
import type { RoomBroadcaster, SocketAttachment } from "./broadcast";
import { isRoomClosed } from "./completed-rooms";
import type { HandlerCtx } from "./handler-context";
import { broadcastIdeaMapState } from "./idea-map";
import { isMember } from "./members";
import { getBoardMutationForbiddenMessage } from "./message-rules";
import { logMoveFailure } from "./move-failure-log";
import { findNote, isVisibleTo } from "./notes";
import { getPhase, getPhaseRevision } from "./phase-store";

type MoveStart = Extract<ClientMessage, { type: "note:move:start" }>;
export type MoveResult = Extract<ServerMessage, { type: "note:move:result" }>;
export type MoveOperation = {
  operation_id: string;
  user_id: string;
  connection_id: string;
  request_json: string;
  state: MoveResult["status"];
  lease_until: number;
  result_json: string | null;
};
export type HistoryExpected = {
  targets: MoveReceipt["affected"];
  groupRevision: number;
  groups: Record<string, number>;
};
export type StoredMoveRequest = {
  start: MoveStart;
  before: MoveReceipt["before"];
  historyExpected?: HistoryExpected;
};
export const MOVE_LEASE_MS = 15_000;
export const MOVE_RECEIPT_RETENTION_MS = 24 * 60 * 60 * 1000;

export function moveRevisions(sql: SqlStorage): {
  groupRevision: number;
  mapRevision: number;
} {
  const row = sql
    .exec("SELECT group_revision, map_revision FROM room_state WHERE id=1")
    .one();
  return {
    groupRevision: Number(row.group_revision),
    mapRevision: Number(row.map_revision),
  };
}

// ステップが進む直前に離した移動（#1442）。進んだ直後のこの時間だけ、止まったタイマーを待たずに保存する。
// 離してから進むまでの窓は約0.2秒で、送るのは先の移動の結果を待った後なので数秒で足りる。
export const RELEASED_MOVE_GRACE_MS = 5_000;
// 前の工程の版で離した移動の start / preview / commit か。新しいステップで始めた移動は含めない。
export function isReleasedBeforeStepAdvance(
  sql: SqlStorage,
  message: ClientMessage,
  now = Date.now(),
): boolean {
  let released: number | undefined;
  if (message.type === "note:move:start")
    released = message.releasedPhaseRevision;
  else if (
    message.type === "note:move:preview" ||
    message.type === "note:move:commit"
  ) {
    const op = readMove(sql, message.operationId);
    if (op?.state !== "active") return false;
    released = (JSON.parse(op.request_json) as StoredMoveRequest).start
      .releasedPhaseRevision;
  }
  if (released === undefined || released + 1 !== getPhaseRevision(sql))
    return false;
  const entered = sql
    .exec(
      "SELECT entered_at FROM progress_history WHERE exited_at IS NULL ORDER BY sequence DESC LIMIT 1",
    )
    .toArray()[0]?.entered_at;
  if (typeof entered !== "number") return false;
  return now >= entered && now - entered <= RELEASED_MOVE_GRACE_MS;
}

export function readMove(
  sql: SqlStorage,
  id: string,
): MoveOperation | undefined {
  return sql
    .exec("SELECT * FROM note_move_operations WHERE operation_id=?1", id)
    .toArray()[0] as MoveOperation | undefined;
}

export function finishMove(
  sql: SqlStorage,
  operationId: string,
  result: MoveResult,
): void {
  sql.exec(
    "UPDATE note_move_operations SET state=?2,result_json=?3 WHERE operation_id=?1",
    operationId,
    result.status,
    JSON.stringify(result),
  );
  sql.exec("DELETE FROM note_move_locks WHERE operation_id=?1", operationId);
}

export function expireMoveOperations(sql: SqlStorage, now = Date.now()): void {
  for (const row of sql
    .exec(
      "SELECT operation_id FROM note_move_operations WHERE state='active' AND lease_until<=?1",
      now,
    )
    .toArray()) {
    logMoveFailure({ operation: "lease", kind: "lease-expired" }, "expired");
    finishMove(sql, String(row.operation_id), {
      type: "note:move:result",
      operationId: String(row.operation_id),
      status: "expired",
      reason:
        "移動の接続確認が期限切れになりました。もう一度操作してください。",
    });
  }
  // IDの墓標は残し、古い再送を新規操作として確定しない。本文を含まないreceiptも期限で破棄。
  sql.exec(
    "UPDATE note_move_operations SET request_json='{}',result_json=NULL,state='expired' WHERE state<>'active' AND created_at<?1 AND request_json<>'{}'",
    now - MOVE_RECEIPT_RETENTION_MS,
  );
}

export function hasMoveLock(sql: SqlStorage, noteId?: string): boolean {
  expireMoveOperations(sql);
  return (
    (noteId
      ? sql.exec("SELECT 1 FROM note_move_locks WHERE note_id=?1", noteId)
      : sql.exec("SELECT 1 FROM note_move_locks LIMIT 1")
    ).toArray().length > 0
  );
}

export function releaseConnectionMoves(
  sql: SqlStorage,
  connectionId: string,
): void {
  for (const row of sql
    .exec(
      "SELECT operation_id FROM note_move_operations WHERE connection_id=?1 AND state='active'",
      connectionId,
    )
    .toArray())
    finishMove(sql, String(row.operation_id), {
      type: "note:move:result",
      operationId: String(row.operation_id),
      status: "cancelled",
    });
}

// presenceは入力されたnote IDだけで認可しない。保存済み操作の全対象と
// 所有接続・工程・専用版・lockを検証し、秘密の対象混合やstale集合を配信しない。
function presenceOperation(
  sql: SqlStorage,
  attachment: SocketAttachment,
): StoredMoveRequest | null {
  if (
    !attachment.activeMoveOperationId ||
    !attachment.moveConnectionId ||
    !isMember(sql, attachment.userId) ||
    isRoomClosed(sql)
  )
    return null;
  const op = readMove(sql, attachment.activeMoveOperationId);
  if (
    op?.state !== "active" ||
    op.lease_until <= Date.now() ||
    op.user_id !== attachment.userId ||
    op.connection_id !== attachment.moveConnectionId
  )
    return null;
  const request = JSON.parse(op.request_json) as StoredMoveRequest;
  const phase = getPhase(sql);
  const revisions = moveRevisions(sql);
  if (
    notePhaseOf(phase) === null ||
    request.start.expectedPhaseRevision !== getPhaseRevision(sql) ||
    request.start.expectedMapRevision !== revisions.mapRevision ||
    getBoardMutationForbiddenMessage(phase, {
      type: "note:move",
      noteId: "",
      x: 0,
      y: 0,
    })
  )
    return null;
  const locks = sql
    .exec(
      "SELECT note_id FROM note_move_locks WHERE operation_id=?1",
      op.operation_id,
    )
    .toArray();
  if (locks.length !== request.start.targets.length) return null;
  for (const target of request.start.targets) {
    const row = findNote(sql, target.noteId);
    if (
      row?.visibility !== "shared" ||
      row.phase !== notePhaseOf(phase) ||
      (row.position_revision ?? 0) !== target.positionRevision ||
      (row.visibility_revision ?? 0) !== target.visibilityRevision ||
      !locks.some((lock) => lock.note_id === target.noteId)
    )
      return null;
  }
  return request;
}

export function canShareMovePresence(ctx: HandlerCtx, noteId: string): boolean {
  const attachment = ctx.ws.deserializeAttachment() as SocketAttachment | null;
  if (!attachment || attachment.userId !== ctx.userId) return false;
  return (
    presenceOperation(ctx.sql, attachment)?.start.targets.some(
      (target) => target.noteId === noteId,
    ) ?? false
  );
}

export function syncMovePresence(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
): number {
  const retired = broadcaster.retireMovePresence(
    (attachment) => {
      if (presenceOperation(sql, attachment)) return true;
      const op = attachment.activeMoveOperationId
        ? readMove(sql, attachment.activeMoveOperationId)
        : undefined;
      if (op?.state === "active")
        finishMove(sql, op.operation_id, {
          type: "note:move:result",
          operationId: op.operation_id,
          status: "cancelled",
        });
      return false;
    },
    (viewerId) => isMember(sql, viewerId),
  );
  if (retired > 0) broadcastIdeaMapState(sql, broadcaster);
  return retired;
}

/** この接続の目印。まだ無ければ、ここで付ける。 */
export function moveConnectionId(ctx: HandlerCtx): string {
  const attachment = ctx.ws.deserializeAttachment() as SocketAttachment;
  if (attachment.moveConnectionId) return attachment.moveConnectionId;
  const id = crypto.randomUUID();
  ctx.ws.serializeAttachment({
    ...attachment,
    moveConnectionId: id,
  } satisfies SocketAttachment);
  return id;
}

/** 保存した結果の、そのままの中身。本人へ返すときは visibleMoveResult を通す。 */
export function rawMoveResult(op: MoveOperation): MoveResult {
  return op.result_json
    ? (JSON.parse(op.result_json) as MoveResult)
    : {
        type: "note:move:result",
        operationId: op.operation_id,
        status: op.state,
      };
}

// 完全receiptの内容は保存時のまま。現在不可視な1件があれば全体を伏せる。
// 成功を拒否へ変更せず、逆操作情報だけをfail-closedにする。
export function visibleMoveResult(
  ctx: HandlerCtx,
  op: MoveOperation,
): MoveResult {
  const result = rawMoveResult(op);
  const receipt = result.receipt;
  if (!receipt) return result;
  const phase = getPhase(ctx.sql);
  const ids = new Set(
    [...receipt.before, ...receipt.after, ...receipt.affected].map(
      (note) => note.noteId,
    ),
  );
  for (const group of [...receipt.groupsBefore, ...receipt.groupsAfter])
    for (const id of group.noteIds) ids.add(id);
  const visible =
    isMember(ctx.sql, ctx.userId) &&
    notePhaseOf(phase) !== null &&
    [...ids].every((id) => {
      const note = findNote(ctx.sql, id);
      return (
        note !== null &&
        note.phase === notePhaseOf(phase) &&
        isVisibleTo(note, ctx.userId)
      );
    }) &&
    (notePhaseOf(phase) !== 2 ||
      (receipt.groupsBefore.length === 0 && receipt.groupsAfter.length === 0));
  return visible
    ? result
    : {
        type: "note:move:result",
        operationId: result.operationId,
        status: result.status,
      };
}
