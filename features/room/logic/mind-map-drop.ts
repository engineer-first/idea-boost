import {
  ancestorsOf,
  type BoardBranch,
  type BoardBranchSide,
  descendantsOf,
} from "@/contracts/board-branch";
import { MIND_MAP_GAP_X, MIND_MAP_GAP_Y } from "./mind-map-layout";

/** 盤面に描いている付箋の位置と大きさ（掴んでいる付箋は掴んだ位置）。 */
export type DropBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** 掴んだ付箋を離したときにすること。何もしない（元の場所へ戻る）ときは null。 */
export type MindMapDropIntent =
  | {
      kind: "reorder";
      parentId: string;
      childId: string;
      /** この兄弟の前へ入れる。null は最後。 */
      beforeChildId: string | null;
      /** 根の反対側へ運んだときの、運んだ先の向き。同じ側のままなら無い。 */
      side?: BoardBranchSide;
      /** 入る所に引く線（盤面の座標）。 */
      line: { x: number; y: number; width: number };
    }
  | {
      kind: "connect";
      parentId: string;
      childId: string;
      /** つなぐ先の付箋の右端（左へ伸ばす付箋なら左端）から、掴んだ付箋へ引く線。 */
      from: { x: number; y: number };
      to: { x: number; y: number };
      /** つなぐ先が左へ伸ばす付箋なら left。 */
      side?: BoardBranchSide;
    };

// 並んだ列からこれより横へ出すと、並べ替えではなく別の付箋へのつなぎ直しを探す。
export const MIND_MAP_COLUMN_SLACK = 50;
// 付箋のまわりのこの幅までに掴んだ付箋の真ん中が入れば、その付箋に寄せたとみなす。
export const MIND_MAP_DROP_REACH = 24;

const centerOf = (box: DropBox) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/**
 * マインドマップで掴んでいる付箋を、今離したら何をするか。
 * - 兄弟の並びの中（横は列から MIND_MAP_COLUMN_SLACK まで、縦は並びの端から同じだけ）で動かしたら、
 *   兄弟のあいだへの並べ替え。
 * - 列から横へ出して別の付箋に寄せたら、その付箋の子へつなぎ直す（根の付箋も同じ）。
 * - それ以外（何もない所・自分の子孫・今の親・今と同じ順）は何もせず、元の場所へ戻る。
 * `slots` は掴む前に並んでいた位置（子の付箋だけ）。枝の並びの順が兄弟の順。
 */
export function mindMapDropIntent({
  boxes,
  slots,
  branches,
  draggedId,
  left,
}: {
  boxes: readonly DropBox[];
  slots: ReadonlyMap<string, { x: number; y: number }>;
  branches: readonly BoardBranch[];
  draggedId: string;
  /** 根の左へ伸ばした枝の子。 */
  left?: ReadonlySet<string>;
}): MindMapDropIntent | null {
  const byId = new Map(boxes.map((box) => [box.id, box]));
  const dragged = byId.get(draggedId);
  if (!dragged) return null;
  const parentId = branches.find(
    (branch) => branch.childId === draggedId,
  )?.parentId;
  const slot = slots.get(draggedId);
  const held = centerOf(dragged);
  // 根のすぐ下の枝は、根の左右で別の並び。真ん中を根の真ん中の反対側へ運んだら、反対側の並びへ入れる。
  const parentBox = parentId === undefined ? undefined : byId.get(parentId);
  const rootChild =
    parentBox !== undefined &&
    !branches.some((branch) => branch.childId === parentId);
  const sideOf = (id: string): BoardBranchSide =>
    left?.has(id) ? "left" : "right";
  const crossed: BoardBranchSide | null =
    rootChild && parentBox
      ? held.x < centerOf(parentBox).x
        ? sideOf(draggedId) === "left"
          ? null
          : "left"
        : sideOf(draggedId) === "right"
          ? null
          : "right"
      : null;
  if (crossed && parentBox && parentId !== undefined) {
    const across = branches
      .filter(
        (branch) =>
          branch.parentId === parentId &&
          branch.childId !== draggedId &&
          sideOf(branch.childId) === crossed,
      )
      .flatMap((branch) => {
        const sibling = byId.get(branch.childId);
        return sibling ? [sibling] : [];
      });
    // 反対側の列の近く（並べ替えと同じ幅）か、近くに付箋の無い所なら、反対側の並びへ入れる。
    const columnX =
      crossed === "left"
        ? parentBox.x - MIND_MAP_GAP_X - dragged.width
        : parentBox.x + parentBox.width + MIND_MAP_GAP_X;
    const top = Math.min(parentBox.y, ...across.map((box) => box.y));
    const bottom = Math.max(
      parentBox.y + parentBox.height,
      ...across.map((box) => box.y + box.height),
    );
    const inColumn =
      Math.abs(dragged.x - columnX) <= MIND_MAP_COLUMN_SLACK &&
      held.y >= top - MIND_MAP_COLUMN_SLACK &&
      held.y <= bottom + MIND_MAP_COLUMN_SLACK;
    const excludedHere = new Set([
      draggedId,
      parentId,
      ...descendantsOf(branches, draggedId),
    ]);
    if (inColumn || !nearestBox(boxes, held, excludedHere))
      return crossIntoColumn({
        side: crossed,
        parent: parentBox,
        parentId,
        draggedId,
        dragged,
        siblings: across,
      });
  }

  const siblingIds = branches
    .filter((branch) => branch.parentId === parentId)
    .map((branch) => branch.childId)
    .filter((id) => !rootChild || sideOf(id) === sideOf(draggedId));
  const siblings = siblingIds
    .filter((id) => id !== draggedId)
    .flatMap((id) => {
      const sibling = byId.get(id);
      return sibling ? [sibling] : [];
    });
  // 兄弟の並び（掴む前の自分の場所を含む）の上下の端。ここから上下に離れたら、並べ替えではない。
  const columnTop = Math.min(
    slot?.y ?? held.y,
    ...siblings.map((sibling) => sibling.y),
  );
  const columnBottom = Math.max(
    (slot?.y ?? held.y) + dragged.height,
    ...siblings.map((sibling) => sibling.y + sibling.height),
  );
  if (
    parentId !== undefined &&
    slot &&
    Math.abs(dragged.x - slot.x) <= MIND_MAP_COLUMN_SLACK &&
    held.y >= columnTop - MIND_MAP_COLUMN_SLACK &&
    held.y <= columnBottom + MIND_MAP_COLUMN_SLACK
  ) {
    const before = siblings.find((sibling) => centerOf(sibling).y > held.y);
    const beforeChildId = before?.id ?? null;
    const currentNext = siblingIds[siblingIds.indexOf(draggedId) + 1] ?? null;
    if (beforeChildId === currentNext) return null;
    const last = siblings.at(-1);
    return {
      kind: "reorder",
      parentId,
      childId: draggedId,
      beforeChildId,
      line: {
        x: slot.x,
        y: before
          ? before.y - MIND_MAP_GAP_Y / 2
          : last
            ? last.y + last.height + MIND_MAP_GAP_Y / 2
            : slot.y,
        width: Math.max(dragged.width, ...siblings.map((box) => box.width)),
      },
    };
  }

  const excluded = new Set([
    draggedId,
    ...descendantsOf(branches, draggedId),
    ...(parentId === undefined ? [] : [parentId]),
  ]);
  const target = nearestBox(boxes, held, excluded);
  if (!target) return null;
  // つないだ子が伸びる向き。根へつなぐなら、根の左端より左で離したときだけ左。
  // ほかの付箋へなら、その付箋の枝の向き。
  const targetIsRoot = !branches.some((branch) => branch.childId === target.id);
  const side: BoardBranchSide = targetIsRoot
    ? held.x < target.x
      ? "left"
      : "right"
    : rootSideOf(branches, left, target.id);
  return {
    kind: "connect",
    parentId: target.id,
    childId: draggedId,
    from: {
      x: side === "left" ? target.x : target.x + target.width,
      y: target.y + target.height / 2,
    },
    to: {
      x: side === "left" ? dragged.x + dragged.width : dragged.x,
      y: held.y,
    },
    ...(side === "left" ? { side } : {}),
  };
}

/** 根のすぐ下の付箋までさかのぼって、その枝が根の左右のどちらにあるか。 */
function rootSideOf(
  branches: readonly BoardBranch[],
  left: ReadonlySet<string> | undefined,
  noteId: string,
): BoardBranchSide {
  const parentOf = new Map(branches.map((b) => [b.childId, b.parentId]));
  let current = noteId;
  const seen = new Set<string>();
  while (!seen.has(current)) {
    seen.add(current);
    const parent = parentOf.get(current);
    if (parent === undefined || !parentOf.has(parent)) break;
    current = parent;
  }
  return left?.has(current) ? "left" : "right";
}

/** 根の反対側の並びの、掴んだ付箋の高さに入れる並べ替え。 */
function crossIntoColumn({
  side,
  parent,
  parentId,
  draggedId,
  dragged,
  siblings,
}: {
  side: BoardBranchSide;
  parent: DropBox;
  parentId: string;
  draggedId: string;
  dragged: DropBox;
  siblings: readonly DropBox[];
}): MindMapDropIntent {
  const held = centerOf(dragged);
  const before = siblings.find((sibling) => centerOf(sibling).y > held.y);
  const last = siblings.at(-1);
  const width = Math.max(dragged.width, ...siblings.map((box) => box.width));
  return {
    kind: "reorder",
    parentId,
    childId: draggedId,
    beforeChildId: before?.id ?? null,
    side,
    line: {
      x:
        side === "left"
          ? parent.x - MIND_MAP_GAP_X - width
          : parent.x + parent.width + MIND_MAP_GAP_X,
      y: before
        ? before.y - MIND_MAP_GAP_Y / 2
        : last
          ? last.y + last.height + MIND_MAP_GAP_Y / 2
          : centerOf(parent).y,
      width,
    },
  };
}

/** 点のまわり（付箋の縁から MIND_MAP_DROP_REACH まで）に入る付箋のうち、真ん中がいちばん近いもの。 */
function nearestBox(
  boxes: readonly DropBox[],
  point: { x: number; y: number },
  excluded: ReadonlySet<string>,
): DropBox | null {
  let target: DropBox | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const box of boxes) {
    if (excluded.has(box.id)) continue;
    if (
      point.x < box.x - MIND_MAP_DROP_REACH ||
      point.x > box.x + box.width + MIND_MAP_DROP_REACH ||
      point.y < box.y - MIND_MAP_DROP_REACH ||
      point.y > box.y + box.height + MIND_MAP_DROP_REACH
    )
      continue;
    const center = centerOf(box);
    const distance = Math.hypot(center.x - point.x, center.y - point.y);
    if (distance < nearest) {
      nearest = distance;
      target = box;
    }
  }
  return target;
}

/**
 * 付箋の＋から線を引いて離したとき、子としてつなぐ付箋。指した所のまわりの付箋のうち近いもの。
 * 自分・自分の先祖（つなぐと輪になる）・もうつながっている子は選ばない。
 */
export function mindMapLinkTarget({
  boxes,
  branches,
  sourceId,
  point,
}: {
  boxes: readonly DropBox[];
  branches: readonly BoardBranch[];
  sourceId: string;
  point: { x: number; y: number };
}): string | null {
  const excluded = new Set([
    sourceId,
    ...ancestorsOf(branches, sourceId),
    ...branches
      .filter((branch) => branch.parentId === sourceId)
      .map((branch) => branch.childId),
  ]);
  return nearestBox(boxes, point, excluded)?.id ?? null;
}
