import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { GET, POST } from "./route";

const context = { params: Promise.resolve({ id: "room" }) };
function request(
  body: unknown = { section: "problem", revision: 0, body: "困りごと" },
  origin = "https://app.test",
) {
  return new Request("https://app.test/api/completed-rooms/room/prd", {
    method: "POST",
    headers: { Origin: origin },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.api.mockResolvedValue(Response.json({ sections: [] }));
});
it("未認証は読み書きとも Worker へ渡さない", async () => {
  mocks.user.mockResolvedValue(null);
  expect((await POST(request(), context)).status).toBe(401);
  expect(
    (
      await GET(
        new Request("https://app.test/api/completed-rooms/room/prd"),
        context,
      )
    ).status,
  ).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});
it("異なる origin・知らない項目・長すぎる本文を Worker へ渡さない", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  expect(
    (await POST(request(undefined, "https://other.test"), context)).status,
  ).toBe(403);
  for (const body of [
    { section: "problem", revision: 0, body: "x", author: "ai" },
    { section: "problem", revision: 0, body: "x".repeat(4001) },
    { section: "problem", revision: 0, body: "x".repeat(20000) },
  ])
    expect((await POST(request(body), context)).status).toBe(400);
  expect(mocks.api).not.toHaveBeenCalled();
});
it("本人の更新を検証済みの形で Worker へ転送し、版の衝突をそのまま返す", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValue(
    Response.json({ error: "conflict", latest: {} }, { status: 409 }),
  );
  const response = await POST(request(), context);
  expect(response.status).toBe(409);
  expect(mocks.api).toHaveBeenCalledWith(
    "/api/completed-rooms/room/prd",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        section: "problem",
        revision: 0,
        body: "困りごと",
      }),
    }),
    90000,
  );
});
