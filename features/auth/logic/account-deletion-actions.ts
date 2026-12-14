"use server";

import {
  type AccountDeletionInput,
  AccountDeletionResultSchema,
} from "@/contracts/account-deletion";
import { apiFetch } from "@/lib/api-client";
import { clearSessionCookie } from "@/lib/session/cookie";
import { getCurrentUser } from "@/lib/session/current-user";

// reason は、日本語で届く error を訳さずに画面が言い分けるための種類。
export type AccountDeletionResult =
  | { ok: true }
  | { ok: false; error: string; reason?: "principal-changed" };

const RETRY =
  "削除を完了できませんでした。接続を確認して、もう一度お試しください。";

/**
 * 本人のアカウントとデータを削除する。取り消せない。
 * 成功したらこの端末のログインを消して成功を返す。LP への移動と、ブラウザに残る
 * 最後のルームの記録の削除はクライアントが行う（ここで redirect() すると、
 * クライアントの await が reject で終わり、成功の後片付けができない）。
 */
export async function deleteAccount(
  expectedPrincipal: string,
): Promise<AccountDeletionResult> {
  const user = await getCurrentUser();
  if (!user || user.sub !== expectedPrincipal)
    return {
      ok: false,
      reason: "principal-changed",
      error: "ログイン状態が変わりました。再読み込みしてください。",
    };
  try {
    const response = await apiFetch("/api/me/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedPrincipal,
      } satisfies AccountDeletionInput),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok || !AccountDeletionResultSchema.safeParse(body).success)
      return {
        ok: false,
        error:
          body && typeof body === "object" && "error" in body
            ? String((body as { error: unknown }).error)
            : RETRY,
      };
  } catch {
    return { ok: false, error: RETRY };
  }
  await clearSessionCookie();
  return { ok: true };
}
