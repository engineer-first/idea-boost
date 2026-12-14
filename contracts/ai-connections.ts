import { z } from "zod";

/** AI が自分で名乗った名前の、画面に出す長さの上限。 */
export const AI_CONNECTION_NAME_MAX = 80;

/**
 * 自分の AI（MCP）を Idea Boost につないだ記録の 1 件。OAuth の許可（grant）から作る。
 * 名前は AI が登録のときに自分で名乗ったもの。鍵やトークンの値は含めない。
 */
export const AiConnectionSchema = z.strictObject({
  name: z.string().min(1).max(AI_CONNECTION_NAME_MAX),
  /** 許可した時刻（ミリ秒）。 */
  connectedAt: z.int().nonnegative(),
  /** 最後にトークンを受け取った時刻（ミリ秒）。記録が無ければ null。 */
  lastUsedAt: z.int().nonnegative().nullable(),
});
export type AiConnection = z.infer<typeof AiConnectionSchema>;

/**
 * 「自分の AI をつなぐ」ダイアログが読む、つなぐ先と、本人がつないだ AI。
 * url が null なら、この環境ではつなげない。
 * signInRequired はゲストで、Google でログインするとつなげることを示す（connections は空）。
 */
export const AiConnectionsResponseSchema = z.strictObject({
  url: z.url().nullable(),
  signInRequired: z.boolean(),
  connections: z.array(AiConnectionSchema),
});
export type AiConnectionsResponse = z.infer<typeof AiConnectionsResponseSchema>;

/**
 * 本人がつないだ AI をすべて外す。トークンを無効にし、本人が今いるルームの AI の席も外す。
 * expectedPrincipal は画面を開いたときの本人。別の本人に切り替わったタブからは外さない。
 */
export const DisconnectAiInputSchema = z.strictObject({
  expectedPrincipal: z.guid(),
});
export type DisconnectAiInput = z.infer<typeof DisconnectAiInputSchema>;
