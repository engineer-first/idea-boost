// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiFetch }));

import { GET } from "./route";

describe("成果の書き出しプロキシ", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });
  it("期間と形式だけをWorkerへ渡し、ファイル名と本文をそのまま返す", async () => {
    apiFetch.mockResolvedValue(
      new Response("ルーム名\r\n", {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="a.csv"',
        },
      }),
    );
    const response = await GET(
      new Request(
        "https://app.test/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&format=csv&q=x",
      ),
    );
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&format=csv",
      { cache: "no-store" },
      30_000,
    );
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="a.csv"',
    );
    expect(response.headers.get("Content-Type")).toContain("text/csv");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.text()).toBe("ルーム名\r\n");
  });
  it("Workerの403をそのまま返す", async () => {
    apiFetch.mockResolvedValue(
      Response.json({ error: "forbidden" }, { status: 403 }),
    );
    expect(
      (await GET(new Request("https://app.test/api/admin/outcomes/export")))
        .status,
    ).toBe(403);
  });
});
