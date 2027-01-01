import type { DotVoteKind, DotVoteSticker } from "@/contracts/room-protocol";
import {
  type Note,
  removeOneNoteVoteLocally,
  removeVoteStickerLocally,
  restoreVoteStickerLocally,
} from "./notes-reducer";

/** 返事を待っている自分の票の操作。 */
export type PendingVoteOperation = {
  id: string;
  noteId: string;
  stickerId?: string;
  kind: DotVoteKind;
  action: "add" | "remove" | "move";
  /** 貼った・移した後のシール。 */
  sticker?: DotVoteSticker;
  /** シールを移したときの、元の付箋。 */
  sourceNoteId?: string;
};

/** 最後にサーバーから届いた、付箋の票とシール。 */
export type ConfirmedVotes = Pick<Note, "dotVotes" | "dotVoteStickers">;

/**
 * noteIds の付箋の票を、最後にサーバーから届いた票に、返事を待つ自分の操作を重ねた物にする。
 * 断られた操作は pending から外して呼ぶと、ほかの端末や人の更新を巻き戻さずに取り消せる。
 */
export function applyPendingVotes(
  notes: Note[],
  confirmed: ReadonlyMap<string, ConfirmedVotes>,
  pending: readonly PendingVoteOperation[],
  noteIds: readonly (string | undefined)[],
): Note[] {
  const voted = pending.reduce(
    applyOperation,
    notes.map((note) => ({ ...note, ...confirmed.get(note.id) })),
  );
  const votes = new Map(
    voted.map(({ id, dotVotes, dotVoteStickers }) => [
      id,
      { dotVotes, dotVoteStickers },
    ]),
  );
  return notes.map((note) =>
    noteIds.includes(note.id) ? { ...note, ...votes.get(note.id) } : note,
  );
}

function applyOperation(notes: Note[], operation: PendingVoteOperation) {
  const { action, kind, noteId, sticker, stickerId } = operation;
  if (stickerId === undefined)
    return action === "remove"
      ? removeOneNoteVoteLocally(notes, noteId, kind).notes
      : notes;
  // 移す途中は、元と先の更新が別々に届く。どちらか片方だけが届いた間も 1 枚にする。
  let rest = removeVoteStickerLocally(notes, stickerId);
  while (rest.accepted) {
    notes = rest.notes;
    rest = removeVoteStickerLocally(notes, stickerId);
  }
  return action === "remove" || !sticker
    ? notes
    : restoreVoteStickerLocally(notes, noteId, sticker).notes;
}
