import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import { canReclaimSharingTurn, SHARING_RECLAIM_MS } from "./sharing-reclaim";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const NOW = 1_000_000;
const base = {
  sharing: {
    status: "active" as const,
    order: [{ userId: A }, { userId: B }, { userId: C }],
    currentIndex: 1,
    results: ["done" as const],
    startsAt: null as number | null,
  },
  timer: {
    status: "running" as const,
    durationMs: 180_000,
    endsAt: NOW + 180_000 - 1000,
  },
  userId: A,
  now: NOW,
};

describe("自分の番に戻せるか", () => {
  it("直前に自分の番を終えた本人は、次の人の予告中と始まってすぐの間だけ戻せる", () => {
    expect(canReclaimSharingTurn(base)).toBe(true);
    expect(
      canReclaimSharingTurn({
        ...base,
        sharing: { ...base.sharing, startsAt: NOW + 1500 },
        timer: { status: "idle" },
      }),
    ).toBe(true);
    const startedAt = NOW - SHARING_RECLAIM_MS;
    expect(
      canReclaimSharingTurn({
        ...base,
        timer: { ...base.timer, endsAt: startedAt + 180_000 },
      }),
    ).toBe(false);
  });

  it("次の発表者・ほかの人は戻せない", () => {
    expect(canReclaimSharingTurn({ ...base, userId: B })).toBe(false);
    expect(canReclaimSharingTurn({ ...base, userId: C })).toBe(false);
  });

  it("パスした番・一巡した後・最初の番では戻せない", () => {
    expect(
      canReclaimSharingTurn({
        ...base,
        sharing: { ...base.sharing, results: ["passed"] },
      }),
    ).toBe(false);
    expect(
      canReclaimSharingTurn({
        ...base,
        sharing: { ...base.sharing, status: "complete", currentIndex: null },
      }),
    ).toBe(false);
    expect(
      canReclaimSharingTurn({
        ...base,
        sharing: { ...base.sharing, currentIndex: 0, results: [] },
      }),
    ).toBe(false);
  });

  it("次の人のタイマーが動いていなければ（止めた・時間切れ）戻せない", () => {
    expect(
      canReclaimSharingTurn({
        ...base,
        timer: { status: "ended", durationMs: 180_000 },
      }),
    ).toBe(false);
  });

  it("1 分延長した直後でも、前の発表者は戻せない", () => {
    expect(
      canReclaimSharingTurn({
        ...base,
        timer: {
          status: "running",
          durationMs: 60_000,
          endsAt: NOW + 60_000 - 1000,
          extensionUsed: true,
        },
      }),
    ).toBe(false);
  });
});

describe("sharing:reclaim の形", () => {
  const message = { type: "sharing:reclaim", revision: A };
  it("版だけを受け取り、誰の番かは受け取らない", () => {
    expect(ClientMessageSchema.safeParse(message).success).toBe(true);
    expect(
      ClientMessageSchema.safeParse({ ...message, userId: B }).success,
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({ type: "sharing:reclaim" }).success,
    ).toBe(false);
  });
});
