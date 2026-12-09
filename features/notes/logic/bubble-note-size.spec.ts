import { describe, expect, it } from "vitest";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import { bubbleNoteSize } from "./bubble-note-size";

describe("ふきだしの大きさ", () => {
  it("短い文ほど幅が狭く、長い文ほど広い。付箋の幅を超えない", () => {
    const short = bubbleNoteSize("はい", 16, { bottomSpace: 8 });
    const middle = bubbleNoteSize("駅前でゴミ拾い", 16, { bottomSpace: 8 });
    const long = bubbleNoteSize("あ".repeat(40), 16, { bottomSpace: 8 });
    expect(short.width).toBeLessThan(middle.width);
    expect(middle.width).toBeLessThan(long.width);
    expect(long.width).toBe(NOTE_WIDTH);
  });

  it("英数字は全角より幅を狭く見積もる", () => {
    expect(bubbleNoteSize("abcdef", 16, { bottomSpace: 8 }).width).toBeLessThan(
      bubbleNoteSize("あいうえおか", 16, { bottomSpace: 8 }).width,
    );
  });

  it("空でも書き込める幅を残し、いちばん長い行に合わせる", () => {
    const empty = bubbleNoteSize("", 16, { bottomSpace: 8 });
    expect(empty.width).toBeGreaterThanOrEqual(48);
    expect(
      bubbleNoteSize("あ\nあいうえおかきく", 16, { bottomSpace: 8 }).width,
    ).toBe(bubbleNoteSize("あいうえおかきく", 16, { bottomSpace: 8 }).width);
  });

  it("高さは行数で決まり、盤面が付箋として確保する高さを超えない", () => {
    const one = bubbleNoteSize("はい", 16, { bottomSpace: 8 });
    const three = bubbleNoteSize("一\n二\n三", 16, { bottomSpace: 8 });
    expect(three.height - one.height).toBe(2 * 24);
    for (const content of ["", "はい", "あ".repeat(120), "a\nb\nc\nd\ne\nf"])
      expect(
        bubbleNoteSize(content, 16, { bottomSpace: 48 }).height,
      ).toBeLessThanOrEqual(getNoteHeight(content, 16));
  });

  it("1 文字は 1 文字ぶんの小さなふきだしにする（hidane のように文字に合わせて縮む）", () => {
    expect(bubbleNoteSize("あ", 16, { bottomSpace: 8 }).width).toBeLessThan(64);
  });

  it("行の途中で折り返す文字数を、実際の折り返しと同じく 1 文字単位で数える（最後の行が切れない）", () => {
    // 34 文字。1 行に 11 文字なので 4 行になる。
    const content =
      "もっと長い文章で書いたアイデアは、ふきだしがどこまで広がるのかを見る";
    const one = bubbleNoteSize("はい", 16, { bottomSpace: 8 });
    expect(bubbleNoteSize(content, 16, { bottomSpace: 8 }).height).toBe(
      one.height + 3 * 24,
    );
  });

  it("句読点を行頭に置かない折り返し（前の文字ごと次の行へ送る）も行数に数える", () => {
    // 11 文字目の「さ」の次が「。」。ブラウザは「さ。」を次の行へ送り、3 行になる。
    const content = "あいうえおかきくけこさ。しすせそたちつてとな";
    const one = bubbleNoteSize("はい", 16, { bottomSpace: 8 });
    expect(bubbleNoteSize(content, 16, { bottomSpace: 8 }).height).toBe(
      one.height + 2 * 24,
    );
  });
});
