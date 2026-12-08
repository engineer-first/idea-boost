import { describe, expect, it } from "vitest";
import { DEFAULT_ROOM_SETUP, RoomSetupSchema } from "./room-setup";

// 自分で組み立てた流れの設定一式。開始待ちで変えられる設定と同じ形・同じ範囲だけを受ける。
describe("ルームの設定一式", () => {
  it("既定は、課題からアイデアまでの流れを今の既定の設定で行う", () => {
    expect(RoomSetupSchema.parse(DEFAULT_ROOM_SETUP)).toEqual({
      boardMode: "flow",
      startPhase: 1,
      skippedSteps: [],
      stepMinutes: {},
      ideaMapSettings: { axisLabels: null, background: "grid" },
      boardFeatures: { pen: true },
      noteStyle: "sticky",
    });
  });

  it.each([
    ["外せないステップを外す", { skippedSteps: ["1-1"] }],
    ["範囲外の時間", { stepMinutes: { "1-1": 31 } }],
    ["知らないステップの時間", { stepMinutes: { "9-9": 5 } }],
    ["問いから始める", { startPhase: 2 }],
    ["知らない進め方", { boardMode: "kanban" }],
    ["知らない付箋の形", { noteStyle: "card" }],
    [
      "長すぎる軸の名前",
      {
        ideaMapSettings: {
          background: "grid",
          axisLabels: { y: "価値", x: "あ".repeat(13) },
        },
      },
    ],
    ["知らない項目", { extra: true }],
  ])("%sは受け付けない", (_name, change) => {
    expect(
      RoomSetupSchema.safeParse({ ...DEFAULT_ROOM_SETUP, ...change }).success,
    ).toBe(false);
  });

  it("項目が欠けていれば受け付けない", () => {
    const { noteStyle: _omitted, ...rest } = DEFAULT_ROOM_SETUP;
    expect(RoomSetupSchema.safeParse(rest).success).toBe(false);
  });
});
