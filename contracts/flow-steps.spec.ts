import { describe, expect, it } from "vitest";
import {
  boardFlowStepsOf,
  defaultFlowSteps,
  defaultStepKeyOf,
  defaultStepPositionOf,
  FLOW_STEPS_MAX,
  type FlowStepItem,
  FlowStepsSchema,
  firstFlowPhase,
  hasFlowStepOfKind,
  isGroupingLockedStep,
  listOrderedFlowSteps,
  nextFlowPhase,
  previousFlowPhaseOfKind,
  QUESTION_GROUP_STEP,
  readFlowSteps,
  recommendedFlowSteps,
  stepNameKeyOf,
  withStepKind,
} from "./flow-steps";
import { listFlowSteps } from "./room-flow";
import { DEFAULT_ROOM_SETUP, RoomSetupSchema } from "./room-setup";

const item = (
  id: string,
  phase: 1 | 2 | 3,
  kind: FlowStepItem["kind"],
): FlowStepItem => ({ id, phase, kind });

describe("ルームごとのステップの並び（ADR 0045）", () => {
  it("既定の並びは、今の固定の並びと同じ順・同じ鍵を識別子に持つ", () => {
    const steps = defaultFlowSteps([], 1);
    expect(steps.map((step) => step.id)).toEqual(
      listFlowSteps([]).map((step) => step.key),
    );
    expect(steps[2]).toEqual({ id: "1-3", phase: 1, kind: "group" });
    expect(FlowStepsSchema.safeParse(steps).success).toBe(true);
  });

  it("既定の並びは、外したステップと始めるフェーズより前のフェーズを除く", () => {
    expect(defaultFlowSteps(["3-3"], 3).map((step) => step.id)).toEqual([
      "3-1",
      "3-2",
      "3-4",
      "3-5",
    ]);
  });

  it("並びを持たない設定は、外したステップと始めるフェーズから今と同じ並びとして読む", () => {
    expect(readFlowSteps({ skippedSteps: ["1-4"], startPhase: 1 })).toEqual(
      defaultFlowSteps(["1-4"], 1),
    );
    const custom = [item("1-2", 1, "share"), item("1-1", 1, "write")];
    expect(
      readFlowSteps({ steps: custom, skippedSteps: [], startPhase: 1 }),
    ).toEqual(custom);
  });

  it("同じ種類を2回置け、書く・共有・決定も動かせる", () => {
    const steps = [
      item("1-2", 1, "share"),
      item("1-1", 1, "write"),
      item("x1", 1, "vote"),
      item("1-4", 1, "vote"),
      item("2-1", 2, "write"),
    ];
    expect(FlowStepsSchema.safeParse(steps).success).toBe(true);
  });

  it("既定の並びから外しただけの並びは、今と同じく既定の鍵の番号で数える", () => {
    expect(
      listOrderedFlowSteps(defaultFlowSteps(["1-3"], 1))
        .slice(0, 4)
        .map((step) => step.positionKey),
    ).toEqual(["1-1", "1-2", "1-4", "1-5"]);
  });

  it("フェーズの中の何番目かを、並びの順で数える", () => {
    const steps = [
      item("1-2", 1, "share"),
      item("1-1", 1, "write"),
      item("x2", 2, "decide"),
      item("2-1", 2, "write"),
    ];
    expect(
      listOrderedFlowSteps(steps).map(
        ({ id, phase, step, kind, positionKey }) => [
          id,
          phase,
          step,
          kind,
          positionKey,
        ],
      ),
    ).toEqual([
      ["1-2", 1, 1, "share", "1-1"],
      ["1-1", 1, 2, "write", "1-2"],
      ["x2", 2, 1, "decide", "2-1"],
      ["2-1", 2, 2, "write", "2-2"],
    ]);
  });

  it.each<[string, unknown]>([
    ["空", []],
    ["知らない種類", [{ id: "1-1", phase: 1, kind: "dance" }]],
    ["識別子の重複", [item("x1", 1, "write"), item("x1", 1, "share")]],
    ["フェーズの逆戻り", [item("2-1", 2, "write"), item("1-1", 1, "write")]],
    [
      "長すぎる",
      Array.from({ length: FLOW_STEPS_MAX + 1 }, (_, index) =>
        item(`x${index}`, 1, "write"),
      ),
    ],
    ["形の違う識別子", [item("1 1", 1, "write")]],
    ["足したステップの識別子が x で始まらない", [item("a1", 1, "write")]],
    ["識別子の前に余分な文字がある", [item("<b>x1", 1, "write")]],
    ["識別子の後ろに余分な文字がある", [item("x1<b>", 1, "write")]],
    [
      "正しい行に、既定の鍵を取り違えた行が混ざる",
      [item("1-1", 1, "write"), item("1-3", 1, "vote")],
    ],
    ["知らない項目", [{ ...item("1-1", 1, "write"), extra: 1 }]],
  ])("壊れた並び（%s）は通さない", (_, steps) => {
    expect(FlowStepsSchema.safeParse(steps).success).toBe(false);
  });

  it("既定の鍵の形の識別子は、その鍵の既定のフェーズ・種類にしか使えない", () => {
    expect(FlowStepsSchema.safeParse([item("1-3", 1, "vote")]).success).toBe(
      false,
    );
    expect(FlowStepsSchema.safeParse([item("1-5", 3, "decide")]).success).toBe(
      false,
    );
    expect(FlowStepsSchema.safeParse([item("1-9", 1, "write")]).success).toBe(
      false,
    );
    expect(FlowStepsSchema.safeParse([item("3-3", 3, "map")]).success).toBe(
      true,
    );
  });

  it("上限ちょうどの長さと、フェーズを飛ばす並びは通す", () => {
    expect(
      FlowStepsSchema.safeParse(
        Array.from({ length: FLOW_STEPS_MAX }, (_, index) =>
          item(`x${index}`, 1, "write"),
        ),
      ).success,
    ).toBe(true);
    expect(
      FlowStepsSchema.safeParse([
        item("1-1", 1, "write"),
        item("3-1", 3, "write"),
      ]).success,
    ).toBe(true);
  });

  it("並びを持つ設定は、外したステップと始めるフェーズを読まずに並びを使う", () => {
    const custom = [item("3-1", 3, "write")];
    expect(
      readFlowSteps({ steps: custom, skippedSteps: ["1-3"], startPhase: 1 }),
    ).toEqual(custom);
  });

  it("組み立てた流れの設定は、並びを持っても持たなくても読める", () => {
    expect(RoomSetupSchema.safeParse(DEFAULT_ROOM_SETUP).success).toBe(true);
    expect(
      RoomSetupSchema.safeParse({
        ...DEFAULT_ROOM_SETUP,
        steps: [item("1-2", 1, "share"), item("1-1", 1, "write")],
      }).success,
    ).toBe(true);
    expect(
      RoomSetupSchema.safeParse({ ...DEFAULT_ROOM_SETUP, steps: [] }).success,
    ).toBe(false);
  });
});

describe("ルームの並びで進む（ADR 0045）", () => {
  const custom = [
    item("1-2", 1, "share"),
    item("1-1", 1, "write"),
    item("x1", 1, "vote"),
    item("1-5", 1, "decide"),
    item("x2", 1, "vote"),
    item("3-1", 3, "write"),
  ];
  const at = (phase: 1 | 2 | 3, step: number) =>
    ({ kind: "step", phase, step }) as const;

  it("進行状態に、並びのその位置のステップの種類を添える", () => {
    expect(withStepKind(at(1, 1), custom)).toEqual({
      ...at(1, 1),
      stepKind: "share",
      stepId: "1-2",
    });
    expect(withStepKind({ kind: "lobby" }, custom)).toEqual({ kind: "lobby" });
  });

  it("開始は並びの先頭、次は並びの次のステップへ進み、最後ではそのまま", () => {
    expect(firstFlowPhase(custom)).toEqual({
      ...at(1, 1),
      stepKind: "share",
      stepId: "1-2",
    });
    expect(nextFlowPhase(at(1, 3), custom)).toEqual({
      ...at(1, 4),
      stepKind: "decide",
      stepId: "1-5",
    });
    expect(nextFlowPhase(at(1, 5), custom)).toEqual({
      ...at(3, 1),
      stepKind: "write",
      stepId: "3-1",
    });
    const last = { ...at(3, 1), stepKind: "write" } as const;
    expect(nextFlowPhase(last, custom)).toBe(last);
    expect(nextFlowPhase({ kind: "lobby" }, custom)).toEqual(
      firstFlowPhase(custom),
    );
  });

  it("既定の並びでは、今の進み方と同じ", () => {
    const steps = defaultFlowSteps(["1-3"], 1);
    expect(nextFlowPhase(at(1, 2), steps)).toEqual({
      ...at(1, 4),
      stepKind: "vote",
      stepId: "1-4",
    });
    expect(firstFlowPhase(defaultFlowSteps([], 3))).toEqual({
      ...at(3, 1),
      stepKind: "write",
      stepId: "3-1",
    });
  });

  it("フリーボードの次は、アイデアのフェーズの最初の決定", () => {
    expect(nextFlowPhase({ kind: "free" }, defaultFlowSteps([], 1))).toEqual({
      ...at(3, 5),
      stepKind: "decide",
      stepId: "3-5",
    });
  });

  it("投票のやり直し・書き直しは、同じフェーズで今より前のいちばん近いその種類へ戻る", () => {
    expect(previousFlowPhaseOfKind(at(1, 4), custom, "vote")).toEqual({
      ...at(1, 3),
      stepKind: "vote",
      stepId: "x1",
    });
    expect(previousFlowPhaseOfKind(at(1, 4), custom, "write")).toEqual({
      ...at(1, 2),
      stepKind: "write",
      stepId: "1-1",
    });
    expect(previousFlowPhaseOfKind(at(1, 1), custom, "write")).toBeNull();
    expect(hasFlowStepOfKind(custom, 3, "vote")).toBe(false);
    expect(hasFlowStepOfKind(custom, 1, "vote")).toBe(true);
  });
});

describe("進行状態にステップの識別子も添える", () => {
  it("並びのその位置のステップの識別子を添える", () => {
    expect(
      withStepKind({ kind: "step", phase: 1, step: 1 }, [
        { id: "1-2", phase: 1, kind: "share" },
        { id: "1-1", phase: 1, kind: "write" },
      ]),
    ).toEqual({
      kind: "step",
      phase: 1,
      step: 1,
      stepKind: "share",
      stepId: "1-2",
    });
  });
});

describe("ボードに並べるステップ", () => {
  it("並びを配らない旧サーバーや並べ替えていないルームは、今と同じ並び", () => {
    expect(boardFlowStepsOf(null, ["1-3"], 1)).toEqual(
      listFlowSteps(["1-3"], 1),
    );
    expect(boardFlowStepsOf(defaultFlowSteps(["3-3"], 3), ["3-3"], 3)).toEqual(
      listFlowSteps(["3-3"], 3),
    );
  });

  it("並べ替えた並びは、位置をその順で数え、名前を引く鍵は識別子のまま", () => {
    const moved = defaultFlowSteps([], 3);
    [moved[2], moved[3]] = [moved[3], moved[2]];
    expect(boardFlowStepsOf(moved, [], 1)).toEqual([
      { phase: 3, step: 1, kind: "write", key: "3-1" },
      { phase: 3, step: 2, kind: "share", key: "3-2" },
      { phase: 3, step: 3, kind: "vote", key: "3-4" },
      { phase: 3, step: 4, kind: "map", key: "3-3" },
      { phase: 3, step: 5, kind: "decide", key: "3-5" },
    ]);
  });
});

describe("足したステップの名前・案内・既定の時間を引く位置", () => {
  it("既定の識別子はその鍵、足したステップは同じフェーズの同じ種類の既定のステップ", () => {
    expect(
      defaultStepPositionOf({
        phase: 2,
        step: 1,
        stepId: "2-4",
        stepKind: "decide",
      }),
    ).toEqual({ phase: 2, step: 4 });
    expect(
      defaultStepPositionOf({
        phase: 1,
        step: 6,
        stepId: "xa",
        stepKind: "vote",
      }),
    ).toEqual({ phase: 1, step: 4 });
  });

  it("そのフェーズに無い種類（アイデアのグループ化・課題の2軸評価）は、ほかのフェーズの同じ種類のステップを使い、位置の別の種類を拾わない", () => {
    expect(
      defaultStepPositionOf({
        phase: 3,
        step: 5,
        stepId: "xg",
        stepKind: "group",
      }),
    ).toEqual({ phase: 1, step: 3 });
    expect(stepNameKeyOf({ phase: 1, step: 2, kind: "map", key: "xm" })).toBe(
      "3-3",
    );
  });
});

describe("ステップの内容（名前・紹介・案内）を引く鍵", () => {
  it("並べ替えていない進行状態は今の位置、並べ替えたルームは種類から求める既定のステップの鍵", () => {
    expect(defaultStepKeyOf({ phase: 1, step: 2 })).toBe("1-2");
    expect(
      defaultStepKeyOf({
        phase: 1,
        step: 2,
        stepKind: "vote",
        stepId: "1-4",
      }),
    ).toBe("1-4");
    expect(
      defaultStepKeyOf({
        phase: 1,
        step: 3,
        stepKind: "vote",
        stepId: "xa1",
      }),
    ).toBe("1-4");
  });
});

describe("投票・2軸・決定を通った後の整理", () => {
  const step = (phase: 1 | 2 | 3, n: number) =>
    ({ kind: "step", phase, step: n }) as const;
  it("既定の並びの整理は、前に投票などが無いのでグループを変えられる", () => {
    expect(isGroupingLockedStep(step(1, 3), defaultFlowSteps([], 1))).toBe(
      false,
    );
  });

  it("同じフェーズで投票・2軸・決定の後に置いた整理では、グループを変えない", () => {
    for (const kind of ["vote", "map", "decide"] as const) {
      const steps = [
        item("1-1", 1, "write"),
        item("1-2", 1, "share"),
        item("x1", 1, kind),
        item("xg", 1, "group"),
      ];
      expect(isGroupingLockedStep(step(1, 4), steps)).toBe(true);
    }
  });

  it("前のフェーズの投票や、整理でないステップは数えない", () => {
    const steps = [
      item("1-1", 1, "write"),
      item("1-4", 1, "vote"),
      item("2-1", 2, "write"),
      item("xg", 2, "group"),
      item("2-3", 2, "vote"),
    ];
    expect(isGroupingLockedStep(step(2, 2), steps)).toBe(false);
    expect(isGroupingLockedStep(step(2, 3), steps)).toBe(false);
    expect(isGroupingLockedStep({ kind: "free" }, steps)).toBe(false);
  });
});

describe("おすすめの並び（問いのフェーズにもグループ化を持つ）", () => {
  it("既定の並びの、問いの共有（2-2）のすぐ後ろにグループ化を足す", () => {
    const steps = recommendedFlowSteps(1);
    expect(FlowStepsSchema.safeParse(steps).success).toBe(true);
    expect(steps.map((step) => step.id)).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-4",
      "1-5",
      "2-1",
      "2-2",
      QUESTION_GROUP_STEP.id,
      "2-3",
      "2-4",
      "3-1",
      "3-2",
      "3-3",
      "3-4",
      "3-5",
    ]);
    expect(steps[7]).toEqual({ id: "xgroup2", phase: 2, kind: "group" });
  });

  it("アイデアから始めると問いのフェーズを通らないので、既定の並びと同じ", () => {
    expect(recommendedFlowSteps(3)).toEqual(defaultFlowSteps([], 3));
  });

  it("問いのグループ化は、課題のグループ化（1-3）の名前・案内・既定の時間を使う", () => {
    const group = listOrderedFlowSteps(recommendedFlowSteps(1)).find(
      (step) => step.id === QUESTION_GROUP_STEP.id,
    );
    expect(group).toMatchObject({ phase: 2, step: 3, positionKey: "2-3" });
    expect(
      stepNameKeyOf({ phase: 2, step: 3, kind: "group", key: "xgroup2" }),
    ).toBe("1-3");
  });

  it("並びを持たない今のルーム・残した流れは、問いのグループ化の無い今の並びのまま読む", () => {
    expect(
      readFlowSteps({ skippedSteps: [], startPhase: 1 }).map((step) => step.id),
    ).not.toContain(QUESTION_GROUP_STEP.id);
    expect(
      listOrderedFlowSteps(readFlowSteps({ skippedSteps: [], startPhase: 1 }))
        .filter((step) => step.phase === 2)
        .map((step) => [step.positionKey, step.kind]),
    ).toEqual([
      ["2-1", "write"],
      ["2-2", "share"],
      ["2-3", "vote"],
      ["2-4", "decide"],
    ]);
  });
});
