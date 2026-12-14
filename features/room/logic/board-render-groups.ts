import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import {
  calculateClusters,
  calculateRenderGroups,
  groupColorKey,
  type PersistentGroup,
  type RenderGroup,
} from "@/contracts/grouping";
import {
  isAtOrAfterGroupingStep,
  isGroupingStep,
  isPhaseStep,
  type RoomPhase,
} from "@/contracts/phase";
import type { ProtocolNote } from "@/contracts/room-protocol";

const GROUP_PADDING = 16;

export function getBoardRenderGroups(
  notes: ProtocolNote[],
  groups: PersistentGroup[],
  phase: RoomPhase,
  preserveSharedGroups = false,
  // 盤面に描いている付箋の大きさ（ふきだし型は本文で変わる）。フリーボードの枠に使う。
  noteSize: NoteSize = stickyNoteSize,
  // 投票・2軸・決定の後の整理（contracts/flow-steps.ts の isGroupingLockedStep）。近さでまとめ直さない。
  groupingLocked = false,
): RenderGroup[] {
  // フリーボードは、選んでまとめたグループだけを枠にする（近さで自動にまとめない）。
  // 付箋が離れていても、1 つのグループは 1 つの枠で囲む。
  if (phase.kind === "free")
    return freeBoardRenderGroups(notes, groups, noteSize);
  if (
    !isAtOrAfterGroupingStep(phase) &&
    !(preserveSharedGroups && isPhaseStep(phase, 1, 1))
  )
    return [];
  if (isGroupingStep(phase) && !groupingLocked)
    return calculateRenderGroups(notes, groups);

  // 分類終了後は RoomDO の所属をそのまま表示する。無所属付箋の取り込みや
  // 所属の変更は行わず、除外した付箋を外し、離れて置いた所属付箋は
  // 1-3 と同じ距離のまとまりごとに同じ色・名前の枠を別々に描く。
  // 色の並び順は 1-3 と同じ鍵（所属する最小の付箋 ID）にそろえ、
  // 仮グループが新しい ID で保存されても 1-3 で見ていた色のまま描く。
  const sortedGroups = [...groups].sort(
    (a, b) =>
      groupColorKey(a.noteIds).localeCompare(groupColorKey(b.noteIds)) ||
      a.id.localeCompare(b.id),
  );
  return sortedGroups.flatMap((group, index) => {
    const members = notes.filter(
      (note) => !note.excluded && group.noteIds.includes(note.id),
    );
    const hue = Math.floor((index * 360) / sortedGroups.length);
    return calculateClusters(members).map((ids) => {
      const cluster = members.filter((note) => ids.includes(note.id));
      // key をまとまりの中身だけで決め、他の人が付箋を動かしても枠どうしで入れ替えない。
      // グループで最も小さい付箋 ID を含むまとまりは、所属の ID のまま描く。
      const anchorId = [...ids].sort()[0];
      return {
        ...frameAround(cluster),
        id:
          anchorId === members.map((note) => note.id).sort()[0]
            ? group.id
            : `${group.id}:${anchorId}`,
        persistentGroupId: group.id,
        name: group.name,
        hue,
      };
    });
  });
}

type NoteSize = (note: ProtocolNote) => { width: number; height: number };

function stickyNoteSize(note: ProtocolNote) {
  return {
    width: NOTE_WIDTH,
    height: getNoteHeight(note.content, note.fontSize),
  };
}

function freeBoardRenderGroups(
  notes: ProtocolNote[],
  groups: PersistentGroup[],
  noteSize: NoteSize,
): RenderGroup[] {
  // 色はグループの付箋で決める（ほかのグループを足し引きしても変わりにくい）。
  const sortedGroups = [...groups].sort(
    (a, b) =>
      groupColorKey(a.noteIds).localeCompare(groupColorKey(b.noteIds)) ||
      a.id.localeCompare(b.id),
  );
  return sortedGroups.flatMap((group, index) => {
    const members = notes.filter(
      (note) => !note.excluded && group.noteIds.includes(note.id),
    );
    if (members.length < 2) return [];
    return [
      {
        ...frameAround(members, noteSize),
        id: group.id,
        persistentGroupId: group.id,
        name: group.name,
        hue: Math.floor((index * 360) / sortedGroups.length),
      },
    ];
  });
}

function frameAround(
  members: ProtocolNote[],
  noteSize: NoteSize = stickyNoteSize,
) {
  const left = Math.min(...members.map((note) => note.x));
  const top = Math.min(...members.map((note) => note.y));
  const right = Math.max(
    ...members.map((note) => note.x + noteSize(note).width),
  );
  const bottom = Math.max(
    ...members.map((note) => note.y + noteSize(note).height),
  );
  return {
    x: left - GROUP_PADDING,
    y: top - GROUP_PADDING,
    width: right - left + 2 * GROUP_PADDING,
    height: bottom - top + 2 * GROUP_PADDING,
  };
}
