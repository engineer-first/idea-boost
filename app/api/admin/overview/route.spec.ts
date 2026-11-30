// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiFetch }));

import { GET } from "./route";

describe("管理画面の概要プロキシ", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });
  it("期間だけをWorkerへ渡し、応答の状態をそのまま返す", async () => {
    apiFetch.mockResolvedValue(
      Response.json({ error: "forbidden" }, { status: 400 }),
    );
    const response = await GET(
      new Request(
        "https://app.test/api/admin/overview?from=2026-03-01&to=2026-03-31&ignored=x",
      ),
    );
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/admin/overview?from=2026-03-01&to=2026-03-31",
      { cache: "no-store" },
    );
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });
  it("Workerに届かないときは503を返す", async () => {
    apiFetch.mockImplementation(async () => {
      throw new Error("down");
    });
    expect(
      (await GET(new Request("https://app.test/api/admin/overview"))).status,
    ).toBe(503);
  });
});
