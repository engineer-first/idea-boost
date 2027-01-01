import { z } from "zod";
import { RoomSetupSchema } from "./room-setup";

/** 1 人が残せる流れの数。ホームの一覧で選びきれる数にとどめる。 */
export const SAVED_ROOM_FLOWS_LIMIT = 10;
export const SAVED_ROOM_FLOW_NAME_MAX_LENGTH = 20;

// 本人だけが見る呼び名。1 行の短い名前だけにする。
export const SavedRoomFlowNameSchema = z
  .string()
  .trim()
  .min(1, "名前を入力してください。")
  .max(
    SAVED_ROOM_FLOW_NAME_MAX_LENGTH,
    `名前は${SAVED_ROOM_FLOW_NAME_MAX_LENGTH}文字以内で入力してください。`,
  )
  // biome-ignore lint/suspicious/noControlCharactersInRegex: 改行・制御文字を名前に入れない
  .regex(/^[^\u0000-\u001f\u007f]*$/, "名前は 1 行で入力してください。");

// 本人が名前をつけて残した流れ（ホームの「自分でカスタム」）。持ち主は返さない。
export const SavedRoomFlowSchema = z.strictObject({
  id: z.guid(),
  name: SavedRoomFlowNameSchema,
  setup: RoomSetupSchema,
  /** 残した日時（epoch ms）。 */
  createdAt: z.number().int(),
});
export type SavedRoomFlow = z.infer<typeof SavedRoomFlowSchema>;

export const SavedRoomFlowsResponseSchema = z.strictObject({
  flows: z.array(SavedRoomFlowSchema).max(SAVED_ROOM_FLOWS_LIMIT),
});
export type SavedRoomFlowsResponse = z.infer<
  typeof SavedRoomFlowsResponseSchema
>;

// 持ち主と流れの ID はサーバーが決める。送るのは名前と設定一式、操作した本人の確認、操作の見分けだけ。
export const SaveRoomFlowInputSchema = z.strictObject({
  expectedPrincipal: z.guid(),
  /** 応答を失って押し直した操作を、同じ操作と見分ける値。公開の前から開いていた画面は送らない。 */
  operationId: z.guid().optional(),
  name: SavedRoomFlowNameSchema,
  setup: RoomSetupSchema,
});
export type SaveRoomFlowInput = z.infer<typeof SaveRoomFlowInputSchema>;

export const DeleteSavedRoomFlowInputSchema = z.strictObject({
  expectedPrincipal: z.guid(),
  id: z.guid(),
});
export type DeleteSavedRoomFlowInput = z.infer<
  typeof DeleteSavedRoomFlowInputSchema
>;
