import type { Permission } from "../contracts/access";
import { isUuid } from "../contracts/ids";
import {
  OPERATOR_AUDIT_ACTIONS,
  OPERATOR_AUDIT_RETENTION_MS,
  type OperatorAuditAction,
  type OperatorAuditEntry,
  type OperatorAuditList,
  OperatorAuditQuerySchema,
} from "../contracts/operator-audit";

// 運営の閲覧記録（監査ログ）。運営者が権限を使って成果・意見を読んだときと、
// 権限を付与・剥奪したときに 1 行残す。本文・検索語は渡さない（形で塞ぐ）。

export type OperatorAuditInput = {
  action: OperatorAuditAction;
  actorUserId: string;
  roomId?: string;
  // 共有成果の一覧と同じ表示 ID。記録の画面で一覧と照らし合わせるために写す。
  roomDisplayId?: string | null;
  permission?: Permission;
  targetUserId?: string;
};

/**
 * 記録の INSERT 文を作る。権限の変更と同じ batch に入れて、
 * 変更だけが成功して記録が残らない状態を作らない。
 * メールは操作した時点の users から写す（退会後も保持期間のあいだ誰の操作か分かるように）。
 */
export function operatorAuditStatement(
  db: D1Database,
  input: OperatorAuditInput,
  now = Date.now(),
): D1PreparedStatement {
  return db
    .prepare(
      "INSERT INTO operator_audit_log(action,actor_user_id,actor_email,room_id,permission,target_user_id,target_email,created_at,expires_at,room_display_id) VALUES(?1,?2,(SELECT email FROM users WHERE id=?2),?3,?4,?5,(SELECT email FROM users WHERE id=?5),?6,?7,?8)",
    )
    .bind(
      input.action,
      input.actorUserId,
      input.roomId ?? null,
      input.permission ?? null,
      input.targetUserId ?? null,
      now,
      now + OPERATOR_AUDIT_RETENTION_MS,
      input.roomDisplayId ?? null,
    );
}

/**
 * 閲覧を記録する。記録に失敗したら例外を投げ、呼び出し側は内容を返さない
 * （記録の無い閲覧を作らない）。
 */
export async function recordOperatorAction(
  db: D1Database,
  input: OperatorAuditInput,
): Promise<void> {
  await operatorAuditStatement(db, input).run();
}

/** 共有成果 API の GET が何を読むかを、記録の種類とルームに直す。対象外は null。 */
export function sharedOutcomeAuditTarget(
  method: string,
  pathname: string,
): Pick<OperatorAuditInput, "action" | "roomId"> | null {
  if (method !== "GET") return null;
  if (pathname === "/api/shared-outcomes")
    return { action: OPERATOR_AUDIT_ACTIONS.listSharedOutcomes };
  const history = pathname.match(
    /^\/api\/shared-outcomes\/([^/]+)\/history(?:\/[^/]+)?$/,
  );
  if (history && isUuid(history[1]))
    return {
      action: OPERATOR_AUDIT_ACTIONS.readProgressHistory,
      roomId: history[1],
    };
  const detail = pathname.match(/^\/api\/shared-outcomes\/([^/]+)$/);
  if (detail && isUuid(detail[1]))
    return {
      action: OPERATOR_AUDIT_ACTIONS.readSharedOutcome,
      roomId: detail[1],
    };
  return null;
}

export async function deleteExpiredOperatorAudit(
  db: D1Database,
  now = Date.now(),
): Promise<void> {
  await db
    .prepare("DELETE FROM operator_audit_log WHERE expires_at <= ?")
    .bind(now)
    .run();
}

const PAGE_SIZE = 100;

/** GET /api/admin/audit。認可（管理権限）は呼び出し側で確認する。 */
export async function listOperatorAudit(
  db: D1Database,
  searchParams: URLSearchParams,
  now = Date.now(),
): Promise<OperatorAuditList | null> {
  const query = OperatorAuditQuerySchema.safeParse(
    Object.fromEntries(searchParams),
  );
  if (!query.success) return null;
  const rows = await db
    .prepare(
      "SELECT id,action,actor_user_id AS actorUserId,actor_email AS actorEmail,room_id AS roomId,room_display_id AS roomDisplayId,permission,target_user_id AS targetUserId,target_email AS targetEmail,created_at AS createdAt FROM operator_audit_log WHERE expires_at > ? AND (? IS NULL OR id < ?) ORDER BY id DESC LIMIT ?",
    )
    .bind(
      now,
      query.data.cursor ?? null,
      query.data.cursor ?? null,
      PAGE_SIZE + 1,
    )
    .all<OperatorAuditEntry>();
  const entries = rows.results.slice(0, PAGE_SIZE);
  return {
    entries,
    nextCursor:
      rows.results.length > PAGE_SIZE ? (entries.at(-1)?.id ?? null) : null,
  };
}
