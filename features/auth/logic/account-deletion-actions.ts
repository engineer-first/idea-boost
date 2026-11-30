"use server";

import {
  type AccountDeletionInput,
  AccountDeletionResultSchema,
} from "@/contracts/account-deletion";
import { apiFetch } from "@/lib/api-client";
import { clearSessionCookie } from "@/lib/session/cookie";
import { getCurrentUser } from "@/lib/session/current-user";

export type AccountDeletionResult = { ok: true } | { ok: false; error: string };

const RETRY =
  "削除を完了できませんでした。接続を確認して、もう一度お試しください。";

/** 本人のアカウントとデータを削除する。取り消せない。 */
export async function deleteAccount(
  expectedPrincipal: string,
): Promise<AccountDeletionResult> {
  const user = await getCurrentUser();
  if (!user || user.sub !== expectedPrincipal)
    return {
      ok: false,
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
    if (response.ok && AccountDeletionResultSchema.safeParse(body).success) {
      // ページを再検証すると未ログインとしてログイン画面へ移り、完了を伝えられない。
      // 完了の画面からトップへ移るときに、ヘッダーも未ログインに戻る。
      await clearSessionCookie();
      return { ok: true };
    }
    const error =
      body && typeof body === "object" && "error" in body
        ? String((body as { error: unknown }).error)
        : RETRY;
    return { ok: false, error };
  } catch {
    return { ok: false, error: RETRY };
  }
}
