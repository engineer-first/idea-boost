import { expect, it } from "vitest";
import appJa from "@/messages/ja/app.json";
import { isPublicMessagesOnly, toPublicMessages } from "./public-messages";

it("公開ページには、エラー・見つからない画面と共通のダイアログの文言だけを載せる", () => {
  expect(toPublicMessages({ app: appJa })).toEqual({
    app: { common: appJa.common, routeStatus: appJa.routeStatus },
  });
});

it("一部だけの文言と、全部の文言を見分ける", () => {
  expect(isPublicMessagesOnly({ app: appJa })).toBe(false);
  expect(isPublicMessagesOnly(toPublicMessages({ app: appJa }))).toBe(true);
});
