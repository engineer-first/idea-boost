import { isUuid } from "../contracts/ids";
import {
  ParticipationCommitSchema,
  ParticipationPrepareSchema,
  type ParticipationResult,
} from "../contracts/room-participation";
import type { VerifiedSession } from "../contracts/session";
import type { ApiWorkerEnv } from "./api-worker";
import { ensureUser, findRoomByCode } from "./lib/db";
import { namedDurableObject } from "./lib/durable-object-location";
import { limitInviteCodeAttempts } from "./lib/invite-code-rate-limit";
import { expiredInviteResponse } from "./lib/invite-expiry";
export function accountStub(env: ApiWorkerEnv, userId: string) {
  return namedDurableObject(env.ACCOUNT_DO, userId);
}
export function participationResponse(
  result: ParticipationResult,
  legacy = false,
): Response {
  const status =
    result.kind === "ready"
      ? 200
      : result.kind === "rejected"
        ? ["closed", "expired"].includes(result.reason)
          ? 410
          : result.reason === "update_required"
            ? 400
            : 409
        : legacy
          ? result.kind === "pending"
            ? 503
            : 409
          : 200;
  const body =
    legacy && result.kind === "confirmation"
      ? {
          reason: "confirmation_required",
          error: "元ルームの退出を確認してください。",
          confirmation: result.confirmation,
        }
      : legacy && result.kind === "ready"
        ? {
            roomId: result.roomId,
            operationId: result.operationId,
            exitedRoomNames: result.exitedRoomNames,
            ...(result.inviteCode ? { inviteCode: result.inviteCode } : {}),
          }
        : result;
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
/** 元ルームの読込中に別タブの移動が完了していたら、同じ操作の回復経路へ渡す。 */
export function roomParticipationResponse(
  result: ParticipationResult | null,
  requestedRoomId: string,
): Response | null {
  if (!result || (result.kind === "ready" && result.roomId === requestedRoomId))
    return null;
  if (result.kind === "ready" && result.operationId) {
    const recovery: ParticipationResult = {
      kind: "pending",
      operationId: result.operationId,
      progress: "joining",
      error: "別のルームに移動しました。",
    };
    return Response.json(recovery, {
      status: 409,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  return participationResponse(result, true);
}
export async function handleRoomParticipation(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response> {
  const path = new URL(request.url).pathname;
  const stub = accountStub(env, session.sub);
  const read = request.method === "GET" && isUuid(path.split("/").pop() ?? "");
  const write =
    request.method === "POST" &&
    [
      "/api/room-participation/prepare",
      "/api/room-participation/commit",
    ].includes(path);
  if (!read && !write)
    return Response.json(
      { error: "この操作は利用できません。" },
      { status: 405 },
    );
  if (read) {
    const id = path.split("/").pop() ?? "";
    return participationResponse(await stub.status(session.sub, id));
  }
  const raw = await request.json().catch(() => null);
  const parsed = path.endsWith("/prepare")
    ? ParticipationPrepareSchema.safeParse(raw)
    : ParticipationCommitSchema.safeParse(raw);
  if (!parsed.success)
    return Response.json({ error: "移動要求が不正です。" }, { status: 400 });
  if (parsed.data.expectedPrincipal !== session.sub)
    return Response.json(
      { error: "アカウントが変わりました。" },
      { status: 403 },
    );
  if (
    "target" in parsed.data &&
    parsed.data.target.kind === "create" &&
    parsed.data.target.input.expectedPrincipal !== session.sub
  )
    return Response.json(
      { error: "アカウントが変わりました。" },
      { status: 403 },
    );
  if ("target" in parsed.data && parsed.data.target.kind === "join") {
    const limited = await limitInviteCodeAttempts(
      env.INVITE_CODE_RATE_LIMITER,
      session.sub,
    );
    if (limited) return limited;
    // 招待コードの期限切れは、確認を出す前に理由つきで返す。
    const room = await findRoomByCode(env.DB, parsed.data.target.code);
    const expired = room ? expiredInviteResponse(env, room) : null;
    if (expired) return expired;
  }
  await ensureUser(env.DB, {
    id: session.sub,
    email: session.email,
    name: session.name,
  });
  return participationResponse(
    "target" in parsed.data
      ? await stub.prepare(
          session.sub,
          parsed.data.target,
          true,
          parsed.data.operationId,
        )
      : await stub.commit(
          session.sub,
          parsed.data.operationId,
          parsed.data.outcomeAccess,
          parsed.data.confirmationVersion,
        ),
  );
}
