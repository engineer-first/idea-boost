import { describe, expect, it } from "vitest";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import {
  canMoveStep,
  insertStepAfter,
  isPresetOrder,
  moveStepBefore,
  moveStepBy,
  removeStepFrom,
  skippedStepsOf,
  stepMoveTargets,
} from "./flow-step-order";

const ids = (steps: readonly { id: string }[]) => steps.map((step) => step.id);
const PRESET = defaultFlowSteps([], 1);

describe("流れの一覧でステップを並べ替える", () => {
  it("今の並び替えでは、整理・投票・2軸評価を、同じフェーズの共有と決定の間で動かせる", () => {
    expect(canMoveStep(PRESET, "1-3")).toBe(true);
    expect(canMoveStep(PRESET, "3-3")).toBe(true);
    for (const fixed of ["1-1", "1-2", "1-5", "2-1", "3-5"])
      expect(canMoveStep(PRESET, fixed)).toBe(false);
  });

  it("前後へ1つずつ動かし、共有より前・決定より後へは動かさない", () => {
    const down = moveStepBy(PRESET, "1-3", 1);
    expect(ids(down ?? []).slice(0, 5)).toEqual([
      "1-1",
      "1-2",
      "1-4",
      "1-3",
      "1-5",
    ]);
    expect(moveStepBy(PRESET, "1-3", -1)).toBeNull();
    expect(moveStepBy(PRESET, "1-4", 1)).toBeNull();
    expect(moveStepBy(PRESET, "2-3", -1)).toBeNull();
  });

  it("持って離した行の前へ入れ、入れられる行は同じフェーズの動かせる行と決定だけ", () => {
    expect(stepMoveTargets(PRESET, "3-3")).toEqual(["3-5"]);
    expect(stepMoveTargets(PRESET, "3-4")).toEqual(["3-3"]);
    expect(stepMoveTargets(PRESET, "1-2")).toEqual([]);
    const moved = moveStepBefore(PRESET, "3-3", "3-5");
    expect(ids(moved ?? []).slice(-3)).toEqual(["3-4", "3-3", "3-5"]);
    expect(moveStepBefore(PRESET, "3-3", "2-4")).toBeNull();
  });

  it("並べ替えていない並び（外しただけ）はプリセットの順と見なす", () => {
    expect(isPresetOrder(PRESET)).toBe(true);
    expect(isPresetOrder(defaultFlowSteps(["1-3"], 3))).toBe(true);
    expect(isPresetOrder(moveStepBy(PRESET, "1-3", 1) ?? [])).toBe(false);
  });

  it("並べ替えた並びでも外す・足すができ、足すと元の位置の手前のステップの後ろへ入る", () => {
    const moved = moveStepBy(PRESET, "1-3", 1) ?? [];
    const removed = removeStepFrom(moved, "1-4");
    expect(ids(removed).slice(0, 4)).toEqual(["1-1", "1-2", "1-3", "1-5"]);
    expect(ids(insertStepAfter(removed, "1-4", "1-3")).slice(0, 5)).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-4",
      "1-5",
    ]);
  });

  it("並びから外したステップを、通らないフェーズの外したステップを残して求める", () => {
    const steps = removeStepFrom(defaultFlowSteps([], 3), "3-3");
    expect(skippedStepsOf(steps, 3, ["1-3", "3-4"])).toEqual(["1-3", "3-3"]);
  });
});
