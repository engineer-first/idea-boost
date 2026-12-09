// ルームの進み具合は、ステップの種類と番号、人数の帯だけで送る。テーマや付箋は送らない。
import { describe, expect, it } from "vitest";
import { roomStepProperties } from "./room-analytics";

describe("roomStepProperties", () => {
  it("ステップはフェーズ・番号・種類と人数の帯にする", () => {
    expect(roomStepProperties({ kind: "step", phase: 1, step: 3 }, 4)).toEqual({
      phase: "1",
      step: "3",
      kind: "group",
      members: "3-4",
    });
    expect(roomStepProperties({ kind: "step", phase: 3, step: 5 }, 1)).toEqual({
      phase: "3",
      step: "5",
      kind: "decide",
      members: "1",
    });
  });

  it("フリーボードは free として送る", () => {
    expect(roomStepProperties({ kind: "free" }, 2)).toEqual({
      phase: "free",
      step: "0",
      kind: "free",
      members: "2",
    });
  });

  it("開始待ちは送らない", () => {
    expect(roomStepProperties({ kind: "lobby" }, 2)).toBeNull();
  });
});

describe("並べ替えたルームのステップの種類（ADR 0045）", () => {
  it("位置でなく、RoomDO が添えた種類を送る", () => {
    expect(
      roomStepProperties(
        { kind: "step", phase: 1, step: 3, stepKind: "vote", stepId: "1-4" },
        4,
      ),
    ).toMatchObject({ kind: "vote" });
  });
});
