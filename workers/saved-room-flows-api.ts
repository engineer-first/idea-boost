import { isUuid } from "../contracts/ids";
import { RoomSetupSchema } from "../contracts/room-setup";
import {
  DeleteSavedRoomFlowInputSchema,
  SAVED_ROOM_FLOWS_LIMIT,
  type SavedRoomFlow,
  SavedRoomFlowNameSchema,
  type SavedRoomFlowsResponse,
  SaveRoomFlowInputSchema,
} from "../contracts/saved-room-flows";
import { isDeletedAccount } from "./account-deletion";
import type { ApiWorkerEnv } from "./api-worker";

// 本人が名前をつけて残した流れ（/api/me/room-flows）。持ち主はいつも session.sub で、
// 読む・消す SQL も必ず user_id で絞る。ほかの人の流れは在るかどうかも返さない（404）。

const PATH = "/api/me/room-flows";

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function error(status: number, message: string): Response {
  return json({ error: message }, status);
}

async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function isSavedRoomFlowsPath(pathname: string): boolean {
  return pathname === PATH || pathname.startsWith(`${PATH}/`);
}

// 同じ人が同じ操作で同じ内容を送ったときだけ、同じ ID になる。押し直しは主キーの重なりで見分ける。
// 本人の ID を混ぜるので、ほかの人が同じ値を送っても別の流れになる。
async function flowIdFor(
  userId: string,
  operationId: string | undefined,
  content: string,
): Promise<string> {
  if (!operationId) return crypto.randomUUID();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      JSON.stringify([userId, operationId.toLowerCase(), content]),
    ),
  );
  const hex = Array.from(new Uint8Array(digest, 0, 16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  // UUID の形（version 8・variant 8）にそろえる。
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}

type Row = {
  id: string;
  name: string;
  setup_json: string;
  created_at: number;
};

// 設定の形が変わって読めなくなった行は、一覧から外す（作るときに失敗させない）。
function toFlow(row: Row): SavedRoomFlow | null {
  let setup: unknown;
  try {
    setup = JSON.parse(row.setup_json);
  } catch {
    return null;
  }
  const parsedSetup = RoomSetupSchema.safeParse(setup);
  const parsedName = SavedRoomFlowNameSchema.safeParse(row.name);
  if (!parsedSetup.success || !parsedName.success) return null;
  return {
    id: row.id,
    name: parsedName.data,
    setup: parsedSetup.data,
    createdAt: row.created_at,
  };
}

export async function handleSavedRoomFlows(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  pathname: string,
): Promise<Response> {
  const method = request.method;
  if (pathname === PATH) {
    if (method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT id,name,setup_json,created_at FROM saved_room_flows WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?",
      )
        .bind(userId, SAVED_ROOM_FLOWS_LIMIT)
        .all<Row>();
      return json({
        flows: results.flatMap((row) => toFlow(row) ?? []),
      } satisfies SavedRoomFlowsResponse);
    }
    if (method === "POST") {
      const input = SaveRoomFlowInputSchema.safeParse(
        await readJsonBody(request),
      );
      if (!input.success)
        return error(400, "名前と流れを確かめて、もう一度お試しください。");
      if (input.data.expectedPrincipal !== userId)
        return error(
          403,
          "アカウントが変わりました。再読み込みしてから残してください。",
        );
      const { name, setup, operationId } = input.data;
      const setupJson = JSON.stringify(setup);
      const flow: SavedRoomFlow = {
        id: await flowIdFor(
          userId,
          operationId,
          JSON.stringify([name, setupJson]),
        ),
        name,
        setup,
        createdAt: Date.now(),
      };
      // 件数と退会の確認を追加と同じ 1 文にし、同時に押しても上限を超えず、
      // 退会の処理と重なっても退会した人の流れを残さない。
      const inserted = await env.DB.prepare(
        "INSERT INTO saved_room_flows(id,user_id,name,setup_json,created_at) SELECT ?1,?2,?3,?4,?5 WHERE (SELECT COUNT(*) FROM saved_room_flows WHERE user_id=?2) < ?6 AND NOT EXISTS (SELECT 1 FROM users WHERE id=?2 AND deleted_at IS NOT NULL) ON CONFLICT(id) DO NOTHING",
      )
        .bind(
          flow.id,
          userId,
          flow.name,
          setupJson,
          flow.createdAt,
          SAVED_ROOM_FLOWS_LIMIT,
        )
        .run();
      if (!inserted.meta.changes && (await isDeletedAccount(env.DB, userId)))
        return error(401, "このアカウントは削除されています。");
      if (!inserted.meta.changes) {
        // 応答を失って押し直した操作は、もう残っている。最初に残した流れを返す。
        const existing = await env.DB.prepare(
          "SELECT created_at FROM saved_room_flows WHERE id=? AND user_id=?",
        )
          .bind(flow.id, userId)
          .first<Pick<Row, "created_at">>();
        if (existing)
          return json(
            { flow: { ...flow, createdAt: existing.created_at } },
            201,
          );
        return error(
          409,
          `残せる流れは${SAVED_ROOM_FLOWS_LIMIT}件までです。使わない流れを消してから残してください。`,
        );
      }
      return json({ flow }, 201);
    }
    return error(405, "この操作は利用できません。");
  }

  const id = pathname.slice(PATH.length + 1);
  if (!isUuid(id)) return error(404, "流れが見つかりませんでした。");
  if (method !== "DELETE") return error(405, "この操作は利用できません。");
  const input = DeleteSavedRoomFlowInputSchema.safeParse({
    ...((await readJsonBody(request)) ?? {}),
    id,
  });
  if (!input.success) return error(400, "入力形式が不正です。");
  if (input.data.expectedPrincipal !== userId)
    return error(
      403,
      "アカウントが変わりました。再読み込みしてから消してください。",
    );
  const deleted = await env.DB.prepare(
    "DELETE FROM saved_room_flows WHERE id=? AND user_id=?",
  )
    .bind(id, userId)
    .run();
  if (!deleted.meta.changes) return error(404, "流れが見つかりませんでした。");
  return json({ deleted: true });
}
