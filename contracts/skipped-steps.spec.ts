import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import { getNextRoomPhase, type RoomPhase } from "./phase";
import { ServerMessageSchema } from "./server-messages";
import { SKIPPABLE_STEP_KEYS, SkippedStepsSchema } from "./skipped-steps";

const operationId = "11111111-1111-4111-8111-111111111111";
const step = (phase: 1 | 2 | 3, step: number): RoomPhase =>
  ({ kind: "step", phase, step }) as RoomPhase;

describe("開始待ちで外せるステップ", () => {
  it("外せるのはグループ化・投票・2軸評価だけ。書く・共有・決定は外せない", () => {
    expect(SKIPPABLE_STEP_KEYS).toEqual(["1-3", "1-4", "2-3", "3-3", "3-4"]);
    for (const key of ["1-1", "1-2", "1-5", "2-4", "3-2", "3-5", "9-9"]) {
      expect(SkippedStepsSchema.safeParse([key]).success).toBe(false);
    }
    expect(SkippedStepsSchema.safeParse(["1-3", "3-4"]).success).toBe(true);
  });

  it("同じステップを2回は受け取らない", () => {
    expect(SkippedStepsSchema.safeParse(["1-3", "1-3"]).success).toBe(false);
  });

  it("外したステップを飛ばして次へ進む。何も外さなければいまと同じ", () => {
    expect(getNextRoomPhase({ kind: "lobby" }, [])).toEqual(step(1, 1));
    expect(getNextRoomPhase(step(1, 2), [])).toEqual(step(1, 3));
    expect(getNextRoomPhase(step(1, 2), ["1-3"])).toEqual(step(1, 4));
    expect(getNextRoomPhase(step(1, 2), ["1-3", "1-4"])).toEqual(step(1, 5));
    expect(getNextRoomPhase(step(1, 5), [])).toEqual(step(2, 1));
    expect(getNextRoomPhase(step(2, 2), ["2-3"])).toEqual(step(2, 4));
    expect(getNextRoomPhase(step(3, 2), ["3-3", "3-4"])).toEqual(step(3, 5));
    const last = step(3, 5);
    expect(getNextRoomPhase(last, [])).toBe(last);
  });

  it("変更の送信と、全員への通知と、入室時の状態に載る", () => {
    expect(
      ClientMessageSchema.safeParse({
        type: "room:skipped-steps",
        skippedSteps: ["3-3"],
        operationId,
      }).success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: "room:skipped-steps",
        skippedSteps: ["1-1"],
        operationId,
      }).success,
    ).toBe(false);
    expect(
      ServerMessageSchema.safeParse({
        type: "room:skipped-steps-changed",
        skippedSteps: ["3-3"],
        operationId,
      }).success,
    ).toBe(true);
    const snapshot = ServerMessageSchema.parse({
      type: "snapshot",
      notes: [],
      members: [],
      phase: { kind: "lobby" },
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 1_700_000_000_000,
      skippedSteps: ["1-3"],
    });
    expect(snapshot).toMatchObject({ skippedSteps: ["1-3"] });
  });
});
