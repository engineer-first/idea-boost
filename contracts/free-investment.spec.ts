import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import {
  FREE_INVESTMENT_DEFAULT_BUDGET,
  FreeInvestmentResultSchema,
} from "./free-investment";
import { FreePresentationStateSchema } from "./free-presentation";
import { ServerMessageSchema } from "./server-messages";

const ID = "11111111-1111-4111-8111-111111111111";
const REVISION = "22222222-2222-4222-8222-222222222222";
const ALICE = "33333333-3333-4333-8333-333333333333";
const BOB = "44444444-4444-4444-8444-444444444444";
const IMAGE = "55555555-5555-4555-8555-555555555555";

const presentation = {
  id: ID,
  revision: REVISION,
  status: "active",
  order: [
    { userId: ALICE, name: "あ" },
    { userId: BOB, name: "い" },
  ],
  currentIndex: 1,
  results: ["done"],
};

const result = {
  presentationId: ID,
  budget: 20,
  closedAt: 1_700_000_000_000,
  totals: [
    {
      turnIndex: 0,
      presenterUserId: ALICE,
      name: "あ",
      amount: 12,
      imageIds: [IMAGE],
    },
  ],
};

describe("フリーボードの投資の境界", () => {
  it("発表には持ち金と開いている案だけを載せ、額は載せない", () => {
    expect(FREE_INVESTMENT_DEFAULT_BUDGET).toBe(20);
    expect(
      FreePresentationStateSchema.safeParse({
        ...presentation,
        invest: { budget: 20, openIndex: 0, closed: false },
      }).success,
    ).toBe(true);
    // 投資なしの発表は ③ のまま。
    expect(FreePresentationStateSchema.safeParse(presentation).success).toBe(
      true,
    );
    for (const invest of [
      { budget: 15, openIndex: 0, closed: false },
      { budget: 20, openIndex: 0, closed: false, totals: [12] },
      { budget: 20, openIndex: 0, closed: false, amounts: { [ALICE]: 3 } },
    ])
      expect(
        FreePresentationStateSchema.safeParse({ ...presentation, invest })
          .success,
      ).toBe(false);
  });

  it("始めるときに持ち金を $10・$20・$50 から選べ、選ばなければ投資なし", () => {
    for (const investBudget of [10, 20, 50])
      expect(
        ClientMessageSchema.safeParse({
          type: "free-presentation:start",
          investBudget,
        }).success,
      ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: "free-presentation:start",
        investBudget: 30,
      }).success,
    ).toBe(false);
  });

  it("入れる額は $1 刻みの整数で、案は番で指す。投資する人はクライアントから渡さない", () => {
    const set = {
      type: "free-investment:set",
      presentationId: ID,
      turnIndex: 0,
      amount: 5,
    };
    expect(ClientMessageSchema.safeParse(set).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ ...set, amount: 0 }).success).toBe(
      true,
    );
    for (const bad of [
      { ...set, amount: 1.5 },
      { ...set, amount: -1 },
      { ...set, amount: 51 },
      { ...set, turnIndex: 100 },
      { ...set, investorId: ALICE },
    ])
      expect(ClientMessageSchema.safeParse(bad).success).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        type: "free-investment:close",
        presentationId: ID,
      }).success,
    ).toBe(true);
  });

  it("本人に返すのは自分が入れた額だけで、ほかの人の額や合計は入らない", () => {
    const mine = {
      type: "free-investment:mine",
      presentationId: ID,
      entries: [{ turnIndex: 0, amount: 5 }],
    };
    expect(ServerMessageSchema.safeParse(mine).success).toBe(true);
    for (const bad of [
      { ...mine, entries: [{ turnIndex: 0, amount: 5, investorId: ALICE }] },
      { ...mine, totals: [{ turnIndex: 0, amount: 9 }] },
    ])
      expect(ServerMessageSchema.safeParse(bad).success).toBe(false);
  });

  it("締め切った結果は案ごとの合計だけで、誰がいくら入れたかは持たない", () => {
    expect(FreeInvestmentResultSchema.safeParse(result).success).toBe(true);
    expect(
      ServerMessageSchema.safeParse({ type: "free-investment:result", result })
        .success,
    ).toBe(true);
    expect(
      ServerMessageSchema.safeParse({
        type: "free-investment:result",
        result: null,
      }).success,
    ).toBe(true);
    expect(
      FreeInvestmentResultSchema.safeParse({
        ...result,
        totals: [
          { ...result.totals[0], investors: [{ userId: BOB, amount: 12 }] },
        ],
      }).success,
    ).toBe(false);
  });
});
