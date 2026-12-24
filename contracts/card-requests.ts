import { z } from "zod";
import {
  AI_REQUEST_LIST_MAX,
  AI_REQUEST_MESSAGE_MAX,
  AI_REQUEST_REPLY_MAX,
  AiRequestIdSchema,
  AiRequestStatusSchema,
} from "./ai-requests";
import { PRD_SECTION_BODY_MAX } from "./outcome-prd";
import { TouchIdSchema } from "./touch-screen";
import { TOUCH_OPS_MAX, TouchOpSchema } from "./touch-screen-ops";

/**
 * 続きのキャンバスのカードについて、本人がつないだ自分の AI に頼む依頼（ADR 0075）。
 * card はグラフのカードの指示への答え、touch-edit は触れる画面案の選んだ部品の直し。
 * 依頼文の雛形と企画書の依頼（ai-requests）とは別の表に持ち、前の版へ戻しても互いに詰まらない。
 */
const Message = z.string().trim().min(1).max(AI_REQUEST_MESSAGE_MAX);

const requestBase = {
  id: AiRequestIdSchema,
  cardId: z.guid(),
  status: AiRequestStatusSchema,
  /** AI のひとこと。答えるまでは null。 */
  reply: z.string().max(AI_REQUEST_REPLY_MAX).nullable(),
  createdAt: z.number().int().nonnegative(),
};
export const CardRequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("card"), ...requestBase }),
  z.object({
    kind: z.literal("touch-edit"),
    partId: TouchIdSchema,
    message: Message,
    /** AI の直しを取り消す操作。直しが 1 つも入らなかったら空。 */
    undo: z.array(TouchOpSchema).max(TOUCH_OPS_MAX),
    ...requestBase,
  }),
]);
export type CardRequest = z.infer<typeof CardRequestSchema>;

/** 本人にだけ返す、カードの依頼（新しい順）。読めない 1 件は、それだけを落とす。 */
export const CardRequestsSchema = z
  .array(z.unknown())
  .max(AI_REQUEST_LIST_MAX)
  .transform((items) =>
    items.flatMap((item) => {
      const parsed = CardRequestSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }),
  );

export const CardRequestCreateSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("card"), cardId: z.guid() }),
  z.strictObject({
    kind: z.literal("touch-edit"),
    cardId: z.guid(),
    partId: TouchIdSchema,
    message: Message,
  }),
]);
export type CardRequestCreate = z.infer<typeof CardRequestCreateSchema>;

/** 画面案を企画書の「画面と流れ」に入れる。text は見出しから始まる 1 かたまり。 */
export const TouchPrdInputSchema = z.strictObject({
  text: z.string().trim().min(1).max(PRD_SECTION_BODY_MAX),
});
export const TouchPrdResultSchema = z.object({
  /** added 足した／updated 前に入れた文を今の形にした／kept もう入っている（人が直した文は変えない）／full 入りきらない */
  result: z.enum(["added", "updated", "kept", "full"]),
});
export type TouchPrdResult = z.infer<typeof TouchPrdResultSchema>["result"];
