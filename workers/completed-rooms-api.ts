import { AppLocaleSchema } from "../contracts/app-locale-schema";
import { TouchPrdInputSchema } from "../contracts/card-requests";
import {
  COMPLETED_ROOM_DELETED_REASON,
  type CompletedRoomDeleted,
  CompletedRoomsCursorSchema,
  type CompletedRoomsResponse,
  CompletedSceneKindSchema,
} from "../contracts/completed-rooms";
import { readDeploymentSettings } from "../contracts/deployment-settings";
import { isUuid } from "../contracts/ids";
import {
  FOLLOW_THROUGH_BODY_MAX,
  FollowThroughUpdateSchema,
} from "../contracts/outcome-follow-through";
import {
  GRAPH_BODY_MAX,
  GRAPH_CONTEXT_BODY_MAX,
  GRAPH_MOCKUP_BODY_MAX,
  GraphActionSchema,
  GraphCardIdSchema,
} from "../contracts/outcome-graph";
import { PRD_BODY_MAX, PrdUpdateSchema } from "../contracts/outcome-prd";
import { ReflectionRequestSchema } from "../contracts/outcome-reflection";
import type { ApiWorkerEnv } from "./api-worker";
import { namedDurableObject } from "./lib/durable-object-location";
import { isCreationPublished } from "./lib/room-creation";
import { continuationFor } from "./mcp/continuation-origin";
import { mcpConnectorUrl } from "./mcp/oauth-gateway";
import { FOLLOW_THROUGH_CONFLICT_ERROR } from "./room/outcome-follow-through";
import { PRD_CONFLICT_ERROR } from "./room/outcome-prd";
import {
  REFLECTION_BUSY_ERROR,
  REFLECTION_CONFLICT_ERROR,
  REFLECTION_LIMIT_ERROR,
  REFLECTION_RESEARCH_LIMIT_ERROR,
} from "./room/outcome-reflection";
import { SESSION_EXPIRES_AT_HEADER, USER_ID_HEADER } from "./room/room-do";
import { mergeTouchPrd } from "./room/touch-prd";

export function completedJson(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
function notFound(): Response {
  return completedJson({ error: "ルームが見つかりませんでした。" }, 404);
}
/**
 * 管理者が即時削除した完了ルームを、見返せた本人が開いたときだけ 410 で消した日時を返す。
 * 印の無い人（閲覧できなかった人・期限で消えたルーム）には今までどおり不存在の 404。
 */
async function deletedOrNotFound(
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
): Promise<Response> {
  const notice = await env.DB.prepare(
    "SELECT deleted_at FROM completed_room_deletion_notices WHERE user_id=? AND room_id=? AND expires_at>?",
  )
    .bind(userId, roomId, Date.now())
    .first<{ deleted_at: number }>();
  if (!notice) return notFound();
  return completedJson(
    {
      error: "この成果は、管理者が削除しました。",
      reason: COMPLETED_ROOM_DELETED_REASON,
      deletedAt: notice.deleted_at,
    } satisfies CompletedRoomDeleted,
    410,
  );
}
/** 期限を過ぎた「管理者が削除した」の印を消す（定時処理）。 */
export async function deleteExpiredCompletedRoomDeletionNotices(
  db: D1Database,
): Promise<void> {
  await db
    .prepare("DELETE FROM completed_room_deletion_notices WHERE expires_at<=?")
    .bind(Date.now())
    .run();
}
/** 本人が閲覧できる完了ルームを新しい順に読む。認可・期限で除外した行も rows に残す。 */
export async function listCompletedRooms(
  env: ApiWorkerEnv,
  userId: string,
  cursor: { completedAt: number; roomId: string } | null,
  limit: number,
): Promise<{
  rows: { room_id: string; completed_at: number }[];
  rooms: CompletedRoomsResponse["rooms"];
}> {
  const rows = await env.DB.prepare(
    `SELECT room_id,completed_at FROM completed_room_viewers WHERE user_id=? AND expires_at>? AND (EXISTS(SELECT 1 FROM shared_outcomes s WHERE s.room_id=completed_room_viewers.room_id AND s.creation_visibility IN ('published','legacy')) OR EXISTS(SELECT 1 FROM rooms r WHERE r.id=completed_room_viewers.room_id AND r.creation_visibility='legacy')) ${cursor ? "AND (completed_at<? OR (completed_at=? AND room_id<?))" : ""} ORDER BY completed_at DESC,room_id DESC LIMIT ?`,
  )
    .bind(
      userId,
      Date.now(),
      ...(cursor
        ? [cursor.completedAt, cursor.completedAt, cursor.roomId]
        : []),
      limit + 1,
    )
    .all<{ room_id: string; completed_at: number }>();
  const results = await Promise.all(
    rows.results
      .slice(0, limit)
      .map((row) =>
        namedDurableObject(env.ROOM_DO, row.room_id).getCompletedRoom(userId),
      ),
  );
  const rooms: CompletedRoomsResponse["rooms"] = [];
  for (const completed of results) {
    if (completed)
      rooms.push({
        roomId: completed.roomId,
        ...(completed.theme ? { theme: completed.theme } : {}),
        idea: completed.idea,
        completedAt: completed.completedAt,
        expiresAt: completed.expiresAt,
      });
  }
  return { rows: rows.results, rooms };
}
export async function handleCompletedRooms(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  sessionKind: "account" | "guest" = "account",
  sessionExpiresAt = 0,
): Promise<Response> {
  const url = new URL(request.url);
  const prdSocket = url.pathname.match(
    /^\/api\/completed-rooms\/([^/]+)\/prd\/ws$/,
  );
  if (prdSocket)
    return handlePrdSocket(
      request,
      env,
      userId,
      prdSocket[1],
      sessionExpiresAt,
    );
  const followThrough = url.pathname.match(
    /^\/api\/completed-rooms\/([^/]+)\/follow-through$/,
  );
  if (followThrough)
    return handleFollowThrough(request, env, userId, followThrough[1]);
  const prd = url.pathname.match(/^\/api\/completed-rooms\/([^/]+)\/prd$/);
  if (prd) return handlePrd(request, env, userId, prd[1], sessionKind);
  const touchPrd = url.pathname.match(
    /^\/api\/completed-rooms\/([^/]+)\/touch-screens\/([^/]+)\/prd$/,
  );
  if (touchPrd)
    return handleTouchPrd(request, env, userId, touchPrd[1], touchPrd[2]);
  const graph = url.pathname.match(/^\/api\/completed-rooms\/([^/]+)\/graph$/);
  if (graph) return handleGraph(request, env, userId, graph[1]);
  const mockupImage = url.pathname.match(
    /^\/api\/completed-rooms\/([^/]+)\/graph\/mockups\/([^/]+)\/image$/,
  );
  if (mockupImage)
    return handleMockupImage(
      request,
      env,
      userId,
      mockupImage[1],
      mockupImage[2],
    );
  const reflection = url.pathname.match(
    /^\/api\/completed-rooms\/([^/]+)\/reflection$/,
  );
  if (reflection) {
    if (!readDeploymentSettings(env).aiFeatures)
      return completedJson(
        { error: "この環境では AI を使えません。", reason: "ai_disabled" },
        403,
      );
    const localeResult = AppLocaleSchema.safeParse(
      url.searchParams.get("locale") ?? "ja",
    );
    const locale = localeResult.success ? localeResult.data : "ja";
    if (!["GET", "POST"].includes(request.method))
      return completedJson({ error: "利用できない操作です。" }, 405);
    if (
      !isUuid(reflection[1]) ||
      !(await isCreationPublished(env.DB, reflection[1]))
    )
      return notFound();
    let input: unknown;
    try {
      if (request.method === "POST") {
        const text = await request.text();
        if (text.length > 2048)
          return completedJson({ error: "入力が長すぎます。" }, 400);
        input = JSON.parse(text);
      }
    } catch {
      return completedJson({ error: "入力が不正です。" }, 400);
    }
    const parsed =
      request.method === "POST"
        ? ReflectionRequestSchema.safeParse(input)
        : null;
    if (parsed && !parsed.success)
      return completedJson({ error: "入力が不正です。" }, 400);
    try {
      const result = await namedDurableObject(
        env.ROOM_DO,
        reflection[1],
      ).getOutcomeReflection(
        userId,
        parsed?.success ? parsed.data : null,
        locale,
      );
      return result ? completedJson(result) : notFound();
    } catch (cause) {
      if (
        cause instanceof Error &&
        [
          REFLECTION_BUSY_ERROR,
          REFLECTION_LIMIT_ERROR,
          REFLECTION_RESEARCH_LIMIT_ERROR,
          REFLECTION_CONFLICT_ERROR,
        ].includes(cause.message)
      ) {
        const englishErrors: Record<string, string> = {
          [REFLECTION_BUSY_ERROR]:
            "Another AI generation is running in this room. Try again when it finishes.",
          [REFLECTION_LIMIT_ERROR]:
            "This room has reached the limit for generating production prompts. Previously generated content is still available.",
          [REFLECTION_RESEARCH_LIMIT_ERROR]:
            "This room has reached the limit for generating research plans. The saved plan is still available.",
          [REFLECTION_CONFLICT_ERROR]:
            "The shared research plan has changed. Refresh it before trying again.",
        };
        return completedJson(
          {
            error:
              locale === "en" ? englishErrors[cause.message] : cause.message,
          },
          [REFLECTION_LIMIT_ERROR, REFLECTION_RESEARCH_LIMIT_ERROR].includes(
            cause.message,
          )
            ? 429
            : 409,
        );
      }
      return completedJson(
        {
          error:
            locale === "en"
              ? "AI generation failed. Please wait a moment and try again."
              : "AIの生成に失敗しました。時間をおいて再試行してください。",
        },
        503,
      );
    }
  }
  if (request.method !== "GET")
    return completedJson({ error: "利用できない操作です。" }, 405);
  if (url.pathname === "/api/completed-rooms") {
    let cursor: { completedAt: number; roomId: string } | null = null;
    const value = url.searchParams.get("cursor");
    if (value) {
      try {
        cursor = CompletedRoomsCursorSchema.parse(JSON.parse(atob(value)));
      } catch {
        return completedJson({ error: "取得位置が不正です。" }, 400);
      }
    }
    const { rows, rooms } = await listCompletedRooms(env, userId, cursor, 20);
    const page = rows.slice(0, 20);
    const last = page.at(-1);
    // 認可・期限で除外した索引行も消費する。返却件数ではなく走査位置を継続する。
    return completedJson({
      rooms,
      nextCursor:
        rows.length > 20 && last
          ? btoa(
              JSON.stringify({
                completedAt: last.completed_at,
                roomId: last.room_id,
              }),
            )
          : null,
    } satisfies CompletedRoomsResponse);
  }
  const match = url.pathname.match(
    /^\/api\/completed-rooms\/([^/]+)(?:\/scenes\/([^/]+))?$/,
  );
  if (!match || !isUuid(match[1])) return notFound();
  if (!(await isCreationPublished(env.DB, match[1])))
    return deletedOrNotFound(env, userId, match[1]);
  const stub = namedDurableObject(env.ROOM_DO, match[1]);
  if (match[2]) {
    const kind = CompletedSceneKindSchema.safeParse(match[2]);
    if (!kind.success) return notFound();
    const board = await stub.getCompletedBoard(userId, kind.data);
    return board ? completedJson(board) : notFound();
  }
  const room = await stub.getCompletedRoom(userId);
  return room ? completedJson(room) : notFound();
}

/**
 * 決めた後の「次の一歩」。AI を使わないので AI_FEATURES に関係なく読み書きできる。
 * 閲覧者の確認と期限は RoomDO の完了成果で行い、閲覧者でなければ不存在と同じ 404 にする。
 */
async function handleFollowThrough(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
): Promise<Response> {
  if (!["GET", "POST"].includes(request.method))
    return completedJson({ error: "利用できない操作です。" }, 405);
  if (!isUuid(roomId) || !(await isCreationPublished(env.DB, roomId)))
    return notFound();
  const stub = namedDurableObject(env.ROOM_DO, roomId);
  if (request.method === "GET") {
    const result = await stub.getOutcomeFollowThrough(userId);
    return result ? completedJson(result) : notFound();
  }
  let input: unknown;
  try {
    const text = await request.text();
    if (text.length > FOLLOW_THROUGH_BODY_MAX)
      return completedJson({ error: "入力が長すぎます。" }, 400);
    input = JSON.parse(text);
  } catch {
    return completedJson({ error: "入力が不正です。" }, 400);
  }
  const parsed = FollowThroughUpdateSchema.safeParse(input);
  if (!parsed.success) return completedJson({ error: "入力が不正です。" }, 400);
  const result = await stub.updateOutcomeFollowThrough(userId, parsed.data);
  if (!result) return notFound();
  if (result.kind === "conflict")
    return completedJson(
      {
        error: FOLLOW_THROUGH_CONFLICT_ERROR,
        latest: result.latest,
      },
      409,
    );
  return completedJson(result.value);
}

/**
 * 成果から書き起こす PRD の下書き。画面から人が書く入口で、書き手は常に「人」にする。
 * 閲覧者の確認と期限は RoomDO の完了成果で行い、閲覧者でなければ不存在と同じ 404 にする。
 */
async function handlePrd(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
  sessionKind: "account" | "guest",
): Promise<Response> {
  // 自分の AI からつなげるのは Google でログインした人だけ。ゲストにはログインすればつなげることを返す。
  const url = mcpConnectorUrl(env);
  const connector = url
    ? sessionKind === "account"
      ? { url }
      : { url, signInRequired: true }
    : null;
  if (!["GET", "POST"].includes(request.method))
    return completedJson({ error: "利用できない操作です。" }, 405);
  if (!isUuid(roomId) || !(await isCreationPublished(env.DB, roomId)))
    return notFound();
  const stub = namedDurableObject(env.ROOM_DO, roomId);
  if (request.method === "GET") {
    const result = await stub.getOutcomePrd(userId);
    return result ? completedJson({ ...result, connector }) : notFound();
  }
  let input: unknown;
  try {
    const text = await request.text();
    if (text.length > PRD_BODY_MAX)
      return completedJson({ error: "入力が長すぎます。" }, 400);
    input = JSON.parse(text);
  } catch {
    return completedJson({ error: "入力が不正です。" }, 400);
  }
  const parsed = PrdUpdateSchema.safeParse(input);
  if (!parsed.success) return completedJson({ error: "入力が不正です。" }, 400);
  const result = await stub.updateOutcomePrd(userId, parsed.data, "person");
  if (!result) return notFound();
  if (result.kind === "conflict")
    return completedJson(
      { error: PRD_CONFLICT_ERROR, latest: result.latest },
      409,
    );
  return completedJson({ ...result.value, connector });
}

/** 書き込みが重なったときに、読み直してやり直す回数。 */
const TOUCH_PRD_TRIES = 4;
/**
 * 触れる画面案を企画書の「画面と流れ」に入れる（ADR 0075）。元の成果の閲覧者で、続きのルームの中の人だけ。
 * どちらかでなければ、画面案が無いときと同じ 404 にする。
 */
async function handleTouchPrd(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
  cardId: string,
): Promise<Response> {
  if (request.method !== "POST")
    return completedJson({ error: "利用できない操作です。" }, 405);
  if (!isUuid(roomId) || !isUuid(cardId)) return notFound();
  let input: unknown;
  try {
    const text = await request.text();
    if (text.length > PRD_BODY_MAX)
      return completedJson({ error: "入力が長すぎます。" }, 400);
    input = JSON.parse(text);
  } catch {
    return completedJson({ error: "入力が不正です。" }, 400);
  }
  const parsed = TouchPrdInputSchema.safeParse(input);
  if (!parsed.success) return completedJson({ error: "入力が不正です。" }, 400);
  const { text } = parsed.data;
  const origin = await continuationFor(env, userId, roomId);
  if (!origin) return notFound();
  const stub = namedDurableObject(env.ROOM_DO, roomId);
  for (let tries = 0; tries < TOUCH_PRD_TRIES; tries += 1) {
    const before = await origin.continuation.getTouchPrdText(
      userId,
      roomId,
      cardId,
    );
    const prd = before ? await stub.getOutcomePrd(userId) : null;
    const section = prd?.sections.find((item) => item.key === "screens");
    if (!before || !section) return notFound();
    const merged = mergeTouchPrd(section.body, before.text, text);
    const remember = () =>
      origin.continuation.rememberTouchPrdText(userId, roomId, cardId, text);
    if (merged.result === "kept" || merged.result === "full") {
      // 前に、企画書へ入れてから覚える前に止まっていたら、ここで覚え直す。
      if (before.text !== text && section.body.includes(text)) await remember();
      return completedJson({ result: merged.result });
    }
    const saved = await stub.updateOutcomePrd(
      userId,
      { section: "screens", revision: section.revision, body: merged.body },
      "person",
    );
    if (!saved) return notFound();
    // ほかの人が先に書いた。最新を読んで入れ直す。
    if (saved.kind === "conflict") continue;
    await remember();
    return completedJson({ result: merged.result });
  }
  return completedJson({ error: PRD_CONFLICT_ERROR }, 409);
}

/**
 * 成果の PRD を文字単位で同時に書く WebSocket。閲覧者でなければ不存在と同じ 404 にする。
 * 確かめた本人とセッションの期限は、入力の同名ヘッダーを上書きして RoomDO へ渡す。
 */
async function handlePrdSocket(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
  sessionExpiresAt: number,
): Promise<Response> {
  // 既存の部屋の WebSocket と同じく、公開済みかを調べる前に 426 を返す（公開の有無を漏らさない）。
  if (request.headers.get("Upgrade") !== "websocket")
    return completedJson({ error: "WebSocket でアクセスしてください。" }, 426);
  if (!isUuid(roomId) || !(await isCreationPublished(env.DB, roomId)))
    return notFound();
  // 内部のヘッダーは入力から消し、確かめた本人と期限だけを入れる。
  const headers = new Headers();
  for (const [name, value] of request.headers)
    if (!name.toLowerCase().startsWith("x-idea-boost-"))
      headers.set(name, value);
  headers.set(USER_ID_HEADER, userId);
  headers.set(SESSION_EXPIRES_AT_HEADER, String(sessionExpiresAt));
  const response = await namedDurableObject(env.ROOM_DO, roomId).fetch(
    request.url,
    { headers },
  );
  // 閲覧者でないときも、成果が無いときと同じ 404 にする。
  return response.status === 404 ? notFound() : response;
}

/**
 * 成果から PRD を組み立てるグラフ。画面から人がカードを置き、動かす入口で、回答はここでは書かせない（MCP だけ）。
 * 閲覧者の確認と期限は RoomDO の完了成果で行い、閲覧者でなければ不存在と同じ 404 にする。
 */
async function handleGraph(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
): Promise<Response> {
  if (!["GET", "POST"].includes(request.method))
    return completedJson({ error: "利用できない操作です。" }, 405);
  if (!isUuid(roomId) || !(await isCreationPublished(env.DB, roomId)))
    return notFound();
  const stub = namedDurableObject(env.ROOM_DO, roomId);
  if (request.method === "GET") {
    const result = await stub.getOutcomeGraph(userId);
    return result ? completedJson(result) : notFound();
  }
  let input: unknown;
  let length = 0;
  try {
    const text = await request.text();
    length = text.length;
    // 画面を入れる操作だけは縮小画像の分まで受け、ほかはこれまでどおり小さく止める。
    if (length > GRAPH_MOCKUP_BODY_MAX)
      return completedJson({ error: "入力が長すぎます。" }, 400);
    input = JSON.parse(text);
  } catch {
    return completedJson({ error: "入力が不正です。" }, 400);
  }
  const parsed = GraphActionSchema.safeParse(input);
  // 選んだ物を添えてカードを置くときは、添えた文の分まで受ける。
  const bodyMax =
    parsed.success &&
    parsed.data.action === "create" &&
    (parsed.data.context?.length ?? 0) > 0
      ? GRAPH_CONTEXT_BODY_MAX
      : GRAPH_BODY_MAX;
  if (parsed.success && parsed.data.action !== "mockup" && length > bodyMax)
    return completedJson({ error: "入力が長すぎます。" }, 400);
  if (!parsed.success) return completedJson({ error: "入力が不正です。" }, 400);
  const result = await stub.actOnOutcomeGraph(userId, parsed.data);
  if (!result) return notFound();
  switch (result.kind) {
    case "ok":
      return completedJson(result.value);
    case "invalid":
      return completedJson({ error: result.error }, 400);
    case "full":
      return completedJson({ error: result.error }, 409);
    case "missing":
      return completedJson({ error: "カードが見つかりません。" }, 404);
  }
}

/** モックアップの画面の縮小画像。グラフと同じく、公開済みの成果の閲覧者だけが読める。 */
async function handleMockupImage(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
  cardId: string,
): Promise<Response> {
  if (request.method !== "GET")
    return completedJson({ error: "利用できない操作です。" }, 405);
  if (
    !isUuid(roomId) ||
    !GraphCardIdSchema.safeParse(cardId).success ||
    !(await isCreationPublished(env.DB, roomId))
  )
    return notFound();
  const image = await namedDurableObject(
    env.ROOM_DO,
    roomId,
  ).getOutcomeGraphMockupImage(userId, cardId);
  if (!image) return notFound();
  return new Response(image.bytes, {
    headers: {
      "Content-Type": image.type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
