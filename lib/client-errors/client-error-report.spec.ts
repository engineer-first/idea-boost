import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  CLIENT_ERROR_PAGES,
  ClientErrorReportSchema,
} from "@/contracts/client-error";
import {
  createClientErrorReporter,
  toClientErrorReport,
} from "./client-error-report";

const ORIGIN = "https://ideaboost.dev";
const frame = (file: string) =>
  `    at a (${ORIGIN}/_next/static/chunks/${file}:1:2345)`;

function thrown(error: Error, ...lines: string[]) {
  error.stack = `${error.name}: ${error.message}\n${lines.join("\n")}`;
  return error;
}

it("例外の文と、ルーム・招待コードの値を送らない", () => {
  const report = toClientErrorReport(
    "error",
    thrown(
      new TypeError("Cannot read properties of undefined (reading '山田')"),
      frame("07gd1ppy7mp-n.js"),
    ),
    { origin: ORIGIN, pathname: "/rooms/0f8c-SECRET" },
  );
  expect(report).toEqual({
    kind: "error",
    name: "TypeError",
    code: "read-of-nullish",
    page: "rooms",
    frames: ["07gd1ppy7mp-n.js:1:2345"],
  });
  expect(ClientErrorReportSchema.safeParse(report).success).toBe(true);
});

it.each([
  ["undefined is not an object (evaluating 'a.b')", "read-of-nullish"],
  ["e.map is not a function", "not-a-function"],
  ["Loading chunk 12 failed", "chunk-load"],
  ["Failed to fetch", "network"],
  ["Minified React error #185; visit …", "react"],
  ["付箋の本文がここに入ることがある", "other"],
] as const)("文「%s」は種類 %s にする", (message, code) => {
  expect(
    toClientErrorReport(
      "error",
      thrown(new Error(message), frame("3p1m6elf-yz_9.js")),
      {
        origin: ORIGIN,
        pathname: "/",
      },
    )?.code,
  ).toBe(code);
});

it("決めた画面の名前を、漏れなく付けられる", () => {
  for (const page of CLIENT_ERROR_PAGES)
    expect(
      toClientErrorReport("render", new Error("x"), {
        origin: ORIGIN,
        pathname: page === "top" ? "/" : `/${page}/x`,
      })?.page,
    ).toBe(page);
  // 画面を足したら、contracts/client-error.ts の一覧にも足す
  const pages = readdirSync("app").filter(
    (name) =>
      statSync(join("app", name)).isDirectory() &&
      !["api", "dev", "fonts", "mocks"].includes(name) &&
      !name.includes("."),
  );
  expect(CLIENT_ERROR_PAGES).toEqual(expect.arrayContaining(pages));
});

it("自分たちの JS が関わらない例外（拡張機能など）は送らない", () => {
  const at = { origin: ORIGIN, pathname: "/" };
  expect(
    toClientErrorReport(
      "error",
      thrown(new Error("x"), "    at b (chrome-extension://abc/x.js:1:2)"),
      at,
    ),
  ).toBeNull();
  expect(toClientErrorReport("error", "文字だけ", at)).toBeNull();
});

it("エラー画面に替わったときは、位置が分からなくても送る", () => {
  expect(
    toClientErrorReport("render", new Error("x"), {
      origin: ORIGIN,
      pathname: "/home",
    }),
  ).toMatchObject({ kind: "render", page: "home", frames: [] });
});

it("同じ例外は 1 回だけ、1 つの画面から 5 件まで送る", () => {
  const send = vi.fn();
  const report = createClientErrorReporter(send, () => ({
    origin: ORIGIN,
    pathname: "/",
  }));
  for (let i = 0; i < 3; i++)
    report("error", thrown(new Error("x"), frame("0hogdzl7eiv9w.js")));
  expect(send).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 10; i++)
    report(
      "error",
      thrown(
        new Error("x"),
        frame(`0hogdzl7eiv${String(i).padStart(2, "0")}.js`),
      ),
    );
  expect(send).toHaveBeenCalledTimes(5);
});

it("送る処理が失敗しても、画面へ例外を投げない", () => {
  const report = createClientErrorReporter(
    () => {
      throw new Error("送れない");
    },
    () => ({ origin: ORIGIN, pathname: "/" }),
  );
  expect(() =>
    report("error", thrown(new Error("x"), frame("3p1m6elf-yz_9.js"))),
  ).not.toThrow();
});
