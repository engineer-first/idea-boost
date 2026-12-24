// 現在のログインユーザーの取得。
// セッション Cookie のトークンを検証し、ペイロードをそのまま返す。
// Next 公式ドキュメントの推奨（Proxy に頼らず各 Server Function 内で検証する）
// に従い、認証が必要な箇所は毎回この関数を通す。
import { cookies } from "next/headers";
import {
  TOKEN_AUDIENCE,
  type VerifiedSession,
  VerifiedSessionSchema,
} from "@/contracts/session";
import { SESSION_COOKIE_NAME } from "@/contracts/session-cookie";
import { getSessionSecret, isAuthConfigured } from "@/lib/session/env";
import { verifyToken } from "@/lib/session/token";

export async function getCurrentUser(): Promise<VerifiedSession | null> {
  // 認証設定より先に Cookie を読む。本番ビルドは SESSION_SECRET なしで走るため、
  // 先に return すると共通レイアウトを通る画面が静的と判定され、
  // 実行時の Cookie 読み取りで DYNAMIC_SERVER_USAGE の 500 になる（#993）。
  const cookieStore = await cookies();
  if (!isAuthConfigured()) {
    return null;
  }

  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  return verifyToken(token, VerifiedSessionSchema, {
    secret: getSessionSecret(),
    audience: TOKEN_AUDIENCE.session,
  });
}
