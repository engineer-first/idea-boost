import { env } from "cloudflare:test";
import { afterEach, expect, it, vi } from "vitest";
import { CLIENT_ERRORS_PATH } from "../contracts/client-error";
import worker from "./api-worker";

const report = {
  kind: "error",
  name: "TypeError",
  code: "read-of-nullish",
  page: "/rooms/:id",
  frames: ["0abc.js:1:2345"],
};

function send(
  body: unknown,
  init: { headers?: Record<string, string>; limited?: boolean } = {},
) {
  return worker.fetch(
    new Request(`https://api.test${CLIENT_ERRORS_PATH}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://api.test",
        ...init.headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    {
      ...env,
      CLIENT_ERROR_RATE_LIMITER: {
        limit: async () => ({ success: !init.limited }),
      },
    } as Parameters<typeof worker.fetch>[1],
  );
}

afterEach(() => vi.restoreAllMocks());

it("ログインしていない画面からの知らせを、決めた項目だけ 1 行残す", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await send(report)).status).toBe(204);
  expect(log.mock.calls).toEqual([[{ event: "client_error", ...report }]]);
});

it("画面の道に残った ID は、残す前に落とす", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await send({ ...report, page: "/invite/6KX53K" });
  expect(log.mock.calls[0][0]).toMatchObject({ page: "/invite/:id" });
});

it.each([
  ["決めていない項目（文）", { ...report, message: "付箋の本文" }],
  ["決めていない種類", { ...report, code: "山田" }],
  ["JS の位置でない文字", { ...report, frames: ["a@example.test"] }],
  ["JSON でない", "{"],
  ["大きすぎる", { ...report, page: `/${"a".repeat(3000)}` }],
])("%s は断り、何も残さない", async (_, body) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await send(body)).status).toBe(400);
  expect(log).not.toHaveBeenCalled();
});

it("ほかのサイトからの知らせと、送りすぎは、残さずに断る", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(
    (await send(report, { headers: { Origin: "https://evil.test" } })).status,
  ).toBe(403);
  expect((await send(report, { limited: true })).status).toBe(429);
  expect(log).not.toHaveBeenCalled();
});
