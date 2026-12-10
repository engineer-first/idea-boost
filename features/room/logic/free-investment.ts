// フリーボードの発表ごとの投資（ADR 0049）の、画面側の純関数。状態の真実は RoomDO が持つ。
// 途中で画面に届くのは自分の額だけ。ほかの人の額と途中の合計は届かない。
import type {
  FreeInvestmentEntry,
  FreeInvestmentResult,
} from "@/contracts/free-investment";
import type {
  FreePresentationEntry,
  FreePresentationState,
} from "@/contracts/free-presentation";
import type { ServerMessage } from "@/contracts/room-protocol";

export type FreeInvestmentClientState = {
  /** 自分の額が属する発表。 */
  presentationId: string | null;
  /** 最後に見た、開いている案。新しく開いたかを見分ける。 */
  openIndex: number | null;
  /** 開いている案のうち、自分が入れられる案（案が開いた時点でいて、発表した本人でない）。 */
  eligibleTurnIndex: number | null;
  mine: FreeInvestmentEntry[];
  result: FreeInvestmentResult | null;
};

export const EMPTY_FREE_INVESTMENT: FreeInvestmentClientState = {
  presentationId: null,
  openIndex: null,
  eligibleTurnIndex: null,
  mine: [],
  result: null,
};

function openIndexOf(
  presentation: FreePresentationState | null,
): number | null {
  const invest = presentation?.invest;
  return invest && !invest.closed ? invest.openIndex : null;
}

export function applyFreeInvestmentServerMessage(
  state: FreeInvestmentClientState,
  message: ServerMessage,
  currentUserId: string,
): FreeInvestmentClientState {
  switch (message.type) {
    case "snapshot": {
      const presentation = message.freePresentation ?? null;
      const openIndex = openIndexOf(presentation);
      return {
        presentationId: presentation?.id ?? null,
        openIndex,
        eligibleTurnIndex: message.freeInvestment?.eligible ? openIndex : null,
        mine: message.freeInvestment?.mine ?? [],
        result: message.freeInvestment?.result ?? null,
      };
    }
    case "free-presentation:updated": {
      const presentation = message.presentation;
      const openIndex = openIndexOf(presentation);
      const samePresentation = presentation?.id === state.presentationId;
      // 案が開いたのを見ていた人は、案が開いた時点でいた人なので入れられる。発表した本人は入れられない。
      const opened =
        openIndex !== null &&
        (!samePresentation || openIndex !== state.openIndex);
      const eligibleTurnIndex = opened
        ? presentation?.order[openIndex]?.userId === currentUserId
          ? null
          : openIndex
        : openIndex !== null && samePresentation
          ? state.eligibleTurnIndex
          : null;
      return {
        ...state,
        presentationId: presentation?.id ?? null,
        openIndex,
        eligibleTurnIndex,
        mine: samePresentation && presentation?.invest ? state.mine : [],
      };
    }
    case "free-investment:mine":
      if (message.presentationId !== state.presentationId) return state;
      return { ...state, mine: message.entries };
    case "free-investment:result":
      return { ...state, result: message.result };
    default:
      return state;
  }
}

export type OpenInvestmentCase = {
  turnIndex: number;
  presenter: FreePresentationEntry;
  /** この案に自分が入れた額。 */
  amount: number;
  /** この案に入れられる上限（持ち金からほかの案に入れたぶんを引いたもの）。 */
  max: number;
  /** 持ち金の残り。 */
  remaining: number;
  budget: number;
};

export function amountOf(
  mine: readonly FreeInvestmentEntry[],
  turnIndex: number,
): number {
  return mine.find((entry) => entry.turnIndex === turnIndex)?.amount ?? 0;
}

/** 自分が今入れられる案。入れられなければ null。 */
export function openInvestmentCaseOf(
  presentation: FreePresentationState | null,
  state: FreeInvestmentClientState,
): OpenInvestmentCase | null {
  const invest = presentation?.invest;
  if (!presentation || !invest || invest.closed || invest.openIndex === null)
    return null;
  const turnIndex = invest.openIndex;
  if (state.eligibleTurnIndex !== turnIndex) return null;
  const presenter = presentation.order[turnIndex];
  if (!presenter) return null;
  const amount = amountOf(state.mine, turnIndex);
  const spent = state.mine.reduce((sum, entry) => sum + entry.amount, 0);
  return {
    turnIndex,
    presenter,
    amount,
    max: invest.budget - (spent - amount),
    remaining: invest.budget - spent,
    budget: invest.budget,
  };
}

/** 発表者が貼った画面ごとの、その案の合計。結果が無ければ undefined。札が無い人の案は入らない。 */
export function investmentTotalsByImage(
  result: FreeInvestmentResult | null,
): Record<string, number> | undefined {
  if (!result) return undefined;
  const totals: Record<string, number> = {};
  for (const total of result.totals)
    for (const imageId of total.imageIds) totals[imageId] = total.amount;
  return totals;
}
