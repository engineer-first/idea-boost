import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultFlowSteps, recommendedFlowSteps } from "@/contracts/flow-steps";
import { listFlowSteps } from "@/contracts/room-flow";
import { getRoomRecipe } from "@/contracts/room-recipes";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import { stepKeyOf } from "@/contracts/step-minutes";
import {
  peekPendingMindMapCenter,
  peekPendingRoomRecipe,
  savePendingRoomRecipe,
} from "@/lib/room-client/pending-room-recipe";
import { roomSetupOf } from "./room-setup";
import { getPlannedStepMinutes } from "./step-minutes";
import { useRoomRecipe } from "./use-room-recipe";

const roomId = "11111111-1111-4111-8111-111111111111";

function setup(
  ready: boolean,
  ideasOnlyReady = true,
  customReady = true,
  loaded = ready,
) {
  const replaceSkippedSteps = vi.fn();
  const changeStepMinutes = vi.fn();
  const chooseFreeBoard = vi.fn();
  const chooseIdeasOnly = vi.fn();
  const chooseDemo = vi.fn();
  const applyCustomSetup = vi.fn();
  const arrange = vi.fn();
  const hook = renderHook(
    ({
      ready,
      ideasOnlyReady,
      customReady,
      loaded,
    }: {
      ready: boolean;
      ideasOnlyReady: boolean;
      customReady: boolean;
      loaded?: boolean;
    }) =>
      useRoomRecipe({
        roomId,
        loaded: loaded ?? ready,
        ready,
        ideasOnlyReady,
        customReady,
        applyCustomSetup,
        skippedSteps: [],
        stepMinutes: {},
        replaceSkippedSteps,
        changeStepMinutes,
        flowSteps: { value: defaultFlowSteps([], 1), arrange },
        chooseFreeBoard,
        chooseIdeasOnly,
        chooseDemo,
      }),
    {
      initialProps: { ready, ideasOnlyReady, customReady, loaded } as {
        ready: boolean;
        ideasOnlyReady: boolean;
        customReady: boolean;
        loaded?: boolean;
      },
    },
  );
  return {
    replaceSkippedSteps,
    changeStepMinutes,
    chooseFreeBoard,
    chooseIdeasOnly,
    chooseDemo,
    applyCustomSetup,
    arrange,
    ...hook,
  };
}

afterEach(() => sessionStorage.clear());

describe("作るときに選んだ流れの見本を開始待ちで当てる", () => {
  it("設定を変えられるようになってから 1 回だけ、外すステップと既定と違う時間を送る", () => {
    savePendingRoomRecipe(roomId, "quick");
    const { replaceSkippedSteps, changeStepMinutes, rerender } = setup(false);
    expect(replaceSkippedSteps).not.toHaveBeenCalled();

    rerender({ ready: true, ideasOnlyReady: true, customReady: true });
    expect(replaceSkippedSteps).toHaveBeenCalledExactlyOnceWith(["1-3", "3-3"]);
    // 3-3 は外すので時間を送らない。既定と同じ時間も送らない。
    expect(changeStepMinutes).toHaveBeenCalledWith("1-1", 2);
    expect(changeStepMinutes).toHaveBeenCalledWith("3-5", 3);
    expect(changeStepMinutes).not.toHaveBeenCalledWith(
      "3-3",
      expect.anything(),
    );
    expect(changeStepMinutes).toHaveBeenCalledTimes(12);

    rerender({ ready: false, ideasOnlyReady: true, customReady: true });
    rerender({ ready: true, ideasOnlyReady: true, customReady: true });
    expect(replaceSkippedSteps).toHaveBeenCalledTimes(1);
  });

  it("課題からアイデアまでの時間は進行ガイドの既定の時間と同じ", () => {
    const thorough = getRoomRecipe("thorough");
    for (const { phase, step } of listFlowSteps([]))
      expect(thorough.stepMinutes[stepKeyOf({ phase, step })]).toBe(
        getPlannedStepMinutes({ kind: "step", phase, step }, {}),
      );
  });

  it("課題からアイデアまでは、問いのグループ化を足した並びだけを 1 回送る（外すステップと時間は既定のまま）", () => {
    savePendingRoomRecipe(roomId, "thorough");
    const { replaceSkippedSteps, changeStepMinutes, arrange } = setup(true);
    expect(replaceSkippedSteps).not.toHaveBeenCalled();
    expect(changeStepMinutes).not.toHaveBeenCalled();
    expect(arrange).toHaveBeenCalledExactlyOnceWith(recommendedFlowSteps(1));
  });

  it("展示のデモで作った部屋は、選んだ見本のテーマだけを 1 回送る", () => {
    savePendingRoomRecipe(roomId, { kind: "demo", theme: "expo" });
    const hook = setup(true);
    expect(hook.chooseDemo).toHaveBeenCalledExactlyOnceWith("expo");
    expect(hook.applyCustomSetup).not.toHaveBeenCalled();
    expect(hook.replaceSkippedSteps).not.toHaveBeenCalled();
    expect(hook.arrange).not.toHaveBeenCalled();
  });

  it("整理を外した quick は、並びを送らない", () => {
    savePendingRoomRecipe(roomId, "quick");
    expect(setup(true).arrange).not.toHaveBeenCalled();
  });

  it("作るときにフリーボードを選んだ部屋は、開始待ちでフリーボードにし、流れの設定は送らない", () => {
    savePendingRoomRecipe(roomId, "free-board");
    const {
      replaceSkippedSteps,
      changeStepMinutes,
      chooseFreeBoard,
      rerender,
    } = setup(true);
    expect(chooseFreeBoard).toHaveBeenCalledOnce();
    expect(replaceSkippedSteps).not.toHaveBeenCalled();
    expect(changeStepMinutes).not.toHaveBeenCalled();
    rerender({ ready: true, ideasOnlyReady: true, customReady: true });
    expect(chooseFreeBoard).toHaveBeenCalledOnce();
  });

  it("作るときにマインドマップを選んだ部屋は、開始待ちでフリーボードにし、始まったらテーマを真ん中に置く控えを残す", () => {
    savePendingRoomRecipe(roomId, "mind-map");
    const { applyCustomSetup, replaceSkippedSteps } = setup(true);
    // フリーボードで、吹き出しで書き、枝の形で自動に並べる。
    expect(applyCustomSetup).toHaveBeenCalledExactlyOnceWith(
      roomSetupOf("mind-map"),
    );
    expect(replaceSkippedSteps).not.toHaveBeenCalled();
    expect(peekPendingMindMapCenter(roomId)).toBe(true);
  });

  it("マインドマップは、付箋の形と機能を変えられるようになるまで待って当てる", () => {
    savePendingRoomRecipe(roomId, "mind-map");
    const { applyCustomSetup, rerender } = setup(true, true, false);
    expect(applyCustomSetup).not.toHaveBeenCalled();
    expect(peekPendingMindMapCenter(roomId)).toBe(false);
    rerender({ ready: true, ideasOnlyReady: true, customReady: true });
    expect(applyCustomSetup).toHaveBeenCalledOnce();
    expect(peekPendingMindMapCenter(roomId)).toBe(true);
  });

  it("作るときにアイデアだけ出すを選んだ部屋は、アイデアから始めるにし、流れの設定は送らない", () => {
    savePendingRoomRecipe(roomId, "ideas-only");
    const { replaceSkippedSteps, changeStepMinutes, chooseIdeasOnly } =
      setup(true);
    expect(chooseIdeasOnly).toHaveBeenCalledOnce();
    expect(replaceSkippedSteps).not.toHaveBeenCalled();
    expect(changeStepMinutes).not.toHaveBeenCalled();
  });

  it("アイデアだけ出すは、始めるフェーズを変えられるようになるまで待って当てる", () => {
    savePendingRoomRecipe(roomId, "ideas-only");
    const { chooseIdeasOnly, rerender } = setup(true, false);
    expect(chooseIdeasOnly).not.toHaveBeenCalled();
    rerender({ ready: true, ideasOnlyReady: true, customReady: true });
    expect(chooseIdeasOnly).toHaveBeenCalledOnce();
  });

  it("自分で組み立てた流れは、すべての設定を変えられるようになるまで待って、設定一式を 1 回だけ当てる", () => {
    const custom = {
      ...DEFAULT_ROOM_SETUP,
      skippedSteps: ["3-3" as const],
      noteStyle: "bubble" as const,
    };
    savePendingRoomRecipe(roomId, { kind: "custom", setup: custom });
    const { applyCustomSetup, replaceSkippedSteps, rerender } = setup(
      true,
      true,
      false,
    );
    expect(applyCustomSetup).not.toHaveBeenCalled();
    rerender({ ready: true, ideasOnlyReady: true, customReady: true });
    rerender({ ready: true, ideasOnlyReady: true, customReady: true });
    expect(applyCustomSetup).toHaveBeenCalledExactlyOnceWith(custom);
    expect(replaceSkippedSteps).not.toHaveBeenCalled();
  });

  it("見本を選ばずに作った部屋や、ほかの人の部屋では何もしない", () => {
    const { replaceSkippedSteps, changeStepMinutes, chooseFreeBoard } =
      setup(true);
    expect(replaceSkippedSteps).not.toHaveBeenCalled();
    expect(changeStepMinutes).not.toHaveBeenCalled();
    expect(chooseFreeBoard).not.toHaveBeenCalled();
  });
});

// 当てる前の開始待ちは既定（本流）の設定なので、待っている間は進み方を描かせない。
describe("選んだ進み方を当てるまで待っているかを返す", () => {
  it("控えが無ければ、つなぐ前から待たない", () => {
    const { result } = setup(false);
    expect(result.current).toBe(false);
  });

  it("控えがあれば、当てるまで待ち、当てた描画で待ちを終える", () => {
    savePendingRoomRecipe(roomId, "free-board");
    const { result, rerender, chooseFreeBoard } = setup(false);
    expect(result.current).toBe(true);
    rerender({ ready: true, ideasOnlyReady: true, customReady: true });
    expect(chooseFreeBoard).toHaveBeenCalledOnce();
    expect(result.current).toBe(false);
  });

  it("状態が届いても当てられない控えは、残したまま待つのをやめる", () => {
    savePendingRoomRecipe(roomId, "ideas-only");
    const { result, rerender } = setup(true, false);
    expect(result.current).toBe(false);
    rerender({
      ready: true,
      ideasOnlyReady: false,
      customReady: true,
      loaded: true,
    });
    expect(result.current).toBe(false);
    expect(peekPendingRoomRecipe(roomId)).toBe("ideas-only");
  });

  it("状態が届く前に当てられない控えは、届くまで待つ", () => {
    savePendingRoomRecipe(roomId, "ideas-only");
    const { result } = setup(false, false, true, false);
    expect(result.current).toBe(true);
  });
});
