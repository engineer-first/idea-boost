import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { usePhaseActions } from "./use-phase-actions";

type Input = Parameters<typeof usePhaseActions>[0];
type Actions = ReturnType<typeof usePhaseActions>;

const phase: Input["state"]["phase"] = { kind: "step", phase: 1, step: 4 };
const notice = {
  noticeId: "notice-1",
  initiatorUserId: "other",
  phaseRevision: 7,
};

function setup({
  sent = true,
  initiatorUserId = "other",
}: {
  sent?: boolean;
  initiatorUserId?: string;
} = {}) {
  const send = vi.fn(() => sent);
  const view = renderHook(
    ({ phaseRevision }: { phaseRevision: number }) => {
      const [pending, setPending] = useState(false);
      return {
        pending,
        ...usePhaseActions({
          state: {
            phase,
            phaseRevision,
            rollbackTarget: null,
            outcomePublished: false,
            advanceNotice: { notice: { ...notice, initiatorUserId } },
          } as unknown as Input["state"],
          currentUserId: "me",
          connectionStatus: "open",
          isLeaving: false,
          pending,
          setPending,
          isMemberRemovalPending: () => false,
          send,
        }),
      };
    },
    { initialProps: { phaseRevision: 7 } },
  );
  return { send, ...view };
}

describe("usePhaseActions", () => {
  it("書き足しに戻るは、今のステップと版を添えて 1 回だけ送る", () => {
    const { result, send } = setup();
    act(() => result.current.restartWriting());
    act(() => result.current.restartWriting());
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith({
      type: "phase:restart-writing",
      expectedPhase: phase,
      expectedRevision: 7,
    });
  });

  it("次へは、返事を待つ間は重ねて送らず、送れなかったらまた押せる", () => {
    const waiting = setup();
    act(() => waiting.result.current.next());
    act(() => waiting.result.current.next());
    expect(waiting.send).toHaveBeenCalledOnce();

    const failed = setup({ sent: false });
    act(() => failed.result.current.next());
    expect(failed.result.current.pending).toBe(false);
  });

  it.each([
    ["書き足しに戻る", (actions: Actions) => actions.restartWriting()],
    ["決選投票", (actions: Actions) => actions.runoff(["a", "b"])],
  ])("%sは、送れなかったらつなぎ直さなくてもまた押せる", (_, press) => {
    const { result, send } = setup({ sent: false });
    act(() => press(result.current));
    expect(result.current.pending).toBe(false);
    act(() => press(result.current));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("ほかの人の予告を自分が止めたら、そのステップの間だけ次へを光らせる", () => {
    const { result, rerender } = setup();
    expect(result.current.heldByMe).toBe(false);
    act(() => result.current.hold());
    expect(result.current.heldByMe).toBe(true);
    rerender({ phaseRevision: 8 });
    expect(result.current.heldByMe).toBe(false);
  });

  it("自分が出した予告を止めたときは、次へを光らせない", () => {
    const { result, send } = setup({ initiatorUserId: "me" });
    act(() => result.current.hold());
    expect(send).toHaveBeenCalledWith({
      type: "phase:hold",
      noticeId: "notice-1",
    });
    expect(result.current.heldByMe).toBe(false);
  });
});
