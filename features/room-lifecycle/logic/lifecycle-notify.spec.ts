// lifecycleNotify ヘルパの単体テスト。前のルームから抜けた案内の文言と、
// 同じ移動で 2 回出さないことを検証する。案内は入った先の画面の中に出す。
import { createTranslator } from "next-intl";
import { expect, it } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";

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
  lifecycleNotify.rememberDeparture("destination", "operation", [
    "朝の相談",
    "昼の相談",
  ]);
  expect(lifecycleNotify.arrived("other", ja)).toBeNull();
  expect(lifecycleNotify.arrived("destination", ja)).toBe(
    "朝の相談ほか1件から退出しました",
  );
  expect(lifecycleNotify.arrived("destination", ja)).toBeNull();
  lifecycleNotify.rememberDeparture("destination", "operation", [
    "朝の相談",
    "昼の相談",
  ]);
  expect(lifecycleNotify.arrived("destination", ja)).toBeNull();
});
it("元ルームがなければ退出通知を出さない", () => {
  lifecycleNotify.rememberDeparture("destination", "normal", []);
  expect(lifecycleNotify.arrived("destination", ja)).toBeNull();
});

it("翻訳を渡すと、退出の案内をその言語で返す", () => {
  const t = translator("en");
  lifecycleNotify.rememberDeparture("translated", "translated-one", ["Lab"]);
  expect(lifecycleNotify.arrived("translated", t)).toBe("Left Lab");
  lifecycleNotify.rememberDeparture("translated", "translated-many", [
    "Lab",
    "Club",
    "Class",
  ]);
  expect(lifecycleNotify.arrived("translated", t)).toBe("Left Lab and 2 more");
});
