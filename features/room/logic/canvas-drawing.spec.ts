import { describe, expect, it } from "vitest";
import { wrapText } from "./canvas-drawing";

/** 1 文字を幅 1 と数える（wide に挙げた文字だけ幅 3）。 */
function fakeContext(wide = ""): CanvasRenderingContext2D {
  return {
    measureText: (text: string) => ({
      width: Array.from(text).reduce(
        (sum, char) => sum + (wide.includes(char) ? 3 : 1),
        0,
      ),
    }),
  } as unknown as CanvasRenderingContext2D;
}

const wrap = (text: string, maxWidth: number) =>
  wrapText(fakeContext(), text, maxWidth);

describe("wrapText", () => {
  it("英語の文は、単語の途中ではなく空白で折り返す", () => {
    expect(wrap("A great idea came up!", 19)).toEqual([
      "A great idea came",
      "up!",
    ]);
  });

  it("単語の直後で幅がいっぱいになったとき、次の行を空白で始めない", () => {
    expect(wrap("great idea", 5)).toEqual(["great", "idea"]);
  });

  it("日本語の文は、幅いっぱいまで入れて文字の間で折り返す", () => {
    expect(wrap("いいアイデアが出た", 4)).toEqual([
      "いいアイ",
      "デアが出",
      "た",
    ]);
  });

  it("日本語に混ざった英単語は、途中で切らず次の行へ送る", () => {
    expect(wrap("これはIdeaです", 5)).toEqual(["これは", "Ideaで", "す"]);
  });

  it("1 行に入らない長い語は、途中で折ってはみ出させない", () => {
    expect(wrap("see abcdefghijkl", 5)).toEqual([
      "see",
      "abcde",
      "fghij",
      "kl",
    ]);
  });

  it("次の行へ送った語に幅の広い文字が続いても、行の幅を超えない", () => {
    expect(wrapText(fakeContext("W"), "a bcdW", 5)).toEqual(["a", "bcd", "W"]);
  });

  it("英単語の前の開き括弧は、行末に残さず語と一緒に次の行へ送る", () => {
    expect(wrap("これは「Idea」", 6)).toEqual(["これは", "「Idea」"]);
  });

  it("開き括弧の付いた語が 1 行に入らないとき、開き括弧だけの行を作らない", () => {
    expect(wrap("「Communication」", 8)).toEqual(["「Communi", "cation」"]);
  });

  it("行頭の字下げと明示的な改行を残す", () => {
    expect(wrap("  abcdef\n\nxy", 5)).toEqual(["  abc", "def", "", "xy"]);
  });
});
