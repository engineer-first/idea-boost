import { z } from "zod";
import {
  ACCOUNT_LINK_AUDIENCE,
  AccountLinkAssertionSchema,
  LinkGoogleRequestSchema,
  type LinkGoogleResponse,
} from "../contracts/account-link";
import { DisconnectAiInputSchema } from "../contracts/ai-connections";
import {
  type DeploymentSettings,
  isEmailDomainAllowed,
} from "../contracts/deployment-settings";
import { SetDisplayNameInputSchema } from "../contracts/display-name";
import {
  ConsumeRoomTicketRequestSchema,
  ROOM_ENTRY_AUDIENCE,
  RoomAdmissionSchema,
  RoomEntryTicketSchema,
  RoomOAuthResumeSchema,
} from "../contracts/room-entry";
import {
  type GuestRefreshResponse,
  LoginAssertionSchema,
  TOKEN_AUDIENCE,
  type VerifiedSession,
} from "../contracts/session";
import { verifyToken } from "../lib/session/token";
import { handleDeleteAccount } from "./account-deletion";
import type { ApiWorkerEnv } from "./api-worker";
import { seedDevOwnerAccess } from "./lib/access";
import { error, json, readJsonBody } from "./lib/api-response";
import {
  ensureUser,
  findRoomById,
  findUserDisplayNameById,
  findUserIdentityById,
  linkGoogleToGuest,
  upsertUserFromAssertion,
} from "./lib/db";
import { disconnectAi, listAiConnections } from "./mcp/oauth-gateway";
import { roomStub } from "./rooms-api";

const SyncRequestSchema = z.object({ assertion: z.string().min(1) });
// POST /api/auth/sync — ログイン確定時のユーザー upsert。
// セッションではなく「署名済みログイン主張」で認証する（ログイン前なので）。
export async function handleAuthSync(
  request: Request,
  env: ApiWorkerEnv,
  settings: DeploymentSettings,
): Promise<Response> {
  const input = await readJsonBody(request);
  const body = SyncRequestSchema.safeParse(input);
  if (!body.success) {
    return error(400, "リクエスト形式が不正です。");
  }

  const assertion = await verifyToken(
    body.data.assertion,
    LoginAssertionSchema,
    { secret: env.SESSION_SECRET, audience: TOKEN_AUDIENCE.loginAssertion },
  );
  if (!assertion) {
    return error(401, "ログイン主張を検証できませんでした。");
  }
  // 許可ドメインの設定がある環境では、ゲストと許可外のメールをユーザーとして登録しない。
  if (
    settings.allowedEmailDomains !== null &&
    (assertion.kind === "guest" ||
      !isEmailDomainAllowed(settings.allowedEmailDomains, assertion.email))
  )
    return json(
      {
        error: "この環境に入れるのは、許可された組織のアカウントだけです。",
        reason: "domain_not_allowed",
      },
      403,
    );

  const userId = await upsertUserFromAssertion(env.DB, assertion);
  if (typeof userId !== "string")
    return error(409, "本人情報が競合しています。");
  if (assertion.kind === "dev") await seedDevOwnerAccess(env.DB);
  return json({ userId });
}

async function handleLinkGoogle(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response> {
  const body = LinkGoogleRequestSchema.safeParse(await readJsonBody(request));
  if (!body.success) return error(400, "リクエスト形式が不正です。");
  const assertion = await verifyToken(
    body.data.assertion,
    AccountLinkAssertionSchema,
    {
      secret: env.SESSION_SECRET,
      audience: ACCOUNT_LINK_AUDIENCE.assertion,
    },
  );
  if (!assertion) return error(401, "連携主張を検証できませんでした。");
  if (session.kind !== "guest") {
    const result: LinkGoogleResponse = { ok: false, reason: "not_guest" };
    return json(result, 409);
  }
  if (assertion.principal !== session.sub)
    return error(403, "本人が一致しません。");
  const result = await linkGoogleToGuest(env.DB, {
    userId: session.sub,
    googleSub: assertion.googleSub,
    email: assertion.email,
  });
  return json(result, result.ok ? 200 : 409);
}

/** セッションを確かめた後の、本人だけが自分に対して行う操作。受け持たない道とメソッドなら null。 */
export async function handleAccount(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  const method = request.method;

  if (method === "DELETE" && pathname === "/api/me/account")
    return handleDeleteAccount(request, env, session);
  if (method === "POST" && pathname === "/api/auth/link-google") {
    return handleLinkGoogle(request, env, session);
  }

  if (method === "POST" && pathname === "/api/auth/guest/refresh") {
    if (session.kind !== "guest")
      return error(403, "ゲストの本人情報が必要です。");
    const identity = await findUserIdentityById(env.DB, session.sub);
    if (!identity) return error(404, "本人情報が見つかりません。");
    if (identity.email !== null || identity.google_sub !== null)
      return error(409, "本人情報が競合しています。");
    // ゲストの自動削除は、最後に発行した時刻から数える。
    await env.DB.prepare("UPDATE users SET session_issued_at=? WHERE id=?")
      .bind(Date.now(), session.sub)
      .run();
    return json({ userId: session.sub } satisfies GuestRefreshResponse);
  }

  if (method === "POST" && pathname === "/api/auth/account/refresh") {
    if (session.kind !== "account")
      return error(403, "Googleの本人情報が必要です。");
    const identity = await findUserIdentityById(env.DB, session.sub);
    if (!identity) return error(404, "本人情報が見つかりません。");
    if (!identity.google_sub)
      return error(409, "Googleの紐付けが見つかりません。");
    return json({ userId: session.sub } satisfies GuestRefreshResponse);
  }

  // 「自分の AI をつなぐ」ダイアログ。つなぐ先と、本人がつないだ AI を返す。
  if (method === "GET" && pathname === "/api/me/ai-connections")
    return json(await listAiConnections(env, session.sub, session.kind));
  // 本人がつないだ AI をすべて外す（トークンを無効にし、今いるルームの AI の席も外す）。
  if (method === "DELETE" && pathname === "/api/me/ai-connections") {
    const input = DisconnectAiInputSchema.safeParse(
      await readJsonBody(request),
    );
    if (!input.success) return error(400, "入力が不正です。");
    if (input.data.expectedPrincipal !== session.sub)
      return error(409, "別のアカウントに切り替わっています。");
    if (session.kind !== "account")
      return error(403, "AI をつなげるのは Google でログインした人だけです。");
    if ((await disconnectAi(env, session.sub)) === "rooms-unknown")
      return error(503, "もう一度お試しください。");
    return new Response(null, { status: 204 });
  }

  if (pathname === "/api/me/display-name") {
    if (method === "GET")
      return json({
        name:
          (await findUserDisplayNameById(env.DB, session.sub)) ??
          (session.name?.trim() || null),
      });
    if (method === "PUT") {
      const input = SetDisplayNameInputSchema.safeParse(
        await readJsonBody(request),
      );
      if (!input.success)
        return error(400, "表示名は1〜15文字で入力してください。");
      if (input.data.expectedPrincipal !== session.sub)
        return error(
          403,
          "アカウントが変わりました。再読み込みしてから設定してください。",
        );
      // 対象は操作中のルームだけ。在籍の権威はRoomDOが持つ。
      const target = input.data.roomId
        ? await findRoomById(env.DB, input.data.roomId)
        : null;
      const stub = target ? roomStub(env, target.roomId) : null;
      if (input.data.roomId && (!stub || !(await stub.isMember(session.sub))))
        return error(404, "ルームが見つかりませんでした。");
      await ensureUser(env.DB, {
        id: session.sub,
        email: session.email,
        name: session.name,
      });
      const profile = await env.DB.prepare(
        "UPDATE users SET display_name=?, display_name_revision=display_name_revision+1 WHERE id=? RETURNING display_name_revision AS revision",
      )
        .bind(input.data.name, session.sub)
        .first<{ revision: number }>();
      if (!profile)
        return error(503, "保存できませんでした。もう一度お試しください。");
      if (stub) {
        try {
          const applied = await stub.syncAccountDisplayName(
            session.sub,
            input.data.name,
            profile.revision,
          );
          if (!applied)
            return error(
              409,
              "表示名は保存しましたが、このルームには反映できません。再読み込みしてください。",
            );
        } catch {
          return error(
            503,
            "表示名は保存しましたが、このルームに反映できませんでした。もう一度保存してください。",
          );
        }
      }
      return json({ name: input.data.name });
    }
    return error(405, "この操作は利用できません。");
  }

  if (method === "POST" && pathname === "/api/auth/consume-ticket") {
    const input = ConsumeRoomTicketRequestSchema.safeParse(
      await readJsonBody(request),
    );
    if (!input.success) return error(400, "再開情報が不正です。");
    const resume = await verifyToken(input.data.ticket, RoomOAuthResumeSchema, {
      secret: env.SESSION_SECRET,
      audience: ROOM_ENTRY_AUDIENCE.resume,
    });
    const entry = resume
      ? null
      : await verifyToken(input.data.ticket, RoomEntryTicketSchema, {
          secret: env.SESSION_SECRET,
          audience: ROOM_ENTRY_AUDIENCE.entry,
        });
    const admission =
      resume || entry
        ? null
        : await verifyToken(input.data.ticket, RoomAdmissionSchema, {
            secret: env.SESSION_SECRET,
            audience: ROOM_ENTRY_AUDIENCE.admission,
          });
    const ticket = resume ?? entry ?? admission;
    if (
      !ticket ||
      ticket.principal !== session.sub ||
      ((entry || admission) && (entry ?? admission)?.sessionExp !== session.exp)
    ) {
      return error(403, "再開情報を確認できません。");
    }
    await env.DB.prepare(
      "DELETE FROM consumed_room_tickets WHERE expires_at <= ?",
    )
      .bind(Math.floor(Date.now() / 1000))
      .run();
    const inserted = await env.DB.prepare(
      "INSERT INTO consumed_room_tickets(ticket_id, expires_at) VALUES (?, ?) ON CONFLICT(ticket_id) DO NOTHING",
    )
      .bind(ticket.ticketId, ticket.exp)
      .run();
    if (inserted.meta.changes !== 1)
      return error(409, "再開情報は使用済みです。");
    return json({ ok: true });
  }

  return null;
}
