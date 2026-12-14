import { z } from "zod";
import { STEP_KINDS } from "./room-flow";
import { DotVoteKindSchema, NOTE_CONTENT_MAX_LENGTH } from "./room-protocol";

/**
 * 参加者が自分の AI（MCP でつないだもの）を、進行中のルームへ参加者として入れる道具の境界（ADR 0055）。
 * AI の席は 1 人 1 ルームに 1 つ。AI が見るのは、ルームのテーマと、盤面に共有された付箋と AI 自身の付箋だけで、
 * 書き手の名前・ほかの人の個人の付箋は渡さない。AI はステップを進めない・決めない・付箋を動かさない。
 */

/** 1 ルームに入れる AI の席の数。 */
export const AI_SEATS_PER_ROOM = 5;
/** AI の席が 1 つの書くステップで書ける付箋の数。 */
export const AI_NOTES_PER_STEP = 5;
/** 人が先：AI が書き始めるまでに、席の持ち主（いなければ誰か 1 人）がそのステップで書く付箋の数。 */
export const AI_HUMAN_NOTES_FIRST = 3;
/** 1 つの席が道具を呼べる回数（読む・待つを含む）。80 分の流れを 10 秒おきに読んでも足りる数。 */
export const AI_SEAT_CALL_LIMIT = 1500;
/** 待つ道具が、ステップが変わらなくても返すまでの秒数。 */
export const AI_WAIT_MAX_SECONDS = 25;
/** AI に渡す付箋の数の上限（新しい順に切る）。 */
export const AI_VIEW_NOTES_MAX = 200;

const inviteCode = z
  .string()
  .max(20)
  .describe(
    "招待コード（6 文字）。利用者がゲストとして入ったルームなど、利用者のアカウントで参加していないルームに入るときだけ渡す",
  );
const roomId = z.guid().describe("join_room で得たルームの ID");

export const JoinRoomInputSchema = z.strictObject({
  inviteCode: inviteCode.optional(),
});
export const ReadRoomInputSchema = z.strictObject({
  roomId,
  wait: z
    .boolean()
    .optional()
    .describe(
      `true なら、AI のすることが無いとき、またはこのステップで書いた・票を入れた後は、ステップが変わるか AI のすることが変わるまで最大 ${AI_WAIT_MAX_SECONDS} 秒待ってから返す`,
    ),
});
export const WriteNoteInputSchema = z.strictObject({
  roomId,
  content: z
    .string()
    .trim()
    .min(1)
    .max(NOTE_CONTENT_MAX_LENGTH)
    .describe("付箋の本文。短く 1 つのことだけ（目安 40 字）。名前は書かない"),
});
export const VoteInputSchema = z.strictObject({
  roomId,
  noteId: z.guid().describe("read_room で得た付箋の ID（AI 自身の付箋は不可）"),
  kind: DotVoteKindSchema.describe(
    "subjective はイチオシ（1 票）、objective はいいね（3 票。同じ付箋に重ねてよい）",
  ),
});

export const AiActionSchema = z.enum(["write", "vote", "wait", "done"]);
export type AiAction = z.infer<typeof AiActionSchema>;

/** AI に渡す付箋。書き手は「AI 自身か」だけ。名前・作者の ID は入れない。 */
export const AiViewNoteSchema = z.strictObject({
  id: z.guid(),
  content: z.string(),
  mine: z.boolean(),
  /** 決定の候補から外れた付箋。 */
  excluded: z.boolean(),
  /** AI 自身が入れた票（投票のステップだけ）。 */
  myVotes: z
    .strictObject({ subjective: z.int(), objective: z.int() })
    .optional(),
});
export type AiViewNote = z.infer<typeof AiViewNoteSchema>;

export const AiRoomViewSchema = z.strictObject({
  roomId: z.guid(),
  phaseRevision: z.int().nonnegative(),
  status: z.enum(["lobby", "step", "free", "completed"]),
  /** ルームのテーマ（ルーム名）。付けていなければ無い。個人で書く間は人の付箋が見えないので、何について書くかをここで知る。 */
  theme: z.string().optional(),
  /** 今のフェーズ（1 課題・2 問い・3 アイデア）。ステップ中だけ。 */
  phase: z.int().min(1).max(3).nullable(),
  stepKind: z.enum(STEP_KINDS).nullable(),
  stepLabel: z.string(),
  /** タイマーの残り秒数。動いていなければ null。 */
  remainingSeconds: z.int().nonnegative().nullable(),
  action: AiActionSchema,
  /** action の説明（人が先で待つ理由、上限など）。 */
  guide: z.string(),
  /** 前のフェーズで決めた課題・問い（決めた本文だけ）。 */
  decided: z.strictObject({
    issue: z.string().optional(),
    question: z.string().optional(),
  }),
  notes: z.array(AiViewNoteSchema),
  write: z
    .strictObject({
      written: z.int().nonnegative(),
      limit: z.int().nonnegative(),
      /** あと何枚、人が書けば AI が書けるか。0 なら書ける。 */
      waitingForHumanNotes: z.int().nonnegative(),
    })
    .optional(),
  vote: z
    .strictObject({
      subjectiveLeft: z.int().nonnegative(),
      objectiveLeft: z.int().nonnegative(),
    })
    .optional(),
  /** 次に read_room を呼ぶまでの目安の秒数。done では 0。 */
  nextReadSeconds: z.int().nonnegative(),
});
export type AiRoomView = z.infer<typeof AiRoomViewSchema>;

/** RoomDO が AI の操作に返す結果。理由は AI に渡す文（日本語）。 */
export type AiSeatResult<T> =
  | { kind: "ok"; value: T }
  | { kind: "refused"; reason: string };
