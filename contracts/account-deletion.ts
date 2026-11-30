import { z } from "zod";

// 本人による退会（アカウントとデータの削除）。取り消せない。
// expectedPrincipal は画面を開いたときの本人。別の本人に切り替わったタブからの
// 誤った削除を止める（ほかの操作と同じ形）。
export const AccountDeletionInputSchema = z.strictObject({
  expectedPrincipal: z.string().min(1),
});
export type AccountDeletionInput = z.infer<typeof AccountDeletionInputSchema>;

export const AccountDeletionResultSchema = z.object({
  deleted: z.literal(true),
});

// ゲストは Cookie だけが本人の証明で、Cookie は最後の発行から 7 日で切れる
// （lib/session/cookie.ts の SESSION_TTL_SECONDS）。切れたゲストには誰も戻れないため、
// 最後の発行から 8 日（1 日の余裕）を過ぎたゲストを毎時の cron で退会と同じ形に消す。
export const GUEST_IDENTITY_RETENTION_MS = 8 * 24 * 60 * 60 * 1000;

export function isInactiveGuest(sessionIssuedAt: number, now: number): boolean {
  return now - sessionIssuedAt > GUEST_IDENTITY_RETENTION_MS;
}
