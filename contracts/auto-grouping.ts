// 整理のステップ（1-3）の「AI でグループ分け」。AI が決めるのはグループ名と所属だけで、
// 盤面のどこへ置くかはこの決まった並べ方で求める。全員の画面に同じ結果を出すため、
// 位置は RoomDO が計算して保存し、画面は確定した位置を受け取るだけにする。
import { z } from "zod";
import { CANVAS_COORDINATE_LIMIT, getNoteHeight, NOTE_WIDTH } from "./board";
import type { ProtocolNote } from "./room-protocol";

// これより少ないと分ける意味が薄いので、ボタンを出さず AI も呼ばない。
export const AUTO_GROUPING_MIN_NOTES = 3;
// グループ名は枠の見出しに出す。保存できる長さ（50文字）より短く切る。
export const AUTO_GROUP_NAME_MAX = 20;

// unavailable: この環境で AI を止めている、またはルームの上限に達した。
export const AutoGroupingStatusSchema = z.enum([
  "idle",
  "computing",
  "ready",
  "failed",
  "unavailable",
]);
export type AutoGroupingStatus = z.infer<typeof AutoGroupingStatusSchema>;

export const AutoGroupSchema = z.object({
  name: z.string().min(1).max(AUTO_GROUP_NAME_MAX),
  noteIds: z.array(z.guid()).min(1),
});
export type AutoGroup = z.infer<typeof AutoGroupSchema>;

type LayoutNote = Pick<ProtocolNote, "id" | "x" | "y" | "content" | "fontSize">;

// 同じグループの付箋の間は、まとまりと判定される距離（60px）より狭くする。
const INNER_GAP = 24;
// 別のグループとは、枠の余白と見出しを足しても重ならない距離を空ける。
const OUTER_GAP = 160;
const ROW_MAX_WIDTH = 1800;

function columnsFor(count: number): number {
  if (count <= 2) return count;
  if (count <= 4) return 2;
  return 3;
}

type Block = {
  width: number;
  height: number;
  cells: { id: string; dx: number; dy: number }[];
};

function buildBlock(members: LayoutNote[]): Block {
  const columns = Math.max(1, columnsFor(members.length));
  const cells: Block["cells"] = [];
  let dy = 0;
  for (let row = 0; row * columns < members.length; row++) {
    const rowNotes = members.slice(row * columns, (row + 1) * columns);
    let rowHeight = 0;
    rowNotes.forEach((note, column) => {
      cells.push({ id: note.id, dx: column * (NOTE_WIDTH + INNER_GAP), dy });
      rowHeight = Math.max(
        rowHeight,
        getNoteHeight(note.content, note.fontSize),
      );
    });
    dy += rowHeight + INNER_GAP;
  }
  return {
    width: columns * NOTE_WIDTH + (columns - 1) * INNER_GAP,
    height: Math.max(0, dy - INNER_GAP),
    cells,
  };
}

// AI の分け方を、各グループが1つのまとまりになる位置へ移す。グループに入らない付箋は
// 1枚ずつ離して置く。元の付箋が並んでいた範囲の左上から、横へ並べて折り返す。
export function layoutAutoGroups(
  notes: LayoutNote[],
  groups: readonly { name?: string; noteIds: string[] }[],
): Map<string, { x: number; y: number }> {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const used = new Set<string>();
  const blocks: Block[] = [];
  for (const group of groups) {
    const members = group.noteIds.flatMap((id) => {
      const note = byId.get(id);
      if (!note || used.has(id)) return [];
      used.add(id);
      return [note];
    });
    if (members.length > 0) blocks.push(buildBlock(members));
  }
  for (const note of notes)
    if (!used.has(note.id)) blocks.push(buildBlock([note]));

  const placements = new Map<string, { x: number; y: number }>();
  if (notes.length === 0) return placements;
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;
  let maxX = 0;
  let maxY = 0;
  const relative: { id: string; x: number; y: number }[] = [];
  for (const block of blocks) {
    if (cursorX > 0 && cursorX + block.width > ROW_MAX_WIDTH) {
      cursorX = 0;
      cursorY += rowHeight + OUTER_GAP;
      rowHeight = 0;
    }
    for (const cell of block.cells)
      relative.push({
        id: cell.id,
        x: cursorX + cell.dx,
        y: cursorY + cell.dy,
      });
    maxX = Math.max(maxX, cursorX + block.width);
    maxY = Math.max(maxY, cursorY + block.height);
    cursorX += block.width + OUTER_GAP;
    rowHeight = Math.max(rowHeight, block.height);
  }
  const limit = CANVAS_COORDINATE_LIMIT;
  const originX = Math.max(
    -limit,
    Math.min(limit - maxX, Math.min(...notes.map((n) => n.x))),
  );
  const originY = Math.max(
    -limit,
    Math.min(limit - maxY, Math.min(...notes.map((n) => n.y))),
  );
  for (const item of relative)
    placements.set(item.id, { x: originX + item.x, y: originY + item.y });
  return placements;
}

// AI に渡すのは、文のある共有付箋だけ。空の付箋と自分だけの付箋は数えない。
export function isAutoGroupingTarget(
  note: Pick<ProtocolNote, "visibility" | "content">,
): boolean {
  return note.visibility === "shared" && note.content.trim() !== "";
}

export function canOfferAutoGrouping(
  notes: Pick<ProtocolNote, "visibility" | "content">[],
): boolean {
  return notes.filter(isAutoGroupingTarget).length >= AUTO_GROUPING_MIN_NOTES;
}
