// 次のステップへ進む前に全員へ出す予告の保存状態（ADR 0037）。
// 1ルームに同時に1つだけ持ち、残り時間と取り消しの真実をここに置く。
// 開始・取り消し・確定の判断は advance-notice-flow.ts が持つ。
import {
  ADVANCE_NOTICE_MS,
  type AdvanceNotice,
  type AdvanceNoticeEndReason,
} from "../../contracts/room-protocol";
import type { RoomBroadcaster } from "./broadcast";

export function getAdvanceNotice(sql: SqlStorage): AdvanceNotice | null {
  const row = sql
    .exec(
      "SELECT notice_id, phase_revision, cause, initiator_user_id, ends_at, completes FROM advance_notice WHERE id = 1",
    )
    .toArray()[0] as
    | {
        notice_id: string;
        phase_revision: number;
        cause: AdvanceNotice["trigger"];
        initiator_user_id: string | null;
        ends_at: number;
        completes: number;
      }
    | undefined;
  if (!row) return null;
  return {
    noticeId: row.notice_id,
    phaseRevision: row.phase_revision,
    trigger: row.cause,
    initiatorUserId: row.initiator_user_id,
    endsAt: row.ends_at,
    // 予告ごとの長さは保存から読まない。古い画面へ配る欄にも同じ定数を入れる。
    durationMs: ADVANCE_NOTICE_MS,
    ...(listRunoffCandidateIds(sql).length > 0
      ? { runoff: true as const }
      : {}),
    ...(row.completes === 1 ? { completes: true as const } : {}),
  };
}

// 決選投票の予告で選ばれた付箋。予告が出ている間だけ持つ。
export function listRunoffCandidateIds(sql: SqlStorage): string[] {
  return sql
    .exec("SELECT note_id FROM runoff_candidates ORDER BY note_id")
    .toArray()
    .map((row) => String(row.note_id));
}

// 決選投票の予告を保存する。予告の行と選んだ付箋を同じトランザクションで書く。
export function saveRunoffNotice(
  sql: SqlStorage,
  notice: AdvanceNotice,
  candidateNoteIds: readonly string[],
): void {
  saveAdvanceNotice(sql, notice);
  for (const noteId of candidateNoteIds)
    sql.exec(
      "INSERT INTO runoff_candidates (note_id) VALUES (?1) ON CONFLICT(note_id) DO NOTHING",
      noteId,
    );
}

export function saveAdvanceNotice(
  sql: SqlStorage,
  notice: AdvanceNotice,
): void {
  // 前の予告の選んだ付箋を持ち越さない。
  sql.exec("DELETE FROM runoff_candidates");
  // duration_ms は予告ごとに長さを持っていた頃の列。NOT NULL なので定数を入れるが、読まない。
  sql.exec(
    `INSERT INTO advance_notice (id, notice_id, phase_revision, cause, initiator_user_id, ends_at, duration_ms, completes)
     VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7)
     ON CONFLICT(id) DO UPDATE SET notice_id = excluded.notice_id,
       phase_revision = excluded.phase_revision, cause = excluded.cause,
       initiator_user_id = excluded.initiator_user_id,
       ends_at = excluded.ends_at, duration_ms = excluded.duration_ms,
       completes = excluded.completes`,
    notice.noticeId,
    notice.phaseRevision,
    notice.trigger,
    notice.initiatorUserId,
    notice.endsAt,
    ADVANCE_NOTICE_MS,
    notice.completes ? 1 : 0,
  );
}

export function clearAdvanceNotice(sql: SqlStorage): boolean {
  sql.exec("DELETE FROM runoff_candidates");
  return sql.exec("DELETE FROM advance_notice").rowsWritten > 0;
}

// 投票がそろった予告を誰かが止めた工程では、自動の予告を出し直さない。
export function holdVotesNotice(sql: SqlStorage, phaseRevision: number): void {
  sql.exec(
    "INSERT INTO advance_notice_votes_hold (id, phase_revision) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET phase_revision = excluded.phase_revision",
    phaseRevision,
  );
}

export function isVotesNoticeHeld(
  sql: SqlStorage,
  phaseRevision: number,
): boolean {
  return (
    sql
      .exec(
        "SELECT 1 FROM advance_notice_votes_hold WHERE id = 1 AND phase_revision = ?1",
        phaseRevision,
      )
      .toArray().length > 0
  );
}

// 共有のステップで最後の番が終わって一巡した時に、予告を出す印を付ける（その一巡の版で 1 つ）。
// 発表の交代と同じ transaction で付け、予告は reconcileAdvanceNotice が出す。
export function armSharingDoneNotice(
  sql: SqlStorage,
  sharingRevision: string,
): void {
  sql.exec(
    "INSERT INTO advance_notice_sharing_done (id, sharing_revision) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET sharing_revision = excluded.sharing_revision",
    sharingRevision,
  );
}

// 今の一巡の印があれば消して true を返す。1 つの一巡で予告は 1 回だけ出す。
export function takeSharingDoneNotice(
  sql: SqlStorage,
  sharingRevision: string,
): boolean {
  return (
    sql.exec(
      "DELETE FROM advance_notice_sharing_done WHERE id = 1 AND sharing_revision = ?1",
      sharingRevision,
    ).rowsWritten > 0
  );
}

export function broadcastAdvanceNotice(
  broadcaster: RoomBroadcaster,
  notice: AdvanceNotice | null,
  reason?: AdvanceNoticeEndReason,
): void {
  broadcaster.broadcastToAll({
    type: "phase:notice",
    notice,
    ...(reason ? { reason } : {}),
    serverNow: Date.now(),
  });
}
