// 未確定座標はDBへ保存しない。固定集合・版・lock・receiptをDO SQLiteで所有する。

import { CANVAS_COORDINATE_LIMIT } from "../../contracts/board";
import {
  type PersistentGroup,
  reorganizeGroups,
} from "../../contracts/grouping";
import {
  isGroupingStep,
  isIdeaDecisionStep,
  isIdeaMappingStep,
  isIdeaSharingStep,
  isResultStep,
  notePhaseOf,
} from "../../contracts/phase";
import type {
  ClientMessage,
  MoveReceipt,
  ServerMessage,
} from "../../contracts/room-protocol";
import { projectNoteForViewer } from "../visibility";
import type { RoomBroadcaster, SocketAttachment } from "./broadcast";
import { isRoomClosed } from "./completed-rooms";
import {
  canViewBoardGroup,
  isFreeBoardGroupingFrozen,
  listBoardGroups,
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
  type MoveFailure,
  type MoveFailureKind,
  type MoveFailureOperation,
} from "./move-failure-log";
import {
  broadcastNoteUpdated,
  findNote,
  isVisibleTo,
  listSharedNotes,
  type NoteRow,
  nextStackOrder,
  toProtocolNotes,
} from "./notes";
import {
  getBoardMutationForbiddenMessage,
  getPhase,
  getPhaseRevision,
} from "./phase";
import { getTimerState } from "./timer";

type Start = Extract<ClientMessage, { type: "note:move:start" }>;
type Result = Extract<ServerMessage, { type: "note:move:result" }>;
type Operation = {
  operation_id: string;
  user_id: string;
  connection_id: string;
  request_json: string;
  state: Result["status"];
  lease_until: number;
  result_json: string | null;
};
type HistoryExpected = {
  targets: MoveReceipt["affected"];
  groupRevision: number;
  groups: Record<string, number>;
};
type StoredRequest = {
  start: Start;
  before: MoveReceipt["before"];
  historyExpected?: HistoryExpected;
};
export const MOVE_LEASE_MS = 15_000;
// 1ユーザーが1分間に開始できる移動（Undo/Redoを含む）の上限。
// 短い移動を続けて並べ替える操作では1分60回を超えるため、人の操作では
// 届かない毎秒10回を上限にし、機械的な大量送信だけを止める。
export const MOVE_OPERATIONS_PER_MINUTE = 600;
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
    const op = readOperation(sql, message.operationId);
    if (op?.state !== "active") return false;
    released = (JSON.parse(op.request_json) as StoredRequest).start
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
function readOperation(sql: SqlStorage, id: string): Operation | undefined {
  return sql
    .exec("SELECT * FROM note_move_operations WHERE operation_id=?1", id)
    .toArray()[0] as Operation | undefined;
}
function finish(sql: SqlStorage, operationId: string, result: Result): void {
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
    finish(sql, String(row.operation_id), {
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
export function releaseUserMoves(sql: SqlStorage, userId: string): void {
  for (const row of sql
    .exec(
      "SELECT operation_id FROM note_move_operations WHERE user_id=?1 AND state='active'",
      userId,
    )
    .toArray())
    finish(sql, String(row.operation_id), {
      type: "note:move:result",
      operationId: String(row.operation_id),
      status: "cancelled",
    });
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
    finish(sql, String(row.operation_id), {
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
): StoredRequest | null {
  if (
    !attachment.activeMoveOperationId ||
    !attachment.moveConnectionId ||
    !isMember(sql, attachment.userId) ||
    isRoomClosed(sql)
  )
    return null;
  const op = readOperation(sql, attachment.activeMoveOperationId);
  if (
    op?.state !== "active" ||
    op.lease_until <= Date.now() ||
    op.user_id !== attachment.userId ||
    op.connection_id !== attachment.moveConnectionId
  )
    return null;
  const request = JSON.parse(op.request_json) as StoredRequest;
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
        ? readOperation(sql, attachment.activeMoveOperationId)
        : undefined;
      if (op?.state === "active")
        finish(sql, op.operation_id, {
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

function connectionId(ctx: HandlerCtx): string {
  const attachment = ctx.ws.deserializeAttachment() as SocketAttachment;
  if (attachment.moveConnectionId) return attachment.moveConnectionId;
  const id = crypto.randomUUID();
  ctx.ws.serializeAttachment({
    ...attachment,
    moveConnectionId: id,
  } satisfies SocketAttachment);
  return id;
}
function storedResult(op: Operation): Result {
  return op.result_json
    ? (JSON.parse(op.result_json) as Result)
    : {
        type: "note:move:result",
        operationId: op.operation_id,
        status: op.state,
      };
}
// 完全receiptの内容は保存時のまま。現在不可視な1件があれば全体を伏せる。
// 成功を拒否へ変更せず、逆操作情報だけをfail-closedにする。
function resultFor(ctx: HandlerCtx, op: Operation): Result {
  const result = storedResult(op);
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
function changedGroups(
  before: MoveReceipt["groupsBefore"],
  after: MoveReceipt["groupsAfter"],
): { before: MoveReceipt["groupsBefore"]; after: MoveReceipt["groupsAfter"] } {
  const equivalent = (
    a: MoveReceipt["groupsBefore"][number],
    b: MoveReceipt["groupsBefore"][number],
  ) =>
    a.id === b.id &&
    a.name === b.name &&
    JSON.stringify(a.noteIds) === JSON.stringify(b.noteIds);
  return {
    before: before.filter(
      (group) => !after.some((next) => equivalent(group, next)),
    ),
    after: after.filter(
      (group) => !before.some((prev) => equivalent(prev, group)),
    ),
  };
}

// クライアントの期待版は証明にならない。本人の成功した操作だけで、
// DBが所有する履歴の期待版を追随させる。peer変更を跨いだ版は追随しない。
function advanceHistory(
  ctx: HandlerCtx,
  before: MoveReceipt["affected"],
  receipt: MoveReceipt,
  groupsBefore: Record<string, number>,
): void {
  const nextGroups = groupVersions(ctx.sql);
  const changedCurrentGroups = listGroups(ctx.sql).filter(
    (group) => (groupsBefore[group.id] ?? 0) !== (nextGroups[group.id] ?? 0),
  );
  for (const row of ctx.sql
    .exec(
      "SELECT operation_id,request_json FROM note_move_operations WHERE user_id=?1 AND connection_id=?2 AND state='accepted'",
      ctx.userId,
      connectionId(ctx),
    )
    .toArray()) {
    const request = JSON.parse(String(row.request_json)) as {
      historyExpected?: HistoryExpected;
    };
    const expected = request.historyExpected;
    if (!expected) continue;
    for (const target of expected.targets) {
      const previous = before.find((item) => item.noteId === target.noteId);
      const next = receipt.affected.find(
        (item) => item.noteId === target.noteId,
      );
      if (
        previous &&
        next &&
        target.positionRevision === previous.positionRevision &&
        target.visibilityRevision === previous.visibilityRevision
      ) {
        target.positionRevision = next.positionRevision;
        target.visibilityRevision = next.visibilityRevision;
      }
    }
    if (
      Object.entries(expected.groups).every(
        ([id, revision]) => (groupsBefore[id] ?? 0) === revision,
      )
    ) {
      for (const id of Object.keys(expected.groups))
        expected.groups[id] = nextGroups[id] ?? 0;
      for (const group of changedCurrentGroups)
        if (
          group.noteIds.some((id) =>
            expected.targets.some((target) => target.noteId === id),
          )
        )
          expected.groups[group.id] = nextGroups[group.id] ?? 0;
      expected.groupRevision = receipt.groupRevisionAfter;
    }
    const nextRequest = JSON.stringify(request);
    if (nextRequest !== row.request_json)
      ctx.sql.exec(
        "UPDATE note_move_operations SET request_json=?2 WHERE operation_id=?1",
        String(row.operation_id),
        nextRequest,
      );
  }
}
function groupVersions(sql: SqlStorage): Record<string, number> {
  return Object.fromEntries(
    sql
      .exec("SELECT group_id,revision FROM group_history_versions")
      .toArray()
      .map((row) => [String(row.group_id), Number(row.revision)]),
  );
}
function expectedFrom(sql: SqlStorage, receipt: MoveReceipt): HistoryExpected {
  const revisions = groupVersions(sql);
  const relevant = [...listGroups(sql), ...receipt.groupsBefore].filter(
    (group) =>
      group.noteIds.some((id) =>
        receipt.affected.some((target) => target.noteId === id),
      ),
  );
  return {
    targets: receipt.affected,
    groupRevision: receipt.groupRevisionAfter,
    groups: Object.fromEntries(
      relevant.map((group) => [group.id, revisions[group.id] ?? 0]),
    ),
  };
}
function requiredNote(sql: SqlStorage, id: string): NoteRow {
  const row = findNote(sql, id);
  if (!row) throw new Error("missing history target");
  return row;
}
function groupMatches(
  a: MoveReceipt["groupsBefore"][number],
  b: MoveReceipt["groupsBefore"][number],
): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    JSON.stringify(a.noteIds) === JSON.stringify(b.noteIds)
  );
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
function reject(
  ctx: HandlerCtx,
  operationId: string,
  failure: MoveFailure,
  reason = rejectReason(failure.kind),
  existing = false,
): void {
  logMoveFailure(failure);
  const result: Result = {
    type: "note:move:result",
    operationId,
    status: "rejected",
    reason,
  };
  if (existing) {
    finish(ctx.sql, operationId, result);
    syncMovePresence(ctx.sql, ctx.broadcaster);
  }
  ctx.reply(result);
}
function permitted(ctx: HandlerCtx): boolean {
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
function position(row: NoteRow): MoveReceipt["before"][number] {
  return {
    noteId: row.id,
    x: row.x,
    y: row.y,
    positionRevision: row.position_revision ?? 0,
    visibilityRevision: row.visibility_revision ?? 0,
  };
}

function usesIdeaMapCoordinates(phase: ReturnType<typeof getPhase>): boolean {
  return (
    isIdeaSharingStep(phase) ||
    isIdeaMappingStep(phase) ||
    isIdeaDecisionStep(phase)
  );
}

// 受け付けられなければ、記録する理由の種類を返す。
function validate(
  ctx: HandlerCtx,
  request: StoredRequest,
): NoteRow[] | MoveFailureKind {
  const { start } = request;
  const phase = getPhase(ctx.sql);
  const revisions = moveRevisions(ctx.sql);
  if (!permitted(ctx) || notePhaseOf(phase) === null) return "not-permitted";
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
): { op: Operation; request: StoredRequest; rows: NoteRow[] } | null {
  expireMoveOperations(ctx.sql);
  const op = readOperation(ctx.sql, id);
  if (!op || op.user_id !== ctx.userId) {
    ctx.reply({ type: "note:move:result", operationId: id, status: "unknown" });
    return null;
  }
  if (op.state !== "active") {
    ctx.reply(resultFor(ctx, op));
    return null;
  }
  if (op.connection_id !== connectionId(ctx)) {
    reject(
      ctx,
      id,
      { operation, kind: "other-connection" },
      "別の接続からこの移動を確定できません。",
    );
    return null;
  }
  const request = JSON.parse(op.request_json) as StoredRequest;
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
    reject(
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
// 見えない分類を巻き込む確定は、保存の障害と分けて数える。
class InvisibleGroupSideEffect extends Error {}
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
  "note:move:inverse": (ctx, message) => {
    expireMoveOperations(ctx.sql);
    const previous = readOperation(ctx.sql, message.operationId);
    if (previous) {
      const saved = JSON.parse(previous.request_json) as {
        inverse?: typeof message;
      };
      if (
        previous.user_id !== ctx.userId ||
        JSON.stringify(saved.inverse) !== JSON.stringify(message)
      )
        reject(ctx, message.operationId, {
          operation: "inverse",
          kind: "invalid-request",
        });
      else ctx.reply(resultFor(ctx, previous));
      return;
    }
    const source = readOperation(ctx.sql, message.sourceOperationId);
    const sourceReceipt =
      source?.state === "accepted" ? storedResult(source).receipt : undefined;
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
        connectionId(ctx),
        JSON.stringify({ inverse: message }),
        Date.now(),
      );
      finish(ctx.sql, message.operationId, {
        type: "note:move:result",
        operationId: message.operationId,
        status: "rejected",
        reason,
      });
      const saved = readOperation(ctx.sql, message.operationId);
      if (saved) ctx.reply(resultFor(ctx, saved));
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
    const recent = Number(
      ctx.sql
        .exec(
          "SELECT COUNT(*) AS count FROM note_move_operations WHERE user_id=?1 AND created_at>?2",
          ctx.userId,
          Date.now() - 60_000,
        )
        .one().count,
    );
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
    if (recent >= MOVE_OPERATIONS_PER_MINUTE) {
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
    if (source.connection_id !== connectionId(ctx)) {
      denied("other-connection");
      return;
    }
    if (!permitted(ctx) || notePhaseOf(phase) === null) {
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
        currentGroups.some((current) => groupMatches(group, current)),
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
          connectionId(ctx),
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
          position(requiredNote(ctx.sql, target.noteId)),
        );
        const affectedBefore = affected.map((row) =>
          position(requiredNote(ctx.sql, row?.id ?? "")),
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
            position(requiredNote(ctx.sql, target.noteId)),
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
        finish(ctx.sql, message.operationId, {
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
    ctx.broadcaster.broadcastMoveBatch((viewerId) => ({
      type: "notes:moved",
      operationId: message.operationId,
      notes: toProtocolNotes(
        ctx.sql,
        receipt.after.map((target) => requiredNote(ctx.sql, target.noteId)),
        viewerId,
      ).map((note) =>
        projectNoteForViewer({ viewerId, phase: getPhase(ctx.sql) }, note),
      ),
      groups: listBoardGroups(ctx.sql, viewerId, getPhase(ctx.sql)),
      groupRevision: receipt.groupRevisionAfter,
    }));
    for (const target of receipt.after)
      broadcastNoteUpdated(
        ctx.sql,
        ctx.broadcaster,
        requiredNote(ctx.sql, target.noteId),
      );
    for (const group of receipt.groupsBefore)
      if (!receipt.groupsAfter.some((next) => next.id === group.id))
        ctx.broadcaster.broadcastGroup(
          {
            type: "group:deleted",
            groupId: group.id,
            groupRevision: receipt.groupRevisionAfter,
          },
          (viewerId) =>
            canViewBoardGroup(ctx.sql, viewerId, group, getPhase(ctx.sql)),
        );
    for (const group of receipt.groupsAfter)
      ctx.broadcaster.broadcastGroup(
        {
          type: "group:updated",
          group,
          groupRevision: receipt.groupRevisionAfter,
        },
        (viewerId) =>
          canViewBoardGroup(ctx.sql, viewerId, group, getPhase(ctx.sql)),
      );
    const saved = readOperation(ctx.sql, message.operationId);
    if (saved) ctx.reply(resultFor(ctx, saved));
    ctx.onSharedDragEnd?.();
  },
  "note:move:start": (ctx, message) => {
    expireMoveOperations(ctx.sql);
    const previous = readOperation(ctx.sql, message.operationId);
    if (previous) {
      if (previous.user_id !== ctx.userId) {
        reject(ctx, message.operationId, {
          operation: "start",
          kind: "invalid-request",
        });
        return;
      }
      if (previous.state === "active") {
        const kind: MoveFailureKind | null =
          previous.connection_id !== connectionId(ctx)
            ? "other-connection"
            : JSON.stringify(
                  (JSON.parse(previous.request_json) as StoredRequest).start,
                ) !== JSON.stringify(message)
              ? "invalid-request"
              : null;
        if (kind) {
          reject(ctx, message.operationId, { operation: "start", kind });
          return;
        }
      }
      ctx.reply(resultFor(ctx, previous));
      return;
    }
    // 一接続は一つの固定集合だけを所有する。attachmentの上書きで旧previewを孤立させない。
    syncMovePresence(ctx.sql, ctx.broadcaster);
    const attached = ctx.ws.deserializeAttachment() as SocketAttachment;
    if (attached.activeMoveOperationId) {
      reject(ctx, message.operationId, {
        operation: "start",
        kind: "connection-busy",
      });
      return;
    }
    const recent = Number(
      ctx.sql
        .exec(
          "SELECT COUNT(*) AS count FROM note_move_operations WHERE user_id=?1 AND created_at>?2",
          ctx.userId,
          Date.now() - 60_000,
        )
        .one().count,
    );
    const unique = new Set(message.targets.map((t) => t.noteId));
    const request: StoredRequest = { start: message, before: [] };
    const rows = validate(ctx, request);
    const failure = startFailure(ctx, rows, {
      rateLimited: recent >= MOVE_OPERATIONS_PER_MINUTE,
      duplicated: unique.size !== message.targets.length,
    });
    if (failure || typeof rows === "string") {
      reject(ctx, message.operationId, {
        operation: "start",
        kind: failure ?? "invalid-request",
      });
      return;
    }
    request.before = rows.map(position);
    ctx.storage.transactionSync(() => {
      ctx.sql.exec(
        "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at) VALUES (?1,?2,?3,?4,'active',?5,?6)",
        message.operationId,
        ctx.userId,
        connectionId(ctx),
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
        userId: ctx.userId,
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
    const op = readOperation(ctx.sql, message.operationId);
    if (!op || op.user_id !== ctx.userId) {
      ctx.reply({
        type: "note:move:result",
        operationId: message.operationId,
        status: "unknown",
      });
      return;
    }
    if (op.state === "active" && op.connection_id === connectionId(ctx)) {
      finish(ctx.sql, message.operationId, {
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
      resultFor(ctx, readOperation(ctx.sql, message.operationId) ?? op),
    );
  },
  "note:move:status": (ctx, message) => {
    expireMoveOperations(ctx.sql);
    let op = readOperation(ctx.sql, message.operationId);
    if (
      op?.user_id === ctx.userId &&
      op.state === "active" &&
      isRoomClosed(ctx.sql)
    ) {
      finish(ctx.sql, message.operationId, {
        type: "note:move:result",
        operationId: message.operationId,
        status: "cancelled",
      });
      op = readOperation(ctx.sql, message.operationId);
    }
    syncMovePresence(ctx.sql, ctx.broadcaster);
    ctx.reply(
      op?.user_id === ctx.userId
        ? resultFor(ctx, op)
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
    const movedBefore = new Map(rows.map((row) => [row.id, position(row)]));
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
          position(findNote(ctx.sql, row.id) ?? row),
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
                position(requiredNote(ctx.sql, target.noteId)),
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
        finish(ctx.sql, message.operationId, {
          type: "note:move:result",
          operationId: message.operationId,
          status: "accepted",
          receipt: result,
        });
        return result;
      });
    } catch (error) {
      reject(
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
    // 確定batchを終了通知より先に配信し、旧座標への一瞬の巻き戻りを防ぐ。
    // 確定後だけ配信。対象は全件shared検証済み。atomicなnote配列を一frameで畳み込む。
    ctx.broadcaster.broadcastMoveBatch((viewerId) => ({
      type: "notes:moved",
      operationId: message.operationId,
      notes: toProtocolNotes(
        ctx.sql,
        rows.map((row) => findNote(ctx.sql, row.id) ?? row),
        viewerId,
      ).map((note) =>
        projectNoteForViewer({ viewerId, phase: getPhase(ctx.sql) }, note),
      ),
      groups: listBoardGroups(ctx.sql, viewerId, getPhase(ctx.sql)),
      groupRevision: receipt.groupRevisionAfter,
    }));
    syncMovePresence(ctx.sql, ctx.broadcaster);
    // 旧clientも確定座標を受信するがpreviewを確定保存と誤認しない。
    for (const row of rows) {
      const current = findNote(ctx.sql, row.id);
      if (current) broadcastNoteUpdated(ctx.sql, ctx.broadcaster, current);
    }
    const afterIds = new Set(receipt.groupsAfter.map((g) => g.id));
    for (const group of receipt.groupsBefore)
      if (!afterIds.has(group.id))
        ctx.broadcaster.broadcastGroup(
          {
            type: "group:deleted",
            groupRevision: receipt.groupRevisionAfter,
            groupId: group.id,
          },
          (viewerId) =>
            canViewBoardGroup(ctx.sql, viewerId, group, getPhase(ctx.sql)),
        );
    for (const group of receipt.groupsAfter)
      ctx.broadcaster.broadcastGroup(
        {
          type: "group:updated",
          group,
          groupRevision: receipt.groupRevisionAfter,
        },
        (viewerId) =>
          canViewBoardGroup(ctx.sql, viewerId, group, getPhase(ctx.sql)),
      );
    const saved = readOperation(ctx.sql, message.operationId);
    if (saved) ctx.reply(resultFor(ctx, saved));
    if (changed) ctx.onSharedDragEnd?.();
  },
};

// 付箋を決まった位置へまとめて置き、分類を差し替える操作を、1回の移動として記録する。
// 「AI でグループ分け」の当てはめに使う。receipt と逆操作の期待版を移動と同じ形で保存し、
// 既存の note:move:inverse（移動を元に戻す）で押す前の位置と分類へ戻せるようにする。
// 受け付けなければ理由を返し、何も変えない。
export function placeNotesAsMove(
  ctx: HandlerCtx,
  operationId: string,
  request: Record<string, unknown>,
  placements: Map<string, { x: number; y: number }>,
  nextGroups: () => PersistentGroup[],
): Result {
  const rejected = (kind: MoveFailureKind, reason: string): Result => {
    logMoveFailure({ operation: "place", kind });
    return {
      type: "note:move:result",
      operationId,
      status: "rejected",
      reason,
    };
  };
  const phase = getPhase(ctx.sql);
  if (!permitted(ctx) || notePhaseOf(phase) === null)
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
  const before = rows.map(position);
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
      const after = rows.map((row) => position(requiredNote(ctx.sql, row.id)));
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
              position(requiredNote(ctx.sql, target.noteId)),
          ),
          result,
          groupVersionsBefore,
        );
      const accepted: Result = {
        type: "note:move:result",
        operationId,
        status: "accepted",
        receipt: result,
      };
      ctx.sql.exec(
        "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at,result_json) VALUES (?1,?2,?3,?4,'accepted',0,?5,?6)",
        operationId,
        ctx.userId,
        connectionId(ctx),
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
    ctx.broadcaster.broadcastMoveBatch((viewerId) => ({
      type: "notes:moved",
      operationId,
      notes: toProtocolNotes(
        ctx.sql,
        receipt.after.map((target) => requiredNote(ctx.sql, target.noteId)),
        viewerId,
      ).map((note) =>
        projectNoteForViewer({ viewerId, phase: getPhase(ctx.sql) }, note),
      ),
      groups: listBoardGroups(ctx.sql, viewerId, getPhase(ctx.sql)),
      groupRevision: receipt.groupRevisionAfter,
    }));
    for (const target of receipt.after)
      broadcastNoteUpdated(
        ctx.sql,
        ctx.broadcaster,
        requiredNote(ctx.sql, target.noteId),
      );
    const afterIds = new Set(receipt.groupsAfter.map((g) => g.id));
    for (const group of receipt.groupsBefore)
      if (!afterIds.has(group.id))
        ctx.broadcaster.broadcastGroup(
          {
            type: "group:deleted",
            groupRevision: receipt.groupRevisionAfter,
            groupId: group.id,
          },
          (viewerId) =>
            canViewBoardGroup(ctx.sql, viewerId, group, getPhase(ctx.sql)),
        );
    for (const group of receipt.groupsAfter)
      ctx.broadcaster.broadcastGroup(
        {
          type: "group:updated",
          group,
          groupRevision: receipt.groupRevisionAfter,
        },
        (viewerId) =>
          canViewBoardGroup(ctx.sql, viewerId, group, getPhase(ctx.sql)),
      );
  }
  const saved = readOperation(ctx.sql, operationId);
  return saved
    ? resultFor(ctx, saved)
    : { type: "note:move:result", operationId, status: "accepted", receipt };
}

// 同じ操作IDの結果が既にあれば返す（押し直し・再送で二重に当てはめない）。
export function storedMoveResult(
  ctx: HandlerCtx,
  operationId: string,
): Result | null {
  const op = readOperation(ctx.sql, operationId);
  if (!op) return null;
  // ほかの人の操作は、あるかどうかも見せない（移動の結果照会と同じ）。
  if (op.user_id !== ctx.userId)
    return { type: "note:move:result", operationId, status: "unknown" };
  return resultFor(ctx, op);
}
