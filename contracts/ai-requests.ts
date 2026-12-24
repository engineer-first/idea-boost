import { z } from "zod";
import { CARD_ANSWER_MAX } from "./outcome-graph";
import { PRD_SECTION_BODY_MAX, PrdSectionKeySchema } from "./outcome-prd";
import { STITCH_PROMPT_DRAFT_MAX } from "./stitch-prompt";

/**
 * 続きのキャンバスから、本人がつないだ自分の AI に頼む依頼（ADR 0057）。
 * 依頼は続きのルームの RoomDO に残り、頼んだ本人の AI だけが待ち受けの道具（MCP）で受け取って答える。
 * Idea Boost 側の AI では答えを作らない。答えた依頼は消さず、作り直さない。
 */
export const AI_REQUEST_MESSAGE_MAX = 1000;
export const AI_REQUEST_REPLY_MAX = 1000;
/** 1 人がためておける、まだ答えの無い依頼の数。 */
export const AI_REQUEST_OPEN_MAX = 3;
/** 画面に返す、本人の依頼の数（新しい順）。 */
export const AI_REQUEST_LIST_MAX = 30;
/** 待ち受けの道具が、この長さのあいだ呼ばれていなければ「つながっていない」とみなす。 */
export const AI_LISTENER_ACTIVE_MS = 60_000;
/** AI が受け取ってから答えないまま、この長さがたつと、次の待ち受けに渡し直す（届かなかった・途中で止まった）。 */
export const AI_REQUEST_WORKING_MS = 10 * 60_000;

export const AiRequestIdSchema = z.guid();

export const AiRequestStatusSchema = z.enum([
  // 頼んだ。AI がまだ受け取っていない。
  "waiting",
  // AI が受け取った。答えを書いている。
  "working",
  "answered",
  // 頼んだ人が「やめる」を押した。
  "canceled",
]);
export type AiRequestStatus = z.infer<typeof AiRequestStatusSchema>;

const Message = z.string().trim().max(AI_REQUEST_MESSAGE_MAX);

const requestBase = {
  id: AiRequestIdSchema,
  status: AiRequestStatusSchema,
  /** AI のひとこと（何をしたか）。答えるまでは null。 */
  reply: z.string().max(AI_REQUEST_REPLY_MAX).nullable(),
  createdAt: z.number().int().nonnegative(),
};

export const AiRequestSchema = z.discriminatedUnion("kind", [
  /** 依頼文の雛形の壁打ち。本人の下書きを AI が整えて、欄に入れる。 */
  z.strictObject({
    kind: z.literal("stitch-prompt"),
    message: Message.min(1),
    /** 頼んだときの本人の下書き。AI の答えが入っても、ここへ戻せる。 */
    before: z.string().max(STITCH_PROMPT_DRAFT_MAX),
    /** AI が整えた依頼文。答えるまでは null。 */
    after: z.string().max(STITCH_PROMPT_DRAFT_MAX).nullable(),
    ...requestBase,
  }),
  /** PRD の節の続き。AI は成果の PRD のその節へ書く（版は残る）。 */
  z.strictObject({
    kind: z.literal("prd-section"),
    message: Message,
    section: PrdSectionKeySchema,
    ...requestBase,
  }),
]);
export type AiRequest = z.infer<typeof AiRequestSchema>;

/** 本人にだけ返す、自分の依頼と、自分の AI が待ち受けているか。 */
export const AiRequestsStateSchema = z.strictObject({
  requests: z.array(AiRequestSchema).max(AI_REQUEST_LIST_MAX),
  /** 待ち受けの道具が最後に呼ばれてから、つながっているとみなす残りの長さ。0 はつながっていない。 */
  listeningForMs: z.number().int().nonnegative(),
});
export type AiRequestsState = z.infer<typeof AiRequestsStateSchema>;

/** 画面から送る依頼。雛形の壁打ちは今の下書きを添える（保存を待たずに、見ている文を AI に渡す）。 */
export const AiRequestCreateSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("stitch-prompt"),
    message: Message.min(1),
    draft: z.string().max(STITCH_PROMPT_DRAFT_MAX),
  }),
  z.strictObject({
    kind: z.literal("prd-section"),
    message: Message,
    section: PrdSectionKeySchema,
  }),
]);
export type AiRequestCreate = z.infer<typeof AiRequestCreateSchema>;

// MCP の道具の入力。roomId は成果（完了ルーム）の ID で、ほかの道具と同じ。
const roomId = z
  .guid()
  .describe(
    "成果（完了ルーム）の ID。待ち受けを始める 1 行か list_my_rooms で得る",
  );
export const WAIT_SECONDS_DEFAULT = 230;
export const WAIT_SECONDS_MAX = 840;
export const WaitForMyRequestsInputSchema = z.strictObject({
  roomId,
  maxWaitSeconds: z
    .int()
    .min(1)
    .max(WAIT_SECONDS_MAX)
    .optional()
    .describe(
      `依頼が来なければ返るまでの秒数（既定 ${WAIT_SECONDS_DEFAULT}）。返ったら、すぐにもう一度呼んで待ち続ける`,
    ),
});
export const AnswerMyRequestInputSchema = z.strictObject({
  roomId,
  requestId: AiRequestIdSchema.describe(
    "wait_for_my_requests で受け取った依頼の ID",
  ),
  reply: z
    .string()
    .trim()
    .min(1)
    .max(AI_REQUEST_REPLY_MAX)
    .describe("何をしたかを、頼んだ人に向けて 1〜2 文で"),
  draft: z
    .string()
    .trim()
    .min(1)
    .max(STITCH_PROMPT_DRAFT_MAX)
    .optional()
    .describe("stitch-prompt の依頼：整えた依頼文の全文。欄にそのまま入る"),
  body: z
    .string()
    .max(PRD_SECTION_BODY_MAX)
    .optional()
    .describe(
      "prd-section の依頼：節の新しい本文の全文（今の本文を活かして続きを書く）。Markdown 可。前の版は残る",
    ),
  revision: z
    .int()
    .nonnegative()
    .optional()
    .describe(
      "prd-section の依頼：受け取った section.revision。重なれば保存せず最新を返す",
    ),
  answer: z
    .string()
    .trim()
    .min(1)
    .max(CARD_ANSWER_MAX)
    .optional()
    .describe(
      "card の依頼：カードの指示への回答（Markdown 可）。入れた後は書き換えられない",
    ),
  // 形の検査は受け取った後に行う（崩れていても依頼ごと断らず、直せる所を返すため）。
  screen: z.unknown().optional(),
  part: z.unknown().optional(),
  add: z.unknown().optional(),
  model: z.string().max(100).optional(),
});
