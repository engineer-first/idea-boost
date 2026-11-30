import type { Permission } from "@/contracts/access";
import {
  OPERATOR_AUDIT_RETENTION_DAYS,
  type OperatorAuditAction,
} from "@/contracts/operator-audit";

export const OPERATOR_AUDIT_ACTION_LABELS: Record<OperatorAuditAction, string> =
  {
    "shared_outcomes:list": "成果の一覧を閲覧",
    "shared_outcomes:read": "成果の詳細を閲覧",
    "progress_history:read": "進行記録を閲覧",
    "access:grant": "権限の付与",
    "access:revoke": "権限の取消",
    "feedback:list": "意見の一覧を閲覧",
  };

export const OPERATOR_AUDIT_PERMISSION_LABELS: Record<Permission, string> = {
  "shared_outcomes:read": "成果の閲覧",
  "shared_outcomes:manage_access": "閲覧者の管理",
  "feedback:read": "意見の閲覧",
};

export const OPERATOR_AUDIT_DESCRIPTION = `権限を使って成果・意見を閲覧した記録と、権限の付与・取消の記録です。本文や検索語は記録しません。記録は ${OPERATOR_AUDIT_RETENTION_DAYS} 日後に自動で削除されます。`;

export function formatAuditTime(value: number): string {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Tokyo",
  }).format(value);
}
