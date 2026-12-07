// フリーボードの付箋を文字で書き出す。自分の AI や議事録へ貼れるように、読む順に 1 枚 1 行で並べる。
import { describe, expect, it } from "vitest";
import { formatFreeBoardText } from "./free-board-text";

describe("フリーボードの付箋を文字にする", () => {
  it("上の段から、同じ段は左から順に、1 枚を 1 行にする", () => {
    expect(
      formatFreeBoardText([
        { content: "右上", x: 700, y: 300 },
        { content: "下", x: 100, y: 700 },
        { content: "左上", x: 100, y: 320 },
      ]),
    ).toBe("- 左上\n- 右上\n- 下");
  });

  it("空の付箋は出さず、改行のある付箋は続きの行を字下げする", () => {
    expect(
      formatFreeBoardText([
        { content: "  ", x: 0, y: 0 },
        { content: "朝市\n駅前で", x: 0, y: 200 },
      ]),
    ).toBe("- 朝市\n  駅前で");
  });
});
