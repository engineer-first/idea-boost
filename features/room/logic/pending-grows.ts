import type { ProtocolNote } from "@/contracts/room-protocol";

/** 枝の先へ伸ばすと送って、返事を待っている文。 */
export type PendingGrow = { content: string };

/**
 * つなぎ直した板で、返事を待っていた文が付箋になっていたらその id を、なっていなければ null を、
 * 待っていた順に返す。切れる前に届いていた付箋は数えず、同じ文は 1 枚ずつ当てる。
 */
export function savedGrowNoteIds(
  grows: readonly PendingGrow[],
  notes: readonly Pick<ProtocolNote, "id" | "authorId" | "content">[],
  userId: string,
  receivedNoteIds: ReadonlySet<string>,
): (string | null)[] {
  const arrived = notes.filter(
    (note) => note.authorId === userId && !receivedNoteIds.has(note.id),
  );
  return grows.map(({ content }) => {
    const index = arrived.findIndex(
      (note) => note.content.trim() === content.trim(),
    );
    return index < 0 ? null : arrived.splice(index, 1)[0].id;
  });
}
