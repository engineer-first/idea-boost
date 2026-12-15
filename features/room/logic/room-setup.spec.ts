import { describe, expect, it, vi } from "vitest";
import {
  defaultFlowSteps,
  type FlowSteps,
  recommendedFlowSteps,
} from "@/contracts/flow-steps";
import { getRoomRecipe } from "@/contracts/room-recipes";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { applyRoomSetup, roomSetupOf } from "./room-setup";

// 「自分でカスタム」は、ホームで選んでいたプリセットを組み立てのもとにする。
describe("プリセットをもとにした設定一式", () => {
  it("流れのプリセットは、外すステップと時間をそのまま使う", () => {
    const quick = getRoomRecipe("quick");
    expect(roomSetupOf("quick")).toEqual({
      ...DEFAULT_ROOM_SETUP,
      skippedSteps: quick.skippedSteps,
      stepMinutes: quick.stepMinutes,
    });
  });

  it("課題からアイデアまでは、問いのグループ化を足した並びを持つ", () => {
    expect(roomSetupOf("thorough").steps).toEqual(recommendedFlowSteps(1));
    expect(roomSetupOf("quick").steps).toBeUndefined();
    expect(roomSetupOf("ideas-only").steps).toBeUndefined();
  });

  it("アイデアだけ出すは、課題からアイデアまでの時間で、アイデアから始める", () => {
    expect(roomSetupOf("ideas-only")).toEqual({
      ...DEFAULT_ROOM_SETUP,
      startPhase: 3,
      stepMinutes: getRoomRecipe("thorough").stepMinutes,
    });
  });

  it("フリーボードは、流れを使わない進め方にする", () => {
    expect(roomSetupOf("free-board")).toMatchObject({ boardMode: "free" });
    expect(roomSetupOf("mind-map")).toMatchObject({ boardMode: "free" });
  });

  it("マインドマップは、吹き出しで書き、枝の形で自動に並べる", () => {
    expect(roomSetupOf("mind-map")).toMatchObject({
      noteStyle: "bubble",
      boardFeatures: { autoLayout: true },
    });
    expect(roomSetupOf("free-board").boardFeatures).not.toHaveProperty(
      "autoLayout",
    );
  });
});

// 組み立てた並び（ADR 0045）は、外したステップを送った後に、ルームの並びとして送る。
describe("組み立てた設定一式を開始待ちへ当てる", () => {
  const arranged = (() => {
    const steps = defaultFlowSteps([], 1);
    const index = steps.findIndex((step) => step.id === "1-3");
    [steps[index], steps[index + 1]] = [steps[index + 1], steps[index]];
    return steps;
  })();
  const targets = (flowSteps: FlowSteps | null) => {
    const calls: string[] = [];
    const setting = <T>(value: T) => ({ value, change: vi.fn() });
    return {
      calls,
      targets: {
        boardMode: setting(DEFAULT_ROOM_SETUP.boardMode),
        startPhase: setting(DEFAULT_ROOM_SETUP.startPhase),
        ideaMapSettings: setting(DEFAULT_ROOM_SETUP.ideaMapSettings),
        boardFeatures: setting(DEFAULT_ROOM_SETUP.boardFeatures),
        noteStyle: setting(DEFAULT_ROOM_SETUP.noteStyle),
        skippedSteps: [],
        stepMinutes: {},
        replaceSkippedSteps: (skipped: SkippedSteps) =>
          calls.push(`skips:${skipped.join(",")}`),
        changeStepMinutes: vi.fn(),
        flowSteps: {
          value: flowSteps,
          arrange: (steps: FlowSteps) =>
            calls.push(`arrange:${steps.map((step) => step.id).join(",")}`),
        },
      },
    };
  };

  it("並べ替えた並びは、ルームの並びとして送る", () => {
    const { calls, targets: t } = targets(defaultFlowSteps([], 1));
    applyRoomSetup({ ...DEFAULT_ROOM_SETUP, steps: arranged }, t);
    expect(calls).toEqual([
      `arrange:${arranged.map((step) => step.id).join(",")}`,
    ]);
  });

  it("プリセットの順の設定を、並べ替えたルームへ当てると、外したステップを送り直して並べ替えをやめる", () => {
    const { calls, targets: t } = targets(arranged);
    applyRoomSetup(DEFAULT_ROOM_SETUP, t);
    expect(calls).toEqual(["skips:"]);
  });

  it("並べ替えたルームへ同じ並びを当てても、外したステップを送った後は並びを送り直す", () => {
    const { calls, targets: t } = targets(arranged);
    applyRoomSetup(
      {
        ...DEFAULT_ROOM_SETUP,
        skippedSteps: ["3-3"],
        steps: arranged.filter((step) => step.id !== "3-3"),
      },
      {
        ...t,
        flowSteps: {
          ...t.flowSteps,
          value: arranged.filter((step) => step.id !== "3-3"),
        },
      },
    );
    expect(calls).toEqual([
      "skips:3-3",
      `arrange:${arranged
        .filter((step) => step.id !== "3-3")
        .map((step) => step.id)
        .join(",")}`,
    ]);
  });

  it("並びを配らない旧サーバーには、並びを送らない", () => {
    const { calls, targets: t } = targets(null);
    applyRoomSetup({ ...DEFAULT_ROOM_SETUP, steps: arranged }, t);
    expect(calls).toEqual([]);
  });

  it("足したステップの時間は、並びを送った後に送る。変えていない足したステップは送らない", () => {
    const withAdded = [
      ...arranged,
      { id: "xv2", phase: 3, kind: "vote" } as const,
      { id: "xg2", phase: 3, kind: "group" } as const,
    ];
    const { calls, targets: t } = targets(defaultFlowSteps([], 1));
    t.changeStepMinutes = vi.fn((step: string, minutes: number) =>
      calls.push(`minutes:${step}=${minutes}`),
    );
    applyRoomSetup(
      { ...DEFAULT_ROOM_SETUP, steps: withAdded, stepMinutes: { xv2: 7 } },
      t,
    );
    expect(calls).toEqual([
      `arrange:${withAdded.map((step) => step.id).join(",")}`,
      "minutes:xv2=7",
    ]);
  });
});
