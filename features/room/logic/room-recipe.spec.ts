import { describe, expect, it, vi } from "vitest";
import { getRoomRecipe } from "@/contracts/room-recipes";
import { applyRoomRecipe } from "./room-recipe";

describe("流れの見本を開始待ちの設定に当てる", () => {
  it("外すステップが今と違えば丸ごと置き換え、既定や今と違う時間だけを送る", () => {
    const replaceSkippedSteps = vi.fn();
    const changeStepMinutes = vi.fn();
    applyRoomRecipe(getRoomRecipe("thorough"), {
      skippedSteps: ["1-3", "3-3"],
      stepMinutes: { "1-2": 4 },
      replaceSkippedSteps,
      changeStepMinutes,
    });
    expect(replaceSkippedSteps).toHaveBeenCalledExactlyOnceWith([]);
    expect(changeStepMinutes).toHaveBeenCalledExactlyOnceWith("1-2", 6);
  });

  it("今と同じなら何も送らない", () => {
    const replaceSkippedSteps = vi.fn();
    const changeStepMinutes = vi.fn();
    const recipe = getRoomRecipe("quick");
    applyRoomRecipe(recipe, {
      skippedSteps: ["1-3", "3-3"],
      stepMinutes: recipe.stepMinutes,
      replaceSkippedSteps,
      changeStepMinutes,
    });
    expect(replaceSkippedSteps).not.toHaveBeenCalled();
    expect(changeStepMinutes).not.toHaveBeenCalled();
  });
});
