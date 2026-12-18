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

  it("問いのフェーズにグループ化を持つ並びでは、ずれた番号と種類を送る（2-3 グループ化・2-4 投票・2-5 決定）", () => {
    const steps = [
      { step: 3, stepKind: "group", stepId: "xgroup2" },
      { step: 4, stepKind: "vote", stepId: "2-3" },
      { step: 5, stepKind: "decide", stepId: "2-4" },
    ] as const;
    expect(
      steps.map((item) => {
        const sent = roomStepProperties({ kind: "step", phase: 2, ...item }, 2);
        return [sent?.phase, sent?.step, sent?.kind];
      }),
    ).toEqual([
      ["2", "3", "group"],
      ["2", "4", "vote"],
      ["2", "5", "decide"],
    ]);
  });
});
