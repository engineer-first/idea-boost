import { z } from "zod";
import { AnswerMyRequestInputSchema } from "./ai-requests";
import { CARD_ANSWER_MAX, GraphCardIdSchema } from "./outcome-graph";
import { PRD_SECTION_BODY_MAX, PrdSectionKeySchema } from "./outcome-prd";
import {
  TOUCH_SCREEN_GUIDE,
  TouchWirePartSchema,
  TouchWireSchema,
} from "./touch-screen";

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
  // 形の検査は受け取った後に行う（崩れていても断らず、直せる所を返すため）。
  screen: z.unknown().optional(),
});
const screen = TouchWireSchema.optional().describe(
  `アイデアから頼まれたカード（get_card_context か依頼に screenGuide がある）だけ：盤面でそのまま押して試せる画面。${TOUCH_SCREEN_GUIDE}`,
);
/** AI に見せる道具の入力の形。受け取るときは、上の緩い形で受けてから検査する。 */
export const SubmitCardAnswerToolSchema = SubmitCardAnswerInputSchema.extend({
  screen,
});
/** 部品の直しで、一度に足せる部品の数。 */
export const TOUCH_ADD_MAX = 3;
export const TouchAddSchema = z.array(TouchWirePartSchema).max(TOUCH_ADD_MAX);
export const AnswerMyRequestToolSchema = AnswerMyRequestInputSchema.extend({
  screen,
  part: TouchWirePartSchema.optional().describe(
    "touch-edit の依頼：受け取った request.part を直した、部品の全体。id と component は変えない",
  ),
  add: TouchAddSchema.optional().describe(
    "touch-edit の依頼：頼まれたときだけ、部品の下に足す部品",
  ),
});
