import { z } from "zod";
import { PERMISSIONS } from "../contracts/access";
import type { VerifiedSession } from "../contracts/session";
import type { ApiWorkerEnv } from "./api-worker";
import { hasPermission } from "./lib/access";
import { existingDurableObject } from "./lib/durable-object-location";
import type { RoomDO } from "./room/room-do";

const requestSchema = z.strictObject({
  mode: z.enum(["count", "delete"]),
  // ルーム ID ではなく、Cloudflare の一覧が返す RoomDO の ID。
  ids: z
    .array(z.string().regex(/^[0-9a-f]{64}$/))
    .min(1)
    .max(25),
});

function respond(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

// POST /api/admin/room-ai-leftovers — 一時の口。本番で 1 回流したら外す。
// 閉じた・期限切れのルームに残った AI の記録を数える（count）・消す（delete）。
// 返すのは状態と件数だけで、中身は返さない。運営の管理者資格を持つ人だけが使える。冪等。
export async function handleRoomAiLeftovers(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response | null> {
  if (new URL(request.url).pathname !== "/api/admin/room-ai-leftovers")
    return null;
  if (request.method !== "POST")
    return respond({ error: "利用できない操作です。" }, 405);
  if (
    !(await hasPermission(
      env.DB,
      session.sub,
      PERMISSIONS.manageSharedOutcomesAccess,
    ))
  )
    return respond({ error: "ルームのデータを消す権限がありません。" }, 403);
  const body = requestSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!body.success) return respond({ error: "入力が正しくありません。" }, 400);
  const { mode, ids } = body.data;
  let targets: { id: string; room: DurableObjectStub<RoomDO> }[];
  try {
    targets = ids.map((id) => ({
      id,
      room: existingDurableObject(env.ROOM_DO, id),
    }));
  } catch {
    // この名前空間の ID でない。
    return respond({ error: "入力が正しくありません。" }, 400);
  }
  // 1 件の失敗で、ほかのルームで消した件数を失わない。
  const rooms = await Promise.all(
    targets.map(async ({ id, room }) => {
      try {
        return { id, ...(await room.sweepAiLeftovers(mode === "delete")) };
      } catch {
        return { id, state: "failed" };
      }
    }),
  );
  return respond({ rooms }, 200);
}
