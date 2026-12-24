// 「ログインしていない人が、ページを HTML で開いた」要求かを見分ける。
// 公開ページを使い回す 2 つの道（描いておいた HTML・Cache API）と、A/B テストの割り当てで同じ判定を使う。
import { SESSION_COOKIE_NAME } from "../../contracts/session-cookie";

/** Next.js のクライアント遷移・先読みのリクエスト。HTML でなく RSC を返すので対象にしない。 */
const RSC_HEADERS = [
  "rsc",
  "next-router-prefetch",
  "next-router-state-tree",
  "next-router-segment-prefetch",
];

export function hasSessionCookie(request: Request): boolean {
  return (request.headers.get("cookie") ?? "")
    .split(";")
    .some((part) => part.trim().startsWith(`${SESSION_COOKIE_NAME}=`));
}

export function isAnonymousPageRequest(request: Request): boolean {
  return (
    !hasSessionCookie(request) &&
    !RSC_HEADERS.some((name) => request.headers.has(name))
  );
}
