import {
  outcomeRetentionMs,
  readAccessControls,
} from "../../contracts/access-controls";
import { SHARED_OUTCOME_RETENTION_MS } from "../../contracts/shared-outcomes";

export type DeletionTarget =
  | "shared_outcome"
  | "progress_history"
  | "completed_room";

// RoomDO の起動時に、環境の保存期間（OUTCOME_RETENTION_DAYS）を写す。
// 期限の計算は SQL から読むため、遷移処理の深いところまで env を渡さずに済む。
export function syncRetentionFromEnv(sql: SqlStorage, env: object): void {
  sql.exec(
    "INSERT INTO data_retention(id,retention_ms) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET retention_ms=excluded.retention_ms",
    outcomeRetentionMs(readAccessControls(env).outcomeRetentionDays),
  );
}

export function retentionMs(sql: SqlStorage): number {
  const row = sql
    .exec<{ retention_ms: number }>(
      "SELECT retention_ms FROM data_retention WHERE id=1",
    )
    .toArray()[0];
  return row?.retention_ms ?? SHARED_OUTCOME_RETENTION_MS;
}

export function markDeletionRequested(
  sql: SqlStorage,
  now: number,
  requestedBy: string,
): void {
  sql.exec(
    "INSERT INTO data_retention(id,retention_ms,deletion_requested_at,deletion_requested_by) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET deletion_requested_at=excluded.deletion_requested_at,deletion_requested_by=excluded.deletion_requested_by",
    SHARED_OUTCOME_RETENTION_MS,
    now,
    requestedBy,
  );
}

function deletionCause(sql: SqlStorage): {
  cause: "expired" | "requested";
  requestedBy: string | null;
} {
  const row = sql
    .exec<{
      deletion_requested_at: number | null;
      deletion_requested_by: string | null;
    }>(
      "SELECT deletion_requested_at,deletion_requested_by FROM data_retention WHERE id=1",
    )
    .toArray()[0];
  return typeof row?.deletion_requested_at === "number"
    ? { cause: "requested", requestedBy: row.deletion_requested_by }
    : { cause: "expired", requestedBy: null };
}

// 削除と同じ D1 batch に入れ、消えたのに記録が無い・記録だけ残る、を作らない。
// 本文・参加者は記録しない（即時削除では実行した運営のユーザー ID だけを残す）。
export function deletionRecord(
  db: D1Database,
  sql: SqlStorage,
  roomId: string,
  target: DeletionTarget,
): D1PreparedStatement {
  const cause = deletionCause(sql);
  return db
    .prepare(
      "INSERT INTO data_deletion_records(room_id,room_display_id,target,cause,requested_by,deleted_at) VALUES(?,?,?,?,?,?)",
    )
    .bind(
      roomId,
      sharedOutcomeDisplayId(sql),
      target,
      cause.cause,
      cause.requestedBy,
      Date.now(),
    );
}

// 共有成果の一覧・詳細で見せている表示 ID。記録に写し、一覧と照らし合わせられるようにする。
// 表示 ID はルーム名と違って内容を表さないので、削除の後も残してよい。
export function sharedOutcomeDisplayId(sql: SqlStorage): string | null {
  const row = sql
    .exec<{ display_id: string }>(
      "SELECT display_id FROM shared_outcome_identity WHERE id=1",
    )
    .toArray()[0];
  return row?.display_id ?? null;
}
