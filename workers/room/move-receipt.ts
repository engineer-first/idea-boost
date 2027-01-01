// 確定した移動 1 回の控え（receipt）と、それを見てよい人だけに届ける知らせ。
// 控えには、元に戻すときに「ほかの人の変更を跨いでいないか」を確かめる版を残す。
// 移動の確定・元に戻す・まとめて置く、の 3 つが使う。
import type { MoveReceipt } from "../../contracts/room-protocol";
import { projectNoteForViewer } from "../visibility";
import { canViewBoardGroup, listBoardGroups, listGroups } from "./groups";
import type { HandlerCtx } from "./handler-context";
import { type HistoryExpected, moveConnectionId } from "./move-store";
import {
  broadcastNoteUpdated,
  findNote,
  type NoteRow,
  toProtocolNotes,
} from "./notes";
import { getPhase } from "./phase-store";

export function positionOf(row: NoteRow): MoveReceipt["before"][number] {
  return {
    noteId: row.id,
    x: row.x,
    y: row.y,
    positionRevision: row.position_revision ?? 0,
    visibilityRevision: row.visibility_revision ?? 0,
  };
}

/** 名前も中身も変わっていない、同じグループか。 */
export function sameGroup(
  a: MoveReceipt["groupsBefore"][number],
  b: MoveReceipt["groupsBefore"][number],
): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    JSON.stringify(a.noteIds) === JSON.stringify(b.noteIds)
  );
}

export function changedGroups(
  before: MoveReceipt["groupsBefore"],
  after: MoveReceipt["groupsAfter"],
): { before: MoveReceipt["groupsBefore"]; after: MoveReceipt["groupsAfter"] } {
  return {
    before: before.filter(
      (group) => !after.some((next) => sameGroup(group, next)),
    ),
    after: after.filter(
      (group) => !before.some((prev) => sameGroup(prev, group)),
    ),
  };
}

// クライアントの期待版は証明にならない。本人の成功した操作だけで、
// DBが所有する履歴の期待版を追随させる。peer変更を跨いだ版は追随しない。
export function advanceHistory(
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
      moveConnectionId(ctx),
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

export function groupVersions(sql: SqlStorage): Record<string, number> {
  return Object.fromEntries(
    sql
      .exec("SELECT group_id,revision FROM group_history_versions")
      .toArray()
      .map((row) => [String(row.group_id), Number(row.revision)]),
  );
}

export function expectedFrom(
  sql: SqlStorage,
  receipt: MoveReceipt,
): HistoryExpected {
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

export function requiredNote(sql: SqlStorage, id: string): NoteRow {
  const row = findNote(sql, id);
  if (!row) throw new Error("missing history target");
  return row;
}

// 見えない分類を巻き込む確定は、保存の障害と分けて数える。
export class InvisibleGroupSideEffect extends Error {}

/**
 * 確定した移動を、見てよい人だけに届ける。対象は全件shared検証済み。
 * atomicなnote配列を一frameで先に配り、移動中の表示を終える知らせ（afterBatch）はその後に出す。
 * 先に終えると、旧座標へ一瞬巻き戻る。
 */
export function broadcastMoved(
  ctx: HandlerCtx,
  receipt: MoveReceipt,
  afterBatch?: () => void,
): void {
  ctx.broadcaster.broadcastMoveBatch((viewerId) => ({
    type: "notes:moved",
    operationId: receipt.operationId,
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
  afterBatch?.();
  // 旧clientも確定座標を受信するがpreviewを確定保存と誤認しない。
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
