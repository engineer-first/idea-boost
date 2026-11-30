import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { GET, POST } from "./route";

const context = { params: Promise.resolve({ id: "room" }) };
const step = {
  id: "8b0d5a9e-5f43-4f1f-9d0a-2f7f5d1e2a11",
  owner: "山田",
  action: "5人に聞く",
  due: null,
  status: "planned",
};
function request(
  body: unknown = { section: "steps", revision: 0, value: [step] },
  origin = "https://app.test",
) {
  return new Request(
    "https://app.test/api/completed-rooms/room/follow-through",
    { method: "POST", headers: { Origin: origin }, body: JSON.stringify(body) },
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.api.mockResolvedValue(Response.json({ revision: 1 }));
});
it("未認証は読み書きとも Worker へ渡さない", async () => {
  mocks.user.mockResolvedValue(null);
  expect((await POST(request(), context)).status).toBe(401);
  expect(
    (
      await GET(
        new Request("https://app.test/api/completed-rooms/room/follow-through"),
        context,
      )
    ).status,
  ).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});
it("異なる origin・形の違う入力・大きすぎる本文を Worker へ渡さない", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  expect(
    (await POST(request(undefined, "https://other.test"), context)).status,
  ).toBe(403);
  expect(
    (
      await POST(
        request({ section: "steps", revision: 0, value: [], userId: "x" }),
        context,
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        request({
          section: "check-in",
          revision: 0,
          value: { date: null, spreadTo: "a".repeat(20000) },
        }),
        context,
      )
    ).status,
  ).toBe(400);
  expect(mocks.api).not.toHaveBeenCalled();
});
it("本人の更新を検証済みの形で Worker へ転送し、版の衝突をそのまま返す", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValue(
    Response.json({ error: "conflict", latest: {} }, { status: 409 }),
  );
  const response = await POST(request(), context);
  expect(response.status).toBe(409);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.api).toHaveBeenCalledWith(
    "/api/completed-rooms/room/follow-through",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ section: "steps", revision: 0, value: [step] }),
    }),
    90000,
  );
});
