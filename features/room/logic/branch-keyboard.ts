// 枝の付箋をキーボードだけでたどる・足すための計算。
// ← 親、→ いちばん上の子、↑・↓ 同じ親の兄弟。枝の先が無い向きは、その向きの近い付箋へ移る。
// 足す付箋（書きかけ）は、サーバーが子を置く所（placeBranchChild）と同じ所に出す。
import { getNoteHeight } from "@/contracts/board";
import { type BoardBranch, placeBranchChild } from "@/contracts/board-branch";

export type BranchNavigationKey =
  | "ArrowUp"
  | "ArrowDown"
  | "ArrowLeft"
  | "ArrowRight";

type BranchNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
};

export type BranchDraftPlace = { parentId: string; x: number; y: number };

function childrenOf(
  parentId: string,
  byId: ReadonlyMap<string, BranchNote>,
  branches: readonly BoardBranch[],
): BranchNote[] {
  return branches
    .filter((branch) => branch.parentId === parentId)
    .map((branch) => byId.get(branch.childId))
    .filter((note): note is BranchNote => note !== undefined)
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/** 矢印キーで次に選ぶ付箋。どこへも移れなければ null。 */
export function branchNavigationTarget(
  selectedId: string,
  key: BranchNavigationKey,
  notes: readonly BranchNote[],
  branches: readonly BoardBranch[],
): string | null {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const current = byId.get(selectedId);
  if (!current) return null;
  const parentId = branches.find(
    (branch) => branch.childId === selectedId,
  )?.parentId;
  if (key === "ArrowLeft" && parentId !== undefined && byId.has(parentId))
    return parentId;
  if (key === "ArrowRight") {
    const first = childrenOf(selectedId, byId, branches)[0];
    if (first) return first.id;
  }
  if ((key === "ArrowUp" || key === "ArrowDown") && parentId !== undefined) {
    const siblings = childrenOf(parentId, byId, branches);
    const index = siblings.findIndex((note) => note.id === selectedId);
    const next = siblings[index + (key === "ArrowUp" ? -1 : 1)];
    if (index >= 0 && next) return next.id;
  }
  return nearestInDirection(current, key, notes);
}

// その向きの、横へのずれが進む距離より小さい（45 度の扇の中の）付箋で、いちばん近いもの。
function nearestInDirection(
  from: BranchNote,
  key: BranchNavigationKey,
  notes: readonly BranchNote[],
): string | null {
  let best: { id: string; distance: number } | null = null;
  for (const note of notes) {
    if (note.id === from.id) continue;
    const dx = note.x - from.x;
    const dy = note.y - from.y;
    const forward =
      key === "ArrowRight"
        ? dx
        : key === "ArrowLeft"
          ? -dx
          : key === "ArrowDown"
            ? dy
            : -dy;
    const sideways = key === "ArrowRight" || key === "ArrowLeft" ? dy : dx;
    if (forward <= 0 || Math.abs(sideways) > forward) continue;
    const distance = Math.hypot(dx, dy);
    if (best === null || distance < best.distance)
      best = { id: note.id, distance };
  }
  return best?.id ?? null;
}

/**
 * 足す付箋（書きかけ）の親と置き場所。child は選んだ付箋の子、sibling は同じ親の子
 * （親の無い付箋では子）。板に無い付箋からは作らない。
 */
export function branchDraftFor(
  kind: "child" | "sibling",
  selectedId: string,
  notes: readonly BranchNote[],
  branches: readonly BoardBranch[],
): BranchDraftPlace | null {
  const byId = new Map(notes.map((note) => [note.id, note]));
  if (!byId.has(selectedId)) return null;
  const parentOfSelected = branches.find(
    (branch) => branch.childId === selectedId,
  )?.parentId;
  const parentId =
    kind === "sibling" &&
    parentOfSelected !== undefined &&
    byId.has(parentOfSelected)
      ? parentOfSelected
      : selectedId;
  const parent = byId.get(parentId);
  if (!parent) return null;
  const position = placeBranchChild(
    parent,
    notes.map((note) => ({
      x: note.x,
      y: note.y,
      height: getNoteHeight(note.content, note.fontSize),
    })),
  );
  return { parentId, ...position };
}
