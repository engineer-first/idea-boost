// フリーボードの枝。付箋（親）から付箋（子）へ伸びる線で、子は親を 1 つだけ持つ（木の形）。
// 枝は線を描くだけで、付箋の位置は縛らない（付箋はいつでも動かせる）。
import { z } from "zod";
import { CANVAS_COORDINATE_LIMIT, NOTE_HEIGHT, NOTE_WIDTH } from "./board";
import { FREE_BOARD_GAP, overlapsFreeBoardNote } from "./free-board-placement";

export const BoardBranchSchema = z.strictObject({
  parentId: z.guid(),
  childId: z.guid(),
});
export type BoardBranch = z.infer<typeof BoardBranchSchema>;

// 根（親のない付箋）から出る枝を、根の左右のどちらへ伸ばすか（マインドマップ）。
// 向きは根のすぐ下の枝だけが持ち、その先の枝は同じ向きへ伸びる。持たない枝は右（前からのマップは右のまま）。
export const BoardBranchSideSchema = z.enum(["left", "right"]);
export type BoardBranchSide = z.infer<typeof BoardBranchSideSchema>;

// 枝を伸ばしたとき、子の付箋を親の右のどれだけ先に置くか。
export const BOARD_BRANCH_GAP_X = 72;
// 重ならない所を探して下へずらす回数の上限（板に出せる付箋の枚数より多くしておく）。
const MAX_SLIDES = 400;

/**
 * 枝を伸ばした子の付箋の置き場所。親の右（side が left なら左）の、親と同じ高さから始め、
 * そこにある付箋（前に伸ばした子やほかの付箋）と重ならない所まで下へずらす。
 */
export function placeBranchChild(
  parent: { x: number; y: number },
  existing: readonly { x: number; y: number; height?: number }[],
  side: BoardBranchSide = "right",
): { x: number; y: number } {
  const clamp = (value: number) =>
    Math.min(
      CANVAS_COORDINATE_LIMIT,
      Math.max(-CANVAS_COORDINATE_LIMIT, value),
    );
  const x = clamp(
    side === "left"
      ? parent.x - NOTE_WIDTH - BOARD_BRANCH_GAP_X
      : parent.x + NOTE_WIDTH + BOARD_BRANCH_GAP_X,
  );
  let y = parent.y;
  for (let i = 0; i < MAX_SLIDES; i++) {
    const blocker = existing.filter((note) =>
      overlapsFreeBoardNote(x, y, note),
    );
    if (blocker.length === 0) break;
    y =
      Math.max(
        ...blocker.map((note) => note.y + (note.height ?? NOTE_HEIGHT)),
      ) + FREE_BOARD_GAP;
  }
  return { x, y: clamp(y) };
}

/** 子から親へたどった先祖の id（近い順）。壊れた輪があっても止まる。 */
export function ancestorsOf(
  branches: readonly BoardBranch[],
  noteId: string,
): string[] {
  const parentOf = new Map(branches.map((b) => [b.childId, b.parentId]));
  const result: string[] = [];
  const seen = new Set([noteId]);
  let current = parentOf.get(noteId);
  while (current !== undefined && !seen.has(current)) {
    result.push(current);
    seen.add(current);
    current = parentOf.get(current);
  }
  return result;
}

/** parent → child の枝を足すと輪になるか（自分自身へつなぐ場合も含む）。 */
export function wouldCreateCycle(
  branches: readonly BoardBranch[],
  parentId: string,
  childId: string,
): boolean {
  return (
    parentId === childId || ancestorsOf(branches, parentId).includes(childId)
  );
}

/** 子孫の id（幅優先）。たたむときに隠す付箋。 */
export function descendantsOf(
  branches: readonly BoardBranch[],
  noteId: string,
): string[] {
  const children = new Map<string, string[]>();
  for (const branch of branches)
    children.set(branch.parentId, [
      ...(children.get(branch.parentId) ?? []),
      branch.childId,
    ]);
  const result: string[] = [];
  const seen = new Set([noteId]);
  const queue = [...(children.get(noteId) ?? [])];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    queue.push(...(children.get(id) ?? []));
  }
  return result;
}
