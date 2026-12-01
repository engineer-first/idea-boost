import {
  type AccountLinkResult,
  AccountLinkResultSchema,
} from "@/contracts/account-link";

// 画面の文言は messages の app.accountLink にある。ここでは戻り先の値だけを読む。
export function parseAccountLinkResult(
  value: unknown,
): AccountLinkResult | undefined {
  const parsed = AccountLinkResultSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
