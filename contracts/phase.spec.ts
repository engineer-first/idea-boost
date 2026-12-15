import { describe, expect, it } from "vitest";
import { FLOW_STEPS_MAX } from "./flow-steps";
import {
  getNextRoomPhase,
  getRoomPhaseLabel,
  isAtOrAfterGroupingStep,
  isCursorSharingAllowed,
  isFreeBoard,
  isGroupingStep,
  isIdeaMappingStep,
  isIdeaSharingStep,
  isIdeaSupportAvailableStep,
  isLobby,
  isPersonalWritingStep,
  isPhaseStep,
  isPresenterViewFollowStep,
  isPublishAllowedStep,
  isRestartWritingAllowedStep,
  isResultStep,
  isSharingStep,
  isVotingStep,
  notePhaseOf,
  PHASE_STEP_COUNTS,
  type RoomPhase,
  RoomPhaseSchema,
  stepKindOf,
} from "./phase";
import { buildLobbyPhase, buildPhaseStep } from "./phase.fixture";
import type { StepKind } from "./room-flow";

describe("RoomPhaseSchema", () => {
  it("lobby と全フェーズの有効なステップを受け入れる", () => {
    expect(PHASE_STEP_COUNTS).toEqual({ 1: 5, 2: 4, 3: 5 });
    expect(RoomPhaseSchema.parse(buildLobbyPhase())).toEqual(buildLobbyPhase());
    expect(RoomPhaseSchema.parse(buildPhaseStep(1))).toEqual(buildPhaseStep(1));
    expect(RoomPhaseSchema.parse(buildPhaseStep(5))).toEqual(buildPhaseStep(5));
    expect(RoomPhaseSchema.parse({ kind: "step", phase: 2, step: 4 })).toEqual(
      buildPhaseStep(4, 2),
    );
    expect(RoomPhaseSchema.parse({ kind: "step", phase: 3, step: 5 })).toEqual(
      buildPhaseStep(5, 3),
    );
  });

  it.each([
    { kind: "step", phase: 1, step: 0 },
    // 並べ替えた並び（ADR 0045）では1フェーズに並びの上限まで置けるので、その先だけ拒む。
    { kind: "step", phase: 1, step: FLOW_STEPS_MAX + 1 },
    { kind: "step", phase: 4, step: 1 },
    { kind: "step", phase: 1, step: 1.5 },
    { kind: "unknown" },
    "phase1",
  ])("未実装フェーズ・範囲外ステップ・未知の状態を拒否する: %o", (value) => {
    expect(RoomPhaseSchema.safeParse(value).success).toBe(false);
  });
});

describe("RoomPhase の判定ヘルパー", () => {
  it.each([
    [buildLobbyPhase(), false],
    [buildPhaseStep(1, 1), true],
    [buildPhaseStep(1, 2), true],
    [buildPhaseStep(1, 3), true],
    [buildPhaseStep(2, 1), false],
    [buildPhaseStep(2, 2), false],
    [buildPhaseStep(2, 3), false],
  ] as const)("個人執筆ステップかを返す", (phase, expected) => {
    expect(isPersonalWritingStep(phase)).toBe(expected);
  });

  it.each([
    {
      phase: buildLobbyPhase(),
      expectedPhase: 1,
      expectedStep: 1,
      lobby: true,
      grouping: false,
      voting: false,
      result: false,
    },
    {
      phase: buildPhaseStep(1),
      expectedPhase: 1,
      expectedStep: 1,
      lobby: false,
      grouping: false,
      voting: false,
      result: false,
    },
    {
      phase: buildPhaseStep(2),
      expectedPhase: 1,
      expectedStep: 2,
      lobby: false,
      grouping: false,
      voting: false,
      result: false,
    },
    {
      phase: buildPhaseStep(3),
      expectedPhase: 1,
      expectedStep: 3,
      lobby: false,
      grouping: true,
      voting: false,
      result: false,
    },
    {
      phase: buildPhaseStep(4),
      expectedPhase: 1,
      expectedStep: 4,
      lobby: false,
      grouping: true,
      voting: true,
      result: false,
    },
    {
      phase: buildPhaseStep(5),
      expectedPhase: 1,
      expectedStep: 5,
      lobby: false,
      grouping: true,
      voting: false,
      result: true,
    },
    {
      phase: buildPhaseStep(3, 2),
      expectedPhase: 2,
      expectedStep: 3,
      lobby: false,
      grouping: false,
      voting: true,
      result: false,
    },
    {
      phase: buildPhaseStep(4, 2),
      expectedPhase: 2,
      expectedStep: 4,
      lobby: false,
      grouping: false,
      voting: false,
      result: true,
    },
    {
      phase: buildPhaseStep(4, 3),
      expectedPhase: 3,
      expectedStep: 4,
      lobby: false,
      grouping: false,
      voting: true,
      result: false,
    },
    {
      phase: buildPhaseStep(5, 3),
      expectedPhase: 3,
      expectedStep: 5,
      lobby: false,
      grouping: false,
      voting: false,
      result: true,
    },
  ])(
    "$phase の判定結果を返す",
    ({
      phase,
      expectedPhase,
      expectedStep,
      lobby,
      grouping,
      voting,
      result,
    }) => {
      expect(isLobby(phase)).toBe(lobby);
      expect(isPhaseStep(phase, expectedPhase, expectedStep)).toBe(!lobby);
      expect(isAtOrAfterGroupingStep(phase)).toBe(grouping);
      expect(isVotingStep(phase)).toBe(voting);
      expect(isResultStep(phase)).toBe(result);
    },
  );

  it("異なるステップは isPhaseStep で false になる", () => {
    expect(isPhaseStep(buildPhaseStep(2), 1, 1)).toBe(false);
  });
});

describe("RoomPhase の表示ラベル", () => {
  it.each([
    [buildLobbyPhase(), "開始待ち"],
    [buildPhaseStep(1), "1-1 自分の課題（個人）"],
    [buildPhaseStep(2), "1-2 課題共有"],
    [buildPhaseStep(3), "1-3 グループ化"],
    [buildPhaseStep(4), "1-4 投票"],
    [buildPhaseStep(5), "1-5 課題決定"],
    [buildPhaseStep(1, 2), "2-1 課題に対する問い（個人）"],
    [buildPhaseStep(2, 2), "2-2 問い共有"],
    [buildPhaseStep(3, 2), "2-3 投票"],
    [buildPhaseStep(4, 2), "2-4 問い決定"],
    [buildPhaseStep(1, 3), "3-1 アイデアを書き出す（個人）"],
    [buildPhaseStep(2, 3), "3-2 共有・分類（チーム）"],
    [buildPhaseStep(3, 3), "3-3 価値×実現のしやすさで評価"],
    [buildPhaseStep(4, 3), "3-4 ドット投票"],
    [buildPhaseStep(5, 3), "3-5 アイデアを決定"],
    [{ kind: "step", phase: 4, step: 1 } as const, "フェーズ4・ステップ1"],
  ] as const)("%o を %s と表示する", (phase, label) => {
    expect(getRoomPhaseLabel(phase)).toBe(label);
  });
});

describe("フリーボードの進行状態", () => {
  it("フリーボードを受け、次はアイデアの決定へ進み（投票は板の上でいつでもできる）、付箋はアイデアのフェーズに属する", () => {
    expect(RoomPhaseSchema.safeParse({ kind: "free" }).success).toBe(true);
    expect(getNextRoomPhase({ kind: "free" }, [])).toEqual({
      kind: "step",
      phase: 3,
      step: 5,
    });
    expect(getNextRoomPhase({ kind: "free" }, ["3-4"])).toEqual({
      kind: "step",
      phase: 3,
      step: 5,
    });
    expect(notePhaseOf({ kind: "free" })).toBe(3);
    expect(notePhaseOf({ kind: "step", phase: 2, step: 1 })).toBe(2);
    expect(notePhaseOf({ kind: "lobby" })).toBeNull();
    expect(isFreeBoard({ kind: "free" })).toBe(true);
    expect(isFreeBoard({ kind: "lobby" })).toBe(false);
  });
});

describe("ステップの判定は、位置でなくステップの種類で決める（ADR 0045）", () => {
  // 並べ替えた流れでは、RoomDO が今のステップの種類を進行状態に添える。
  const at = (phase: 1 | 2 | 3, step: number, stepKind: StepKind): RoomPhase =>
    ({ kind: "step", phase, step, stepKind }) as RoomPhase;

  it("種類を添えた進行状態は、その種類で判定する", () => {
    expect(stepKindOf(at(1, 1, "share"))).toBe("share");
    expect(isPersonalWritingStep(at(1, 2, "write"))).toBe(true);
    expect(isPersonalWritingStep(at(1, 1, "share"))).toBe(false);
    expect(isVotingStep(at(1, 2, "vote"))).toBe(true);
    expect(isVotingStep(at(1, 4, "group"))).toBe(false);
    expect(isResultStep(at(2, 1, "decide"))).toBe(true);
    expect(isResultStep(at(2, 4, "vote"))).toBe(false);
    expect(isPublishAllowedStep(at(1, 1, "share"))).toBe(true);
    expect(isPublishAllowedStep(at(1, 3, "write"))).toBe(false);
    expect(isCursorSharingAllowed(at(1, 1, "group"))).toBe(true);
    expect(isCursorSharingAllowed(at(1, 3, "write"))).toBe(false);
    expect(isCursorSharingAllowed(at(1, 3, "vote"))).toBe(false);
    expect(isPresenterViewFollowStep(at(2, 3, "share"))).toBe(true);
    expect(isPresenterViewFollowStep(at(3, 2, "share"))).toBe(false);
    expect(isIdeaSupportAvailableStep(at(3, 4, "write"))).toBe(true);
    expect(isIdeaSupportAvailableStep(at(3, 2, "map"))).toBe(false);
    expect(isRestartWritingAllowedStep(at(1, 4, "group"))).toBe(true);
    expect(isRestartWritingAllowedStep(at(1, 2, "vote"))).toBe(false);
  });

  it("種類を添えない進行状態は、今の固定の並びの種類で判定する（今と同じ）", () => {
    const plain = (phase: 1 | 2 | 3, step: number): RoomPhase =>
      ({ kind: "step", phase, step }) as RoomPhase;
    expect(stepKindOf(plain(1, 3))).toBe("group");
    expect(stepKindOf({ kind: "lobby" })).toBeNull();
    expect(isVotingStep(plain(2, 3))).toBe(true);
    expect(isResultStep(plain(3, 5))).toBe(true);
    expect(isRestartWritingAllowedStep(plain(3, 3))).toBe(true);
    expect(isRestartWritingAllowedStep(plain(3, 4))).toBe(false);
    expect(isAtOrAfterGroupingStep(plain(1, 3))).toBe(true);
    expect(isAtOrAfterGroupingStep(plain(1, 2))).toBe(false);
    expect(isAtOrAfterGroupingStep(plain(2, 4))).toBe(false);
  });

  it("進行状態の形は、種類を添えても添えなくても通る", () => {
    expect(
      RoomPhaseSchema.safeParse({ kind: "step", phase: 1, step: 1 }).success,
    ).toBe(true);
    expect(
      RoomPhaseSchema.safeParse({
        kind: "step",
        phase: 1,
        step: 1,
        stepKind: "share",
      }).success,
    ).toBe(true);
    expect(
      RoomPhaseSchema.safeParse({
        kind: "step",
        phase: 1,
        step: 1,
        stepKind: "dance",
      }).success,
    ).toBe(false);
  });
});

describe("共有・整理・2軸のステップも種類で判定する（ADR 0045）", () => {
  const at = (phase: 1 | 2 | 3, step: number, stepKind?: StepKind): RoomPhase =>
    ({ kind: "step", phase, step, stepKind }) as RoomPhase;

  it("並べ替えた位置でも、その種類のステップとして判定する", () => {
    expect(isSharingStep(at(2, 1, "share"))).toBe(true);
    expect(isSharingStep(at(2, 2, "write"))).toBe(false);
    expect(isGroupingStep(at(1, 2, "group"))).toBe(true);
    expect(isGroupingStep(at(1, 3, "vote"))).toBe(false);
    // 問いのフェーズに置いたグループ化も、そのフェーズの付箋をまとめる整理のステップ。
    expect(isGroupingStep(at(2, 2, "group"))).toBe(true);
    // アイデアのフェーズの付箋は2軸の上にあり、近さでまとめられない。
    expect(isGroupingStep(at(3, 3, "group"))).toBe(false);
    expect(isIdeaSharingStep(at(3, 1, "share"))).toBe(true);
    expect(isIdeaSharingStep(at(1, 2, "share"))).toBe(false);
    expect(isIdeaMappingStep(at(3, 4, "map"))).toBe(true);
    expect(isIdeaMappingStep(at(3, 3, "vote"))).toBe(false);
  });

  it("種類を添えないときは、今の固定の並びで判定する（今と同じ）", () => {
    expect(isSharingStep(at(1, 2))).toBe(true);
    expect(isSharingStep(at(3, 3))).toBe(false);
    expect(isGroupingStep(at(1, 3))).toBe(true);
    expect(isIdeaSharingStep(at(3, 2))).toBe(true);
    expect(isIdeaMappingStep(at(3, 3))).toBe(true);
    expect(isSharingStep({ kind: "free" })).toBe(false);
  });
});

// 並べ替えた流れ（ADR 0045）では、RoomDO が進行状態に種類と識別子を添える。
// 位置の番号ではなく、添えた種類で既定のステップとして判定する。
describe("並べ替えた流れの進行状態", () => {
  const voteAtThird = {
    kind: "step",
    phase: 1,
    step: 3,
    stepKind: "vote",
    stepId: "1-4",
  } as const;
  const groupInQuestions = {
    kind: "step",
    phase: 2,
    step: 1,
    stepKind: "group",
    stepId: "xa1",
  } as const;

  it("3番目に来た投票は、1-3（グループ化）でなく 1-4（投票）として判定し、今の位置の番号と投票の名前で出す", () => {
    expect(isPhaseStep(voteAtThird, 1, 3)).toBe(false);
    expect(isPhaseStep(voteAtThird, 1, 4)).toBe(true);
    expect(getRoomPhaseLabel(voteAtThird)).toBe("1-3 投票");
  });

  it("既定に無い組み合わせ（問いのフェーズのグループ化）は、どの既定のステップとも判定せず、今の位置の番号と種類の名前で出す", () => {
    expect(isPhaseStep(groupInQuestions, 2, 1)).toBe(false);
    expect(isPhaseStep(groupInQuestions, 1, 3)).toBe(false);
    expect(getRoomPhaseLabel(groupInQuestions)).toBe("2-1 グループ化");
  });

  it("問いのグループ化を持つ並びでは、後ろの投票・決定を 1 つずれた番号で出す", () => {
    const at = (
      step: number,
      stepKind: "group" | "vote" | "decide",
      stepId: string,
    ) => ({ kind: "step", phase: 2, step, stepKind, stepId }) as const;
    expect(getRoomPhaseLabel(at(3, "group", "xgroup2"))).toBe("2-3 グループ化");
    expect(getRoomPhaseLabel(at(4, "vote", "2-3"))).toBe("2-4 投票");
    expect(getRoomPhaseLabel(at(5, "decide", "2-4"))).toBe("2-5 問い決定");
  });
});
