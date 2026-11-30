import { apiFetch } from "@/lib/api-client";

const HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
// 件数が多いと RoomDO の読み出しに時間がかかるため、通常より長く待つ。
const EXPORT_TIMEOUT_MS = 30_000;

// ローカル開発用の転送。本番では app-worker が /api/* を api-worker へ直接渡す。
export async function GET(request: Request): Promise<Response> {
  const source = new URL(request.url).searchParams;
  const params = new URLSearchParams();
  for (const key of ["from", "to", "format"]) {
    const value = source.get(key);
    if (value !== null) params.set(key, value);
  }
  try {
    const response = await apiFetch(
      `/api/admin/outcomes/export${params.size ? `?${params}` : ""}`,
      { cache: "no-store" },
      EXPORT_TIMEOUT_MS,
    );
    const headers = new Headers(HEADERS);
    for (const key of ["Content-Type", "Content-Disposition"]) {
      const value = response.headers.get(key);
      if (value) headers.set(key, value);
    }
    return new Response(await response.arrayBuffer(), {
      status: response.status,
      headers,
    });
  } catch {
    return Response.json(
      { error: "unavailable" },
      { status: 503, headers: HEADERS },
    );
  }
}
