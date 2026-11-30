import { apiFetch } from "@/lib/api-client";

const HEADERS = { "Cache-Control": "private, no-store" };

// ローカル開発用の転送。本番では app-worker が /api/* を api-worker へ直接渡す。
export async function GET(request: Request): Promise<Response> {
  const cursor = new URL(request.url).searchParams.get("cursor");
  try {
    const response = await apiFetch(
      `/api/admin/deletions${cursor === null ? "" : `?${new URLSearchParams({ cursor })}`}`,
      { cache: "no-store" },
    );
    return Response.json(await response.json(), {
      status: response.status,
      headers: HEADERS,
    });
  } catch {
    return Response.json(
      { error: "unavailable" },
      { status: 503, headers: HEADERS },
    );
  }
}
