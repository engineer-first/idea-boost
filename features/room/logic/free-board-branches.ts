import {
  CANVAS_COORDINATE_LIMIT,
  getNoteHeight,
  NOTE_WIDTH,
} from "@/contracts/board";
import {
  BOARD_BRANCH_GAP_X,
  type BoardBranch,
  type BoardBranchSide,
  descendantsOf,
  wouldCreateCycle,
} from "@/contracts/board-branch";
import { FREE_BOARD_GAP } from "@/contracts/free-board-placement";

type BranchNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
};

/** 計測に送る、使った枝の道具の種類。 */
export type BranchToolAction =
  | "grow"
  | "connect"
  | "disconnect"
  | "arrange"
  | "reorder"
  | "collapse"
  | "expand";

export type BranchActions = {
  /** 枝を伸ばせる親の付箋。 */
  grow: string | null;
  /** 親との枝を外せる子の付箋。 */
  disconnect: string | null;
  /** 子の枝を並べ直せる親の付箋。 */
  arrange: string | null;
  /** 2 枚を枝でつなぐとき、左の付箋を親にする。 */
  connect: { parentId: string; childId: string } | null;
};

const NONE: BranchActions = {
  grow: null,
  disconnect: null,
  arrange: null,
  connect: null,
};

/** 選んだ付箋に出す枝の操作。1 枚なら伸ばす・外す・並べ直す、2 枚ならつなぐ。 */
export function branchActionsFor(
  selected: readonly { id: string; x: number; y: number }[],
  branches: readonly BoardBranch[],
): BranchActions {
  if (selected.length === 1) {
    const id = selected[0].id;
    return {
      grow: id,
      disconnect: branches.some((b) => b.childId === id) ? id : null,
      arrange: branches.some((b) => b.parentId === id) ? id : null,
      connect: null,
    };
  }
  if (selected.length === 2) {
    // 枝は左から右へ伸ばすので、左の付箋（同じなら上）を親にする。
    const [parent, child] = [...selected].sort(
      (a, b) => a.x - b.x || a.y - b.y,
    );
    const already = branches.some(
      (b) => b.parentId === parent.id && b.childId === child.id,
    );
    return {
      ...NONE,
      connect:
        already || wouldCreateCycle(branches, parent.id, child.id)
          ? null
          : { parentId: parent.id, childId: child.id },
    };
  }
  return NONE;
}

/** たたんだ付箋の子孫。たたんだ人の画面でだけ隠す（ほかの人の板は変えない）。 */
export function hiddenByCollapse(
  branches: readonly BoardBranch[],
  collapsed: ReadonlySet<string>,
): Set<string> {
  const hidden = new Set<string>();
  for (const id of collapsed)
    for (const descendant of descendantsOf(branches, id))
      hidden.add(descendant);
  return hidden;
}

/**
 * 枝を並べ直す。親は動かさず、子を親の右に今の上からの順で積み、孫はさらに右へ置く。
 * 押したときだけ動かし、並べた後も付箋はいつでも動かせる（木の形に固定しない）。
 */
const clamp = (value: number) =>
  Math.min(CANVAS_COORDINATE_LIMIT, Math.max(-CANVAS_COORDINATE_LIMIT, value));

export function arrangeBranch(
  rootId: string,
  notes: readonly BranchNote[],
  branches: readonly BoardBranch[],
): { id: string; x: number; y: number }[] {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const root = byId.get(rootId);
  if (!root) return [];
  const childrenOf = (id: string) =>
    branches
      .filter((b) => b.parentId === id)
      .map((b) => byId.get(b.childId))
      .filter((note): note is BranchNote => note !== undefined)
      .sort((a, b) => a.y - b.y || a.x - b.x);
  const positions: { id: string; x: number; y: number }[] = [];
  const seen = new Set([rootId]);
  // 付箋を置き、その枝全体が使う高さを返す。
  const place = (note: BranchNote, x: number, y: number): number => {
    if (note.id !== rootId)
      positions.push({ id: note.id, x: clamp(x), y: clamp(y) });
    const height = getNoteHeight(note.content, note.fontSize);
    let cursor = y;
    let placed = false;
    for (const child of childrenOf(note.id)) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      cursor +=
        place(child, x + NOTE_WIDTH + BOARD_BRANCH_GAP_X, cursor) +
        FREE_BOARD_GAP;
      placed = true;
    }
    return placed ? Math.max(height, cursor - FREE_BOARD_GAP - y) : height;
  };
  place(root, root.x, root.y);
  return positions;
}

/**
 * 付箋から子へ枝が伸びる向き。根のすぐ下の枝が根の左（left にある）なら、その先はみな左。
 * それ以外は右。輪になった枝では止める。
 */
export function sidesOf(
  branches: readonly BoardBranch[],
  left: ReadonlySet<string> | undefined,
): (childId: string) => BoardBranchSide {
  const parentOf = new Map(branches.map((b) => [b.childId, b.parentId]));
  const known = new Map<string, BoardBranchSide>();
  return (childId) => {
    const cached = known.get(childId);
    if (cached) return cached;
    if (!left || left.size === 0) return "right";
    let current = childId;
    const seen = new Set<string>();
    // 根のすぐ下の付箋までさかのぼる。
    while (!seen.has(current)) {
      seen.add(current);
      const parent = parentOf.get(current);
      if (parent === undefined || !parentOf.has(parent)) break;
      current = parent;
    }
    const side: BoardBranchSide = left.has(current) ? "left" : "right";
    known.set(childId, side);
    return side;
  };
}
