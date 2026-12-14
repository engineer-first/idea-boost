import { expect, it } from "vitest";
import appJa from "@/messages/ja/app.json";
import { routeStatusMessagesJa } from "./route-status-copy";

// global-error は全画面の JS に入るので、app.json 全体ではなく表示に使う文言だけを持つ。
// 文言は ja の app.routeStatus と同じに保つ。
it("global-error に渡す文言は、ja の app.routeStatus と同じ", () => {
  expect(routeStatusMessagesJa).toEqual(appJa.routeStatus);
});
