import { describe, expect, it } from "vitest";
import { DEMO_THEMES, type DemoRoom } from "@/contracts/demo-room";
import type { RoomPhase } from "@/contracts/phase";
import { nextDemoAction } from "./demo-step";

const demo: DemoRoom = { theme: "lunch", isFacilitator: true };
const at = (phase: 1 | 2 | 3, step: number) =>
  ({ kind: "step", phase, step }) as RoomPhase;
const board = { ownContents: [], hasVoted: false, hasDecision: false };

describe("nextDemoAction", () => {
  it("書くステップは、見本が入るまで入れる、入ったら次へ", () => {
    expect(nextDemoAction(demo, { ...board, phase: at(1, 1) })).toBe("fill");
    // 自分で書いた付箋だけでは、見本はまだ入れられる。
    expect(
      nextDemoAction(demo, {
        ...board,
        phase: at(1, 1),
        ownContents: ["自分で書いた"],
      }),
    ).toBe("fill");
    expect(
      nextDemoAction(demo, {
        ...board,
        phase: at(1, 1),
        ownContents: [DEMO_THEMES.lunch.notes[1][0] ?? ""],
      }),
    ).toBe("next");
  });

  it("共有のステップは次へだけ", () => {
    expect(nextDemoAction(demo, { ...board, phase: at(1, 2) })).toBe("next");
  });

  it("投票・決定のステップは、済むまで入れる、済んだら次へ", () => {
    expect(nextDemoAction(demo, { ...board, phase: at(2, 4) })).toBe("fill");
    expect(
      nextDemoAction(demo, {
        ...board,
        phase: at(2, 4),
        hasDecision: true,
      }),
    ).toBe("next");
    expect(nextDemoAction(demo, { ...board, phase: at(3, 4) })).toBe("fill");
    expect(
      nextDemoAction(demo, { ...board, phase: at(3, 4), hasVoted: true }),
    ).toBe("next");
  });

  it("アイデアを決めたら成果を見る", () => {
    expect(
      nextDemoAction(demo, { ...board, phase: at(3, 5), hasDecision: true }),
    ).toBe("publish");
  });

  it("始まる前は何も出さない", () => {
    expect(
      nextDemoAction(demo, { ...board, phase: { kind: "lobby" } as RoomPhase }),
    ).toBeNull();
  });
});
