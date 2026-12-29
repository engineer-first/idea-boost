import { beforeEach, expect, it, vi } from "vitest";
import { VOICE_CLIP_MAX_BYTES } from "@/contracts/voice-input";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { GET, POST } from "./route";

function voice(bytes = 4, origin = "https://app.test") {
  return new Request("https://app.test/api/rooms/room/voice?lang=ja&extra=1", {
    method: "POST",
    headers: { Origin: origin, "Content-Length": String(bytes) },
    body: new Uint8Array(4),
  });
}
const context = { params: Promise.resolve({ id: "room" }) };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ sub: "user" });
});

it("未認証・ほかのサイト・長すぎる声はWorkerへ送らない", async () => {
  expect((await POST(voice(4, "https://evil.test"), context)).status).toBe(403);
  expect((await POST(voice(VOICE_CLIP_MAX_BYTES + 2), context)).status).toBe(
    413,
  );
  mocks.user.mockResolvedValue(null);
  expect((await POST(voice(), context)).status).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});

it("長さの申告が無くても、上限を超えた声はWorkerへ送らない", async () => {
  const request = new Request("https://app.test/api/rooms/room/voice?lang=ja", {
    method: "POST",
    headers: { Origin: "https://app.test" },
    body: new Uint8Array(VOICE_CLIP_MAX_BYTES + 2),
  });
  expect(request.headers.get("Content-Length")).toBeNull();
  expect((await POST(request, context)).status).toBe(413);
  expect(mocks.api).not.toHaveBeenCalled();
});

it("声と言語だけをWorkerへ渡し、結果をそのまま返す", async () => {
  mocks.api.mockResolvedValue(Response.json({ ok: true, text: "席" }));
  const response = await POST(voice(), context);
  expect(await response.json()).toEqual({ ok: true, text: "席" });
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.api.mock.calls[0]?.[0]).toBe("/api/rooms/room/voice?lang=ja");
});

it("送り直しの番号があれば、Workerへ渡す", async () => {
  mocks.api.mockResolvedValue(Response.json({ ok: true, text: "席" }));
  const request = new Request(
    "https://app.test/api/rooms/room/voice?lang=ja&clip=c1",
    {
      method: "POST",
      headers: { Origin: "https://app.test" },
      body: new Uint8Array(4),
    },
  );
  await POST(request, context);
  expect(mocks.api.mock.calls[0]?.[0]).toBe(
    "/api/rooms/room/voice?lang=ja&clip=c1",
  );
});

it("聞き始める前の確認は、ログインした人だけWorkerへ渡す", async () => {
  const request = new Request("https://app.test/api/rooms/room/voice");
  mocks.api.mockResolvedValue(Response.json({ ok: true }));
  expect(await (await GET(request, context)).json()).toEqual({ ok: true });
  mocks.api.mockClear();
  mocks.user.mockResolvedValue(null);
  expect((await GET(request, context)).status).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});

it("通信の失敗は503", async () => {
  mocks.api.mockRejectedValue(new Error());
  expect((await POST(voice(), context)).status).toBe(503);
});
