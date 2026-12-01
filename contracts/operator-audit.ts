import { z } from "zod";
import { PERMISSIONS } from "./access";

// 運営の閲覧記録（監査ログ）。誰が・いつ・何に対して操作したかだけを残し、
// 成果や意見の本文、検索語は記録しない。
// 記録を持つのは 1 年。共有成果（最長 180 日）より長く、成果が消えた後も
// 「誰が見たか」を確かめられるようにする。毎時の cron が期限切れを消す。
export const OPERATOR_AUDIT_RETENTION_DAYS = 365;
export const OPERATOR_AUDIT_RETENTION_MS =
  OPERATOR_AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export const OPERATOR_AUDIT_ACTIONS = {
  listSharedOutcomes: "shared_outcomes:list",
  readSharedOutcome: "shared_outcomes:read",
  readProgressHistory: "progress_history:read",
  grantPermission: "access:grant",
  revokePermission: "access:revoke",
  listFeedback: "feedback:list",
} as const;
export const OperatorAuditActionSchema = z.enum([
  OPERATOR_AUDIT_ACTIONS.listSharedOutcomes,
  OPERATOR_AUDIT_ACTIONS.readSharedOutcome,
  OPERATOR_AUDIT_ACTIONS.readProgressHistory,
  OPERATOR_AUDIT_ACTIONS.grantPermission,
  OPERATOR_AUDIT_ACTIONS.revokePermission,
  OPERATOR_AUDIT_ACTIONS.listFeedback,
]);
export type OperatorAuditAction = z.infer<typeof OperatorAuditActionSchema>;

export const OperatorAuditEntrySchema = z.object({
  id: z.number().int(),
  action: OperatorAuditActionSchema,
  actorUserId: z.string(),
  // 操作した時点のメール。運営者が退会しても、保持期間のあいだは誰の操作か分かる。
  actorEmail: z.string().nullable(),
  roomId: z.string().nullable(),
  // 共有成果の一覧・詳細と同じ表示 ID。ルームを対象にしない記録と、前からの記録は null。
  roomDisplayId: z.string().nullable(),
  permission: z
    .enum([
      PERMISSIONS.readFeedback,
      PERMISSIONS.readSharedOutcomes,
      PERMISSIONS.manageSharedOutcomesAccess,
    ])
    .nullable(),
  targetUserId: z.string().nullable(),
  targetEmail: z.string().nullable(),
  createdAt: z.number().int(),
});
export type OperatorAuditEntry = z.infer<typeof OperatorAuditEntrySchema>;

export const OperatorAuditListSchema = z.object({
  entries: z.array(OperatorAuditEntrySchema),
  nextCursor: z.number().int().nullable(),
});
export type OperatorAuditList = z.infer<typeof OperatorAuditListSchema>;

export const OperatorAuditQuerySchema = z.strictObject({
  cursor: z.coerce.number().int().positive().optional(),
});
