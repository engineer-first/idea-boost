import { z } from "zod";

// 共有成果・進行記録・完了ルームを消した記録（D1 data_deletion_records）。
// 何を・いつ・なぜ消したかと、即時削除をした運営だけを持ち、本文や参加者は持たない。
export const DATA_DELETION_TARGET_LABELS = {
  shared_outcome: "共有成果",
  progress_history: "進行記録",
  completed_room: "完了ルームの見返し",
} as const;
export const DATA_DELETION_CAUSE_LABELS = {
  expired: "保存期間の終了",
  requested: "管理者による削除",
} as const;

export const DataDeletionRecordSchema = z.object({
  id: z.int().positive(),
  roomId: z.string(),
  // 共有成果の一覧・詳細と同じ表示 ID（「ルーム #440D0CB2」）。表示 ID を持たない前からの記録は null。
  roomDisplayId: z.string().nullable(),
  target: z.enum(["shared_outcome", "progress_history", "completed_room"]),
  cause: z.enum(["expired", "requested"]),
  // 即時削除をした人。期限切れは null。メールは今の users から引き、退会済みなら ID だけ。
  requestedBy: z.string().nullable(),
  requestedByEmail: z.string().nullable(),
  deletedAt: z.number(),
});
export type DataDeletionRecord = z.infer<typeof DataDeletionRecordSchema>;

export const DataDeletionListSchema = z.object({
  records: z.array(DataDeletionRecordSchema),
  nextCursor: z.int().positive().nullable(),
});
export type DataDeletionList = z.infer<typeof DataDeletionListSchema>;

export const DataDeletionQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
});
