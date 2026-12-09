// lifecycleNotify ヘルパの単体テスト。sonner の toast 関数をモックして、
// 作成・参加フローの通知文言と呼び出しが期待通りであることを検証する。
import { createTranslator } from "next-intl";
import { expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  success: vi.fn(),
}));

vi.mock("sonner", () => ({
  // toast は関数 + success プロパティを持つオブジェクト
  toast: Object.assign(mocks.toast, {
    success: mocks.success,
  }),
}));

import { lifecycleNotify } from "./lifecycle-notify";

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;
function translator(locale: "ja" | "en"): Translate {
  return createTranslator({
    locale,
    messages: { app: locale === "en" ? appEn : appJa },
    namespace: "app.notifications",
  }) as Translate;
}
const ja = translator("ja");

it("退出通知は到着後に元ルーム名で1回にまとめ、再送・StrictModeでも重複しない", () => {
  mocks.success.mockReset();
  lifecycleNotify.rememberDeparture("destination", "operation", [
    "朝の相談",
    "昼の相談",
  ]);
  expect(mocks.success).not.toHaveBeenCalled();
  lifecycleNotify.arrived("other", ja);
  expect(mocks.success).not.toHaveBeenCalled();
  lifecycleNotify.arrived("destination", ja);
  lifecycleNotify.arrived("destination", ja);
  lifecycleNotify.rememberDeparture("destination", "operation", [
    "朝の相談",
    "昼の相談",
  ]);
  lifecycleNotify.arrived("destination", ja);
  expect(mocks.success).toHaveBeenCalledExactlyOnceWith(
    "朝の相談ほか1件から退出しました",
  );
});
it("元ルームがなければ退出通知を出さない", () => {
  mocks.success.mockReset();
  lifecycleNotify.rememberDeparture("destination", "normal", []);
  lifecycleNotify.arrived("destination", ja);
  expect(mocks.success).not.toHaveBeenCalled();
});

it("翻訳を渡すと、退出の通知をその言語で出す", () => {
  const t = translator("en");
  mocks.success.mockReset();
  lifecycleNotify.rememberDeparture("translated", "translated-one", ["Lab"]);
  lifecycleNotify.arrived("translated", t);
  lifecycleNotify.rememberDeparture("translated", "translated-many", [
    "Lab",
    "Club",
    "Class",
  ]);
  lifecycleNotify.arrived("translated", t);
  expect(mocks.success.mock.calls).toEqual([
    ["Left Lab"],
    ["Left Lab and 2 more"],
  ]);
});
