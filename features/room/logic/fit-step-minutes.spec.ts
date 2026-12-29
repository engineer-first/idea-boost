import { describe, expect, it } from "vitest";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import { listFlowSteps } from "@/contracts/room-flow";
import { DEFAULT_ROOM_SETUP, type RoomSetup } from "@/contracts/room-setup";
import { stepKeyOf } from "@/contracts/step-minutes";
import { fitStepMinutes, roomSetupTotalMinutes } from "./fit-step-minutes";
import { getPlannedStepMinutes } from "./step-minutes";

const DEFAULT_ROOM_SETUP_STEPS = defaultFlowSteps([], 1);

function minutesOf(setup: RoomSetup) {
  return listFlowSteps(setup.skippedSteps, setup.startPhase).map(
    ({ phase, step }) =>
      getPlannedStepMinutes({ kind: "step", phase, step }, setup.stepMinutes),
  );
}

// 「全体を ◯ 分に合わせる」。通るステップの時間を、今の比率を保って目標の合計にそろえる。
describe("全体の時間を合わせる", () => {
  it.each([60, 45, 30, 15])(
    "課題からアイデアまでを %i 分にすると、通るステップの合計がちょうどその分になる",
    (target) => {
      const fitted = {
        ...DEFAULT_ROOM_SETUP,
        stepMinutes: fitStepMinutes(DEFAULT_ROOM_SETUP, target),
      };
      expect(roomSetupTotalMinutes(fitted)).toBe(target);
      for (const minutes of minutesOf(fitted)) {
        expect(minutes).toBeGreaterThanOrEqual(1);
        expect(minutes).toBeLessThanOrEqual(30);
      }
    },
  );

  it("長いステップは長いまま、比率を保って縮める", () => {
    const fitted = {
      ...DEFAULT_ROOM_SETUP,
      stepMinutes: fitStepMinutes(DEFAULT_ROOM_SETUP, 40),
    };
    const before = minutesOf(DEFAULT_ROOM_SETUP);
    const after = minutesOf(fitted);
    const longest = before.indexOf(Math.max(...before));
    const shortest = before.indexOf(Math.min(...before));
    expect(after[longest]).toBeGreaterThanOrEqual(after[shortest]);
  });

  it("半分・2 倍にすると、どのステップも今の時間の比率のまま伸び縮みする", () => {
    const keys = ["3-1", "3-2", "3-3", "3-4", "3-5"] as const;
    const setupOf = (minutes: readonly number[]): RoomSetup => ({
      ...DEFAULT_ROOM_SETUP,
      startPhase: 3,
      stepMinutes: Object.fromEntries(
        keys.map((key, index) => [key, minutes[index]]),
      ),
    });
    const setup = setupOf([10, 6, 4, 2, 8]);
    expect(fitStepMinutes(setup, 15)).toEqual(
      setupOf([5, 3, 2, 1, 4]).stepMinutes,
    );
    expect(fitStepMinutes(setup, 60)).toEqual(
      setupOf([20, 12, 8, 4, 16]).stepMinutes,
    );
  });

  it("割り切れない目標は、丸めで一番損・得をしたステップで 1 分ずつ合わせる", () => {
    const setup: RoomSetup = {
      ...DEFAULT_ROOM_SETUP,
      startPhase: 3,
      skippedSteps: ["3-3", "3-4"],
      stepMinutes: { "3-1": 10, "3-2": 7, "3-5": 3 },
    };
    // 比率どおりなら 5.5・3.85・1.65。四捨五入の合計 12 を 11 にするため、一番得をした 3-1 を 1 分戻す。
    expect(fitStepMinutes(setup, 11)).toEqual({
      "3-1": 5,
      "3-2": 4,
      "3-5": 2,
    });
    // 比率どおりなら 6.5・4.55・1.95。四捨五入の合計 14 を 13 にするため、3-1 を 1 分戻す。
    expect(fitStepMinutes(setup, 13)).toEqual({
      "3-1": 6,
      "3-2": 5,
      "3-5": 2,
    });
    // 比率どおりなら 4.23・3.38・3.38。四捨五入の合計 10 を 11 にするため、一番損をした 3-2 と 3-5 のうち、先の 3-2 に 1 分足す。
    expect(
      fitStepMinutes(
        { ...setup, stepMinutes: { "3-1": 5, "3-2": 4, "3-5": 4 } },
        11,
      ),
    ).toEqual({ "3-1": 4, "3-2": 4, "3-5": 3 });
  });

  it("外したステップと、アイデアから始めるときの課題・問いは数えない", () => {
    const setup: RoomSetup = {
      ...DEFAULT_ROOM_SETUP,
      startPhase: 3,
      skippedSteps: ["3-3"],
    };
    const fitted = { ...setup, stepMinutes: fitStepMinutes(setup, 15) };
    expect(roomSetupTotalMinutes(fitted)).toBe(15);
    expect(Object.keys(fitted.stepMinutes).sort()).toEqual(
      listFlowSteps(["3-3"], 3)
        .map((step) => stepKeyOf(step))
        .sort(),
    );
  });

  it("1 ステップ 1 分・30 分の範囲を越える目標は、届く所までにする", () => {
    const short = fitStepMinutes(DEFAULT_ROOM_SETUP, 3);
    expect(Object.values(short).every((minutes) => minutes === 1)).toBe(true);
    const long = fitStepMinutes(DEFAULT_ROOM_SETUP, 1000);
    expect(Object.values(long).every((minutes) => minutes === 30)).toBe(true);
  });

  it("並べ替えた流れは並びのステップで数え、足したステップもほかのステップと同じく変えた時間で数え、伸び縮みさせる", () => {
    const steps = [
      ...DEFAULT_ROOM_SETUP_STEPS.filter((step) => step.id !== "3-3"),
      { id: "xvote2", phase: 1, kind: "vote" },
    ] as RoomSetup["steps"];
    const setup: RoomSetup = { ...DEFAULT_ROOM_SETUP, steps };
    const added = getPlannedStepMinutes(
      { kind: "step", phase: 1, step: 6, stepKind: "vote", stepId: "xvote2" },
      {},
    );
    const removed = getPlannedStepMinutes(
      { kind: "step", phase: 3, step: 3 },
      {},
    );
    expect(roomSetupTotalMinutes(setup)).toBe(
      roomSetupTotalMinutes(DEFAULT_ROOM_SETUP) - removed + added,
    );
    const changed = { ...setup, stepMinutes: { xvote2: added + 4 } };
    expect(roomSetupTotalMinutes(changed)).toBe(
      roomSetupTotalMinutes(setup) + 4,
    );
    const fitted = { ...setup, stepMinutes: fitStepMinutes(setup, 45) };
    expect(roomSetupTotalMinutes(fitted)).toBe(45);
    expect(fitted.stepMinutes).toHaveProperty("xvote2");
  });
});
