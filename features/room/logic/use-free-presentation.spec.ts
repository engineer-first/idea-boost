import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FreePresentationState } from "@/contracts/free-presentation";
import type { RoomPhase } from "@/contracts/phase";
import { useFreePresentation } from "./use-free-presentation";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const presentation: FreePresentationState = {
  id: "55555555-5555-4555-8555-555555555555",
  revision: "66666666-6666-4666-8666-666666666666",
  status: "active",
  order: [A, B, C].map((userId, i) => ({ userId, name: `人${i + 1}` })),
  currentIndex: 0,
  results: [],
};

function setup(phase: RoomPhase = { kind: "free" }, connected = true) {
  const send = vi.fn();
  const hook = renderHook(
    (props: { phase: RoomPhase; connected: boolean }) =>
      useFreePresentation({ ...props, send, currentUserId: A }),
    { initialProps: { phase, connected } },
  );
  return { send, hook };
}

describe("useFreePresentation", () => {
  it("届いた発表を持ち、自分が今の発表者かが分かる", () => {
    const { hook } = setup();
    expect(hook.result.current.presentation).toBeNull();
    act(() => {
      expect(
        hook.result.current.applyMessage({
          type: "free-presentation:updated",
          presentation,
        }),
      ).toBe(true);
    });
    expect(hook.result.current.presentation).toBe(presentation);
    expect(hook.result.current.isPresenter).toBe(true);
    expect(
      hook.result.current.applyMessage({
        type: "timer:updated",
        timer: { status: "idle" },
        serverNow: 0,
      }),
    ).toBe(false);
  });

  it("始める・終える・次へ送る・並べ替える・やめるを、今の版や id で送る", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.start();
    });
    expect(send).toHaveBeenLastCalledWith({ type: "free-presentation:start" });
    act(() => {
      hook.result.current.applyMessage({
        type: "free-presentation:updated",
        presentation,
      });
    });
    act(() => {
      hook.result.current.advance("done");
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "free-presentation:advance",
      revision: presentation.revision,
      outcome: "done",
    });
    act(() => {
      hook.result.current.move(C, 1);
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "free-presentation:reorder",
      revision: presentation.revision,
      order: [C, B],
    });
    act(() => {
      hook.result.current.stop();
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "free-presentation:stop",
      presentationId: presentation.id,
    });
  });

  it("つながっていないときや、フリーボード以外では送らず、発表も見せない", () => {
    const { hook, send } = setup({ kind: "free" }, false);
    act(() => {
      hook.result.current.applyMessage({
        type: "free-presentation:updated",
        presentation,
      });
    });
    act(() => {
      hook.result.current.start();
      hook.result.current.advance("passed");
      hook.result.current.stop();
    });
    expect(send).not.toHaveBeenCalled();
    hook.rerender({
      phase: { kind: "step", phase: 3, step: 4, stepKind: "vote" },
      connected: true,
    });
    expect(hook.result.current.presentation).toBeNull();
    expect(hook.result.current.isPresenter).toBe(false);
  });

  it("投資つきで始め、開いた案への額を本人の画面ですぐ変えて送り、締め切りを送る", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.start(20);
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "free-presentation:start",
      investBudget: 20,
    });
    // A は 2 人目（B の案）に入れる。
    const opened: FreePresentationState = {
      ...presentation,
      currentIndex: 2,
      results: ["done", "done"],
      invest: { budget: 20, openIndex: 1, closed: false },
    };
    act(() => {
      hook.result.current.applyMessage({
        type: "free-presentation:updated",
        presentation: opened,
      });
    });
    expect(hook.result.current.investCase?.presenter.userId).toBe(B);
    expect(hook.result.current.investCase?.amount).toBe(0);
    act(() => {
      hook.result.current.invest(3);
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "free-investment:set",
      presentationId: opened.id,
      turnIndex: 1,
      amount: 3,
    });
    expect(hook.result.current.investCase?.amount).toBe(3);
    expect(hook.result.current.investCase?.remaining).toBe(17);
    // 持ち金を超える額は送らない。
    act(() => {
      hook.result.current.invest(21);
    });
    expect(send).toHaveBeenCalledTimes(2);
    act(() => {
      expect(
        hook.result.current.applyMessage({
          type: "free-investment:mine",
          presentationId: opened.id,
          entries: [{ turnIndex: 1, amount: 3 }],
        }),
      ).toBe(true);
    });
    expect(hook.result.current.investCase?.amount).toBe(3);
    act(() => {
      hook.result.current.closeInvestment();
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "free-investment:close",
      presentationId: opened.id,
    });
    act(() => {
      expect(
        hook.result.current.applyMessage({
          type: "free-investment:result",
          result: {
            presentationId: opened.id,
            budget: 20,
            closedAt: 1,
            totals: [],
          },
        }),
      ).toBe(true);
    });
    expect(hook.result.current.investment.result?.budget).toBe(20);
  });

  it("入れた額が届かないまま入り直したら、押した額の仮置きをやめてサーバーの額に揃える", () => {
    const { hook } = setup();
    const opened: FreePresentationState = {
      ...presentation,
      currentIndex: 2,
      results: ["done", "done"],
      invest: { budget: 20, openIndex: 1, closed: false },
    };
    act(() => {
      hook.result.current.applyMessage({
        type: "free-presentation:updated",
        presentation: opened,
      });
    });
    act(() => {
      hook.result.current.invest(1);
    });
    expect(hook.result.current.investCase?.amount).toBe(1);
    act(() => {
      hook.result.current.applyMessage({
        type: "snapshot",
        freePresentation: opened,
        freeInvestment: { mine: [], eligible: true, result: null },
      } as never);
    });
    expect(hook.result.current.investCase?.amount).toBe(0);
    expect(hook.result.current.investCase?.remaining).toBe(20);
  });
});
