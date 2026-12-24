import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { POST } from "./route";

const context = { params: Promise.resolve({ id: "room", cardId: "card" }) };
function request(body: unknown, origin = "https://app.test") {
  return new Request("https://app.test/x", {
    method: "POST",
    headers: { Origin: origin },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValue(Response.json({ result: "added" }));
});

it("未認証・異なる origin・形の合わない入力は Worker へ渡さない", async () => {
  const text = "### 触れる画面案";
  expect(
    (await POST(request({ text }, "https://other.test"), context)).status,
  ).toBe(403);
  for (const body of [
    { text: "" },
    { text, section: "problem" },
    { text: "x".repeat(20000) },
  ])
    expect((await POST(request(body), context)).status).toBe(400);
  mocks.user.mockResolvedValue(null);
  expect((await POST(request({ text }), context)).status).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});

it("本人の文だけを、カードの企画書の口へ渡す", async () => {
  const response = await POST(request({ text: "### 触れる画面案" }), context);
  expect(await response.json()).toEqual({ result: "added" });
  expect(mocks.api).toHaveBeenCalledWith(
    "/api/completed-rooms/room/touch-screens/card/prd",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ text: "### 触れる画面案" }),
    }),
    90000,
  );
});
