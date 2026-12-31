import { describe, expect, it } from "vitest";
import { searchRanges, searchTermsOf } from "./note-search";

function found(text: string, query: string): string[] | null {
  return (
    searchRanges(text, searchTermsOf(query))?.map(({ start, end }) =>
      text.slice(start, end),
    ) ?? null
  );
}

describe("付箋の言葉の検索", () => {
  it.each([
    ["スマホの充電が切れる", "すまほ", ["スマホ"]],
    ["ﾊﾞｽが来ない", "バス", ["ﾊﾞｽ"]],
    ["Ｗｉ－Ｆｉが弱い", "wifi", ["Ｗｉ－Ｆｉ"]],
    ["空き コマが長い", "空きコマ", ["空き コマ"]],
    ["cafe\u0301が混む", "caf\u00e9", ["cafe\u0301"]],
    ["\u2764を集める", "\u2764\ufe0f", ["\u2764"]],
    [
      "\u{1f468}\u200d\u{1f469}\u200d\u{1f467} 家族",
      "\u{1f468}",
      ["\u{1f468}\u200d\u{1f469}\u200d\u{1f467}"],
    ],
    ["😀席がない。席が遠い", "席", ["席", "席"]],
  ])("「%s」は「%s」で当たり、当たった所は %j", (text, query, expected) => {
    expect(found(text, query)).toEqual(expected);
  });

  it("空白で区切った言葉は、すべて入っている付箋だけに当たる", () => {
    expect(found("電源のある席が少ない", "席 電源")).toEqual(["電源", "席"]);
    expect(found("席が少ない", "席 電源")).toBeNull();
  });

  it.each(["", "　", "-"])(
    "探す言葉の無い「%s」では何にも当たらない",
    (query) => {
      expect(found("席が少ない", query)).toBeNull();
    },
  );
});
