// 付箋のコメント（ADR 0070）を書く・消す。書けるのは書く・共有のステップ以外（contracts の canCommentAt）で、
// 全員の板に出ている今のフェーズの付箋だけ。届けるのは付箋の更新（note:updated）で、付箋と同じ相手に
// 受け取る人ごとの形で届く（可視性は付箋の配信と同じ visibleTo を通る）。
// 盤面の操作（タイマー・決定後の固定）には数えない。決めた後に「これはこういうこと」と書き添えられる。
import {
  canCommentAt,
  NOTE_COMMENTS_PER_NOTE_MAX,
} from "../../contracts/note-comment";
import { notePhaseOf } from "../../contracts/phase";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import {
  countNoteComments,
  deleteNoteComment,
  findNoteComment,
  insertNoteComment,
  pruneOrphanNoteComments,
} from "./note-comment-store";
import {
  broadcastNoteUpdated,
  findNote,
  requireNoteInCurrentPhase,
} from "./notes";
import { getPhase } from "./phase-store";

function canComment(ctx: HandlerCtx): boolean {
  return (
    ctx.authorizeMutation?.() !== false &&
    isMember(ctx.sql, ctx.userId) &&
    canCommentAt(getPhase(ctx.sql))
  );
}

export const noteCommentHandlers: MessageHandlers<
  "note:comment:add" | "note:comment:delete"
> = {
  "note:comment:add": (ctx, message) => {
    if (!canComment(ctx)) {
      replyForbidden(ctx);
      return;
    }
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    // 書いた本人だけの付箋には、本人も書き添えない（全員の板に出してから）。
    if (row.visibility !== "shared") {
      replyForbidden(ctx);
      return;
    }
    // 同じ ID の送り直しは増やさず、先に書かれたコメントも書き換えない。
    if (findNoteComment(ctx.sql, message.commentId)) return;
    if (countNoteComments(ctx.sql, row.id) >= NOTE_COMMENTS_PER_NOTE_MAX) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        kind: "failure",
        message: `1 枚の付箋に書けるコメントは ${NOTE_COMMENTS_PER_NOTE_MAX} 件までです。`,
      });
      return;
    }
    pruneOrphanNoteComments(ctx.sql);
    insertNoteComment(ctx.sql, {
      id: message.commentId,
      note_id: row.id,
      author_id: ctx.userId,
      body: message.body,
      created_at: Date.now(),
    });
    broadcastNoteUpdated(ctx.sql, ctx.broadcaster, row);
  },

  // 消せるのは自分が書いたコメントだけ。ほかの人のコメントは、付箋を書いた人でも消せない。
  // 無いコメント・ほかの人のコメント・今のフェーズでない付箋や書いた本人だけに戻った付箋のコメントは、
  // 同じ返事で断る（見えない付箋の中身を変えさせず、付箋が今どうなっているかも返事で分けない）。
  "note:comment:delete": (ctx, message) => {
    const comment = findNoteComment(ctx.sql, message.commentId);
    const row = comment ? findNote(ctx.sql, comment.note_id) : null;
    if (
      !canComment(ctx) ||
      !comment ||
      comment.author_id !== ctx.userId ||
      !row ||
      row.visibility !== "shared" ||
      row.phase !== notePhaseOf(getPhase(ctx.sql))
    ) {
      replyForbidden(ctx);
      return;
    }
    deleteNoteComment(ctx.sql, comment.id);
    broadcastNoteUpdated(ctx.sql, ctx.broadcaster, row);
  },
};
