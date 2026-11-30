import { isUuid } from "@/contracts/ids";
import { apiFetch } from "@/lib/api-client";

const HEADERS = { "Cache-Control": "private, no-store" };

// ローカル開発用の転送。本番では app-worker が /api/* を api-worker へ直接渡す。
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  if (!isUuid(id))
    return Response.json(
      { error: "ルームが見つかりませんでした。" },
      { status: 404, headers: HEADERS },
    );
  try {
    const response = await apiFetch(`/api/admin/rooms/${id}/data`, {
      method: "DELETE",
      cache: "no-store",
    });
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
