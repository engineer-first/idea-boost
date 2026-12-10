"use client";

// フリーボードの発表（ADR 0048）。届いた状態を持ち、始める・終える・次へ送る・並べ替える・やめるを送る。
// 状態の真実は RoomDO にあり、ここでは楽観的に変えず、返ってきた状態で描き直す。
// 発表ごとの投資（ADR 0049）も持つ。額だけは押した人の画面ですぐ変え、返ってきた自分の額で揃える。
import { useCallback, useMemo, useRef, useState } from "react";
import type { FreeInvestmentBudget } from "@/contracts/free-investment";
import type {
  FreePresentationResult,
  FreePresentationState,
} from "@/contracts/free-presentation";
import type { RoomPhase } from "@/contracts/phase";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import {
  amountOf,
  applyFreeInvestmentServerMessage,
  EMPTY_FREE_INVESTMENT,
  type FreeInvestmentClientState,
  type OpenInvestmentCase,
  openInvestmentCaseOf,
} from "./free-investment";
import {
  applyFreePresentationServerMessage,
  freePresenterIdOf,
  moveWaitingPresenter,
} from "./free-presentation";

export type UseFreePresentationResult = {
  /** フリーボードの発表。フリーボード以外と、発表していなければ null。 */
  presentation: FreePresentationState | null;
  /** 自分が今の発表者か。 */
  isPresenter: boolean;
  /** 持ち金を渡すと、発表ごとに投資する発表を始める。 */
  start: (investBudget?: FreeInvestmentBudget) => void;
  /** 届いた投資の状態（自分の額と、締め切った後の結果）。 */
  investment: FreeInvestmentClientState;
  /** 投資の途中か（投票と同時には使わない）。 */
  investing: boolean;
  /** 自分が今入れられる案。押した額をすぐ映す。 */
  investCase: OpenInvestmentCase | null;
  /** 開いている案への額を決める（0 で取り消し）。 */
  invest: (amount: number) => void;
  /** 最後の案まで終えた後に、投資を締め切る。 */
  closeInvestment: () => void;
  advance: (outcome: FreePresentationResult) => void;
  /** まだの人を順番の toIndex の所へ動かす。 */
  move: (userId: string, toIndex: number) => void;
  stop: () => void;
  /** 発表のメッセージなら畳み込んで true。 */
  applyMessage: (message: ServerMessage) => boolean;
};

export function useFreePresentation({
  phase,
  connected,
  send,
  currentUserId,
}: {
  phase: RoomPhase;
  connected: boolean;
  send: (message: ClientMessage) => void;
  currentUserId: string;
}): UseFreePresentationResult {
  const [received, setReceived] = useState<FreePresentationState | null>(null);
  const [investment, setInvestment] = useState(EMPTY_FREE_INVESTMENT);
  // 押したが、まだ返ってきていない額。
  const [pending, setPending] = useState<{
    presentationId: string;
    turnIndex: number;
    amount: number;
  } | null>(null);
  const presentation = phase.kind === "free" ? received : null;
  const latest = useRef(presentation);
  latest.current = presentation;
  const sendIfConnected = useCallback(
    (message: ClientMessage) => {
      if (connected) send(message);
    },
    [connected, send],
  );

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      setReceived((current) =>
        applyFreePresentationServerMessage(current, message),
      );
      setInvestment((current) =>
        applyFreeInvestmentServerMessage(current, message, currentUserId),
      );
      // 入り直したときは、届いた自分の額が正なので、押した額の仮置きをやめる。
      if (message.type === "snapshot") setPending(null);
      // 自分の額が押した額で返ってきたら、押した額の仮置きをやめる。
      if (message.type === "free-investment:mine")
        setPending((current) =>
          current &&
          amountOf(message.entries, current.turnIndex) === current.amount
            ? null
            : current,
        );
      return (
        message.type === "free-presentation:updated" ||
        message.type === "free-investment:mine" ||
        message.type === "free-investment:result"
      );
    },
    [currentUserId],
  );

  const start = useCallback(
    (investBudget?: FreeInvestmentBudget) =>
      sendIfConnected(
        investBudget
          ? { type: "free-presentation:start", investBudget }
          : { type: "free-presentation:start" },
      ),
    [sendIfConnected],
  );
  const advance = useCallback(
    (outcome: FreePresentationResult) => {
      const current = latest.current;
      if (current?.status !== "active") return;
      sendIfConnected({
        type: "free-presentation:advance",
        revision: current.revision,
        outcome,
      });
    },
    [sendIfConnected],
  );
  const move = useCallback(
    (userId: string, toIndex: number) => {
      const current = latest.current;
      if (current?.status !== "active") return;
      const order = moveWaitingPresenter(current, userId, toIndex);
      if (!order) return;
      sendIfConnected({
        type: "free-presentation:reorder",
        revision: current.revision,
        order,
      });
    },
    [sendIfConnected],
  );
  const stop = useCallback(() => {
    const current = latest.current;
    if (!current) return;
    sendIfConnected({
      type: "free-presentation:stop",
      presentationId: current.id,
    });
  }, [sendIfConnected]);

  const investCase = useMemo(() => {
    const open = openInvestmentCaseOf(presentation, investment);
    if (
      !open ||
      !pending ||
      pending.presentationId !== presentation?.id ||
      pending.turnIndex !== open.turnIndex
    )
      return open;
    return {
      ...open,
      amount: pending.amount,
      remaining: open.remaining + open.amount - pending.amount,
    };
  }, [presentation, investment, pending]);
  const latestCase = useRef(investCase);
  latestCase.current = investCase;
  const invest = useCallback(
    (amount: number) => {
      const current = latest.current;
      const open = latestCase.current;
      if (!connected || !current || !open) return;
      if (!Number.isInteger(amount) || amount < 0 || amount > open.max) return;
      setPending({
        presentationId: current.id,
        turnIndex: open.turnIndex,
        amount,
      });
      send({
        type: "free-investment:set",
        presentationId: current.id,
        turnIndex: open.turnIndex,
        amount,
      });
    },
    [connected, send],
  );
  const closeInvestment = useCallback(() => {
    const current = latest.current;
    if (!current) return;
    sendIfConnected({
      type: "free-investment:close",
      presentationId: current.id,
    });
  }, [sendIfConnected]);

  return {
    presentation,
    investment,
    investing: Boolean(presentation?.invest && !presentation.invest.closed),
    investCase,
    invest,
    closeInvestment,
    isPresenter: freePresenterIdOf(presentation) === currentUserId,
    start,
    advance,
    move,
    stop,
    applyMessage,
  };
}
