import { z } from "zod";
import { IdeaMapSettingsSchema } from "./idea-map-settings";
import { NoteColorSchema } from "./room-protocol";

export const CompletedSceneKindSchema = z.enum([
  "problem-grouping",
  "problem-decision",
  "question-decision",
  "idea-mapping",
  "idea-decision",
]);
export type CompletedSceneKind = z.infer<typeof CompletedSceneKindSchema>;
export const CompletedDecisionSchema = z.object({
  phase: z.int().min(1).max(3),
  noteId: z.string(),
  content: z.string(),
});
export const CompletedSceneSchema = z.object({
  kind: CompletedSceneKindSchema,
  recordedAt: z.number().nullable(),
  status: z.enum(["saved", "pending", "failed", "missing", "before-recording"]),
});
export const CompletedRoomSummarySchema = z.object({
  roomId: z.guid(),
  // ルームのテーマ（ルーム名）。未設定なら欠落。
  theme: z.string().optional(),
  idea: z.string(),
  completedAt: z.number(),
  expiresAt: z.number(),
});
export const CompletedRoomSchema = CompletedRoomSummarySchema.extend({
  // 決めたアイデア（3）は必ずある。課題（1）・問い（2）は流れに沿って決めた部屋だけにある
  // （フリーボードから進んだ部屋は決めたアイデアだけ）。
  decisions: z
    .array(CompletedDecisionSchema)
    .min(1)
    .max(3)
    .refine(
      (decisions) =>
        decisions.some((decision) => decision.phase === 3) &&
        new Set(decisions.map((decision) => decision.phase)).size ===
          decisions.length,
      "決めたアイデアと、重ならないフェーズの確定内容が必要です。",
    ),
  // 部屋が通った場面だけ（流れに沿った部屋は 5 つ、フリーボードから進んだ部屋はアイデアの決定だけ）。
  scenes: z.array(CompletedSceneSchema).min(1).max(5),
  // 1 人（AI の席は数えない）で完了した部屋。見出しで「チーム」と言わない（ADR 0037）。
  // 欠落は 2 人以上か、人数を残す前に完了した部屋。
  solo: z.literal(true).optional(),
});
export const CompletedRoomsResponseSchema = z.object({
  rooms: z.array(CompletedRoomSummarySchema),
  nextCursor: z.string().nullable(),
});
export const CompletedBoardSchema = z.object({
  kind: CompletedSceneKindSchema,
  recordedAt: z.number(),
  phase: z.int().min(1).max(3),
  notes: z.array(
    z.object({
      id: z.string(),
      content: z.string(),
      x: z.number(),
      y: z.number(),
      color: NoteColorSchema,
      fontSize: z.number(),
      stackOrder: z.number(),
      excluded: z.boolean(),
    }),
  ),
  groups: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      noteIds: z.array(z.string()),
    }),
  ),
  ideaMapSizeLevel: z.number(),
  // 見返す盤面の描き方。map は 2 軸マップ、board は書いた場所のままの板
  // （課題・問いのフェーズと、フリーボードから決めた部屋）。欠落は旧サーバーで、フェーズ 3 なら map として読む。
  layout: z.enum(["map", "board"]).optional(),
  // 開始待ちで決めた2軸の軸の名前と背景。欠落は旧サーバーで、既定の軸として読む。
  ideaMapSettings: IdeaMapSettingsSchema.optional(),
  decisions: z.array(CompletedDecisionSchema),
});
export type CompletedRoomSummary = z.infer<typeof CompletedRoomSummarySchema>;
export type CompletedRoom = z.infer<typeof CompletedRoomSchema>;
export type CompletedRoomsResponse = z.infer<
  typeof CompletedRoomsResponseSchema
>;
export type CompletedScene = z.infer<typeof CompletedSceneSchema>;
export type CompletedBoard = z.infer<typeof CompletedBoardSchema>;
export const CompletedBoardResponseSchema = z.object({
  scene: CompletedSceneSchema,
  board: CompletedBoardSchema.nullable(),
});
export type CompletedBoardResponse = z.infer<
  typeof CompletedBoardResponseSchema
>;
// 管理者が消した完了ルームを、閲覧できた本人が開いたときの応答（410）。
// 消した日時だけを返し、消した人・本文は返さない。閲覧できなかった人には 404 のまま。
export const COMPLETED_ROOM_DELETED_REASON = "deleted_by_admin";
export const CompletedRoomDeletedSchema = z.strictObject({
  error: z.string(),
  reason: z.literal(COMPLETED_ROOM_DELETED_REASON),
  deletedAt: z.number(),
});
export type CompletedRoomDeleted = z.infer<typeof CompletedRoomDeletedSchema>;
export const CompletedRoomsCursorSchema = z.object({
  completedAt: z.int().nonnegative(),
  roomId: z.guid(),
});
export const LeaveOutcomeAccessSchema = z.enum(["retain", "discard"]);
export type LeaveOutcomeAccess = z.infer<typeof LeaveOutcomeAccessSchema>;
export const LeaveRoomRequestSchema = z.object({
  // discard は旧クライアント互換で受け取り、本人退出では常に保持する。
  outcomeAccess: LeaveOutcomeAccessSchema.default("retain").transform(
    () => "retain" as const,
  ),
  intent: z.enum(["self", "disband"]).optional(),
  expectedHostRevision: z.int().nonnegative().optional(),
});
