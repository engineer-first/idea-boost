import { describe, expect, it } from "vitest";
import { listFlowSteps } from "@/contracts/room-flow";
import { boardSampleSceneAt } from "./board-sample-scene";

const scene = (key: string, skipped: string[] = [], startPhase: 1 | 3 = 1) =>
  boardSampleSceneAt(listFlowSteps(skipped, startPhase), key);

describe("盤面の見本の場面", () => {
  it("書くは自分だけの付箋、共有からは盤面に並ぶ", () => {
    expect(scene("1-1")).toMatchObject({
      kind: "write",
      phase: 1,
      shared: false,
      grouped: false,
      voted: false,
      decided: false,
    });
    expect(scene("1-2")).toMatchObject({ kind: "share", shared: true });
  });

  it("グループ化の後は枠が付き、投票の後は票が付き、決定でスタンプが押される", () => {
    expect(scene("1-3")).toMatchObject({ grouped: true, voted: false });
    expect(scene("1-4")).toMatchObject({ grouped: true, voted: true });
    expect(scene("1-5")).toMatchObject({
      kind: "decide",
      grouped: true,
      voted: true,
      decided: true,
    });
  });

  it("外したステップの印は付かない（投票を外すと決定に票が無い、グループ化を外すと枠が無い）", () => {
    expect(scene("1-5", ["1-4"])).toMatchObject({
      voted: false,
      grouped: true,
    });
    expect(scene("1-5", ["1-3"])).toMatchObject({
      voted: true,
      grouped: false,
    });
  });

  it("決定の後は次の回になり、前のフェーズの枠や票は持ち越さない", () => {
    expect(scene("2-2")).toMatchObject({
      phase: 2,
      shared: true,
      grouped: false,
      voted: false,
    });
  });

  it("2軸評価の後は軸の上に置き、外すと置かない", () => {
    expect(scene("3-3")).toMatchObject({ kind: "map", mapped: true });
    expect(scene("3-4")).toMatchObject({ mapped: true, voted: true });
    expect(scene("3-4", ["3-3"])).toMatchObject({ mapped: false });
  });

  it("並びに無いステップは null", () => {
    expect(scene("1-3", ["1-3"])).toBeNull();
    expect(scene("1-1", [], 3)).toBeNull();
  });
});
