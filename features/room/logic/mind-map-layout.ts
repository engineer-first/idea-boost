import { useMemo } from "react";
import {
  CANVAS_COORDINATE_LIMIT,
  getNoteHeight,
  NOTE_WIDTH,
} from "@/contracts/board";
import {
  BOARD_BRANCH_GAP_X,
  type BoardBranch,
  descendantsOf,
} from "@/contracts/board-branch";
import type { NoteStyle } from "@/contracts/note-style";
import { bubbleNoteSize } from "@/features/notes";

/** 盤面に描く付箋の位置と大きさ。 */
type LayoutBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

// 子は親の右端からこれだけ離して置き、となりの枝とはこれだけあける。
export const MIND_MAP_GAP_X = BOARD_BRANCH_GAP_X;
export const MIND_MAP_GAP_Y = 16;

const clamp = (value: number) =>
  Math.min(CANVAS_COORDINATE_LIMIT, Math.max(-CANVAS_COORDINATE_LIMIT, value));

/**
 * マインドマップの付箋の位置を、枝の形から決める。根（親のない付箋）は動かさず、子は親の右に
 * 上から枝の並びの順で積み、親がちょうど子の並びの真ん中に来るように置く。
 * `left` にある根の子は根の左へ並べ、その子孫も左へ伸ばす（左右それぞれの並びの真ん中に根が来る）。
 * 置き場所は保存しない（板の上の位置は誰が見ても枝の形から同じに決まる）。返すのは動かす付箋だけ。
 * `last` の付箋（書きかけ）は、元の位置にかかわらず兄弟の最後に並べる。
 */
export function layoutMindMap(
  boxes: readonly LayoutBox[],
  branches: readonly BoardBranch[],
  { last, left }: { last?: string; left?: ReadonlySet<string> } = {},
): Map<string, { x: number; y: number }> {
  const byId = new Map(boxes.map((box) => [box.id, box]));
  const childrenOf = new Map<string, LayoutBox[]>();
  const hasParent = new Set<string>();
  for (const { parentId, childId } of branches) {
    const child = byId.get(childId);
    if (!child || !byId.has(parentId)) continue;
    hasParent.add(childId);
    childrenOf.set(parentId, [...(childrenOf.get(parentId) ?? []), child]);
  }
  // 兄弟の順は枝の並びの順（RoomDO が決めて全員に同じ順で配る）。書きかけだけは最後に置く。
  for (const children of childrenOf.values())
    children.sort((a, b) => Number(a.id === last) - Number(b.id === last));

  // 枝全体が使う高さ。輪になった枝は一度しか数えない。
  const spans = new Map<string, number>();
  const visiting = new Set<string>();
  const spanOf = (box: LayoutBox): number => {
    const known = spans.get(box.id);
    if (known !== undefined) return known;
    visiting.add(box.id);
    const children = (childrenOf.get(box.id) ?? []).filter(
      (child) => !visiting.has(child.id),
    );
    visiting.delete(box.id);
    const span = Math.max(box.height, columnSpan(children));
    spans.set(box.id, span);
    return span;
  };
  const columnSpan = (children: readonly LayoutBox[]) =>
    children.reduce(
      (sum, child, index) =>
        sum + spanOf(child) + (index === 0 ? 0 : MIND_MAP_GAP_Y),
      0,
    );

  const positions = new Map<string, { x: number; y: number }>();
  const placed = new Set<string>();
  // 子の列を、親の右（toLeft なら左）に、親の真ん中の高さを真ん中にして積む。
  const placeColumn = (
    parent: LayoutBox,
    x: number,
    centerY: number,
    column: readonly LayoutBox[],
    toLeft: boolean,
  ) => {
    const children = column.filter((child) => !placed.has(child.id));
    if (children.length === 0) return;
    let top = centerY - columnSpan(children) / 2;
    for (const child of children) {
      if (placed.has(child.id)) continue;
      const span = spanOf(child);
      const childCenter = top + span / 2;
      const childX = toLeft
        ? x - MIND_MAP_GAP_X - child.width
        : x + parent.width + MIND_MAP_GAP_X;
      positions.set(child.id, {
        x: clamp(childX),
        y: clamp(childCenter - child.height / 2),
      });
      placed.add(child.id);
      placeColumn(
        child,
        childX,
        childCenter,
        childrenOf.get(child.id) ?? [],
        toLeft,
      );
      top += span + MIND_MAP_GAP_Y;
    }
  };
  for (const box of boxes) {
    if (hasParent.has(box.id) || !childrenOf.has(box.id)) continue;
    placed.add(box.id);
    const children = childrenOf.get(box.id) ?? [];
    const center = box.y + box.height / 2;
    placeColumn(
      box,
      box.x,
      center,
      children.filter((child) => !left?.has(child.id)),
      false,
    );
    placeColumn(
      box,
      box.x,
      center,
      children.filter((child) => left?.has(child.id)),
      true,
    );
  }
  return positions;
}

/**
 * 掴んでいる付箋を掴んだ位置に置き、その子孫も同じだけずらす（枝ごと持ち運ぶ）。
 * `positions` は掴む前の場所。そこに無い付箋は動かさない。ほかの付箋は並びのまま。
 */
export function followMovingNotes(
  positions: ReadonlyMap<string, { x: number; y: number }>,
  held: ReadonlyMap<string, { x: number; y: number }>,
  branches: readonly BoardBranch[],
): ReadonlyMap<string, { x: number; y: number }> {
  let next: Map<string, { x: number; y: number }> | null = null;
  for (const [id, at] of held) {
    const slot = positions.get(id);
    if (!slot) continue;
    next ??= new Map(positions);
    const dx = at.x - slot.x;
    const dy = at.y - slot.y;
    next.set(id, at);
    for (const descendant of descendantsOf(branches, id)) {
      const position = positions.get(descendant);
      if (position)
        next.set(descendant, {
          x: clamp(position.x + dx),
          y: clamp(position.y + dy),
        });
    }
  }
  return next ?? positions;
}

/** 並べた位置を付箋に当てる。動かない付箋（と、何も動かないときの配列）はそのまま返す。 */
export function applyMindMapLayout<
  T extends { id: string; x: number; y: number },
>(notes: T[], positions: ReadonlyMap<string, { x: number; y: number }>): T[] {
  if (positions.size === 0) return notes;
  let changed = false;
  const next = notes.map((note) => {
    const position = positions.get(note.id);
    if (!position || (position.x === note.x && position.y === note.y))
      return note;
    changed = true;
    return { ...note, x: position.x, y: position.y };
  });
  return changed ? next : notes;
}

/** 盤面に描く付箋の大きさ（吹き出しは本文で幅も変わる）。 */
export function boardNoteSize(
  note: { content: string; fontSize: number },
  noteStyle: NoteStyle,
): { width: number; height: number } {
  return noteStyle === "bubble"
    ? bubbleNoteSize(note.content, note.fontSize, { bottomSpace: 8 })
    : { width: NOTE_WIDTH, height: getNoteHeight(note.content, note.fontSize) };
}

/**
 * 枝の形で自動に並べる部屋では、板の付箋を並べた位置に置き換える。並べない部屋はそのまま返す。
 * 置き換えるのは描く位置だけで、保存した位置は変えない。
 */
export function useMindMapNotes<
  T extends {
    id: string;
    x: number;
    y: number;
    content: string;
    fontSize: number;
  },
>(
  notes: T[],
  branches: readonly BoardBranch[],
  {
    on,
    noteStyle,
    left,
  }: { on: boolean; noteStyle: NoteStyle; left?: ReadonlySet<string> },
): T[] {
  return useMemo(() => {
    if (!on || branches.length === 0) return notes;
    const positions = layoutMindMap(
      notes.map((note) => ({
        id: note.id,
        x: note.x,
        y: note.y,
        ...boardNoteSize(note, noteStyle),
      })),
      branches,
      { left },
    );
    return applyMindMapLayout(notes, positions);
  }, [notes, branches, on, noteStyle, left]);
}
