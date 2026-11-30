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

export function markDeletionRequested(sql: SqlStorage, now: number): void {
  sql.exec(
    "INSERT INTO data_retention(id,retention_ms,deletion_requested_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET deletion_requested_at=excluded.deletion_requested_at",
    SHARED_OUTCOME_RETENTION_MS,
    now,
  );
}

function deletionCause(sql: SqlStorage): "expired" | "requested" {
  const row = sql
    .exec<{ deletion_requested_at: number | null }>(
      "SELECT deletion_requested_at FROM data_retention WHERE id=1",
    )
    .toArray()[0];
  return typeof row?.deletion_requested_at === "number"
    ? "requested"
    : "expired";
}

// 削除と同じ D1 batch に入れ、消えたのに記録が無い・記録だけ残る、を作らない。
// 本文・参加者は記録しない。
export function deletionRecord(
  db: D1Database,
  sql: SqlStorage,
  roomId: string,
  target: DeletionTarget,
): D1PreparedStatement {
  return db
    .prepare(
      "INSERT INTO data_deletion_records(room_id,target,cause,deleted_at) VALUES(?,?,?,?)",
    )
    .bind(roomId, target, deletionCause(sql), Date.now());
}
