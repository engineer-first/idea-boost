import type { z } from "zod";
import {
  AccountDeletionInputSchema,
  type AccountDeletionResultSchema,
  GUEST_IDENTITY_RETENTION_MS,
} from "../contracts/account-deletion";
import type { VerifiedSession } from "../contracts/session";
import type { ApiWorkerEnv } from "./api-worker";
import { namedDurableObject } from "./lib/durable-object-location";
import { revokeMcpGrants } from "./mcp/oauth-gateway";

// 本人による退会と、使われなくなったゲストの自動削除。
//
// users の行は rooms・room_creation_* の外部キーが参照するため消さず、
// 連絡先・名前・Google の識別子・表示名を NULL にした墓標として残す。
// 墓標の deleted_at で、退会後も他の端末に残る Cookie を拒否する。

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
    },
  });
}

/** 退会・自動削除したユーザーか。セッションの検証直後に毎回確かめる。 */
export async function isDeletedAccount(
  db: D1Database,
  userId: string,
): Promise<boolean> {
  return !!(await db
    .prepare(
      "SELECT 1 AS deleted FROM users WHERE id=? AND deleted_at IS NOT NULL",
    )
    .bind(userId)
    .first());
}

/** D1 にある本人の情報を消す文。users は墓標にし、権限と見返しの索引、残した流れを消す。 */
function forgetInD1(
  db: D1Database,
  userId: string,
  now: number,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        "UPDATE users SET email=NULL,name=NULL,google_sub=NULL,display_name=NULL,deleted_at=?2 WHERE id=?1",
      )
      .bind(userId, now),
    db.prepare("DELETE FROM user_permissions WHERE user_id=?").bind(userId),
    db
      .prepare("DELETE FROM completed_room_viewers WHERE user_id=?")
      .bind(userId),
    db
      .prepare("DELETE FROM completed_room_deletion_notices WHERE user_id=?")
      .bind(userId),
    db.prepare("DELETE FROM saved_room_flows WHERE user_id=?").bind(userId),
    // 本人の合計と、声ごとの行（「id:声の番号」）。
    db
      .prepare(
        "DELETE FROM voice_input_usage WHERE scope=?1 OR (scope>=?1||':' AND scope<?1||';')",
      )
      .bind(userId),
  ];
}

/**
 * DELETE /api/me/account。DO 側（在籍・見返しの権利・参加状況）を先に消し、
 * 最後に D1 を墓標にする。途中で失敗したら 503 を返し、まだセッションが
 * 使えるうちに本人が再試行できるようにする（どの段も何度呼んでも同じ結果になる）。
 */
export async function handleDeleteAccount(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response> {
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    /* 下で 400 にする */
  }
  const input = AccountDeletionInputSchema.safeParse(body);
  if (!input.success) return json({ error: "入力形式が不正です。" }, 400);
  if (input.data.expectedPrincipal !== session.sub)
    return json(
      {
        error: "アカウントが変わりました。再読み込みしてから操作してください。",
        reason: "actor_mismatch",
      },
      403,
    );
  const userId = session.sub;
  // ルームを作っている途中は、作成の回復処理が本人の行を使うため待ってもらう。
  if (
    await env.DB.prepare(
      "SELECT 1 FROM room_creation_control WHERE user_id=? AND status='pending'",
    )
      .bind(userId)
      .first()
  )
    return json(
      {
        error:
          "ルームを作成している途中です。少し待ってから、もう一度お試しください。",
      },
      409,
    );
  try {
    const account = namedDurableObject(env.ACCOUNT_DO, userId);
    const active = await account.indexedRoomIds(userId);
    if (!active) throw new Error("participation index unavailable");
    const completed = await env.DB.prepare(
      "SELECT room_id FROM completed_room_viewers WHERE user_id=?",
    )
      .bind(userId)
      .all<{ room_id: string }>();
    const roomIds = new Set([
      ...active,
      ...completed.results.map((row) => row.room_id),
      // 招待コードで入った、参加者でないルームの AI の席。
      ...(await account.aiSeatRoomIds()),
    ]);
    for (const roomId of roomIds)
      await namedDurableObject(env.ROOM_DO, roomId).forgetAccount(userId);
    await account.forgetAccount();
    await env.DB.batch(forgetInD1(env.DB, userId, Date.now()));
    await revokeMcpGrants(env, userId);
  } catch {
    return json(
      {
        error:
          "削除を完了できませんでした。接続を確認して、もう一度お試しください。",
      },
      503,
    );
  }
  return json({ deleted: true } satisfies z.infer<
    typeof AccountDeletionResultSchema
  >);
}

/**
 * 最後のセッション発行から保持期間を過ぎたゲストを、退会と同じ形で消す（毎時の cron）。
 * Cookie が切れたゲストには誰も戻れないため、本人の操作なしで消してよい。
 * RoomDO は 24 時間の無接続で作業データを消すため、ここでは D1 と参加状況だけを消す。
 *
 * - 選んだ後にセッションを発行し直したゲストを消さないよう、墓標にする UPDATE で
 *   条件をもう一度確かめ、墓標にできた人だけ続きを消す（墓標の後の要求は 401 になる）。
 * - 1 人の失敗で cron のほかの処理を止めないよう、人ごとに失敗を切り分ける。
 *   消し残した参加状況は、次の回では選ばれないが、誰も使えない ID の索引として残る。
 * 1 回に 50 人まで。残りは次の cron で続ける。
 */
export async function purgeInactiveGuests(
  env: ApiWorkerEnv,
  now = Date.now(),
): Promise<void> {
  const cutoff = now - GUEST_IDENTITY_RETENTION_MS;
  const guests = await env.DB.prepare(
    "SELECT id FROM users WHERE email IS NULL AND google_sub IS NULL AND deleted_at IS NULL AND session_issued_at < ? LIMIT 50",
  )
    .bind(cutoff)
    .all<{ id: string }>();
  for (const { id } of guests.results) {
    try {
      const [tombstone] = await env.DB.batch([
        env.DB.prepare(
          "UPDATE users SET display_name=NULL,deleted_at=?2 WHERE id=?1 AND email IS NULL AND google_sub IS NULL AND deleted_at IS NULL AND session_issued_at < ?3",
        ).bind(id, now, cutoff),
      ]);
      if (!tombstone.meta.changes) continue;
      await env.DB.batch(forgetInD1(env.DB, id, now).slice(1));
      await namedDurableObject(env.ACCOUNT_DO, id).forgetAccount();
    } catch {
      // 次のゲストへ進む。どのゲストかは残さない。
      console.warn({ event: "guest_purge_failed", operation: "delete" });
    }
  }
}
