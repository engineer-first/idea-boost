import { describe, expect, it } from "vitest";
import {
  getNextRoomPhase,
  PHASE_STEP_COUNTS,
  RESULT_STEP_BY_PHASE,
  VOTING_STEP_BY_PHASE,
} from "./phase";
import {
  listFlowPhases,
  listFlowSteps,
  ROOM_FLOW,
  SKIPPABLE_STEP_KINDS,
  stepKindAt,
} from "./room-flow";
import { SKIPPABLE_STEP_KEYS } from "./skipped-steps";

describe("ステップを種類の並びで持つ", () => {
  it("3つのフェーズを、書く・共有・整理・投票・2軸・決定の並びで定義する", () => {
    expect(ROOM_FLOW).toEqual({
      1: ["write", "share", "group", "vote", "decide"],
      2: ["write", "share", "vote", "decide"],
      3: ["write", "share", "map", "vote", "decide"],
    });
  });

  it("ステップ数・投票と決定の位置は、並びから決まる（いまと同じ）", () => {
    expect(PHASE_STEP_COUNTS).toEqual({ 1: 5, 2: 4, 3: 5 });
    expect(VOTING_STEP_BY_PHASE).toEqual({ 1: 4, 2: 3, 3: 4 });
    expect(RESULT_STEP_BY_PHASE).toEqual({ 1: 5, 2: 4, 3: 5 });
    expect(stepKindAt(3, 3)).toBe("map");
    expect(stepKindAt(2, 5)).toBeNull();
  });

  it("外せるステップは、外せる種類（整理・投票・2軸）のステップと一致する", () => {
    const fromFlow = listFlowSteps([])
      .filter((item) => SKIPPABLE_STEP_KINDS.includes(item.kind))
      .map((item) => item.key);
    expect(fromFlow).toEqual([...SKIPPABLE_STEP_KEYS]);
  });

  it("流れの並びから外したステップを除き、次のステップも同じ並びで決まる", () => {
    const flow = listFlowSteps(["1-3", "1-4"]);
    expect(flow.map((item) => item.key)).toEqual([
      "1-1",
      "1-2",
      "1-5",
      "2-1",
      "2-2",
      "2-3",
      "2-4",
      "3-1",
      "3-2",
      "3-3",
      "3-4",
      "3-5",
    ]);
    for (const [index, item] of flow.entries()) {
      const next = flow[index + 1];
      const current = {
        kind: "step",
        phase: item.phase,
        step: item.step,
      } as const;
      const moved = getNextRoomPhase(current, ["1-3", "1-4"]);
      expect(moved).toEqual(
        next ? { kind: "step", phase: next.phase, step: next.step } : current,
      );
    }
  });
});

describe("始めるフェーズ", () => {
  it("アイデアから始めると、課題・問いのフェーズを通らず、アイデアのフェーズだけを進む", () => {
    expect(listFlowPhases(3)).toEqual([3]);
    expect(listFlowPhases()).toEqual([1, 2, 3]);
    expect(listFlowSteps(["3-3"], 3).map((step) => step.key)).toEqual([
      "3-1",
      "3-2",
      "3-4",
      "3-5",
    ]);
  });
});
