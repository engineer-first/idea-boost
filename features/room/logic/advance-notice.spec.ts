import { describe, expect, it } from "vitest";
import {
  getAdvanceNoticeSecondsLeft,
  getNextLabelKey,
  getNextStepPhase,
  skipsIntoCandidateStep,
} from "./advance-notice";

describe("getNextStepPhase", () => {
  it.each([
    [
      { kind: "step", phase: 1, step: 1 },
      { kind: "step", phase: 1, step: 2 },
    ],
    [
      { kind: "step", phase: 1, step: 5 },
      { kind: "step", phase: 2, step: 1 },
    ],
    [
      { kind: "step", phase: 2, step: 4 },
      { kind: "step", phase: 3, step: 1 },
    ],
    [
      { kind: "step", phase: 3, step: 4 },
      { kind: "step", phase: 3, step: 5 },
    ],
  ] as const)("%o の次は %o", (current, next) => {
    expect(getNextStepPhase(current)).toEqual(next);
  });

  it("開始待ちで外したステップは飛ばし、予告の行き先も同じにする", () => {
    expect(
      getNextStepPhase({ kind: "step", phase: 1, step: 2 }, ["1-3", "1-4"]),
    ).toEqual({ kind: "step", phase: 1, step: 5 });
    expect(
      getNextStepPhase({ kind: "step", phase: 3, step: 2 }, ["3-3"]),
    ).toEqual({ kind: "step", phase: 3, step: 4 });
  });

  it("最終ステップ（3-5）と開始待ちには次のステップが無い", () => {
    expect(getNextStepPhase({ kind: "step", phase: 3, step: 5 })).toBeNull();
    expect(getNextStepPhase({ kind: "lobby" })).toBeNull();
  });
});

describe("getAdvanceNoticeSecondsLeft", () => {
  it("残りを秒へ切り上げ、過ぎた後は 0 にする", () => {
    expect(getAdvanceNoticeSecondsLeft(5000, 0, 0)).toBe(5);
    expect(getAdvanceNoticeSecondsLeft(5000, 0, 100)).toBe(5);
    expect(getAdvanceNoticeSecondsLeft(5000, 0, 4001)).toBe(1);
    expect(getAdvanceNoticeSecondsLeft(5000, 0, 9000)).toBe(0);
  });

  it("サーバー時刻との差を足して、手元の時計のずれを打ち消す", () => {
    expect(getAdvanceNoticeSecondsLeft(5000, -2000, 2000)).toBe(5);
  });
});

describe("getNextLabelKey", () => {
  it("「次:」の呼び方は、外したステップを飛ばした行き先の手前のステップの鍵で引く", () => {
    const at = (phase: 1 | 2 | 3, step: number) =>
      ({ kind: "step", phase, step }) as const;
    expect(getNextLabelKey(at(1, 2), [])).toBe("1-2");
    expect(getNextLabelKey(at(1, 2), ["1-3"])).toBe("1-3");
    expect(getNextLabelKey(at(1, 2), ["1-3", "1-4"])).toBe("1-4");
    expect(getNextLabelKey(at(3, 2), ["3-3", "3-4"])).toBe("3-4");
    expect(getNextLabelKey(at(1, 5), [])).toBe("1-5");
    expect(getNextLabelKey(at(3, 5), ["3-4"])).toBe("3-5");
  });
});

describe("skipsIntoCandidateStep", () => {
  const at = (phase: 1 | 2 | 3, step: number) =>
    ({ kind: "step", phase, step }) as const;
  it("外したステップを飛ばして同じフェーズの投票・決定へ入るときだけ true", () => {
    expect(skipsIntoCandidateStep(at(1, 2), ["1-3"])).toBe(true);
    expect(skipsIntoCandidateStep(at(1, 3), ["1-4"])).toBe(true);
    expect(skipsIntoCandidateStep(at(3, 2), ["3-3"])).toBe(true);
    // 飛ばさない（いまと同じ）進み方と、フェーズをまたぐときは対象外。
    expect(skipsIntoCandidateStep(at(1, 2), [])).toBe(false);
    expect(skipsIntoCandidateStep(at(2, 2), [])).toBe(false);
    expect(skipsIntoCandidateStep(at(1, 5), ["1-3"])).toBe(false);
  });
});
