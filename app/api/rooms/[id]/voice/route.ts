import { VOICE_CLIP_MAX_BYTES } from "@/contracts/voice-input";
import { apiFetch } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";

const headers = { "Cache-Control": "private, no-store" };

/**
 * 声で書く。声は残さず api-worker へ渡すだけで、在籍・長さ・1 日の上限の確かめは api-worker が行う。
 * 本番のブラウザからの /api は api-worker に直接届き、ここは通らない（docs/operations/api-route.md）。
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return Response.json(
      { error: "操作元を確認できません。" },
      { status: 403, headers },
    );
  if (!(await getCurrentUser()))
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  if (!(Number(request.headers.get("Content-Length")) <= VOICE_CLIP_MAX_BYTES))
    return Response.json(
      { error: "声が長すぎます。" },
      { status: 413, headers },
    );
  const { id } = await context.params;
  const lang = new URL(request.url).searchParams.get("lang") ?? "";
  try {
    const response = await apiFetch(
      `/api/rooms/${encodeURIComponent(id)}/voice?${new URLSearchParams({ lang })}`,
      {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/octet-stream" },
        body: await request.arrayBuffer(),
        signal: request.signal,
      },
      30_000,
    );
    return Response.json(await response.json(), {
      status: response.status,
      headers,
    });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
