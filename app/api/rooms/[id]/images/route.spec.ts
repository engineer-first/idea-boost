import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), api: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));

import { POST } from "./route";

const query =
  "id=71111111-1111-4111-8111-111111111111&kind=image&x=0&y=0&width=320&height=240";
function upload(body: BodyInit = new Uint8Array([1, 2, 3])) {
  return new Request(
    `https://app.test/api/rooms/room/images?${query}&extra=1`,
    {
      method: "POST",
      headers: { "Content-Type": "image/png", Origin: "https://app.test" },
      body,
    },
  );
}
const context = { params: Promise.resolve({ id: "room" }) };
beforeEach(() => vi.resetAllMocks());

it("未認証はWorkerへ送らず401", async () => {
  mocks.user.mockResolvedValue(null);
  expect((await POST(upload(), context)).status).toBe(401);
  expect(mocks.api).not.toHaveBeenCalled();
});

it("置き方と中身と形式をWorkerへ渡し、結果をそのまま返す", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockResolvedValue(Response.json({ ok: false, reason: "limit" }));
  const response = await POST(upload(), context);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: false, reason: "limit" });
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  const [path, init] = mocks.api.mock.calls[0] as [string, RequestInit];
  expect(path).toBe(`/api/rooms/room/images?${query}`);
  expect(init.method).toBe("POST");
  expect(new Headers(init.headers).get("Content-Type")).toBe("image/png");
  expect(new Uint8Array(init.body as ArrayBuffer)).toEqual(
    new Uint8Array([1, 2, 3]),
  );
});

it("大きすぎる本文はWorkerへ送らず、置けない理由で返す", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  const response = await POST(upload(new Uint8Array(1_600_000)), context);
  expect(await response.json()).toEqual({ ok: false, reason: "too-large" });
  expect(mocks.api).not.toHaveBeenCalled();
});

it("通信の失敗は503", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  mocks.api.mockRejectedValue(new Error());
  expect((await POST(upload(), context)).status).toBe(503);
});

it("ほかのサイトからの送信はWorkerへ送らず403", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  const request = new Request(
    `https://app.test/api/rooms/room/images?${query}`,
    {
      method: "POST",
      headers: { "Content-Type": "image/png", Origin: "https://evil.test" },
      body: new Uint8Array([1]),
    },
  );
  expect((await POST(request, context)).status).toBe(403);
  expect(mocks.api).not.toHaveBeenCalled();
});

it("大きな本文は全部を読まずに、上限を超えた所で読むのをやめる", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  let pulled = 0;
  const huge = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += 1;
      if (pulled > 100) controller.close();
      else controller.enqueue(new Uint8Array(256 * 1024));
    },
  });
  const request = new Request(
    `https://app.test/api/rooms/room/images?${query}`,
    {
      method: "POST",
      headers: { "Content-Type": "image/png", Origin: "https://app.test" },
      body: huge,
      duplex: "half",
    } as RequestInit,
  );
  const response = await POST(request, context);
  expect(await response.json()).toEqual({ ok: false, reason: "too-large" });
  expect(pulled).toBeLessThan(20);
  expect(mocks.api).not.toHaveBeenCalled();
});

it("申告の大きさが上限を超えていれば、本文を読まずに断る", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  const request = upload(new Uint8Array([1, 2, 3]));
  request.headers.set("Content-Length", "99999999");
  const read = vi.spyOn(request, "arrayBuffer");
  const response = await POST(request, context);
  expect(await response.json()).toEqual({ ok: false, reason: "too-large" });
  expect(read).not.toHaveBeenCalled();
});
