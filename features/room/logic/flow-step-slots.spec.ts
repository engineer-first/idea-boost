import { describe, expect, it } from "vitest";
import {
  addableStepsOf,
  flowDropTargets,
  insertionGapOf,
  isRemovableStep,
  stepsInGap,
} from "./flow-step-slots";

describe("flowDropTargets（持ったものを入れられる所）", () => {
  it("並んでいる行を持つと、外せる行でも外せない行でも元の所だけを返す", () => {
    expect(flowDropTargets({ type: "step", key: "1-3" }, [], 1)).toEqual([
      "1-3",
    ]);
    expect(flowDropTargets({ type: "step", key: "1-1" }, [], 1)).toEqual([
      "1-1",
    ]);
    expect(flowDropTargets({ type: "step", key: "3-5" }, ["3-4"], 1)).toEqual([
      "3-5",
    ]);
  });

  it("外した行や、通らないフェーズの行を持っても入れられる所は無い", () => {
    expect(flowDropTargets({ type: "step", key: "1-3" }, ["1-3"], 1)).toEqual(
      [],
    );
    expect(flowDropTargets({ type: "step", key: "1-1" }, [], 3)).toEqual([]);
  });

  it("部品の投票は、外した投票の元の所だけを返す", () => {
    expect(
      flowDropTargets({ type: "part", kind: "vote" }, ["1-4", "3-4"], 1),
    ).toEqual(["1-4", "3-4"]);
    expect(flowDropTargets({ type: "part", kind: "vote" }, [], 1)).toEqual([]);
  });

  it("部品は通らないフェーズには入れない", () => {
    expect(
      flowDropTargets({ type: "part", kind: "vote" }, ["1-4", "3-4"], 3),
    ).toEqual(["3-4"]);
  });

  it("グループ化は課題のフェーズ、2軸評価はアイデアのフェーズだけに入る", () => {
    const all = ["1-3", "1-4", "2-3", "3-3", "3-4"] as const;
    expect(flowDropTargets({ type: "part", kind: "group" }, all, 1)).toEqual([
      "1-3",
    ]);
    expect(flowDropTargets({ type: "part", kind: "map" }, all, 1)).toEqual([
      "3-3",
    ]);
  });

  it("外せない種類の部品はどこにも入らない", () => {
    expect(flowDropTargets({ type: "part", kind: "write" }, [], 1)).toEqual([]);
    expect(flowDropTargets({ type: "part", kind: "decide" }, [], 1)).toEqual(
      [],
    );
  });
});

describe("isRemovableStep", () => {
  it("並んでいるグループ化・投票・2軸評価だけを外せる", () => {
    expect(isRemovableStep("1-3", [])).toBe(true);
    expect(isRemovableStep("3-3", [])).toBe(true);
    expect(isRemovableStep("1-3", ["1-3"])).toBe(false);
    expect(isRemovableStep("1-1", [])).toBe(false);
    expect(isRemovableStep("2-4", [])).toBe(false);
  });
});

describe("insertionGapOf と stepsInGap（行の間の＋）", () => {
  it("外したステップは、並んでいる行のうち手前の行の後ろに入る", () => {
    expect(insertionGapOf("1-3", ["1-3", "1-4"])).toEqual({
      phase: 1,
      after: 2,
    });
    expect(insertionGapOf("1-4", ["1-3", "1-4"])).toEqual({
      phase: 1,
      after: 2,
    });
    expect(insertionGapOf("3-4", ["3-3", "3-4"])).toEqual({
      phase: 3,
      after: 2,
    });
  });

  it("1-2 と 1-5 の間には、外した 1-3 と 1-4 を並びの順で入れられる", () => {
    expect(stepsInGap(1, 2, ["1-4", "1-3"], 1)).toEqual(["1-3", "1-4"]);
  });

  it("外したステップが無い所や、ほかの位置の間では何も入れられない", () => {
    expect(stepsInGap(1, 2, [], 1)).toEqual([]);
    expect(stepsInGap(1, 1, ["1-3"], 1)).toEqual([]);
    expect(stepsInGap(2, 2, ["1-3"], 1)).toEqual([]);
  });

  it("通らないフェーズの間には入れられない", () => {
    expect(stepsInGap(1, 2, ["1-3"], 3)).toEqual([]);
  });
});

describe("addableStepsOf（部品の一覧）", () => {
  it("種類ごとに、通るフェーズで外したステップを並びの順で返す", () => {
    expect(addableStepsOf(["3-4", "1-4", "1-3"], 1)).toEqual({
      group: ["1-3"],
      map: [],
      vote: ["1-4", "3-4"],
    });
    expect(addableStepsOf(["1-4", "3-3"], 3)).toEqual({
      group: [],
      map: ["3-3"],
      vote: [],
    });
  });
});
