import { apiFetch } from "@/lib/api-client";

const HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

// ローカル開発用の転送。本番では app-worker が /api/* を api-worker へ直接渡す。
export async function GET(request: Request): Promise<Response> {
  const source = new URL(request.url).searchParams;
  const params = new URLSearchParams();
  for (const key of ["from", "to"]) {
    const value = source.get(key);
    if (value !== null) params.set(key, value);
  }
  try {
    const response = await apiFetch(
      `/api/admin/overview${params.size ? `?${params}` : ""}`,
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
