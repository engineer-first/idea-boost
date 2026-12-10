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
// 案に並べるグループの数の上限（付箋の上限 150 枚を2枚ずつ分けても収まる数）。
export const AUTO_GROUPING_PROPOSAL_MAX_GROUPS = 75;

// 分け方。既定は similar（似た内容でまとめる）で、変えたい人だけが選ぶ。
// broad は少ない大きなまとまり、fine は小さく細かいまとまりにする。
export const AutoGroupingStyleSchema = z.enum(["similar", "broad", "fine"]);
export type AutoGroupingStyle = z.infer<typeof AutoGroupingStyleSchema>;
export const DEFAULT_AUTO_GROUPING_STYLE: AutoGroupingStyle = "similar";

// unavailable: この環境で AI を止めている、またはルームの上限に達した。
export const AutoGroupingStatusSchema = z.enum([
  "idle",
  "computing",
  "ready",
  "failed",
  "unavailable",
]);
export type AutoGroupingStatus = z.infer<typeof AutoGroupingStatusSchema>;

// 案を出せなかった理由の種類。文は画面の言語で選ぶ。
// not-now: 今は使えない（メンバーでない・1-3 でない・版が古い・タイマーが止まっている）。
export const AutoGroupingRejectReasonSchema = z.enum([
  "not-now",
  "disabled",
  "too-few",
  "limit",
  "failed",
]);
export type AutoGroupingRejectReason = z.infer<
  typeof AutoGroupingRejectReasonSchema
>;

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

// 各列は上の付箋の下端から INNER_GAP 下に積む。どの付箋も同じ列の上の付箋とつながり、
// 1行目は横につながるので、付箋の高さが違ってもグループが1つのまとまりのまま保たれる。
function buildBlock(members: LayoutNote[]): Block {
  const columns = Math.max(1, columnsFor(members.length));
  const bottoms = new Array<number>(columns).fill(0);
  const cells: Block["cells"] = members.map((note, index) => {
    const column = index % columns;
    const dy = index < columns ? 0 : bottoms[column] + INNER_GAP;
    bottoms[column] = dy + getNoteHeight(note.content, note.fontSize);
    return { id: note.id, dx: column * (NOTE_WIDTH + INNER_GAP), dy };
  });
  return {
    width: columns * NOTE_WIDTH + (columns - 1) * INNER_GAP,
    height: Math.max(...bottoms),
    cells,
  };
}

// フリーボードのまとまりは格子にきっちりそろえず、付箋ごとに少しずらして自然に並べる
// （書いた付箋を散らして置くのと同じ決まり。free-board-placement.ts）。ずれは付箋の ID で決まり、
// 押し直しても全員の画面でも同じ所に出る。INNER_GAP の半分より小さいので、隣の付箋とは重ならない。
const SCATTER = 8;

function offsetOf(id: string, salt: string): number {
  let hash = 2166136261;
  for (const char of `${salt}:${id}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % (SCATTER * 2 + 1)) - SCATTER;
}

function scatterBlock(block: Block): Block {
  return {
    width: block.width + SCATTER * 2,
    height: block.height + SCATTER * 2,
    cells: block.cells.map((cell) => ({
      id: cell.id,
      dx: cell.dx + SCATTER + offsetOf(cell.id, "x"),
      dy: cell.dy + SCATTER + offsetOf(cell.id, "y"),
    })),
  };
}

// AI の分け方を、各グループが1つのまとまりになる位置へ移す。グループに入らない付箋は
// 1枚ずつ離して置く。元の付箋が並んでいた範囲の左上から、横へ並べて折り返す。
// avoid は動かさない付箋（フリーボードの手で作ったグループなど）。並べた範囲が重なるなら、その下へずらす。
// scatter はフリーボードの並べ方（まとまりの中を少しずらす）。
export function layoutAutoGroups(
  notes: LayoutNote[],
  groups: readonly { name?: string; noteIds: string[] }[],
  avoid: readonly LayoutNote[] = [],
  { scatter = false }: { scatter?: boolean } = {},
): Map<string, { x: number; y: number }> {
  const blockOf = (members: LayoutNote[]) =>
    scatter ? scatterBlock(buildBlock(members)) : buildBlock(members);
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
    if (members.length > 0) blocks.push(blockOf(members));
  }
  for (const note of notes)
    if (!used.has(note.id)) blocks.push(blockOf([note]));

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
  let originY = Math.max(
    -limit,
    Math.min(limit - maxY, Math.min(...notes.map((n) => n.y))),
  );
  const bottomOf = (note: LayoutNote) =>
    note.y + getNoteHeight(note.content, note.fontSize);
  const overlaps = avoid.some(
    (note) =>
      note.x < originX + maxX + OUTER_GAP / 2 &&
      note.x + NOTE_WIDTH + OUTER_GAP / 2 > originX &&
      note.y < originY + maxY + OUTER_GAP / 2 &&
      bottomOf(note) + OUTER_GAP / 2 > originY,
  );
  if (overlaps)
    originY = Math.max(
      -limit,
      Math.min(limit - maxY, Math.max(...avoid.map(bottomOf)) + OUTER_GAP),
    );
  for (const item of relative)
    placements.set(item.id, { x: originX + item.x, y: originY + item.y });
  return placements;
}

// 枠の余白（16px）と名札（上に約 32px）に、枠どうしの間を足した幅。寄せたまとまりの周りに空ける。
const FRAME_CLEARANCE = 64;
// 重心から外へ探す 1 周ごとの幅と、探す周の数・1 周の向きの数。
const SEARCH_STEP = 120;
const SEARCH_RINGS = 40;
const SEARCH_DIRECTIONS = 16;

// フリーボードで人が選んだ付箋をグループにするとき、元の付箋の重心のあたりへ寄せて、
// 少しずらした小さいまとまりにする（AI の当てはめと同じ並べ方）。avoid は動かさない付箋
// （ほかのグループやグループに入っていない付箋）。枠がそれと重なるなら、重心から近い順に空いた所を探す。
export function gatherFreeBoardGroup(
  members: readonly LayoutNote[],
  avoid: readonly LayoutNote[],
): Map<string, { x: number; y: number }> {
  const placements = new Map<string, { x: number; y: number }>();
  if (members.length === 0) return placements;
  // 元の並びを保つよう、上から・左から順に詰める。
  const ordered = [...members].sort((a, b) => a.y - b.y || a.x - b.x);
  const block = scatterBlock(buildBlock(ordered));
  const centerX =
    members.reduce((sum, note) => sum + note.x + NOTE_WIDTH / 2, 0) /
    members.length;
  const centerY =
    members.reduce(
      (sum, note) =>
        sum + note.y + getNoteHeight(note.content, note.fontSize) / 2,
      0,
    ) / members.length;
  const limit = CANVAS_COORDINATE_LIMIT;
  const clamp = (value: number, size: number) =>
    Math.round(Math.max(-limit, Math.min(limit - size, value)));
  const originAt = (dx: number, dy: number) => ({
    x: clamp(centerX - block.width / 2 + dx, block.width),
    y: clamp(centerY - block.height / 2 + dy, block.height),
  });
  const rects = avoid.map((note) => ({
    left: note.x,
    top: note.y,
    right: note.x + NOTE_WIDTH,
    bottom: note.y + getNoteHeight(note.content, note.fontSize),
  }));
  const isFree = (origin: { x: number; y: number }) =>
    rects.every(
      (rect) =>
        rect.right <= origin.x - FRAME_CLEARANCE ||
        rect.left >= origin.x + block.width + FRAME_CLEARANCE ||
        rect.bottom <= origin.y - FRAME_CLEARANCE ||
        rect.top >= origin.y + block.height + FRAME_CLEARANCE,
    );
  const origin = (() => {
    const center = originAt(0, 0);
    if (isFree(center)) return center;
    for (let ring = 1; ring <= SEARCH_RINGS; ring++)
      for (let index = 0; index < SEARCH_DIRECTIONS; index++) {
        const angle = (index / SEARCH_DIRECTIONS) * Math.PI * 2;
        const candidate = originAt(
          Math.cos(angle) * ring * SEARCH_STEP,
          Math.sin(angle) * ring * SEARCH_STEP,
        );
        if (isFree(candidate)) return candidate;
      }
    // 近くに空きが無ければ、動かさない付箋の下へ置く。
    return {
      x: center.x,
      y: clamp(
        Math.max(...rects.map((rect) => rect.bottom)) + FRAME_CLEARANCE * 2,
        block.height,
      ),
    };
  })();
  for (const cell of block.cells)
    placements.set(cell.id, { x: origin.x + cell.dx, y: origin.y + cell.dy });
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
