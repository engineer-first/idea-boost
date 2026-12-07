import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { GET } from "./route";

const cardId = "b1000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ id: "room", cardId }) };
const get = () =>
  GET(
    new Request(
      `https://app.test/api/completed-rooms/room/graph/mockups/${cardId}/image`,
    ),
    context,
  );
beforeEach(() => {
  vi.resetAllMocks();
});

it("未認証は Worker へ渡さない", async () => {
  mocks.user.mockResolvedValue(null);
  expect((await get()).status).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});

it("画面の縮小画像を、受けた形式のまま返す", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValue(
    new Response(new Uint8Array([1, 2, 3]), {
      headers: { "Content-Type": "image/jpeg" },
    }),
  );
  const response = await get();
  expect(mocks.api).toHaveBeenCalledWith(
    `/api/completed-rooms/room/graph/mockups/${cardId}/image`,
    expect.objectContaining({ cache: "no-store" }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("image/jpeg");
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(
    new Uint8Array([1, 2, 3]),
  );
});

it("画像でない応答や見つからないときは、画像として返さない", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValue(
    new Response("<script>", { headers: { "Content-Type": "text/html" } }),
  );
  expect((await get()).status).toBe(404);
  mocks.api.mockResolvedValue(
    Response.json({ error: "無い" }, { status: 404 }),
  );
  expect((await get()).status).toBe(404);
});
