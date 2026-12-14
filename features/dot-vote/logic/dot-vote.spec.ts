import { describe, expect, it } from "vitest";
import {
  dotVoteGuidance,
  dotVoteLabels,
  dotVoteRemainingLabel,
  dotVoteRemoveLabel,
  dotVoteStickerName,
  dotVoteStickerTooltip,
  keyboardVoteStickerPosition,
} from "./dot-vote";

describe("投票シールの画面の名前", () => {
  it.each([
    [1, "いいね"],
    [2, "いいね"],
    [3, "需要ありそう"],
  ] as const)(
    "フェーズ %i では「需要ありそう」の枠（objective）を「%s」と呼び、イチオシ！は変えない",
    (phase, objectiveLabel) => {
      expect(dotVoteLabels(phase)).toEqual({
        subjective: "イチオシ！",
        objective: objectiveLabel,
      });
    },
  );

  it("課題フェーズのシール名・残票・ツールチップ・案内はフェーズの名前を使う", () => {
    expect(dotVoteStickerName("objective", 1)).toBe("「いいね」シール");
    expect(dotVoteRemainingLabel("objective", 3, 1, "客観")).toBe(
      "客観 いいねシール 残り3票",
    );
    expect(
      dotVoteRemainingLabel("subjective", 1, 3, "Personal choice", "en"),
    ).toBe("Personal choice Top pick! sticker · 1 vote left");
    expect(dotVoteStickerTooltip("objective", 1)).toBe("いいね（客観）");
    expect(dotVoteGuidance(1).allowance).toBe("イチオシ！1票・いいね3票");
  });

  it.each([
    [1, "ja", "「イチオシ！」シール 1票を取り消す"],
    [3, "ja", "「イチオシ！」シール 3票のうち1票を取り消す"],
    [1, "en", "Withdraw 1 Top pick! sticker vote"],
    [3, "en", "Withdraw one of 3 Top pick! sticker votes"],
  ] as const)(
    "札の取り消しボタンの読み上げ名は、札に見えている票数 %i を含む（%s）",
    (count, locale, name) => {
      expect(dotVoteRemoveLabel("subjective", 3, count, locale)).toBe(name);
    },
  );

  it("アイデアフェーズは「需要ありそう」のまま", () => {
    expect(dotVoteStickerName("objective", 3)).toBe("「需要ありそう」シール");
    expect(dotVoteGuidance(3).summary).toBe(
      "イチオシ！1票・需要ありそう3票を使い、現在のフェーズの個々の付箋へ投票します。",
    );
  });
});

describe("キーボードで貼るシールの位置", () => {
  // 付箋の幅 200px、シール直径 28px を前提に、中心どうしの距離を px で測る。
  const distancePx = (
    a: { x: number; y: number },
    b: { x: number; y: number },
    heightPx = 150,
  ) => Math.hypot((a.x - b.x) * 200, (a.y - b.y) * heightPx);
  // 本文は付箋の下 48px を空けて出るので、シール（半径 14px）がその帯に収まるか測る。
  const isInVoteBand = (sticker: { y: number }, heightPx: number) =>
    sticker.y * heightPx - 14 >= heightPx - 48 &&
    sticker.y * heightPx + 14 <= heightPx;

  it("まだシールが無ければ、付箋の下の投票の余白の中央に置く", () => {
    const position = keyboardVoteStickerPosition([], 150);
    expect(position.x).toBe(0.5);
    expect(isInVoteBand(position, 150)).toBe(true);
  });

  it("中央にシールがあれば、2枚目は重ならない位置に置く", () => {
    const first = keyboardVoteStickerPosition([], 150);
    const second = keyboardVoteStickerPosition([first], 150);
    expect(distancePx(first, second)).toBeGreaterThanOrEqual(28);
  });

  it.each([150, 220, 360])(
    "高さ%ipxの付箋に4枚続けて貼っても、本文の行に重ならず、どの2枚も重ならない",
    (heightPx) => {
      const placed: { x: number; y: number }[] = [];
      for (let i = 0; i < 4; i += 1) {
        placed.push(keyboardVoteStickerPosition(placed, heightPx));
      }
      for (const [i, a] of placed.entries()) {
        expect(a.x).toBeGreaterThan(0);
        expect(a.x).toBeLessThan(1);
        expect(isInVoteBand(a, heightPx)).toBe(true);
        for (const b of placed.slice(i + 1)) {
          expect(distancePx(a, b, heightPx)).toBeGreaterThanOrEqual(28);
        }
      }
    },
  );

  it("マウスで貼ったシールの近くも避ける", () => {
    const mouse = { x: 0.52, y: 0.84 };
    const position = keyboardVoteStickerPosition([mouse], 150);
    expect(distancePx(position, mouse)).toBeGreaterThanOrEqual(28);
  });
});
