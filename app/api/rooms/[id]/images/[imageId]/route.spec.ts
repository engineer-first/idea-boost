import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { BOARD_HTML_CSP } from "@/contracts/board-image";
import { GET } from "./route";

const request = new Request("https://app.test/api/rooms/room/images/image");
const context = { params: Promise.resolve({ id: "room", imageId: "image" }) };
beforeEach(() => vi.resetAllMocks());

it("未認証はWorkerへ問い合わせず401", async () => {
  mocks.user.mockResolvedValue(null);
  expect((await GET(request, context)).status).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});

it.each(["image/png", "image/jpeg", "image/webp", "text/plain; charset=utf-8"])(
  "Workerの %s をそのまま返し、ほかで解釈させない",
  async (type) => {
    mocks.user.mockResolvedValue({ sub: "user" });
    mocks.api.mockResolvedValue(
      new Response(new Uint8Array([9, 8]), {
        headers: { "Content-Type": type },
      }),
    );
    const response = await GET(request, context);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(type);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([9, 8]),
    );
    expect(mocks.api).toHaveBeenCalledWith("/api/rooms/room/images/image", {
      cache: "no-store",
      signal: request.signal,
    });
  },
);

it("画面の HTML は、スクリプトを Tailwind の CDN だけに絞り、別の origin に隔てる CSP で返す", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValue(
    new Response("<!DOCTYPE html><html></html>", {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }),
  );
  const response = await GET(request, context);
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
  expect(response.headers.get("Content-Security-Policy")).toBe(BOARD_HTML_CSP);
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  // 画像と要約の文字は、今までどおりスクリプトを一切動かさない。
  mocks.api.mockResolvedValue(
    new Response("x", { headers: { "Content-Type": "image/png" } }),
  );
  expect(
    (await GET(request, context)).headers.get("Content-Security-Policy"),
  ).toBe("default-src 'none'; sandbox");
});

it("見つからない・ほかの形式は404", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValueOnce(new Response("x", { status: 404 }));
  expect((await GET(request, context)).status).toBe(404);
  mocks.api.mockResolvedValueOnce(
    new Response("<html>", { headers: { "Content-Type": "text/html" } }),
  );
  expect((await GET(request, context)).status).toBe(404);
});
