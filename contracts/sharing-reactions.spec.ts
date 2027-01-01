import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import { ServerMessageSchema } from "./server-messages";
import { canSendSharingReaction } from "./sharing-reactions";

describe("リアクションを使える工程", () => {
  it.each([1, 2, 3] as const)("%i-2では送信できる", (phase) => {
    expect(canSendSharingReaction({ kind: "step", phase, step: 2 })).toBe(true);
  });

  it.each([
    { kind: "lobby" },
    { kind: "step", phase: 1, step: 1 },
    { kind: "step", phase: 1, step: 3 },
    { kind: "step", phase: 1, step: 4 },
    { kind: "step", phase: 1, step: 5 },
    { kind: "step", phase: 2, step: 1 },
    { kind: "step", phase: 2, step: 3 },
    { kind: "step", phase: 2, step: 4 },
    { kind: "step", phase: 3, step: 1 },
    { kind: "step", phase: 3, step: 3 },
    { kind: "step", phase: 3, step: 4 },
    { kind: "step", phase: 3, step: 5 },
  ] as const)("$kind $phase-$stepでは送信できない", (phase) => {
    expect(canSendSharingReaction(phase)).toBe(false);
  });
});

describe("共有中のリアクションの送受信", () => {
  const request = { type: "reaction:send", kind: "like", phaseRevision: 3 };

  it.each(["like", "clap", "surprised", "insight", "question"])(
    "%sでも受信者や送信者の情報を要求に含められない",
    (kind) => {
      for (const extra of [
        { userId: "11111111-1111-4111-8111-111111111111" },
        { roomId: "another-room" },
        { senderId: "22222222-2222-4222-8222-222222222222" },
        { kind: "applause" },
        { phaseRevision: -1 },
      ]) {
        expect(
          ClientMessageSchema.safeParse({ ...request, kind, ...extra }).success,
        ).toBe(false);
      }
    },
  );

  it.each(["like", "clap", "surprised", "insight", "question"])(
    "現在工程の世代と選んだ%sを送信できる",
    (kind) => {
      expect(ClientMessageSchema.parse({ ...request, kind })).toEqual({
        ...request,
        kind,
      });
      expect(
        ClientMessageSchema.safeParse({ type: "reaction:send", kind }).success,
      ).toBe(false);
    },
  );

  it.each(["like", "clap", "surprised", "insight", "question"])(
    "%sの配信を種類を保った一時イベントとして受信できる",
    (kind) => {
      const event = {
        type: "reaction:received",
        id: "22222222-2222-4222-8222-222222222222",
        kind,
        phaseRevision: 3,
      };
      expect(ServerMessageSchema.parse(event)).toEqual(event);
      expect(
        ServerMessageSchema.safeParse({ ...event, kind: "applause" }).success,
      ).toBe(false);
    },
  );

  it("配信に送った人の情報が混ざっても、画面へ渡さない", () => {
    const event = {
      type: "reaction:received",
      id: "22222222-2222-4222-8222-222222222222",
      kind: "like",
      phaseRevision: 3,
    };
    expect(
      ServerMessageSchema.parse({
        ...event,
        senderId: "11111111-1111-4111-8111-111111111111",
      }),
    ).toEqual(event);
  });

  it("まとめた回数は、省略・1・上限まで受け付ける", () => {
    for (const count of [undefined, 1, 6])
      expect(ClientMessageSchema.safeParse({ ...request, count }).success).toBe(
        true,
      );
  });

  it.each([
    [undefined, true],
    [1, true],
    [3, true],
    [0, false],
    [4, false],
    [1.5, false],
    ["2", false],
  ])("直近に押した回数が %s の配信を受け取るか: %s", (recent, accepted) => {
    expect(
      ServerMessageSchema.safeParse({
        type: "reaction:received",
        id: "22222222-2222-4222-8222-222222222222",
        kind: "like",
        phaseRevision: 3,
        recent,
      }).success,
    ).toBe(accepted);
    // 数えるのはサーバーだけ。送る側は申告できない。
    if (recent !== undefined)
      expect(
        ClientMessageSchema.safeParse({ ...request, recent }).success,
      ).toBe(false);
  });

  it.each([0, -1, 1.5, 7, 1_000_000, "3", null])(
    "回数に %s は送れず、配信でも受け取らない",
    (count) => {
      expect(ClientMessageSchema.safeParse({ ...request, count }).success).toBe(
        false,
      );
      expect(
        ServerMessageSchema.safeParse({
          type: "reaction:received",
          id: "22222222-2222-4222-8222-222222222222",
          kind: "like",
          phaseRevision: 3,
          count,
        }).success,
      ).toBe(false);
    },
  );
});
