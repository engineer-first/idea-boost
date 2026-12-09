import { z } from "zod";
import { CARD_ANSWER_MAX, GraphCardIdSchema } from "./outcome-graph";
import { PRD_SECTION_BODY_MAX, PrdSectionKeySchema } from "./outcome-prd";

/**
 * 参加者が自分の AI（Claude のカスタムコネクタなど）から Idea Boost の成果を読み、PRD の下書きを書くための
 * MCP の道具の入力。道具は本人がログインして許可した範囲（本人が閲覧できる完了ルーム）だけを扱う。
 */
export const MCP_PROTOCOL_VERSIONS = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;
/** 一覧で返す完了ルームの数。 */
export const MCP_ROOMS_LIMIT = 20;

export const ListMyRoomsInputSchema = z.strictObject({});
export const GetPrdContextInputSchema = z.strictObject({
  roomId: z.guid().describe("list_my_rooms で得た完了ルームの ID"),
});
export const SavePrdDraftInputSchema = z.strictObject({
  roomId: z.guid().describe("list_my_rooms で得た完了ルームの ID"),
  section: PrdSectionKeySchema.describe("書く節"),
  revision: z
    .int()
    .nonnegative()
    .describe(
      "get_prd_context で読んだその節の revision。重なれば保存せず最新を返す",
    ),
  body: z
    .string()
    .max(PRD_SECTION_BODY_MAX)
    .describe(
      "節の本文（Markdown）。見出し #〜###・箇条書き -・番号 1.・ToDo - [ ]・引用 >・コード ```・区切り線 ---・太字 **・表（| 見出し | … | の次に | --- | … |）は、画面でもその形で見える。前の版は Idea Boost に残る",
    ),
});

const roomId = z.guid().describe("list_my_rooms で得た完了ルームの ID");
const cardId = GraphCardIdSchema.describe(
  "list_waiting_cards で得たカードの ID、または利用者が伝えたカードの ID",
);
export const ListWaitingCardsInputSchema = z.strictObject({ roomId });
export const GetCardContextInputSchema = z.strictObject({ roomId, cardId });
export const SubmitCardAnswerInputSchema = z.strictObject({
  roomId,
  cardId,
  answer: z
    .string()
    .trim()
    .min(1)
    .max(CARD_ANSWER_MAX)
    .describe(
      "カードの指示への回答（Markdown 可）。入れた後は書き換えられない",
    ),
  model: z
    .string()
    .max(100)
    .optional()
    .describe("回答を作ったモデルの名前（分かれば）"),
});

export type GetPrdContextInput = z.infer<typeof GetPrdContextInputSchema>;
export type SavePrdDraftInput = z.infer<typeof SavePrdDraftInputSchema>;
