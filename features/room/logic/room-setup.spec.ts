import { describe, expect, it } from "vitest";
import { getRoomRecipe } from "@/contracts/room-recipes";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import { roomSetupOf } from "./room-setup";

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

  it("アイデアだけ出すは、課題からアイデアまでの時間で、アイデアから始める", () => {
    expect(roomSetupOf("ideas-only")).toEqual({
      ...DEFAULT_ROOM_SETUP,
      startPhase: 3,
      stepMinutes: getRoomRecipe("thorough").stepMinutes,
    });
  });

  it("フリーボードは、流れを使わない進め方にする", () => {
    expect(roomSetupOf("free-board")).toMatchObject({ boardMode: "free" });
    expect(roomSetupOf("mind-map")).toMatchObject({
      boardMode: "free",
      boardFeatures: { branch: true },
    });
  });
});
