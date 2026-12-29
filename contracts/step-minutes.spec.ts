import { describe, expect, it } from "vitest";
import { ClientMessageSchema, ServerMessageSchema } from "./room-protocol";
import {
  STEP_MINUTES_MAX,
  STEP_MINUTES_MIN,
  StepMinutesMapSchema,
} from "./step-minutes";

const operationId = "11111111-1111-4111-8111-111111111111";

describe("ステップの時間（分）の変更", () => {
  it("1〜30分の整数だけを受理する", () => {
    expect(STEP_MINUTES_MIN).toBe(1);
    expect(STEP_MINUTES_MAX).toBe(30);
    const message = {
      type: "room:step-minutes",
      step: "1-2",
      minutes: 30,
      operationId,
    };
    expect(ClientMessageSchema.safeParse(message).success).toBe(true);
    expect(
      ClientMessageSchema.safeParse({ ...message, minutes: 1 }).success,
    ).toBe(true);
    for (const minutes of [0, 31, 2.5, -1, "5", null]) {
      expect(
        ClientMessageSchema.safeParse({ ...message, minutes }).success,
      ).toBe(false);
    }
  });

  it("存在するステップだけを受理する", () => {
    const message = {
      type: "room:step-minutes",
      step: "3-5",
      minutes: 5,
      operationId,
    };
    expect(ClientMessageSchema.safeParse(message).success).toBe(true);
    expect(
      ClientMessageSchema.safeParse({ ...message, step: "xvote2" }).success,
    ).toBe(true);
    const unknown = ["2-5", "1-6", "0-1", "4-1", "lobby", "", "<b>x1", "x1<b>"];
    for (const step of unknown) {
      expect(ClientMessageSchema.safeParse({ ...message, step }).success).toBe(
        false,
      );
    }
  });

  it("余計なフィールドを持つ変更を拒否する", () => {
    expect(
      ClientMessageSchema.safeParse({
        type: "room:step-minutes",
        step: "1-1",
        minutes: 5,
        operationId,
        userId: operationId,
      }).success,
    ).toBe(false);
  });

  it("変更の通知と snapshot は、変えたステップだけの時間を持つ", () => {
    expect(
      ServerMessageSchema.safeParse({
        type: "room:step-minutes-changed",
        stepMinutes: { "1-2": 8 },
        operationId,
      }).success,
    ).toBe(true);
    expect(
      ServerMessageSchema.safeParse({
        type: "room:step-minutes-changed",
        stepMinutes: { "2-5": 8 },
        operationId,
      }).success,
    ).toBe(false);
    expect(StepMinutesMapSchema.safeParse({ "1-1": 31 }).success).toBe(false);
    expect(StepMinutesMapSchema.safeParse({}).success).toBe(true);
  });
});
