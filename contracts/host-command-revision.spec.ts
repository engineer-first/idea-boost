import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import { ServerMessageSchema } from "./server-messages";

const id = "11111111-1111-4111-8111-111111111111";
const phase = { kind: "step", phase: 1, step: 1 };
const commands = [
  { type: "start_phase" },
  ...["phase:next", "phase:restart-writing", "phase:revote"].map((type) => ({
    type,
    expectedPhase: phase,
    expectedRevision: 0,
  })),
  { type: "timer:start", durationMs: 1000 },
  ...["timer:pause", "timer:resume", "timer:extend", "timer:stop"].map(
    (type) => ({ type }),
  ),
  { type: "sharing:start", revision: id, durationMs: 1000 },
  { type: "sharing:advance", revision: id, outcome: "done" },
  ...["note:decide", "adoption-focus:update"].map((type) => ({
    type,
    noteId: id,
  })),
  { type: "outcome:publish" },
  { type: "idea-map:resize", sizeLevel: 1 },
];
describe("旧クライアントのホスト世代入力互換", () => {
  it.each(commands)(
    "$type のホスト世代を落とさず保持し、不正な世代は拒否する",
    (message) => {
      expect(
        ClientMessageSchema.parse({ ...message, expectedHostRevision: 2 }),
      ).toMatchObject({ expectedHostRevision: 2 });
      for (const expectedHostRevision of [-1, 0.5, "2"])
        expect(
          ClientMessageSchema.safeParse({ ...message, expectedHostRevision })
            .success,
        ).toBe(false);
      expect(ClientMessageSchema.safeParse(message).success).toBe(true);
    },
  );
  it("旧移譲要求の操作IDを読み取るがホスト更新通知は受け付けない", () => {
    expect(
      ClientMessageSchema.parse({
        type: "host:transfer",
        targetUserId: id,
        expectedHostRevision: 0,
        operationId: id,
      }),
    ).toMatchObject({ operationId: id });
    expect(
      ServerMessageSchema.safeParse({
        type: "host:updated",
        hostUserId: id,
        hostRevision: 1,
      }).success,
    ).toBe(false);
  });
});
