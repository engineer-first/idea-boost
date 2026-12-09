import { describe, expect, it } from "vitest";
import {
  defaultFlowSteps,
  FLOW_STEPS_MAX,
  type FlowStepItem,
  FlowStepsSchema,
  listOrderedFlowSteps,
  readFlowSteps,
} from "./flow-steps";
import { listFlowSteps } from "./room-flow";
import { DEFAULT_ROOM_SETUP, RoomSetupSchema } from "./room-setup";

const item = (
  id: string,
  phase: 1 | 2 | 3,
  kind: FlowStepItem["kind"],
): FlowStepItem => ({ id, phase, kind });

describe("ルームごとのステップの並び（ADR 0044）", () => {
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
      item("1-x1", 1, "vote"),
      item("1-4", 1, "vote"),
      item("2-1", 2, "write"),
    ];
    expect(FlowStepsSchema.safeParse(steps).success).toBe(true);
  });

  it("フェーズの中の何番目かを、並びの順で数える", () => {
    const steps = [
      item("1-2", 1, "share"),
      item("1-1", 1, "write"),
      item("2-x", 2, "decide"),
      item("2-1", 2, "write"),
    ];
    expect(
      listOrderedFlowSteps(steps).map(({ id, phase, step, kind }) => [
        id,
        phase,
        step,
        kind,
      ]),
    ).toEqual([
      ["1-2", 1, 1, "share"],
      ["1-1", 1, 2, "write"],
      ["2-x", 2, 1, "decide"],
      ["2-1", 2, 2, "write"],
    ]);
  });

  it("壊れた並び（空・知らない種類・識別子の重複・フェーズの逆戻り・長すぎる）は通さない", () => {
    expect(FlowStepsSchema.safeParse([]).success).toBe(false);
    expect(
      FlowStepsSchema.safeParse([{ id: "1-1", phase: 1, kind: "dance" }])
        .success,
    ).toBe(false);
    expect(
      FlowStepsSchema.safeParse([
        item("1-1", 1, "write"),
        item("1-1", 1, "share"),
      ]).success,
    ).toBe(false);
    expect(
      FlowStepsSchema.safeParse([
        item("2-1", 2, "write"),
        item("1-1", 1, "write"),
      ]).success,
    ).toBe(false);
    expect(
      FlowStepsSchema.safeParse(
        Array.from({ length: FLOW_STEPS_MAX + 1 }, (_, index) =>
          item(`1-x${index}`, 1, "write"),
        ),
      ).success,
    ).toBe(false);
    expect(FlowStepsSchema.safeParse([item("1 1", 1, "write")]).success).toBe(
      false,
    );
    expect(
      FlowStepsSchema.safeParse([{ ...item("1-1", 1, "write"), extra: 1 }])
        .success,
    ).toBe(false);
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
