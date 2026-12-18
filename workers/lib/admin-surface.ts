// 運営者だけが使う「管理の口」の範囲（ADR 0071）。
// 管理の Worker（admin-app-worker.ts）が受ける画面と、api-worker の管理用の入口（AdminApi）が
// 受ける API を、この 1 か所で決める。公開の Worker から管理の口を閉じるのも、ここで決める。

/** 管理の画面。運営者の権限で全ルームの成果・意見・権限・削除を扱う。 */
export function isAdminPagePath(pathname: string): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/shared-outcomes" ||
    pathname === "/feedback"
  );
}

/** 運営者だけが使う API。意見は、参加者が送る口（/api/rooms/:id/feedback）を含めず、一覧だけ。 */
function isAdminOnlyApiPath(pathname: string): boolean {
  return (
    pathname === "/api/feedback" ||
    pathname.startsWith("/api/admin/") ||
    pathname === "/api/shared-outcomes" ||
    pathname.startsWith("/api/shared-outcomes/")
  );
}

/**
 * 管理用の入口（AdminApi）が通す API。
 * 本人の表示名は、共通のヘッダー（app/layout.tsx）が描画のたびに読むので、読むだけ通す。
 */
export function isAdminApiPath(pathname: string, method: string): boolean {
  if (pathname === "/api/feedback" || pathname === "/api/me/display-name")
    return method === "GET";
  return isAdminOnlyApiPath(pathname);
}

/**
 * 管理のオリジン（ADMIN_ORIGIN）を持つ公開の Worker で、存在しない道として閉じる管理の口。
 * ADMIN_ORIGIN の無い環境（専用環境）は、今までどおり公開の Worker が管理の口も受ける。
 */
export function isClosedOnPublic(
  pathname: string,
  adminOrigin: string | undefined,
): boolean {
  if (!adminOrigin) return false;
  return isAdminPagePath(pathname) || isAdminOnlyApiPath(pathname);
}
