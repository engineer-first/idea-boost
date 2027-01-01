import {
  AccessEmailSchema,
  ManagedReadPermissionSchema,
  PERMISSIONS,
} from "../contracts/access";
import type { DeploymentSettings } from "../contracts/deployment-settings";
import { OPERATOR_AUDIT_ACTIONS } from "../contracts/operator-audit";
import type { VerifiedSession } from "../contracts/session";
import {
  handleAdminContext,
  handleAdminExport,
  handleAdminOverview,
  handleDataDeletions,
} from "./admin-api";
import type { ApiWorkerEnv } from "./api-worker";
import { hasPermission } from "./lib/access";
import { error, json, readJsonBody } from "./lib/api-response";
import { namedDurableObject } from "./lib/durable-object-location";
import { isCreationPublished } from "./lib/room-creation";
import {
  listOperatorAudit,
  operatorAuditStatement,
  recordOperatorAction,
  sharedOutcomeAuditTarget,
} from "./operator-audit";
import { handleRoomDataDeletion } from "./room-data-deletion-api";
import { handleSharedOutcomes } from "./shared-outcomes-api";

/** 運営の操作の入口。受け持たない道とメソッドなら null。感想の一覧（/api/feedback）だけは feedback.ts が権限と記録を持つ。 */
export async function handleOperator(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
  settings: DeploymentSettings,
): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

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
        return error(503, "閲覧を記録できませんでした。再試行してください。");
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
      const parsed = AccessEmailSchema.safeParse(await readJsonBody(request));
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

  return null;
}
