import { describe, expect, it } from "vitest";
import { listFlowSteps } from "./room-flow";
import {
  getRoomRecipe,
  listRoomRecipes,
  ROOM_RECIPES,
  ROOM_SCENES,
  RoomRecipeIdSchema,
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
      const kept = listFlowSteps(recipe.skippedSteps).map((step) => step.key);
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

  it("合計の時間は、じっくり 80 分・ほどよく 60 分・さっと 30 分・ちょこっと 15 分", () => {
    expect(
      ROOM_RECIPES.map((recipe) => [recipe.id, roomRecipeTotalMinutes(recipe)]),
    ).toEqual([
      ["thorough", 80],
      ["balanced", 60],
      ["quick", 30],
      ["express", 15],
    ]);
  });

  it("じっくりは何も外さず、ちょこっとは外せるステップをすべて外す", () => {
    expect(getRoomRecipe("thorough").skippedSteps).toEqual([]);
    expect(getRoomRecipe("express").skippedSteps).toEqual([
      "1-3",
      "1-4",
      "2-3",
      "3-3",
      "3-4",
    ]);
  });

  it("時間で絞ると、その時間に収まる見本だけを長い順に返す", () => {
    expect(listRoomRecipes({ maxMinutes: 60 }).map((r) => r.id)).toEqual([
      "balanced",
      "quick",
      "express",
    ]);
    expect(listRoomRecipes({ maxMinutes: 15 }).map((r) => r.id)).toEqual([
      "express",
    ]);
    expect(listRoomRecipes({}).map((r) => r.id)).toEqual([
      "thorough",
      "balanced",
      "quick",
      "express",
    ]);
  });

  it("場面で絞ると、その場面に合う見本だけを返し、時間とも重ねて絞れる", () => {
    expect(ROOM_SCENES).toEqual([
      "hackathon",
      "class",
      "retro",
      "planning",
      "festival",
    ]);
    for (const scene of ROOM_SCENES) {
      expect(listRoomRecipes({ scene }).length).toBeGreaterThan(0);
    }
    expect(listRoomRecipes({ scene: "retro" }).map((r) => r.id)).toEqual([
      "quick",
      "express",
    ]);
    expect(
      listRoomRecipes({ scene: "planning", maxMinutes: 60 }).map((r) => r.id),
    ).toEqual(["balanced"]);
  });

  it("見本の ID は決まったものだけを受理する", () => {
    expect(RoomRecipeIdSchema.safeParse("quick").success).toBe(true);
    expect(RoomRecipeIdSchema.safeParse("free-board").success).toBe(false);
  });
});
