import { z } from "zod";
import { FeedbackKindSchema } from "./feedback";
import { OutcomeDateSchema } from "./shared-outcomes";

// 管理画面の概要と書き出しは、共有成果の一覧と同じく「最終利用日（日本時間）」で期間を区切る。
// 保持期間（180日）より長い期間は指定させない。
export const ADMIN_PERIOD_MAX_DAYS = 180;
// 書き出しは1回あたりこの件数まで。超える場合は期間を分けてもらう。
export const ADMIN_EXPORT_LIMIT = 200;
// 期限が近い成果として数える日数。書き出しや確認を促すために使う。
export const ADMIN_EXPIRING_SOON_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;
export const AdminPeriodSchema = z
  .object({
    from: OutcomeDateSchema.refine(
      (value) => value !== "",
      "開始日を指定してください。",
    ),
    to: OutcomeDateSchema.refine(
      (value) => value !== "",
      "終了日を指定してください。",
    ),
  })
  .refine(({ from, to }) => from <= to, {
    error: "終了日は開始日以降にしてください。",
    path: ["to"],
  })
  .refine(
    ({ from, to }) =>
      Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) <
      ADMIN_PERIOD_MAX_DAYS * DAY_MS,
    {
      error: `期間は${ADMIN_PERIOD_MAX_DAYS}日以内にしてください。`,
      path: ["from"],
    },
  );
export type AdminPeriod = z.infer<typeof AdminPeriodSchema>;

export const AdminExportFormatSchema = z.enum(["csv", "markdown"]);
export type AdminExportFormat = z.infer<typeof AdminExportFormatSchema>;
export const AdminExportQuerySchema = AdminPeriodSchema.and(
  z.object({ format: AdminExportFormatSchema }),
);

export const AdminPermissionsSchema = z.object({
  readSharedOutcomes: z.boolean(),
  readFeedback: z.boolean(),
  manageAccess: z.boolean(),
});
export type AdminPermissions = z.infer<typeof AdminPermissionsSchema>;

const Count = z.int().nonnegative();
// 個人の投票先や参加者の氏名など、保存していない・個人に結びつく値は含めない。
export const AdminUsageSchema = z.object({
  rooms: Count,
  // アイデアまで決めたルーム（3つ目の決定がある）。
  decidedRooms: Count,
  // 参加人数を記録しているルームだけの合計と件数。平均は画面で出す。
  participants: Count,
  roomsWithParticipants: Count,
  // 日本時間。曜日は日曜=0。ルームの最初の進行記録の時刻、なければ最終利用の時刻で数える。
  byWeekday: z.array(Count).length(7),
  byHour: z.array(Count).length(24),
  // 期間に関係なく、あと ADMIN_EXPIRING_SOON_DAYS 日以内に消える成果の件数。
  expiringSoon: Count,
});
export type AdminUsage = z.infer<typeof AdminUsageSchema>;

export const AdminFeedbackSummarySchema = z.object({
  total: Count,
  byKind: z.record(FeedbackKindSchema, Count),
});
export type AdminFeedbackSummary = z.infer<typeof AdminFeedbackSummarySchema>;

// 管理画面が自分の権限と環境の設定に合わせて表示を変えるための値。本文は含まない。
export const AdminContextSchema = z.object({
  permissions: AdminPermissionsSchema,
  outcomeContent: z.boolean(),
  // 共有成果を残す日数（OUTCOME_RETENTION_DAYS）。0 は会が終わってから 24 時間。
  retentionDays: z.int().nonnegative(),
});
export type AdminContext = z.infer<typeof AdminContextSchema>;

export const AdminOverviewSchema = z.object({
  permissions: AdminPermissionsSchema,
  // false: 専用環境の設定で運営が成果の本文を読まない（OPERATOR_OUTCOME_ACCESS=disabled）。
  // 件数と時間帯は数えられるが、決定・参加人数・書き出し・一覧は使えない。
  outcomeContent: z.boolean(),
  // 権限がない項目は null にし、値そのものを返さない。
  usage: AdminUsageSchema.nullable(),
  feedback: AdminFeedbackSummarySchema.nullable(),
});
export type AdminOverview = z.infer<typeof AdminOverviewSchema>;
