// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiFetch }));

import { DELETE } from "./route";

const roomId = "123e4567-e89b-42d3-a456-426614174000";
beforeEach(() => {
  apiFetch.mockReset();
});

it("ルームの削除をWorkerへ渡し、応答の状態をそのまま返す", async () => {
  apiFetch.mockResolvedValue(
    Response.json({ error: "forbidden" }, { status: 403 }),
  );
  const response = await DELETE(new Request("https://app.test"), {
    params: Promise.resolve({ id: roomId }),
  });
  expect(apiFetch).toHaveBeenCalledWith(`/api/admin/rooms/${roomId}/data`, {
    method: "DELETE",
    cache: "no-store",
  });
  expect(response.status).toBe(403);
});

it("ルームIDの形でないパスはWorkerへ渡さず404にする", async () => {
  const response = await DELETE(new Request("https://app.test"), {
    params: Promise.resolve({ id: "../access" }),
  });
  expect(response.status).toBe(404);
  expect(apiFetch).not.toHaveBeenCalled();
});
