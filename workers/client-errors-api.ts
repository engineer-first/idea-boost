// POST /api/client-errors — ブラウザで起きた例外の種類と位置を、Workers Logs に 1 行残す。
// ログインしていない人の画面（LP・ログイン）でも起きるので、セッションを求めない。
// 代わりに、同じサイトからの要求・決めた値だけ・大きさと回数の上限で絞る。利用者もルームも残さない。
import {
  CLIENT_ERROR_MAX_BYTES,
  ClientErrorReportSchema,
} from "../contracts/client-error";

const reply = (status: number) =>
  new Response(null, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

export async function handleClientErrorReport(
  request: Request,
  env: { CLIENT_ERROR_RATE_LIMITER?: RateLimit },
  readBody: (request: Request, limit: number) => Promise<ArrayBuffer | null>,
): Promise<Response> {
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return reply(403);
  // 接続元は数えるためだけに使い、残さない。
  const limited = await env.CLIENT_ERROR_RATE_LIMITER?.limit({
    key: request.headers.get("CF-Connecting-IP") ?? "unknown",
  });
  if (limited && !limited.success) return reply(429);
  const body = await readBody(request, CLIENT_ERROR_MAX_BYTES);
  if (!body) return reply(400);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return reply(400);
  }
  const report = ClientErrorReportSchema.safeParse(json);
  if (!report.success) return reply(400);
  // 誰でも送れるので、エラーの段では残さない。見張りは専用の条件で読む（本物の例外を押し出させない）。
  console.info({ event: "client_error", ...report.data });
  return reply(204);
}
