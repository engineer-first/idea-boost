import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { ProtocolNote } from "@/contracts/room-protocol";
import {
  getIdeaMapWorldNotePosition,
  IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
  type IdeaMapWorldRect,
} from "./idea-value-feasibility-map";

/**
 * 発表で新しく出た付箋を探す。前に無かった共有の付箋のうち、ほかの人が出した最後の 1 枚。
 * 自分が出した付箋では、出した本人の視点を動かさない。
 */
export function findNewlyPresentedNote(
  knownIds: ReadonlySet<string>,
  notes: readonly ProtocolNote[],
  currentUserId: string | undefined,
): ProtocolNote | null {
  let found: ProtocolNote | null = null;
  for (const note of notes) {
    if (knownIds.has(note.id)) continue;
    if (note.visibility !== "shared" || note.authorId === currentUserId)
      continue;
    found = note;
  }
  return found;
}

/** 2 軸マップの上の付箋の中心（盤面の座標）。描画と同じく、マップ面に収めた位置で返す。 */
export function ideaMapNoteWorldCenter(
  note: Pick<ProtocolNote, "x" | "y" | "content" | "fontSize">,
  plane: IdeaMapWorldRect,
): { x: number; y: number } {
  const height = getNoteHeight(note.content, note.fontSize);
  const { left, top } = getIdeaMapWorldNotePosition(
    { value: note.y, feasibility: note.x },
    height,
    plane,
  );
  return {
    x: plane.x + left + NOTE_WIDTH / 2,
    y:
      plane.y +
      top +
      Math.min(IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT, Math.max(0, height)) / 2,
  };
}
