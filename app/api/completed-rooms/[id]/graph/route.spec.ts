import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { GET, POST } from "./route";

const context = { params: Promise.resolve({ id: "room" }) };
const place = {
  action: "create",
  kind: "prompt",
  parents: ["outcome"],
  instruction: "困りごとを 3 行で",
  x: 0,
  y: 0,
};
function request(body: unknown = place, origin = "https://app.test") {
  return new Request("https://app.test/api/completed-rooms/room/graph", {
    method: "POST",
    headers: { Origin: origin },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.api.mockResolvedValue(Response.json({ cards: [] }));
});
it("未認証は読み書きとも Worker へ渡さない", async () => {
  mocks.user.mockResolvedValue(null);
  expect((await POST(request(), context)).status).toBe(401);
  expect(
    (
      await GET(
        new Request("https://app.test/api/completed-rooms/room/graph"),
        context,
      )
    ).status,
  ).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});
it("異なる origin・回答の偽装・知らない操作・長すぎる指示を Worker へ渡さない", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  expect(
    (await POST(request(undefined, "https://other.test"), context)).status,
  ).toBe(403);
  for (const body of [
    { ...place, answer: "偽の回答" },
    { action: "answer", cardId: crypto.randomUUID(), answer: "x" },
    { ...place, instruction: "x".repeat(4001) },
    { ...place, instruction: "x".repeat(20000) },
  ])
    expect((await POST(request(body), context)).status).toBe(400);
  expect(mocks.api).not.toHaveBeenCalled();
});
it("本人の操作を検証済みの形で Worker へ転送し、結果をそのまま返す", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValue(
    Response.json({ error: "上限" }, { status: 409 }),
  );
  const response = await POST(request(), context);
  expect(response.status).toBe(409);
  expect(mocks.api).toHaveBeenCalledWith(
    "/api/completed-rooms/room/graph",
    expect.objectContaining({ method: "POST", body: JSON.stringify(place) }),
    90000,
  );
});
