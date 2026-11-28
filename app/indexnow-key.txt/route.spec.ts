// @vitest-environment node
// IndexNow の鍵ファイル。検索エンジンが、送られた URL がこのサイトのものか確かめるために読む。
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("設定した鍵を、そのまま UTF-8 のテキストで返す", async () => {
  vi.stubEnv("INDEXNOW_KEY", "0123456789abcdef0123456789abcdef");
  const response = GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe(
    "text/plain; charset=utf-8",
  );
  expect(await response.text()).toBe("0123456789abcdef0123456789abcdef");
});

it("鍵が未設定なら、空の鍵を出さずに 404 を返す", () => {
  vi.stubEnv("INDEXNOW_KEY", "");
  expect(GET().status).toBe(404);
});
