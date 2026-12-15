// 付箋のコメント（ADR 0068）。全員の板に出ている付箋へ、補足・説明・足したい内容を書き添える。
// 誰が書いたかは境界に流さない。受け取る本人が書いたコメントにだけ mine を付け、
// 自分のコメントを消す操作に使う。書き手の ID は RoomDO の行だけが持つ。
import { z } from "zod";
import { type RoomPhase, stepKindOf } from "./phase";

export const NOTE_COMMENT_MAX_LENGTH = 300;
// 1 枚の付箋に付けられる件数。付箋の更新と一緒に全件を配るので、配る量をここで抑える。
export const NOTE_COMMENTS_PER_NOTE_MAX = 50;

// 書くメッセージの本文。前後の空白を落とし、空と上限を超える本文を拒む。
export const NoteCommentBodySchema = z
  .string()
  .trim()
  .min(1)
  .max(NOTE_COMMENT_MAX_LENGTH);

// 付箋に載せて配る形。書き手を足せないよう strict にする。
export const NoteCommentSchema = z.strictObject({
  id: z.guid(),
  body: z.string().min(1).max(NOTE_COMMENT_MAX_LENGTH),
  createdAt: z.string(),
  // 受け取る本人が書いたコメントにだけ付く。
  mine: z.literal(true).optional(),
});
export type NoteComment = z.infer<typeof NoteCommentSchema>;

// コメントを書ける・消せる所。書く（個人）と共有のステップ以外で、位置でなくステップの種類で決める
// （ADR 0045）。フリーボードはいつでも書ける。読むのはどこでもできる。
export function canCommentAt(phase: RoomPhase): boolean {
  if (phase.kind === "free") return true;
  const kind = stepKindOf(phase);
  return (
    kind === "group" || kind === "vote" || kind === "map" || kind === "decide"
  );
}
