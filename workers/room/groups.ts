// グルーピング（groups）の真実と、付箋の位置変化に追随する自動再編成。
// グループは shared な付箋だけから構成される（hasOnlySharedNotes で強制）。

import { isBoardFeatureOn } from "../../contracts/board-features";
import { regroupFreeBoardDrop } from "../../contracts/free-board-grouping";
import {
  calculateClusters,
  calculateRenderGroups,
  type PersistentGroup,
  reorganizeGroups,
} from "../../contracts/grouping";
import { notePhaseOf, type RoomPhase } from "../../contracts/phase";
import type { ProtocolGroup } from "../../contracts/room-protocol";
import { getBoardFeatures } from "./board-features-store";
import type { RoomBroadcaster } from "./broadcast";
import {
  type HandlerCtx,
  type MessageHandlers,
  replyForbidden,
} from "./handler-context";
import { isMember } from "./members";
import {
  findNote,
  hasOnlySharedNotes,
  isVisibleTo,
  listSharedNotes,
  type NoteRow,
  NULL_VIEWER_ID,
  toProtocolNote,
} from "./notes";
import { getPhase } from "./phase-store";

export function listGroups(sql: SqlStorage): ProtocolGroup[] {
  const rows = sql
    .exec("SELECT id, name, note_ids, created_at, updated_at FROM groups")
    .toArray();
  return rows.map((row) => ({
    id: row.id as string,
    name: row.name as string,
    noteIds: JSON.parse(row.note_ids as string) as string[],
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }));
}

export function getGroupRevision(sql: SqlStorage): number {
  return Number(
    sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
      .group_revision,
  );
}

// 構成する付箋がすべて viewer に可視なグループだけを返す。snapshot 構築に使う。
export function listVisibleGroups(
  sql: SqlStorage,
  viewerId: string,
): ProtocolGroup[] {
  return listGroups(sql).filter((group) =>
    group.noteIds.every((noteId) => {
      const row = findNote(sql, noteId);
      return row !== null && isVisibleTo(row, viewerId);
    }),
  );
}

// snapshot/batch/旧groupイベントは同じ工程と全メンバー可視性を通す。
export function canViewBoardGroup(
  sql: SqlStorage,
  viewerId: string,
  group: ProtocolGroup,
  phase: RoomPhase,
): boolean {
  // フリーボードのグループは、板の付箋（アイデアのフェーズ）だけで作る。
  // 問いのフェーズは、並べ替えてグループ化を置いたルーム（種類を添える、ADR 0045）だけ見せる。
  const notePhase =
    phase.kind === "free"
      ? notePhaseOf(phase)
      : phase.kind === "step" &&
          (phase.phase !== 2 || phase.stepKind !== undefined)
        ? phase.phase
        : null;
  return (
    notePhase !== null &&
    group.noteIds.every((id) => {
      const row = findNote(sql, id);
      return (
        row !== null && row.phase === notePhase && isVisibleTo(row, viewerId)
      );
    })
  );
}
export function listBoardGroups(
  sql: SqlStorage,
  viewerId: string,
  phase: RoomPhase,
): ProtocolGroup[] {
  return listVisibleGroups(sql, viewerId).filter((group) =>
    canViewBoardGroup(sql, viewerId, group, phase),
  );
}
// 可視性変更/削除で旧分類の名前と所属を再公開しない。分類全体を除去する。
// 呼出しはnoteの権限検査後、旧noteがまだ可視な時点で行う。
export function removeNoteGroups(
  ctx: HandlerCtx,
  noteId: string,
  phase: RoomPhase,
): void {
  const groups = listGroups(ctx.sql).filter((group) =>
    group.noteIds.includes(noteId),
  );
  // フリーボードは、消した付箋だけをグループから抜く（2 枚未満になったら解く）。
  if (phase.kind === "free") {
    for (const group of groups) removeFromFreeBoardGroup(ctx, group, [noteId]);
    return;
  }
  for (const group of groups) {
    ctx.sql.exec("DELETE FROM groups WHERE id=?1", group.id);
    ctx.broadcaster.broadcastGroup(
      {
        type: "group:deleted",
        groupId: group.id,
        groupRevision: getGroupRevision(ctx.sql),
      },
      (viewerId) => canViewBoardGroup(ctx.sql, viewerId, group, phase),
    );
  }
  if (groups.length > 0)
    ctx.broadcaster.broadcastGroup(
      { type: "group:revision", groupRevision: getGroupRevision(ctx.sql) },
      (viewerId) => isMember(ctx.sql, viewerId),
    );
}

// フリーボードで、グループから付箋を抜く。2 枚未満になったらグループを解く。
function removeFromFreeBoardGroup(
  ctx: HandlerCtx,
  group: ProtocolGroup,
  noteIds: readonly string[],
): void {
  const phase = getPhase(ctx.sql);
  const remaining = group.noteIds.filter((id) => !noteIds.includes(id));
  if (remaining.length >= 2) {
    const updated: ProtocolGroup = {
      ...group,
      noteIds: remaining,
      updatedAt: new Date().toISOString(),
    };
    ctx.sql.exec(
      "UPDATE groups SET note_ids = ?2, updated_at = ?3 WHERE id = ?1",
      group.id,
      JSON.stringify(remaining),
      updated.updatedAt,
    );
    ctx.broadcaster.broadcastGroup(
      {
        type: "group:updated",
        group: updated,
        groupRevision: getGroupRevision(ctx.sql),
      },
      (viewerId) => canViewBoardGroup(ctx.sql, viewerId, updated, phase),
    );
    return;
  }
  deleteBoardGroup(ctx, group, phase);
}

function deleteBoardGroup(
  ctx: HandlerCtx,
  group: ProtocolGroup,
  phase: RoomPhase,
): void {
  // 消す前に、見られる人を決めておく（消した後は付箋の所属を確かめられない）。
  const viewers = (viewerId: string) =>
    canViewBoardGroup(ctx.sql, viewerId, group, phase);
  ctx.sql.exec("DELETE FROM groups WHERE id=?1", group.id);
  ctx.broadcaster.broadcastGroup(
    {
      type: "group:deleted",
      groupId: group.id,
      groupRevision: getGroupRevision(ctx.sql),
    },
    viewers,
  );
}

// そのフェーズの付箋だけでできたグループ（消えた付箋は問わない）。並べ替えたルーム（ADR 0045）では
// 課題の外のフェーズでもまとめるので、まとめ直しはこの範囲だけを書き換え、ほかのフェーズは残す。
export function listPhaseGroups(
  sql: SqlStorage,
  notePhase: number,
): ProtocolGroup[] {
  return listGroups(sql).filter((group) =>
    group.noteIds.every((id) => {
      const row = findNote(sql, id);
      return row === null || row.phase === notePhase;
    }),
  );
}

export function saveGroups(
  storage: DurableObjectStorage,
  groups: PersistentGroup[],
  current: ProtocolGroup[] = listGroups(storage.sql),
): void {
  if (
    JSON.stringify(
      current.map((g) => ({ id: g.id, name: g.name, noteIds: g.noteIds })),
    ) ===
    JSON.stringify(
      groups.map((g) => ({ id: g.id, name: g.name, noteIds: g.noteIds })),
    )
  )
    return;
  storage.transactionSync(() => {
    // 無関係な分類を再insertしない。履歴の関連group版を実際の差分だけで進める。
    const nextIds = new Set(groups.map((group) => group.id));
    for (const group of current)
      if (!nextIds.has(group.id))
        storage.sql.exec("DELETE FROM groups WHERE id=?1", group.id);
    const now = new Date().toISOString();
    for (const group of groups) {
      const previous = current.find((item) => item.id === group.id);
      if (
        previous &&
        previous.name === group.name &&
        JSON.stringify(previous.noteIds) === JSON.stringify(group.noteIds)
      )
        continue;
      storage.sql.exec(
        `INSERT INTO groups (id,name,note_ids,created_at,updated_at) VALUES (?1,?2,?3,?4,?5)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name,note_ids=excluded.note_ids,updated_at=excluded.updated_at`,
        group.id,
        group.name,
        JSON.stringify(group.noteIds),
        previous?.createdAt ?? now,
        now,
      );
    }
  });
}

// 1-3 の表示上のまとまりを確定する。名前を編集していない仮グループも
// 次ステップ以降は同じ所属で表示できるよう、RoomDO に保存する。
// 既存グループ同士が接している場合も、画面で見えていた単一の枠と名前に揃える。
export function finalizeGrouping(
  storage: DurableObjectStorage,
  notePhase = 1,
): void {
  const notes = listSharedNotes(storage.sql, notePhase).filter(
    (note) => note.content.trim() !== "",
  );
  const currentGroups = listPhaseGroups(storage.sql, notePhase);
  const usedIds = new Set<string>();
  const groups: PersistentGroup[] = [];
  // 仮グループの連番名（グループ A, B…）は盤面全体の位置関係で決まるため、全付箋で一度だけ計算する。
  const tempNames = new Map(
    calculateRenderGroups(notes, currentGroups)
      .filter((rg) => rg.isTemp && rg.representativeNoteId)
      .map((rg) => [rg.representativeNoteId, rg.name]),
  );
  for (const noteIds of calculateClusters(notes)) {
    if (noteIds.length < 2) continue;
    const members = notes.filter((note) => noteIds.includes(note.id));
    const rendered = calculateRenderGroups(members, currentGroups)[0];
    if (!rendered) continue;
    const existingId = rendered.persistentGroupId;
    const id =
      existingId && !usedIds.has(existingId) ? existingId : crypto.randomUUID();
    usedIds.add(id);
    const name =
      (rendered.isTemp && tempNames.get(rendered.representativeNoteId)) ||
      rendered.name;
    groups.push({ id, name, noteIds });
  }
  saveGroups(storage, groups, currentGroups);
}

// shared 付箋の現在位置からグループを再計算し、差分だけを配信する。
export function autoReorganize(
  storage: DurableObjectStorage,
  broadcaster: RoomBroadcaster,
  notePhase = 1,
): void {
  const sql = storage.sql;
  const notes = listSharedNotes(sql, notePhase);
  const currentGroups = listPhaseGroups(sql, notePhase);
  const nextGroups = reorganizeGroups(notes, currentGroups);

  const nextIds = new Set(nextGroups.map((g) => g.id));

  saveGroups(storage, nextGroups, currentGroups);

  // 1. 削除されたグループをブロードキャスト
  for (const prevGroup of currentGroups) {
    if (!nextIds.has(prevGroup.id)) {
      broadcaster.broadcastToAll({
        type: "group:deleted",
        groupRevision: getGroupRevision(sql),
        groupId: prevGroup.id,
      });
    }
  }

  // 2. 更新・作成されたグループをブロードキャスト
  for (const g of nextGroups) {
    const prev = currentGroups.find((p) => p.id === g.id);
    if (!prev || JSON.stringify(prev.noteIds) !== JSON.stringify(g.noteIds)) {
      const noteRow = findNote(sql, g.noteIds[0]);
      if (noteRow) {
        const group: ProtocolGroup = {
          id: g.id,
          name: g.name,
          noteIds: g.noteIds,
          createdAt: prev?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        broadcaster.broadcast(
          {
            type: "group:updated",
            group,
            groupRevision: getGroupRevision(sql),
          },
          toProtocolNote(sql, noteRow, NULL_VIEWER_ID),
        );
      }
    }
  }
}

// フリーボードでグループ分けを切っている間。グループは残したまま、作る・直す・解くを受けない。
export function isFreeBoardGroupingOff(sql: SqlStorage): boolean {
  return (
    getPhase(sql).kind === "free" &&
    !isBoardFeatureOn(getBoardFeatures(sql), "grouping")
  );
}

// フリーボードでグループを変えない間。切っている間と「このグループで確定」した間（付箋は動かせる）。
export function isFreeBoardGroupingFrozen(sql: SqlStorage): boolean {
  if (getPhase(sql).kind !== "free") return false;
  const features = getBoardFeatures(sql);
  return (
    !isBoardFeatureOn(features, "grouping") ||
    !isBoardFeatureOn(features, "groupingEditable")
  );
}

// フリーボードで付箋を動かして確定した後に、グループの出入りを保存する（配信は移動の確定がまとめて行う）。
// before は動かす前の付箋の行。枠は動かす前の位置で決める（contracts/free-board-grouping.ts）。
export function regroupFreeBoardAfterMove(
  ctx: Pick<HandlerCtx, "sql" | "storage">,
  before: readonly NoteRow[],
): void {
  const phase = getPhase(ctx.sql);
  const notePhase = notePhaseOf(phase);
  if (
    phase.kind !== "free" ||
    notePhase === null ||
    isFreeBoardGroupingFrozen(ctx.sql)
  )
    return;
  const scope = listPhaseGroups(ctx.sql, notePhase);
  if (scope.length === 0) return;
  const beforeById = new Map(before.map((row) => [row.id, row]));
  const notes = listSharedNotes(ctx.sql, notePhase).filter(
    (note) => !note.excluded,
  );
  const moved = notes.filter((note) => beforeById.has(note.id));
  const previous = notes.map((note) => {
    const row = beforeById.get(note.id);
    return row ? { ...note, x: row.x, y: row.y } : note;
  });
  saveGroups(ctx.storage, regroupFreeBoardDrop(previous, scope, moved), scope);
}

export const groupHandlers: MessageHandlers<
  "group:create" | "group:update-name" | "group:delete"
> = {
  "group:create": (ctx, message) => {
    const g = message.group;
    if (isFreeBoardGroupingFrozen(ctx.sql)) {
      replyForbidden(ctx);
      return;
    }
    if (!hasOnlySharedNotes(ctx.sql, g.noteIds)) {
      replyForbidden(ctx);
      return;
    }
    const phase = getPhase(ctx.sql);
    if (phase.kind === "free") {
      // フリーボードでは、板の付箋だけをまとめる。付箋は 1 つのグループにだけ入り、
      // 別のグループから移した付箋は前のグループから抜く。
      const notePhase = notePhaseOf(phase);
      if (
        g.noteIds.some((id) => {
          const row = findNote(ctx.sql, id);
          return row === null || row.phase !== notePhase || row.excluded;
        })
      ) {
        replyForbidden(ctx);
        return;
      }
      for (const other of listGroups(ctx.sql))
        if (
          other.id !== g.id &&
          other.noteIds.some((id) => g.noteIds.includes(id))
        )
          removeFromFreeBoardGroup(ctx, other, g.noteIds);
    }
    const now = new Date().toISOString();
    ctx.sql.exec(
      `INSERT INTO groups (id, name, note_ids, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(id) DO UPDATE SET name = ?2, note_ids = ?3, updated_at = ?5`,
      g.id,
      g.name,
      JSON.stringify(g.noteIds),
      g.createdAt || now,
      now,
    );

    const noteRow = findNote(ctx.sql, g.noteIds[0]);
    if (noteRow) {
      ctx.broadcaster.broadcast(
        {
          type: "group:updated",
          group: g,
          groupRevision: getGroupRevision(ctx.sql),
        },
        toProtocolNote(ctx.sql, noteRow, ctx.userId),
      );
    }
  },

  "group:update-name": (ctx, message) => {
    if (isFreeBoardGroupingFrozen(ctx.sql)) {
      replyForbidden(ctx);
      return;
    }
    const rows = ctx.sql
      .exec(
        "SELECT id, name, note_ids, created_at FROM groups WHERE id = ?1",
        message.groupId,
      )
      .toArray();
    if (rows.length === 0) {
      ctx.reply({
        type: "error",
        code: "not-found",
        message: "指定されたグループが見つかりません。",
      });
      return;
    }

    const row = rows[0];
    const noteIds = JSON.parse(row.note_ids as string) as string[];
    if (!hasOnlySharedNotes(ctx.sql, noteIds)) {
      replyForbidden(ctx);
      return;
    }
    const now = new Date().toISOString();
    ctx.sql.exec(
      "UPDATE groups SET name = ?2, updated_at = ?3 WHERE id = ?1",
      message.groupId,
      message.name,
      now,
    );

    const group: ProtocolGroup = {
      id: message.groupId,
      name: message.name,
      noteIds,
      createdAt: row.created_at as string,
      updatedAt: now,
    };

    const noteRow = findNote(ctx.sql, noteIds[0]);
    if (noteRow) {
      ctx.broadcaster.broadcast(
        {
          type: "group:updated",
          group,
          groupRevision: getGroupRevision(ctx.sql),
        },
        toProtocolNote(ctx.sql, noteRow, ctx.userId),
      );
    }
  },

  // フリーボードでグループを解く。付箋はそのまま残す（許可はフリーボードだけ）。
  "group:delete": (ctx, message) => {
    const phase = getPhase(ctx.sql);
    const group = listGroups(ctx.sql).find(
      (candidate) => candidate.id === message.groupId,
    );
    if (phase.kind !== "free" || isFreeBoardGroupingFrozen(ctx.sql)) {
      replyForbidden(ctx);
      return;
    }
    // 先に誰かが解いた・付箋が抜けて解けたグループは、何もしない（解きたい形になっている）。
    if (!group) return;
    deleteBoardGroup(ctx, group, phase);
  },
};
