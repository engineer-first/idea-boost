import { describe, expect, it, vi } from "vitest";
import {
  defaultFlowSteps,
  type FlowSteps,
  recommendedFlowSteps,
} from "@/contracts/flow-steps";
import { getRoomRecipe, roomRecipeFlowSteps } from "@/contracts/room-recipes";
import { applyRoomRecipe, findCurrentRoomRecipe } from "./room-recipe";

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

  it("並べ替えたルームには、外すステップが同じでも送り直し、見本の順にする（ADR 0045）", () => {
    const replaceSkippedSteps = vi.fn();
    const recipe = getRoomRecipe("quick");
    applyRoomRecipe(recipe, {
      skippedSteps: ["1-3", "3-3"],
      stepMinutes: recipe.stepMinutes,
      arranged: true,
      replaceSkippedSteps,
      changeStepMinutes: vi.fn(),
    });
    expect(replaceSkippedSteps).toHaveBeenCalledExactlyOnceWith(["1-3", "3-3"]);
  });
});

// 問いのグループ化を持つ見本（thorough・balanced）は、ルームの並びとして入れる（ADR 0045）。
describe("問いのグループ化を持つ見本を開始待ちの設定に当てる", () => {
  const targets = (flowSteps: FlowSteps | null) => {
    const calls: string[] = [];
    return {
      calls,
      current: {
        skippedSteps: [],
        stepMinutes: {},
        replaceSkippedSteps: (skipped: readonly string[]) =>
          calls.push(`skips:${skipped.join(",")}`),
        changeStepMinutes: (step: string, minutes: number) =>
          calls.push(`minutes:${step}=${minutes}`),
        flowSteps: {
          value: flowSteps,
          arrange: (steps: FlowSteps) =>
            calls.push(`arrange:${steps.map((step) => step.id).join(",")}`),
        },
      },
    };
  };
  const recipeOf = (id: "thorough" | "balanced" | "quick") => {
    const recipe = getRoomRecipe(id);
    return { ...recipe, steps: roomRecipeFlowSteps(recipe) };
  };
  const recommended = recommendedFlowSteps(1)
    .map((step) => step.id)
    .join(",");

  it("作ったばかりのルームへ thorough を当てると、問いのグループ化を足した並びだけを送る（時間は既定と同じなので送らない）", () => {
    const { calls, current } = targets(defaultFlowSteps([], 1));
    applyRoomRecipe(recipeOf("thorough"), current);
    expect(calls).toEqual([`arrange:${recommended}`]);
  });

  it("balanced は、並びを送った後に問いのグループ化の時間（3 分）を送る", () => {
    const { calls, current } = targets(defaultFlowSteps([], 1));
    applyRoomRecipe(recipeOf("balanced"), current);
    const arrange = calls.indexOf(`arrange:${recommended}`);
    expect(arrange).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf("minutes:xgroup2=3")).toBeGreaterThan(arrange);
  });

  it("もう同じ並びのルームには、並びを送り直さない", () => {
    const { calls, current } = targets(recommendedFlowSteps(1));
    applyRoomRecipe(recipeOf("thorough"), current);
    expect(calls).toEqual([]);
  });

  it("並びを配らない旧サーバーには並びも問いのグループ化の時間も送らず、今の並びのままにする", () => {
    const { calls, current } = targets(null);
    applyRoomRecipe(recipeOf("balanced"), current);
    expect(calls.some((call) => call.startsWith("arrange:"))).toBe(false);
    expect(calls.some((call) => call.includes("xgroup2"))).toBe(false);
  });

  it("問いのグループ化を持つルームへ quick を当てると、外すステップを送り直して並びをやめる", () => {
    const { calls, current } = targets(recommendedFlowSteps(1));
    applyRoomRecipe(recipeOf("quick"), { ...current, arranged: true });
    expect(calls[0]).toBe("skips:1-3,3-3");
    expect(calls.some((call) => call.startsWith("arrange:"))).toBe(false);
  });
});

describe("いまの開始待ちの設定がどの見本と同じか", () => {
  it("問いのグループ化を足した並びのルームは thorough、時間もそろえば balanced と同じ", () => {
    expect(findCurrentRoomRecipe([], {}, recommendedFlowSteps(1))).toBe(
      "thorough",
    );
    expect(
      findCurrentRoomRecipe(
        [],
        getRoomRecipe("balanced").stepMinutes,
        recommendedFlowSteps(1),
      ),
    ).toBe("balanced");
  });

  it("問いのグループ化の無い今の並びのルームは、どの整理を持つ見本とも同じでない", () => {
    expect(findCurrentRoomRecipe([], {}, defaultFlowSteps([], 1))).toBeNull();
    const quick = getRoomRecipe("quick");
    expect(
      findCurrentRoomRecipe(
        quick.skippedSteps,
        quick.stepMinutes,
        defaultFlowSteps(quick.skippedSteps, 1),
      ),
    ).toBe("quick");
  });

  it("アイデアから始めるルームは、問いのフェーズを通らないので thorough と同じ", () => {
    expect(findCurrentRoomRecipe([], {}, defaultFlowSteps([], 3), 3)).toBe(
      "thorough",
    );
  });

  it("外したステップと時間がそろう見本を返し、1 つでも違えば null", () => {
    expect(findCurrentRoomRecipe([], {})).toBe("thorough");
    const quick = getRoomRecipe("quick");
    expect(findCurrentRoomRecipe(quick.skippedSteps, quick.stepMinutes)).toBe(
      "quick",
    );
    expect(
      findCurrentRoomRecipe(quick.skippedSteps, {
        ...quick.stepMinutes,
        "1-1": 9,
      }),
    ).toBeNull();
    expect(findCurrentRoomRecipe(["1-3"], {})).toBeNull();
  });
});
