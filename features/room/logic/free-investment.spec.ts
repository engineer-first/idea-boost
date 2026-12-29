import { describe, expect, it } from "vitest";
import type { FreeInvestmentResult } from "@/contracts/free-investment";
import type { FreePresentationState } from "@/contracts/free-presentation";
import {
  applyFreeInvestmentServerMessage,
  EMPTY_FREE_INVESTMENT,
  type FreeInvestmentClientState,
  investmentTotalsByImage,
  openInvestmentCaseOf,
} from "./free-investment";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const ID = "55555555-5555-4555-8555-555555555555";
const IMAGE = "77777777-7777-4777-8777-777777777777";

function presentation(
  invest: FreePresentationState["invest"],
  results: FreePresentationState["results"] = [],
): FreePresentationState {
  return {
    id: ID,
    revision: "66666666-6666-4666-8666-666666666666",
    status: results.length >= 3 ? "finished" : "active",
    order: [A, B, C].map((userId, i) => ({ userId, name: `人${i + 1}` })),
    currentIndex: results.length >= 3 ? null : results.length,
    results,
    ...(invest ? { invest } : {}),
  };
}

const result: FreeInvestmentResult = {
  presentationId: ID,
  budget: 20,
  closedAt: 1,
  totals: [
    {
      turnIndex: 0,
      presenterUserId: A,
      name: "人1",
      amount: 12,
      imageIds: [IMAGE],
    },
  ],
};

describe("applyFreeInvestmentServerMessage", () => {
  it("案が開いたのを見ていた人は、その案に入れられる。自分の案には入れられない", () => {
    const opened = presentation({ budget: 20, openIndex: 0, closed: false }, [
      "done",
    ]);
    const asB = applyFreeInvestmentServerMessage(
      EMPTY_FREE_INVESTMENT,
      { type: "free-presentation:updated", presentation: opened },
      B,
    );
    expect(asB.eligibleTurnIndex).toBe(0);
    const asA = applyFreeInvestmentServerMessage(
      EMPTY_FREE_INVESTMENT,
      { type: "free-presentation:updated", presentation: opened },
      A,
    );
    expect(asA.eligibleTurnIndex).toBeNull();
  });

  it("途中から入った人は、snapshot の eligible に従い、次に開く案から入れられる", () => {
    const opened = presentation({ budget: 20, openIndex: 0, closed: false }, [
      "done",
    ]);
    const joined = applyFreeInvestmentServerMessage(
      EMPTY_FREE_INVESTMENT,
      {
        type: "snapshot",
        freePresentation: opened,
        freeInvestment: { mine: [], eligible: false, result: null },
      } as never,
      C,
    );
    expect(joined.eligibleTurnIndex).toBeNull();
    // 同じ案のまま届き直しても、入れられるようにはしない。
    const same = applyFreeInvestmentServerMessage(
      joined,
      { type: "free-presentation:updated", presentation: opened },
      C,
    );
    expect(same.eligibleTurnIndex).toBeNull();
    const next = applyFreeInvestmentServerMessage(
      same,
      {
        type: "free-presentation:updated",
        presentation: presentation(
          { budget: 20, openIndex: 1, closed: false },
          ["done", "done"],
        ),
      },
      C,
    );
    expect(next.eligibleTurnIndex).toBe(1);
  });

  it("自分の額は同じ発表のものだけ持ち、締め切ったら開いた案はなくなる", () => {
    const opened = presentation({ budget: 20, openIndex: 0, closed: false }, [
      "done",
    ]);
    let state = applyFreeInvestmentServerMessage(
      EMPTY_FREE_INVESTMENT,
      { type: "free-presentation:updated", presentation: opened },
      B,
    );
    state = applyFreeInvestmentServerMessage(
      state,
      {
        type: "free-investment:mine",
        presentationId: ID,
        entries: [{ turnIndex: 0, amount: 4 }],
      },
      B,
    );
    expect(state.mine).toEqual([{ turnIndex: 0, amount: 4 }]);
    state = applyFreeInvestmentServerMessage(
      state,
      {
        type: "free-investment:mine",
        presentationId: "88888888-8888-4888-8888-888888888888",
        entries: [{ turnIndex: 0, amount: 9 }],
      },
      B,
    );
    expect(state.mine).toEqual([{ turnIndex: 0, amount: 4 }]);
    state = applyFreeInvestmentServerMessage(
      state,
      { type: "free-investment:result", result },
      B,
    );
    state = applyFreeInvestmentServerMessage(
      state,
      { type: "free-presentation:updated", presentation: null },
      B,
    );
    expect(state.eligibleTurnIndex).toBeNull();
    expect(state.mine).toEqual([]);
    expect(state.result).toBe(result);
  });
});

describe("投資中に発表の知らせが届き直したとき", () => {
  const OTHER_ID = "88888888-8888-4888-8888-888888888888";
  const opened = presentation({ budget: 20, openIndex: 0, closed: false }, [
    "done",
  ]);
  const investing: FreeInvestmentClientState = {
    presentationId: ID,
    openIndex: 0,
    eligibleTurnIndex: 0,
    mine: [{ turnIndex: 0, amount: 4 }],
    result: null,
  };

  it("同じ案が開いたままなら、入れられる案と自分の額を保つ", () => {
    expect(
      applyFreeInvestmentServerMessage(
        investing,
        { type: "free-presentation:updated", presentation: opened },
        B,
      ),
    ).toEqual(investing);
  });

  it("締め切ったら入れられなくするが、同じ発表の間は自分の額を保つ", () => {
    const closed = applyFreeInvestmentServerMessage(
      investing,
      {
        type: "free-presentation:updated",
        presentation: presentation(
          { budget: 20, openIndex: null, closed: true },
          ["done"],
        ),
      },
      B,
    );
    expect(closed.eligibleTurnIndex).toBeNull();
    expect(closed.mine).toEqual(investing.mine);
  });

  it("別の発表が始まったら、前の発表で入れた額を持ち越さず、案が開いたら入れられる", () => {
    const update = (
      state: FreeInvestmentClientState,
      openIndex: number | null,
      results: FreePresentationState["results"],
    ) =>
      applyFreeInvestmentServerMessage(
        state,
        {
          type: "free-presentation:updated",
          presentation: {
            ...presentation({ budget: 20, openIndex, closed: false }, results),
            id: OTHER_ID,
          },
        },
        B,
      );
    const started = update(investing, null, []);
    expect(started).toEqual({
      ...EMPTY_FREE_INVESTMENT,
      presentationId: OTHER_ID,
    });
    expect(update(started, 0, ["done"]).eligibleTurnIndex).toBe(0);
  });

  it("投資中に入り直した人は自分の額と入れられる案を、締め切り後に入り直した人は結果を引き継ぐ", () => {
    const join = (
      freePresentation: FreePresentationState,
      freeInvestment: object,
    ) =>
      applyFreeInvestmentServerMessage(
        EMPTY_FREE_INVESTMENT,
        { type: "snapshot", freePresentation, freeInvestment } as never,
        B,
      );
    expect(
      join(opened, { mine: investing.mine, eligible: true, result: null }),
    ).toEqual(investing);
    const closed = presentation({ budget: 20, openIndex: null, closed: true }, [
      "done",
      "done",
      "done",
    ]);
    expect(join(closed, { mine: [], eligible: false, result })).toEqual({
      ...EMPTY_FREE_INVESTMENT,
      presentationId: ID,
      result,
    });
  });
});

describe("openInvestmentCaseOf", () => {
  it("開いている案の発表者・自分の額・残りを返す", () => {
    const opened = presentation({ budget: 20, openIndex: 1, closed: false }, [
      "done",
      "done",
    ]);
    expect(
      openInvestmentCaseOf(opened, {
        ...EMPTY_FREE_INVESTMENT,
        eligibleTurnIndex: 1,
        mine: [
          { turnIndex: 0, amount: 5 },
          { turnIndex: 1, amount: 3 },
        ],
      }),
    ).toEqual({
      turnIndex: 1,
      presenter: { userId: B, name: "人2" },
      amount: 3,
      max: 15,
      remaining: 12,
      budget: 20,
    });
  });

  it("入れられない人・投資なし・締め切った後は出さない", () => {
    const opened = presentation({ budget: 20, openIndex: 1, closed: false }, [
      "done",
      "done",
    ]);
    expect(openInvestmentCaseOf(opened, EMPTY_FREE_INVESTMENT)).toBeNull();
    expect(
      openInvestmentCaseOf(presentation(undefined, ["done"]), {
        ...EMPTY_FREE_INVESTMENT,
        eligibleTurnIndex: 0,
      }),
    ).toBeNull();
    expect(
      openInvestmentCaseOf(
        presentation({ budget: 20, openIndex: null, closed: true }, [
          "done",
          "done",
        ]),
        { ...EMPTY_FREE_INVESTMENT, eligibleTurnIndex: 1 },
      ),
    ).toBeNull();
  });
});

describe("investmentTotalsByImage", () => {
  it("発表者が貼った画面に、その案の合計を引く。結果が無ければ何も出さない", () => {
    expect(investmentTotalsByImage(result)).toEqual({ [IMAGE]: 12 });
    expect(investmentTotalsByImage(null)).toBeUndefined();
  });
});
