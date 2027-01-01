// api-worker: D1（ロビー）と RoomDO（ルームの中身）への唯一の入口。
// すべてのエンドポイントはセッション（または署名済みログイン主張）を要求する。
// Next 側は UI とセッション Cookie の発行だけを担い、データへは必ずここを通る。

import { WorkerEntrypoint } from "cloudflare:workers";
import { z } from "zod";
import {
  AccessEmailSchema,
  ManagedReadPermissionSchema,
  PERMISSIONS,
} from "../contracts/access";
import {
  ACCOUNT_LINK_AUDIENCE,
  AccountLinkAssertionSchema,
  LinkGoogleRequestSchema,
  type LinkGoogleResponse,
} from "../contracts/account-link";
import { DisconnectAiInputSchema } from "../contracts/ai-connections";
import { CLIENT_ERRORS_PATH } from "../contracts/client-error";
import {
  type DeploymentSettings,
  isEmailDomainAllowed,
  readDeploymentSettings,
} from "../contracts/deployment-settings";
import { SetDisplayNameInputSchema } from "../contracts/display-name";
import { isUuid } from "../contracts/ids";
import { OPERATOR_AUDIT_ACTIONS } from "../contracts/operator-audit";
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
import { AccountDO } from "./account/account-do";
import {
  handleDeleteAccount,
  isDeletedAccount,
  purgeInactiveGuests,
} from "./account-deletion";
import {
  handleAdminContext,
  handleAdminExport,
  handleAdminOverview,
  handleDataDeletions,
} from "./admin-api";
import { handleContinueOnCanvas } from "./canvas-continuation-api";
import { handleClientErrorReport } from "./client-errors-api";
import {
  deleteExpiredCompletedRoomDeletionNotices,
  handleCompletedRooms,
} from "./completed-rooms-api";
import {
  acceptFeedback,
  deleteExpiredFeedback,
  listFeedback,
} from "./feedback";
import { hasPermission, seedDevOwnerAccess } from "./lib/access";
import { isAdminApiPath, isClosedOnPublic } from "./lib/admin-surface";
import { error, json, readJsonBody, readLimitedBody } from "./lib/api-response";
import {
  ensureUser,
  findRoomById,
  findUserDisplayNameById,
  findUserIdentityById,
  linkGoogleToGuest,
  upsertUserFromAssertion,
} from "./lib/db";
import { namedDurableObject } from "./lib/durable-object-location";
import { rejectDisallowedIp } from "./lib/ip-allowlist";
import { isCreationPublished } from "./lib/room-creation";
import { cleanupRoomCreations } from "./lib/room-creation-cleanup";
import { getSessionFromRequest } from "./lib/session";
import { requireSessionSecret } from "./lib/session-secret";
import {
  disconnectAi,
  handleMcpGateway,
  isMcpGatewayPath,
  listAiConnections,
} from "./mcp/oauth-gateway";
import {
  deleteExpiredOperatorAudit,
  listOperatorAudit,
  operatorAuditStatement,
  recordOperatorAction,
  sharedOutcomeAuditTarget,
} from "./operator-audit";
import { handleRecentRooms } from "./recent-rooms-api";
import { RoomDO } from "./room/room-do";
import { handleRoomDataDeletion } from "./room-data-deletion-api";
import { handleRoomParticipation } from "./room-participation-api";
import { handleRooms, roomStub } from "./rooms-api";
import {
  handleSavedRoomFlows,
  isSavedRoomFlowsPath,
} from "./saved-room-flows-api";
import { handleSharedOutcomes } from "./shared-outcomes-api";
import { deleteExpiredVoiceInputUsage } from "./voice-input-api";

export { AccountDO, RoomDO };

// wrangler types の生成物は api-worker.ts を root 型検査から参照する一方、
// secret binding は生成されないため、公開境界で SESSION_SECRET を明示する。
export type ApiWorkerEnv = Env & {
  SESSION_SECRET: string;
  /** 自分の AI からつなぐ MCP の OAuth の保存先。未設定の環境では MCP を出さない。 */
  OAUTH_KV?: KVNamespace;
  /** MCP の資源 URL（例: https://ideaboost.dev/api/mcp）。未設定の環境では MCP を出さない。 */
  MCP_RESOURCE?: string;
  /**
   * 管理の Worker（admin.ideaboost.dev）が発行するセッションを確かめる秘密。公開の SESSION_SECRET とは別の値。
   * 未設定の環境では管理用の入口（AdminApi）を開けない（ADR 0071）。
   */
  ADMIN_SESSION_SECRET?: string;
  /**
   * 管理のオリジン（例: https://admin.ideaboost.dev）。ある環境では、公開の入口で管理の API を
   * 存在しない道として閉じる。本番だけ `wrangler secret put ADMIN_ORIGIN` で入れる（ADR 0071）。
   */
  ADMIN_ORIGIN?: string;
};

const SyncRequestSchema = z.object({ assertion: z.string().min(1) });
// POST /api/auth/sync — ログイン確定時のユーザー upsert。
// セッションではなく「署名済みログイン主張」で認証する（ログイン前なので）。
async function handleAuthSync(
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

export type AuthenticatedRoute = (
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
) => Promise<Response | null>;

export type ApiWorkerHandler = {
  scheduled(controller: ScheduledController, env: ApiWorkerEnv): Promise<void>;
  fetch(
    request: Request,
    env: ApiWorkerEnv,
    ctx?: ExecutionContext,
  ): Promise<Response>;
};

export function createApiWorker(
  extension?: AuthenticatedRoute,
): ApiWorkerHandler {
  return {
    async fetch(
      request: Request,
      env: ApiWorkerEnv,
      ctx?: ExecutionContext,
    ): Promise<Response> {
      const url = new URL(request.url);
      const { pathname } = url;
      const method = request.method;

      // 疎通確認専用。認可・SESSION_SECRET の設定状態に関わらず、
      // この Worker が起動してリクエストを処理できているかだけを見る
      // （スモークテストが Next.js -> サービスバインディング -> ここまでの
      // 経路が繋がっているかを確認するために叩く）。
      if (method === "GET" && pathname === "/api/health") {
        return json({ ok: true });
      }

      // 管理の API は管理のオリジンの Worker だけが AdminApi から呼ぶ（ADR 0071）。
      if (isClosedOnPublic(pathname, env.ADMIN_ORIGIN))
        return error(404, "not found");

      // 専用環境の IP 許可リスト。workers.dev から直接届く分もここで止める。
      const denied = rejectDisallowedIp(request, env, "internal");
      if (denied) return denied;

      // ブラウザの例外の知らせ。ログインしていない画面からも届くので、セッションの前で受ける。
      if (method === "POST" && pathname === CLIENT_ERRORS_PATH)
        return handleClientErrorReport(request, env, readLimitedBody);

      // 設定漏れ（本番で secret 未設定）を既知鍵での fail-open にせず、
      // 明示的に落とす。認証を扱う前に必ず検証する。
      try {
        requireSessionSecret(env.SESSION_SECRET);
      } catch {
        return error(503, "サーバーの認証設定が未完了です。");
      }

      const settings = readDeploymentSettings(env);

      // 自分の AI からつなぐ MCP と OAuth。Cookie でなく、許可した本人のトークンで確かめる。
      if (isMcpGatewayPath(pathname))
        return handleMcpGateway(request, env, ctx);

      if (method === "POST" && pathname === "/api/auth/sync") {
        return handleAuthSync(request, env, settings);
      }

      // 以降はすべてセッション必須。
      const session = await getSessionFromRequest(request, env.SESSION_SECRET);
      if (!session) {
        return error(401, "ログインが必要です。");
      }
      // 許可ドメインの設定後も、設定前に発行したゲスト・許可外のセッションを使わせない。
      if (
        settings.allowedEmailDomains !== null &&
        (session.kind !== "account" ||
          !isEmailDomainAllowed(settings.allowedEmailDomains, session.email))
      )
        return json(
          {
            error: "この環境に入れるのは、許可された組織のアカウントだけです。",
            reason: "domain_not_allowed",
          },
          403,
        );
      // Cookie は署名だけで検証するため、退会後に他の端末へ残った Cookie をここで止める。
      if (await isDeletedAccount(env.DB, session.sub))
        return error(401, "このアカウントは削除されています。");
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

      if (pathname.startsWith("/api/room-participation/"))
        return handleRoomParticipation(request, env, session);

      if (isSavedRoomFlowsPath(pathname))
        return handleSavedRoomFlows(request, env, session.sub, pathname);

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
          return error(
            403,
            "AI をつなげるのは Google でログインした人だけです。",
          );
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
          if (
            input.data.roomId &&
            (!stub || !(await stub.isMember(session.sub)))
          )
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
        const resume = await verifyToken(
          input.data.ticket,
          RoomOAuthResumeSchema,
          {
            secret: env.SESSION_SECRET,
            audience: ROOM_ENTRY_AUDIENCE.resume,
          },
        );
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
          ((entry || admission) &&
            (entry ?? admission)?.sessionExp !== session.exp)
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

      const feedbackMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/feedback$/);
      if (pathname === "/api/feedback" || feedbackMatch) {
        try {
          return pathname === "/api/feedback"
            ? await listFeedback(request, env, session)
            : await acceptFeedback(
                request,
                env,
                session,
                feedbackMatch?.[1] ?? "",
              );
        } catch {
          return error(
            503,
            "意見を処理できませんでした。接続を確認して再試行してください。",
          );
        }
      }

      const continueMatch = pathname.match(
        /^\/api\/completed-rooms\/([^/]+)\/continue$/,
      );
      if (continueMatch) {
        if (request.method !== "POST") return error(405, "Method Not Allowed");
        const originRoomId = continueMatch[1] ?? "";
        if (!isUuid(originRoomId))
          return error(404, "成果が見つかりませんでした。");
        return handleContinueOnCanvas(request, env, session, originRoomId);
      }

      if (
        pathname === "/api/completed-rooms" ||
        pathname.startsWith("/api/completed-rooms/")
      )
        return handleCompletedRooms(
          request,
          env,
          session.sub,
          session.kind,
          session.exp,
        );

      if (pathname === "/api/recent-rooms")
        return handleRecentRooms(request, env, session.sub);

      if (
        pathname === "/api/shared-outcomes" ||
        pathname.startsWith("/api/shared-outcomes/")
      ) {
        // 運営が読まない環境では、権限の有無に関わらず存在しない API として扱う。
        if (!settings.operatorOutcomeAccess)
          return json(
            {
              error: "この環境では運営による成果の閲覧を止めています。",
              reason: "operator_access_disabled",
            },
            404,
          );
        if (
          !(await hasPermission(
            env.DB,
            session.sub,
            PERMISSIONS.readSharedOutcomes,
          ))
        )
          return error(403, "成果の閲覧権限がありません。");
        const auditTarget = sharedOutcomeAuditTarget(method, pathname);
        if (auditTarget) {
          try {
            await recordOperatorAction(env.DB, {
              ...auditTarget,
              actorUserId: session.sub,
              // 記録の画面で一覧と照らし合わせられるよう、表示 ID を写す。
              // 公開していないルームは続く処理が 404 にするので、DO を新しく作らない。
              roomDisplayId:
                auditTarget.roomId &&
                (await isCreationPublished(env.DB, auditTarget.roomId))
                  ? await namedDurableObject(
                      env.ROOM_DO,
                      auditTarget.roomId,
                    ).getSharedOutcomeDisplayId()
                  : null,
            });
          } catch {
            // 記録できない閲覧は許さない。
            return error(
              503,
              "閲覧を記録できませんでした。再試行してください。",
            );
          }
        }
        return handleSharedOutcomes(request, env);
      }

      const deletion = await handleRoomDataDeletion(request, env, session);
      if (deletion) return deletion;

      if (pathname === "/api/admin/context")
        return handleAdminContext(request, env, session.sub);

      if (pathname === "/api/admin/deletions") {
        if (
          !(await hasPermission(
            env.DB,
            session.sub,
            PERMISSIONS.manageSharedOutcomesAccess,
          ))
        )
          return error(403, "削除の記録を見る権限がありません。");
        return handleDataDeletions(request, env);
      }

      // 概要は本人の権限を返し、権限のない項目は値を返さない（admin-api.ts）。
      if (pathname === "/api/admin/overview")
        return handleAdminOverview(request, env, session.sub);

      if (pathname === "/api/admin/outcomes/export") {
        // 運営が読まない環境では、成果の一覧と同じく存在しない API として扱う。
        if (!settings.operatorOutcomeAccess)
          return json(
            {
              error: "この環境では運営による成果の閲覧を止めています。",
              reason: "operator_access_disabled",
            },
            404,
          );
        if (
          !(await hasPermission(
            env.DB,
            session.sub,
            PERMISSIONS.readSharedOutcomes,
          ))
        )
          return error(403, "成果の閲覧権限がありません。");
        return handleAdminExport(request, env, session.sub);
      }

      if (pathname === "/api/admin/access") {
        if (
          !(await hasPermission(
            env.DB,
            session.sub,
            PERMISSIONS.manageSharedOutcomesAccess,
          ))
        )
          return error(403, "閲覧者の管理権限がありません。");
        const permission = ManagedReadPermissionSchema.safeParse(
          url.searchParams.get("permission") ?? PERMISSIONS.readSharedOutcomes,
        );
        if (!permission.success)
          return error(400, "管理できる閲覧権限を指定してください。");
        if (method === "GET") {
          const rows = await env.DB.prepare(
            "SELECT users.id, users.name, users.email FROM user_permissions JOIN users ON users.id = user_permissions.user_id WHERE user_permissions.permission = ? ORDER BY users.email",
          )
            .bind(permission.data)
            .all<{ id: string; name: string | null; email: string }>();
          return json({ users: rows.results });
        }
        if (method === "POST" || method === "DELETE") {
          const parsed = AccessEmailSchema.safeParse(
            await readJsonBody(request),
          );
          if (!parsed.success)
            return error(400, "メールアドレスを確認してください。");
          const user = await env.DB.prepare(
            "SELECT id FROM users WHERE lower(email) = lower(?)",
          )
            .bind(parsed.data.email)
            .first<{ id: string }>();
          if (!user)
            return error(
              404,
              "このユーザーはまだ Idea Boost に登録されていません。先に Google ログインしてください。",
            );
          // 権限の変更と記録を同じ batch にし、記録の無い変更を作らない。
          await env.DB.batch([
            method === "POST"
              ? env.DB.prepare(
                  "INSERT OR IGNORE INTO user_permissions(user_id,permission) VALUES(?,?)",
                ).bind(user.id, permission.data)
              : env.DB.prepare(
                  "DELETE FROM user_permissions WHERE user_id = ? AND permission = ?",
                ).bind(user.id, permission.data),
            operatorAuditStatement(env.DB, {
              action:
                method === "POST"
                  ? OPERATOR_AUDIT_ACTIONS.grantPermission
                  : OPERATOR_AUDIT_ACTIONS.revokePermission,
              actorUserId: session.sub,
              permission: permission.data,
              targetUserId: user.id,
            }),
          ]);
          return json({ ok: true });
        }
        return error(405, "利用できない操作です。");
      }

      if (pathname === "/api/admin/audit") {
        if (
          !(await hasPermission(
            env.DB,
            session.sub,
            PERMISSIONS.manageSharedOutcomesAccess,
          ))
        )
          return error(403, "閲覧記録を見る権限がありません。");
        if (method !== "GET") return error(405, "読み取り専用です。");
        const list = await listOperatorAudit(env.DB, url.searchParams);
        return list ? json(list) : error(400, "取得位置が不正です。");
      }

      if (extension) {
        const response = await extension(request, env, session);
        if (response) return response;
      }

      const room = await handleRooms(request, env, session);
      if (room) return room;

      return error(404, "not found");
    },
    async scheduled(
      _controller: ScheduledController,
      env: ApiWorkerEnv,
    ): Promise<void> {
      await deleteExpiredFeedback(env.DB);
      await purgeInactiveGuests(env).catch(() => {
        // 対象を選べなくても、後ろの削除・後片付けは続ける。
        console.warn({ event: "guest_purge_failed", operation: "select" });
      });
      await deleteExpiredOperatorAudit(env.DB);
      await deleteExpiredVoiceInputUsage(env.DB);
      await deleteExpiredCompletedRoomDeletionNotices(env.DB);
      await cleanupRoomCreations(env);
    },
  } satisfies ExportedHandler<ApiWorkerEnv>;
}

const apiWorker = createApiWorker();
export default apiWorker;

/**
 * 管理の Worker だけが service binding で呼ぶ入口（ADR 0071）。
 * 名前付きの entrypoint はインターネットから届かない。管理の API だけを通し、
 * セッションは管理の Worker が発行したもの（ADMIN_SESSION_SECRET で署名）だけを認める。
 * 公開の SESSION_SECRET のセッションはここでは通らず、管理のセッションは公開の入口で通らない。
 */
export async function handleAdminApi(
  request: Request,
  env: ApiWorkerEnv,
  ctx?: ExecutionContext,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (!isAdminApiPath(pathname, request.method)) return error(404, "not found");
  if (!env.ADMIN_SESSION_SECRET)
    return error(503, "管理の認証設定が未完了です。");
  return apiWorker.fetch(
    request,
    // 公開の入口を閉じる設定（ADMIN_ORIGIN）は、管理用の入口には効かせない。
    {
      ...env,
      SESSION_SECRET: env.ADMIN_SESSION_SECRET,
      ADMIN_ORIGIN: undefined,
    },
    ctx,
  );
}

export class AdminApi extends WorkerEntrypoint<ApiWorkerEnv> {
  override fetch(request: Request): Promise<Response> {
    return handleAdminApi(request, this.env, this.ctx);
  }
}
