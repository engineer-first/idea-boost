import { describe, expect, it } from "vitest";
import {
  dotVoteGuidance,
  dotVoteLabels,
  dotVoteRemainingLabel,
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
    expect(dotVoteRemainingLabel("objective", 3, 1)).toBe(
      "「いいね」シール 残り3票",
    );
    expect(dotVoteStickerTooltip("objective", 1)).toBe("いいね（客観）");
    expect(dotVoteGuidance(1).allowance).toBe("イチオシ！1票・いいね3票");
  });

  it("アイデアフェーズは「需要ありそう」のまま", () => {
    expect(dotVoteStickerName("objective", 3)).toBe("「需要ありそう」シール");
    expect(dotVoteGuidance(3).summary).toBe(
      "イチオシ！1票・需要ありそう3票を使い、現在のフェーズの個々の付箋へ投票します。",
    );
  });
});

describe("キーボードで貼るシールの位置", () => {
  // 付箋 200×150px、シール直径 28px を前提に、中心どうしの距離を px で測る。
  const distancePx = (
    a: { x: number; y: number },
    b: { x: number; y: number },
  ) => Math.hypot((a.x - b.x) * 200, (a.y - b.y) * 150);

  it("まだシールが無ければ付箋の中央に置く", () => {
    expect(keyboardVoteStickerPosition([])).toEqual({ x: 0.5, y: 0.5 });
  });

  it("中央にシールがあれば、2枚目は重ならない位置に置く", () => {
    const first = keyboardVoteStickerPosition([]);
    const second = keyboardVoteStickerPosition([first]);
    expect(distancePx(first, second)).toBeGreaterThanOrEqual(28);
  });

  it("4枚続けて貼っても、どの2枚も重ならず付箋の内側に収まる", () => {
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < 4; i += 1) {
      placed.push(keyboardVoteStickerPosition(placed));
    }
    for (const [i, a] of placed.entries()) {
      expect(a.x).toBeGreaterThan(0);
      expect(a.x).toBeLessThan(1);
      expect(a.y).toBeGreaterThan(0);
      expect(a.y).toBeLessThan(1);
      for (const b of placed.slice(i + 1)) {
        expect(distancePx(a, b)).toBeGreaterThanOrEqual(28);
      }
    }
  });

  it("マウスで貼ったシールの近くも避ける", () => {
    const position = keyboardVoteStickerPosition([{ x: 0.52, y: 0.48 }]);
    expect(distancePx(position, { x: 0.52, y: 0.48 })).toBeGreaterThanOrEqual(
      28,
    );
  });
});
