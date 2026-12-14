import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { DELETE } from "./route";

const principal = "a1111111-1111-4111-8111-111111111111";
function request(
  body: unknown = { expectedPrincipal: principal },
  origin = "https://app.test",
) {
  return new Request("https://app.test/api/me/ai-connections", {
    method: "DELETE",
    headers: { Origin: origin },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.api.mockResolvedValue(new Response(null, { status: 204 }));
});
it("ほかの画面・未ログイン・余計な値の混じった外す要求は Worker へ渡さない", async () => {
  mocks.user.mockResolvedValue({ sub: principal });
  expect((await DELETE(request(undefined, "https://other.test"))).status).toBe(
    403,
  );
  expect(
    (await DELETE(request({ expectedPrincipal: principal, userId: "x" })))
      .status,
  ).toBe(400);
  mocks.user.mockResolvedValue(null);
  expect((await DELETE(request())).status).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});
it("本人の外す要求を Worker へ渡し、結果の状態だけを返す", async () => {
  mocks.user.mockResolvedValue({ sub: principal });
  const response = await DELETE(request());
  expect(response.status).toBe(204);
  expect(mocks.api).toHaveBeenCalledWith(
    "/api/me/ai-connections",
    expect.objectContaining({
      method: "DELETE",
      body: JSON.stringify({ expectedPrincipal: principal }),
    }),
  );
});
