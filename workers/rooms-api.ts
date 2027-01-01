// ルームの API（/api/rooms・/api/room-creations）。作る・入る・見る・抜けるほか、メンバー一覧・画像・声・WebSocket の受け口も持つ。セッションを確かめた後に呼ばれる。
// 在籍の真実は RoomDO、「今どのルームか」は AccountDO が持つ。在籍していない人には、無いルームと同じ 404 を返す。
import { z } from "zod";
import {
  CreateRoomInputSchema,
  ENTRY_LOCKED_MESSAGE,
  RoomLookupFailureSchema,
  RoomLookupResponseSchema,
} from "../contracts/api";
import {
  BOARD_HTML_CONTENT_TYPE,
  BOARD_HTML_CSP,
  BOARD_IMAGE_MAX_BYTES,
  BoardImageDraftSchema,
} from "../contracts/board-image";
import { LeaveRoomRequestSchema } from "../contracts/completed-rooms";
import { isUuid } from "../contracts/ids";
import {
  isValidInviteCode,
  normalizeInviteCode,
} from "../contracts/invite-code";
import {
  CreationPrincipalSchema,
  CreationRequestIdSchema,
  CreationStatusInputSchema,
  issueCreationId,
  ROOM_CREATION_NAME_MAX,
} from "../contracts/room-creation";
import type { ParticipationResult } from "../contracts/room-participation";
import type { VerifiedSession } from "../contracts/session";
import type { ApiWorkerEnv } from "./api-worker";
import { error, json, readJsonBody, readLimitedBody } from "./lib/api-response";
import {
  ensureUser,
  findRoomByCode,
  findRoomById,
  findUserDisplayNameById,
} from "./lib/db";
import { namedDurableObject } from "./lib/durable-object-location";
import { limitInviteCodeAttempts } from "./lib/invite-code-rate-limit";
import { expiredInviteResponse } from "./lib/invite-expiry";
import {
  CreationConflict,
  CreationExpired,
  CreationGone,
  CreationUpdateRequired,
  creationRoomIdToPrepare,
  getCreationStatus,
} from "./lib/room-creation";
import {
  HOST_ID_HEADER,
  type RoomDO,
  SESSION_EXPIRES_AT_HEADER,
  USER_ID_HEADER,
} from "./room/room-do";
import {
  accountStub,
  participationResponse,
  roomParticipationResponse,
} from "./room-participation-api";
import { handleVoiceInput } from "./voice-input-api";

const JoinRequestSchema = z.object({
  code: z.string(),
  operationId: z.guid().optional(),
});

export function roomStub(
  env: ApiWorkerEnv,
  roomId: string,
): DurableObjectStub<RoomDO> {
  return namedDurableObject(env.ROOM_DO, roomId);
}

// POST /api/rooms — ルーム作成。D1 に行を作り、RoomDO に作成者を登録する。
async function handleCreateRoom(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response> {
  const body = CreateRoomInputSchema.safeParse(
    (await readJsonBody(request)) ?? {},
  );
  if (!body.success)
    return error(
      400,
      `ルーム名は${ROOM_CREATION_NAME_MAX}文字以内で入力してください。`,
    );
  if (body.data.expectedPrincipal !== session.sub)
    return json(
      {
        error: "アカウントが変わりました。ログイン状態を確認してください。",
        reason: "actor_mismatch",
      },
      403,
    );
  // 作るルームの RoomDO を先に起こし、名前の確認とテーブル作りを、下の D1 と
  // AccountDO の処理（前のルームからの退出を含む）と並べて進める。失敗しても作成は続ける。
  const warming = creationRoomIdToPrepare(session.sub, body.data.requestId)
    .then((roomId) =>
      roomId === null ? undefined : roomStub(env, roomId).prepareForCreation(),
    )
    .catch(() => {});
  try {
    return await createRoomFor(env, session, body.data);
  } finally {
    await warming;
  }
}

async function createRoomFor(
  env: ApiWorkerEnv,
  session: VerifiedSession,
  input: z.infer<typeof CreateRoomInputSchema>,
): Promise<Response> {
  await ensureUser(env.DB, {
    id: session.sub,
    email: session.email,
    name: session.name,
  });
  try {
    const result = await accountStub(env, session.sub).prepare(
      session.sub,
      { kind: "create", input },
      true,
    );
    if (result.kind === "ready")
      await syncMemberAccountName(env, result.roomId, session.sub).catch(
        () => {},
      );
    return participationResponse(result, true);
  } catch (cause) {
    if (cause instanceof CreationConflict)
      return json(
        {
          error: "同じ作成要求の入力を変更できません。",
          reason: "input_conflict",
        },
        409,
      );
    if (cause instanceof CreationExpired)
      return json(
        {
          error: "作成受付の期限が過ぎました。結果を確認してください。",
          reason: "expired",
        },
        410,
      );
    if (cause instanceof CreationUpdateRequired)
      return json(
        {
          error: "画面を再読み込みしてください。旧要求は新規作成できません。",
          reason: "update_required",
        },
        400,
      );
    if (cause instanceof CreationGone)
      return json(
        {
          error: "この作成要求のルームは終了または削除されています。",
          reason: "closed",
        },
        410,
      );
    return error(
      503,
      "作成結果を確認できません。同じ要求で再試行してください。",
    );
  }
}

async function syncMemberAccountName(
  env: ApiWorkerEnv,
  roomId: string,
  userId: string,
): Promise<void> {
  const profile = await env.DB.prepare(
    "SELECT display_name AS name, display_name_revision AS revision FROM users WHERE id=?",
  )
    .bind(userId)
    .first<{ name: string | null; revision: number }>();
  // 旧ルームで本人が選んだ名前は、共通名を設定するまで保つ。
  if (profile?.name)
    await roomStub(env, roomId).syncAccountDisplayName(
      userId,
      profile.name,
      profile.revision,
    );
}

// POST /api/rooms/join — 招待コードで参加（冪等）。
async function handleJoinRoom(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response> {
  const limited = await limitInviteCodeAttempts(
    env.INVITE_CODE_RATE_LIMITER,
    session.sub,
  );
  if (limited) return limited;
  const body = JoinRequestSchema.safeParse(await readJsonBody(request));
  if (!body.success) {
    return error(400, "リクエスト形式が不正です。");
  }

  const code = normalizeInviteCode(body.data.code);
  if (!isValidInviteCode(code)) {
    return error(400, "招待コードは英数字6桁で入力してください。");
  }

  const room = await findRoomByCode(env.DB, code);
  if (!room) {
    return error(404, "ルームが見つかりませんでした。");
  }
  const expired = expiredInviteResponse(env, room);
  if (expired) return expired;

  await ensureUser(env.DB, {
    id: session.sub,
    email: session.email,
    name: session.name,
  });
  const result = await accountStub(env, session.sub).prepare(
    session.sub,
    { kind: "join", code },
    true,
    body.data.operationId,
  );
  if (result.kind === "ready")
    await syncMemberAccountName(env, result.roomId, session.sub).catch(
      () => {},
    );
  return participationResponse(result, true);
}

// GET /api/rooms/:id — メンバーだけがルーム情報を取得できる。
// 非メンバーには存在しないルームと同じ 404 を返し、存在を推測させない。
async function handleGetRoom(
  env: ApiWorkerEnv,
  session: VerifiedSession,
  roomId: string,
): Promise<Response> {
  const room = await findRoomById(env.DB, roomId);
  if (!room) {
    return error(404, "ルームが見つかりませんでした。");
  }

  const stub = roomStub(env, roomId);
  const member = await stub.isMember(session.sub);
  if (!member) {
    return error(404, "ルームが見つかりませんでした。");
  }

  let departure: Extract<ParticipationResult, { kind: "ready" }> | undefined;
  if (await stub.isJoinable()) {
    const participation = await accountStub(env, session.sub).inspect(
      session.sub,
      roomId,
    );
    const interruption = roomParticipationResponse(participation, roomId);
    if (interruption) return interruption;
    if (participation?.kind === "ready") departure = participation;
  }
  const phase = await stub.getPhase();
  return json({
    roomId: room.roomId,
    inviteCode: room.inviteCode,
    phase,
    operationId: departure?.operationId,
    exitedRoomNames: departure?.exitedRoomNames,
  });
}

// GET /api/rooms/:id/members — メンバーだけが参加メンバー一覧を取得できる。
// 初期表示（SSR）のために name 付きで返す。Realtime 反映は WS の
// member_joined / snapshot.members で行う。
async function handleListMembers(
  env: ApiWorkerEnv,
  session: VerifiedSession,
  roomId: string,
): Promise<Response> {
  const room = await findRoomById(env.DB, roomId);
  if (!room) {
    return error(404, "ルームが見つかりませんでした。");
  }

  const stub = roomStub(env, roomId);
  const member = await stub.isMember(session.sub);
  if (!member) {
    return error(404, "ルームが見つかりませんでした。");
  }

  const members = await stub.listMembers();
  return json({ members });
}

// POST /api/rooms/:id/images — フリーボードに画面を置く。中身は本文、置き方は検索文字列で送る。
// 在籍していなければ存在しないルームと同じ 404。置けない理由（形式・大きさ・上限）は 200 で返す。
async function handleUploadBoardImage(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
  roomId: string,
): Promise<Response> {
  const draft = BoardImageDraftSchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!draft.success) return error(400, "リクエスト形式が不正です。");
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > BOARD_IMAGE_MAX_BYTES)
    return json({ ok: false, reason: "too-large" });
  const body = await readLimitedBody(request, BOARD_IMAGE_MAX_BYTES + 1);
  if (!body) return json({ ok: false, reason: "too-large" });
  const result = await roomStub(env, roomId).addBoardImage(
    session.sub,
    draft.data,
    request.headers.get("Content-Type") ?? "",
    body,
  );
  if (!result) return error(404, "ルームが見つかりませんでした。");
  return json(result);
}

// GET /api/rooms/:id/images/:imageId — 在籍者だけが画面の中身を読める。
async function handleReadBoardImage(
  env: ApiWorkerEnv,
  session: VerifiedSession,
  roomId: string,
  imageId: string,
): Promise<Response> {
  const image = await roomStub(env, roomId).getBoardImage(session.sub, imageId);
  if (!image) return error(404, "見つかりませんでした。");
  return new Response(image.bytes, {
    headers: {
      "Content-Type": image.type,
      "Cache-Control": "private, no-store",
      // 画面の HTML は別の origin に隔てて描く（ADR 0066）。ほかはスクリプトを一切動かさない。
      "Content-Security-Policy":
        image.type === BOARD_HTML_CONTENT_TYPE
          ? BOARD_HTML_CSP
          : "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// POST /api/rooms/:id/leave — 在籍者本人の退出。非在籍者には404を返す。
async function handleLeaveRoom(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
  roomId: string,
): Promise<Response> {
  const room = await findRoomById(env.DB, roomId);
  if (!room) {
    return error(404, "ルームが見つかりませんでした。");
  }

  const stub = roomStub(env, roomId);
  const body = LeaveRoomRequestSchema.safeParse(
    (await readJsonBody(request)) ?? {},
  );
  if (!body.success) return error(400, "リクエスト形式が不正です。");
  if (!(await stub.isMember(session.sub)))
    return error(404, "ルームが見つかりませんでした。");
  await stub.ensureSharedOutcome(roomId, room.createdAt);
  const result = await stub.leaveOrDisband(
    session.sub,
    room.hostId,
    "self",
    undefined,
    body.data.outcomeAccess,
  );
  if (result === "not-member")
    return error(404, "ルームが見つかりませんでした。");
  return new Response(null, { status: 204 });
}

// GET /api/rooms/lookup?code=XXX — 招待コードからルーム解決して hostname とテーマを返す。
// 招待URL ページ (/invite/[code]) で、入室確認 Dialog の文言に
// 「hostname さんが作成したルームに参加しますか？」を出すために使う。
// 未認証は401。招待URLページは本人準備が完了してから照会する。
// 解散済みはD1行が削除されるため404（not_found）、完了・期限切れ等で行が残るものは410。
async function handleLookupRoom(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response> {
  const limited = await limitInviteCodeAttempts(
    env.INVITE_CODE_RATE_LIMITER,
    session.sub,
  );
  if (limited) return limited;
  const url = new URL(request.url);
  const code = normalizeInviteCode(url.searchParams.get("code") ?? "");
  if (!isValidInviteCode(code)) {
    return error(400, "招待コードは英数字6桁で入力してください。");
  }
  const room = await findRoomByCode(env.DB, code);
  if (!room) {
    return error(404, "ルームが見つかりませんでした。");
  }
  const expired = expiredInviteResponse(env, room);
  if (expired) return expired;
  const stub = roomStub(env, room.roomId);
  if (!(await stub.isJoinable())) {
    // 成果を見返せるかは、成果の API と同じく RoomDO が本人ごとに決める。
    const viewer = (await stub.getCompletedRoom(session.sub)) !== null;
    return json(
      RoomLookupFailureSchema.parse({
        reason: "ended",
        error: "このルームは終了しています。",
        ...(viewer ? { completedRoomId: room.roomId } : {}),
      }),
      410,
    );
  }
  // 締め切ったルームと、元の成果を見返せない人から見た続きのルーム（ADR 0044）は同じ扱い。
  if ((await stub.canAcceptParticipation(session.sub)) === "room-locked")
    return json(
      RoomLookupFailureSchema.parse({
        reason: "entry_locked",
        error: ENTRY_LOCKED_MESSAGE,
      }),
      410,
    );
  const creator = (await stub.listMembers()).find(
    (member) => member.userId === room.hostId,
  );
  const hostName =
    creator?.name ?? (await findUserDisplayNameById(env.DB, room.hostId));
  return json(
    RoomLookupResponseSchema.parse({
      roomId: room.roomId,
      inviteCode: room.inviteCode,
      hostName: hostName ?? "作成者",
      roomName: await stub.lookupRoomName(),
    }),
  );
}

// GET /api/rooms/:id/ws — メンバーのみ WebSocket 接続できる。
// 認可はここで完結させ、DO へは検証済みユーザーIDと D1 rooms.host_id を
// ヘッダーで引き継ぐ。入力された同名ヘッダーは必ず上書きし、hostId は
// RoomDO の room_owner が未設定の旧ルームをバックフィルするシードにだけ使う。
async function handleRoomWebSocket(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
  roomId: string,
): Promise<Response> {
  if (request.headers.get("Upgrade") !== "websocket") {
    return error(426, "WebSocket でアクセスしてください。");
  }

  const room = await findRoomById(env.DB, roomId);
  if (!room) {
    return error(404, "ルームが見つかりませんでした。");
  }

  const stub = roomStub(env, roomId);
  const member = await stub.isMember(session.sub);
  if (!member) {
    return error(404, "ルームが見つかりませんでした。");
  }

  const participation = await accountStub(env, session.sub).inspect(
    session.sub,
    roomId,
  );
  const interruption = roomParticipationResponse(participation, roomId);
  if (interruption) return interruption;
  await stub.ensureSharedOutcome(roomId, room.createdAt);
  const headers = new Headers(request.headers);
  headers.set(USER_ID_HEADER, session.sub);
  headers.set(SESSION_EXPIRES_AT_HEADER, String(session.exp));
  headers.set(HOST_ID_HEADER, room.hostId);
  return stub.fetch(request.url, { headers });
}

// GET /api/room-creations/:requestId/ws — 本人が作っている最中のルームへの WebSocket。
// 握手を作成と並べて進めるための入口で、作成が終わるまで返事をしない。認可は緩めない：
// 待つのは本人の AccountDO で、終わったら /api/rooms/:id/ws と同じ確認を最初から通す。
async function handleCreatingRoomWebSocket(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
  requestId: string,
): Promise<Response> {
  if (request.headers.get("Upgrade") !== "websocket") {
    return error(426, "WebSocket でアクセスしてください。");
  }
  const roomId = await accountStub(env, session.sub).waitForCreation(
    session.sub,
    requestId,
  );
  if (!roomId) return error(404, "ルームが見つかりませんでした。");
  return handleRoomWebSocket(request, env, session, roomId);
}

/** /api/rooms と /api/room-creations の入口。受け持たない道とメソッドなら null（/api/rooms/:id/feedback は api-worker.ts が先に受ける）。 */
export async function handleRooms(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  if (method === "POST" && pathname === "/api/room-creations/issue") {
    const body = CreationPrincipalSchema.safeParse(await readJsonBody(request));
    if (!body.success) return error(400, "入力形式が不正です。");
    if (body.data.expectedPrincipal !== session.sub)
      return json(
        { error: "アカウントが変わりました。", reason: "actor_mismatch" },
        403,
      );
    return json(issueCreationId());
  }
  const creationSocket = pathname.match(/^\/api\/room-creations\/([^/]+)\/ws$/);
  if (method === "GET" && creationSocket) {
    const requestId = CreationRequestIdSchema.safeParse(creationSocket[1]);
    if (!requestId.success) return error(404, "ルームが見つかりませんでした。");
    return handleCreatingRoomWebSocket(request, env, session, requestId.data);
  }
  const creationMatch = pathname.match(/^\/api\/room-creations\/([^/]+)$/);
  if (method === "GET" && creationMatch) {
    const body = CreationStatusInputSchema.safeParse({
      requestId: creationMatch[1],
      expectedPrincipal: url.searchParams.get("expectedPrincipal"),
    });
    if (!body.success) return error(400, "入力形式が不正です。");
    if (body.data.expectedPrincipal !== session.sub)
      return json(
        { error: "アカウントが変わりました。", reason: "actor_mismatch" },
        403,
      );
    try {
      return json(
        await getCreationStatus(env.DB, session.sub, body.data.requestId),
      );
    } catch (cause) {
      return json(
        {
          error: "結果を確認できません。",
          reason:
            cause instanceof CreationConflict ? "input_conflict" : "unknown",
        },
        cause instanceof CreationConflict ? 409 : 503,
      );
    }
  }
  if (method === "POST" && pathname === "/api/rooms") {
    return handleCreateRoom(request, env, session);
  }

  // /api/rooms/lookup — 招待コードからルーム解決（hostname を返す）
  const lookupMatch = pathname.match(/^\/api\/rooms\/lookup$/);
  if (method === "GET" && lookupMatch) {
    return handleLookupRoom(request, env, session);
  }

  if (method === "POST" && pathname === "/api/rooms/join") {
    return handleJoinRoom(request, env, session);
  }

  const wsMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/ws$/);
  if (method === "GET" && wsMatch?.[1]) {
    if (!isUuid(wsMatch[1])) {
      return error(404, "ルームが見つかりませんでした。");
    }
    return handleRoomWebSocket(request, env, session, wsMatch[1]);
  }

  // /members は /ws より先に評価する必要はない（path が違う）が、
  // /rooms/:id 直下の GET と区別するためパスを明示する。
  const membersMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/members$/);
  if (method === "GET" && membersMatch?.[1]) {
    if (!isUuid(membersMatch[1])) {
      return error(404, "ルームが見つかりませんでした。");
    }
    return handleListMembers(env, session, membersMatch[1]);
  }

  // /images はフリーボードの画面のカード（ADR 0046）。置くのも読むのも在籍者だけ。
  const imagesMatch = pathname.match(
    /^\/api\/rooms\/([^/]+)\/images(?:\/([^/]+))?$/,
  );
  if (imagesMatch?.[1]) {
    const [, imageRoomId, imageId] = imagesMatch;
    if (!isUuid(imageRoomId) || (imageId !== undefined && !isUuid(imageId)))
      return error(404, "ルームが見つかりませんでした。");
    if (method === "POST" && imageId === undefined)
      return handleUploadBoardImage(request, env, session, imageRoomId);
    if (method === "GET" && imageId !== undefined)
      return handleReadBoardImage(env, session, imageRoomId, imageId);
    return error(405, "利用できない操作です。");
  }

  // /voice は声で書く（マイ付箋の入力欄のマイク）。文字は送った本人にだけ返す。
  const voiceMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/voice$/);
  if (voiceMatch?.[1]) {
    const voiceRoomId = voiceMatch[1];
    if (!isUuid(voiceRoomId))
      return error(404, "ルームが見つかりませんでした。");
    if (method !== "POST" && method !== "GET")
      return error(405, "利用できない操作です。");
    return handleVoiceInput(
      request,
      env,
      session.sub,
      async () => roomStub(env, voiceRoomId).isMember(session.sub),
      readLimitedBody,
    );
  }

  // /leave は /ws /members と同じく「/rooms/:id/...」のサフィックス。
  const leaveMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/leave$/);
  if (method === "POST" && leaveMatch?.[1]) {
    if (!isUuid(leaveMatch[1])) {
      return error(404, "ルームが見つかりませんでした。");
    }
    return handleLeaveRoom(request, env, session, leaveMatch[1]);
  }

  const roomMatch = pathname.match(/^\/api\/rooms\/([^/]+)$/);
  if (method === "GET" && roomMatch?.[1]) {
    if (!isUuid(roomMatch[1])) {
      return error(404, "ルームが見つかりませんでした。");
    }
    return handleGetRoom(env, session, roomMatch[1]);
  }

  return null;
}
