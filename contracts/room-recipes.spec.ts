import { describe, expect, it } from "vitest";
import {
  defaultFlowSteps,
  FlowStepsSchema,
  listOrderedFlowSteps,
  QUESTION_GROUP_STEP,
} from "./flow-steps";
import { listFlowSteps } from "./room-flow";
import {
  getRoomRecipe,
  ROOM_RECIPES,
  RoomRecipeIdSchema,
  RoomStartChoiceSchema,
  roomRecipeFlowSteps,
  roomRecipeTotalMinutes,
} from "./room-recipes";
import { SkippedStepsSchema } from "./skipped-steps";
import { StepMinutesMapSchema, stepKeyOf } from "./step-minutes";

describe("部屋を作るときに選ぶ流れの見本", () => {
  it("どの見本も、外すステップと残るステップの時間が開始待ちの設定として通る", () => {
    for (const recipe of ROOM_RECIPES) {
      expect(SkippedStepsSchema.safeParse(recipe.skippedSteps).success).toBe(
        true,
      );
      expect(StepMinutesMapSchema.safeParse(recipe.stepMinutes).success).toBe(
        true,
      );
      // 残るステップには必ず時間があり、外したステップには時間を持たない。
      const kept = (
        roomRecipeFlowSteps(recipe) ?? defaultFlowSteps(recipe.skippedSteps, 1)
      ).map((step) => step.id);
      expect(Object.keys(recipe.stepMinutes).sort()).toEqual([...kept].sort());
    }
  });

  it("共有ステップは発表 1 人あたりの時間になるので、どの見本も 1 人 1 分（2 分）以上にする", () => {
    for (const recipe of ROOM_RECIPES)
      for (const step of listFlowSteps(recipe.skippedSteps).filter(
        (step) => step.kind === "share",
      ))
        expect(
          recipe.stepMinutes[stepKeyOf(step)],
          `${recipe.id} ${step.key}`,
        ).toBeGreaterThanOrEqual(2);
  });

  it("合計の時間は、thorough 84 分・balanced 63 分・quick 30 分・express 15 分", () => {
    expect(
      ROOM_RECIPES.map((recipe) => [recipe.id, roomRecipeTotalMinutes(recipe)]),
    ).toEqual([
      ["thorough", 84],
      ["balanced", 63],
      ["quick", 30],
      ["express", 15],
    ]);
  });

  it("アイデアから始めると、問いのグループ化の時間を数えない", () => {
    expect(roomRecipeTotalMinutes(getRoomRecipe("thorough"), 3)).toBe(31);
  });

  it.each(["thorough", "balanced"] as const)(
    "%s の並びは、問いの共有（2-2）と投票の間にグループ化を持ち、後ろの番号が 1 つずつずれる",
    (id) => {
      const steps = roomRecipeFlowSteps(getRoomRecipe(id));
      expect(FlowStepsSchema.safeParse(steps).success).toBe(true);
      expect(
        listOrderedFlowSteps(steps ?? [])
          .filter((step) => step.phase === 2)
          .map((step) => [step.positionKey, step.kind, step.id]),
      ).toEqual([
        ["2-1", "write", "2-1"],
        ["2-2", "share", "2-2"],
        ["2-3", "group", QUESTION_GROUP_STEP.id],
        ["2-4", "vote", "2-3"],
        ["2-5", "decide", "2-4"],
      ]);
      // 課題・アイデアのフェーズは、今の並びのまま。
      expect(
        (steps ?? []).filter((step) => step.phase !== 2).map((step) => step.id),
      ).toEqual(
        defaultFlowSteps([], 1)
          .filter((step) => step.phase !== 2)
          .map((step) => step.id),
      );
    },
  );

  it("問いのグループ化の時間は、課題のグループ化（1-3）と同じ", () => {
    for (const id of ["thorough", "balanced"] as const) {
      const { stepMinutes } = getRoomRecipe(id);
      expect(stepMinutes[QUESTION_GROUP_STEP.id], id).toBe(stepMinutes["1-3"]);
    }
  });

  it("整理を外した quick・express は、問いのグループ化も持たず、並びを持たない（外したステップだけで表す）", () => {
    expect(roomRecipeFlowSteps(getRoomRecipe("quick"))).toBeNull();
    expect(roomRecipeFlowSteps(getRoomRecipe("express"))).toBeNull();
  });

  it("アイデアから始める流れは問いのフェーズを通らないので、並びを持たない", () => {
    expect(roomRecipeFlowSteps(getRoomRecipe("thorough"), 3)).toBeNull();
  });

  it("thorough は何も外さず、quick は整理と 2軸評価を、express は外せるステップをすべて外す", () => {
    expect(getRoomRecipe("thorough").skippedSteps).toEqual([]);
    expect(getRoomRecipe("quick").skippedSteps).toEqual(["1-3", "3-3"]);
    expect(getRoomRecipe("express").skippedSteps).toEqual([
      "1-3",
      "1-4",
      "2-3",
      "3-3",
      "3-4",
    ]);
  });

  it("作るときの選び方にマインドマップがある（流れの見本ではない）", () => {
    expect(RoomStartChoiceSchema.safeParse("mind-map").success).toBe(true);
    expect(RoomRecipeIdSchema.safeParse("mind-map").success).toBe(false);
  });

  it("見本の ID は決まったものだけを受理する", () => {
    expect(RoomRecipeIdSchema.safeParse("quick").success).toBe(true);
    expect(RoomRecipeIdSchema.safeParse("free-board").success).toBe(false);
  });
});
