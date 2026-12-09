import { PERMISSIONS } from "../contracts/access";
import { isUuid } from "../contracts/ids";
import type { VerifiedSession } from "../contracts/session";
import type { ApiWorkerEnv } from "./api-worker";
import { hasPermission } from "./lib/access";
import { namedDurableObject } from "./lib/durable-object-location";

const ROUTE = /^\/api\/admin\/rooms\/([^/]+)\/data$/;

function respond(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

// DELETE /api/admin/rooms/:roomId/data — 運営の即時削除。
// 進行中のルームは参加者を切断して作業中のデータごと消し、共有成果・進行記録・
// 完了ルーム・招待コードを消す。消したことは data_deletion_records に残る（本文なし）。
// 完了ルームを見返せた人には completed_room_deletion_notices に印を残し、開いたときに伝える。
// 運営の管理者資格（shared_outcomes:manage_access。画面からは付け外しできず CLI で運用する）を
// 持つ人だけが使える。冪等。
export async function handleRoomDataDeletion(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response | null> {
  const match = new URL(request.url).pathname.match(ROUTE);
  if (!match) return null;
  if (request.method !== "DELETE")
    return respond({ error: "利用できない操作です。" }, 405);
  if (
    !(await hasPermission(
      env.DB,
      session.sub,
      PERMISSIONS.manageSharedOutcomesAccess,
    ))
  )
    return respond({ error: "ルームのデータを消す権限がありません。" }, 403);
  const roomId = match[1] ?? "";
  if (!isUuid(roomId))
    return respond({ error: "ルームが見つかりませんでした。" }, 404);
  const known = await env.DB.prepare(
    "SELECT 1 FROM rooms WHERE id=?1 UNION ALL SELECT 1 FROM shared_outcomes WHERE room_id=?1 LIMIT 1",
  )
    .bind(roomId)
    .first();
  // D1 に何も無ければ消し終えている（解散済み・期限切れ・削除済み）。DO を新しく作らない。
  if (known) {
    const stub = namedDurableObject(env.ROOM_DO, roomId);
    // 見返せた本人が開いたときに「管理者が削除した」と伝える印。元の期限まで持つ。
    // RoomDO を消す前に書く。後ろの削除が失敗してやり直しても、印は最初の分が残る。
    // 退会済みの人（自動削除されたゲストを含む）の ID は残さない。
    const viewers = await stub.getCompletedViewers();
    if (viewers?.userIds.length) {
      const now = Date.now();
      await env.DB.batch(
        viewers.userIds.map((userId) =>
          env.DB.prepare(
            "INSERT INTO completed_room_deletion_notices(user_id,room_id,deleted_at,expires_at) SELECT id,?,?,? FROM users WHERE id=? AND deleted_at IS NULL ON CONFLICT(user_id,room_id) DO NOTHING",
          ).bind(roomId, now, viewers.expiresAt, userId),
        ),
      );
    }
    try {
      await stub.purgeRoomData(session.sub);
    } catch {
      // 成果から続けたルームを閉じられないときは何も消していない。やり直せる（ADR 0044）。
      return respond(
        { error: "ルームのデータを消せませんでした。もう一度お試しください。" },
        503,
      );
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM completed_room_viewers WHERE room_id=?").bind(
        roomId,
      ),
      env.DB.prepare(
        "DELETE FROM progress_history_snapshots WHERE room_id=?",
      ).bind(roomId),
      env.DB.prepare("DELETE FROM shared_outcomes WHERE room_id=?").bind(
        roomId,
      ),
      env.DB.prepare("DELETE FROM rooms WHERE id=?").bind(roomId),
    ]);
  }
  return respond({ deleted: true }, 200);
}
