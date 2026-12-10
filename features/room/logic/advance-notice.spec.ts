import { describe, expect, it } from "vitest";
import { boardFlowStepsOf, defaultFlowSteps } from "@/contracts/flow-steps";
import { isResultStep, isVotingStep } from "@/contracts/phase";
import { listFlowSteps } from "@/contracts/room-flow";
import { SKIPPABLE_STEP_KEYS } from "@/contracts/skipped-steps";
import {
  advanceNoticeCauseOf,
  getAdvanceNoticeSecondsLeft,
  getNextLabelKey,
  getNextStepPhase,
  isBoardAdvanceBlocked,
  nextFlowStepOf,
  nextLabelKeyOf,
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

describe("skipsIntoCandidateStep を種類で決める（ADR 0045）", () => {
  // 直す前の、位置で決めていた判定。並べ替えていないルームはこれと同じ答えを返す。
  function positional(
    phase: { kind: "step"; phase: 1 | 2 | 3; step: number },
    skippedSteps: readonly string[],
  ): boolean {
    const next = getNextStepPhase(phase, skippedSteps);
    const following = getNextStepPhase(phase);
    return (
      next !== null &&
      next.phase === phase.phase &&
      next.step !== following?.step &&
      (isVotingStep(next) || isResultStep(next))
    );
  }
  const subsets: string[][] = [[]];
  for (const key of SKIPPABLE_STEP_KEYS)
    for (const subset of subsets.slice()) subsets.push([...subset, key]);

  it("並べ替えていないルームは、どの位置・どの外し方でも位置で決めていたときと同じ", () => {
    for (const skipped of subsets)
      for (const item of listFlowSteps([])) {
        const phase = {
          kind: "step",
          phase: item.phase,
          step: item.step,
        } as const;
        expect(skipsIntoCandidateStep(phase, skipped)).toBe(
          positional(phase, skipped),
        );
      }
  });

  it("並べ替えたルームは、RoomDO と同じく外したステップを飛ばした候補の確かめをしない", () => {
    expect(
      skipsIntoCandidateStep(
        { kind: "step", phase: 1, step: 2, stepKind: "share", stepId: "1-2" },
        ["1-3"],
      ),
    ).toBe(false);
  });
});

describe("並べ替えたルームの次のステップと「次:」の呼び方（ADR 0045）", () => {
  // アイデアのフェーズで、投票を2軸評価の前へ動かした並び。
  const arranged = defaultFlowSteps([], 1);
  const map = arranged.findIndex((step) => step.id === "3-3");
  [arranged[map], arranged[map + 1]] = [arranged[map + 1], arranged[map]];
  const steps = boardFlowStepsOf(arranged, [], 1);
  const at = (phase: 1 | 2 | 3, step: number) =>
    ({ kind: "step", phase, step }) as const;

  it("次は並びの次の位置", () => {
    expect(nextFlowStepOf(at(3, 2), steps)).toEqual(at(3, 3));
    expect(nextFlowStepOf(at(2, 4), steps)).toEqual(at(3, 1));
    expect(nextFlowStepOf(at(3, 5), steps)).toBeNull();
    expect(nextFlowStepOf({ kind: "free" }, steps)).toEqual(at(3, 5));
    expect(nextFlowStepOf({ kind: "lobby" }, steps)).toBeNull();
  });

  it("並びに無い位置からは、RoomDO と同じく後ろで最初のステップへ進む", () => {
    expect(nextFlowStepOf(at(1, 7), steps)).toEqual(at(2, 1));
    expect(nextFlowStepOf(at(3, 7), steps)).toBeNull();
  });

  it("「次:」は、次のステップの名前（並べ替えた先の種類）で示す", () => {
    // 共有の次は投票（既定の鍵 3-4 の手前の 3-3 で引く）、投票の次は2軸評価。
    expect(nextLabelKeyOf(at(3, 2), steps)).toBe("3-3");
    expect(nextLabelKeyOf(at(3, 3), steps)).toBe("3-2");
    expect(nextLabelKeyOf(at(3, 4), steps)).toBe("3-4");
    // フェーズの最後と最終ステップは、次のフェーズ・成果を示す。
    expect(nextLabelKeyOf(at(2, 4), steps)).toBe("2-4");
    expect(nextLabelKeyOf(at(3, 5), steps)).toBe("3-5");
  });
});

// 「次へ」を止めるかは RoomDO の判定にそろえる。並べ替えていないルームは今と同じ。
describe("isBoardAdvanceBlocked", () => {
  const base = { candidateCount: 1, decided: false, skippedSteps: [] };
  it("並べ替えていないルームは、決めていない決定・候補のない投票で止める（今と同じ）", () => {
    expect(
      isBoardAdvanceBlocked({
        ...base,
        phase: { kind: "step", phase: 1, step: 5 },
      }),
    ).toBe(true);
    expect(
      isBoardAdvanceBlocked({
        ...base,
        candidateCount: 0,
        phase: { kind: "step", phase: 1, step: 4 },
      }),
    ).toBe(true);
    expect(
      isBoardAdvanceBlocked({
        ...base,
        decided: true,
        phase: { kind: "step", phase: 1, step: 5 },
      }),
    ).toBe(false);
  });

  it("自由に並べたルームは、候補が無ければ決定も投票も空のまま進める（ADR 0045）", () => {
    const decide = {
      kind: "step",
      phase: 1,
      step: 1,
      stepKind: "decide",
      stepId: "1-5",
    } as const;
    expect(
      isBoardAdvanceBlocked({ ...base, candidateCount: 0, phase: decide }),
    ).toBe(false);
    expect(isBoardAdvanceBlocked({ ...base, phase: decide })).toBe(true);
    expect(
      isBoardAdvanceBlocked({
        ...base,
        candidateCount: 0,
        phase: {
          kind: "step",
          phase: 1,
          step: 4,
          stepKind: "vote",
          stepId: "1-4",
        },
      }),
    ).toBe(false);
  });
});

describe("advanceNoticeCauseOf", () => {
  const me = "11111111-1111-4111-8111-111111111111";
  it("押した人が自分なら self、ほかの人なら member", () => {
    expect(
      advanceNoticeCauseOf({
        notice: { trigger: "member", initiatorUserId: me },
        currentUserId: me,
        timerEnded: false,
        votesUsedUp: false,
      }),
    ).toBe("self");
    expect(
      advanceNoticeCauseOf({
        notice: { trigger: "member", initiatorUserId: "other" },
        currentUserId: me,
        timerEnded: false,
        votesUsedUp: false,
      }),
    ).toBe("member");
  });

  it("票を使い切っていない投票の予告は、時間切れで出たものとして伝える（1 人の例外）", () => {
    const notice = { trigger: "votes" as const, initiatorUserId: null };
    expect(
      advanceNoticeCauseOf({
        notice,
        currentUserId: me,
        timerEnded: true,
        votesUsedUp: false,
      }),
    ).toBe("timer");
    expect(
      advanceNoticeCauseOf({
        notice,
        currentUserId: me,
        timerEnded: true,
        votesUsedUp: true,
      }),
    ).toBe("votes");
  });
});
