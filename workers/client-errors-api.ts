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
): Promise<Response> {
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return reply(403);
  // 接続元は数えるためだけに使い、残さない。
  const limited = await env.CLIENT_ERROR_RATE_LIMITER?.limit({
    key: request.headers.get("CF-Connecting-IP") ?? "unknown",
  });
  if (limited && !limited.success) return reply(429);
  if (Number(request.headers.get("Content-Length")) > CLIENT_ERROR_MAX_BYTES)
    return reply(400);
  const body = await request.text();
  if (body.length > CLIENT_ERROR_MAX_BYTES) return reply(400);
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return reply(400);
  }
  const report = ClientErrorReportSchema.safeParse(json);
  if (!report.success) return reply(400);
  console.error({ event: "client_error", ...report.data });
  return reply(204);
}
