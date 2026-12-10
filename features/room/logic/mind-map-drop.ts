import {
  ancestorsOf,
  type BoardBranch,
  descendantsOf,
} from "@/contracts/board-branch";
import { MIND_MAP_GAP_Y } from "./mind-map-layout";

/** 盤面に描いている付箋の位置と大きさ（掴んでいる付箋は掴んだ位置）。 */
type DropBox = {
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
      /** 入る所に引く線（盤面の座標）。 */
      line: { x: number; y: number; width: number };
    }
  | {
      kind: "connect";
      parentId: string;
      childId: string;
      /** つなぐ先の付箋の右端から、掴んだ付箋の左端へ引く線。 */
      from: { x: number; y: number };
      to: { x: number; y: number };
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
}: {
  boxes: readonly DropBox[];
  slots: ReadonlyMap<string, { x: number; y: number }>;
  branches: readonly BoardBranch[];
  draggedId: string;
}): MindMapDropIntent | null {
  const byId = new Map(boxes.map((box) => [box.id, box]));
  const dragged = byId.get(draggedId);
  if (!dragged) return null;
  const parentId = branches.find(
    (branch) => branch.childId === draggedId,
  )?.parentId;
  const slot = slots.get(draggedId);
  const held = centerOf(dragged);

  const siblingIds = branches
    .filter((branch) => branch.parentId === parentId)
    .map((branch) => branch.childId);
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
  return {
    kind: "connect",
    parentId: target.id,
    childId: draggedId,
    from: { x: target.x + target.width, y: target.y + target.height / 2 },
    to: { x: dragged.x, y: held.y },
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
