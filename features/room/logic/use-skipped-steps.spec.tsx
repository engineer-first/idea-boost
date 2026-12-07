import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { useSkippedSteps } from "./use-skipped-steps";

const notify = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/notify", () => ({ notify }));

function snapshot(skippedSteps?: SkippedSteps): ServerMessage {
  return {
    type: "snapshot",
    notes: [],
    members: [],
    phase: { kind: "lobby" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
    ...(skippedSteps === undefined ? {} : { skippedSteps }),
  };
}

function setup() {
  const send = vi.fn((_message: ClientMessage) => true);
  const hook = renderHook(() =>
    useSkippedSteps({
      skippedSteps: [],
      connected: true,
      blocked: false,
      send,
    }),
  );
  return { send, ...hook };
}

beforeEach(() => notify.error.mockClear());

describe("開始待ちで外すステップの変更", () => {
  it("外せるサーバーにつながるまで変えられない", () => {
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(snapshot());
    });
    expect(result.current.disabled).toBe(true);
    act(() => result.current.toggle("3-3"));
    expect(send).not.toHaveBeenCalled();
  });

  it("外す・戻すを切り替えて全体を送り、すぐ表示し、断られたら戻して知らせる", () => {
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(snapshot([]));
    });
    act(() => result.current.toggle("3-4"));
    act(() => result.current.toggle("1-3"));
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: "room:skipped-steps",
        skippedSteps: ["1-3", "3-4"],
      }),
    );
    expect(result.current.skippedSteps).toEqual(["1-3", "3-4"]);
    act(() => result.current.toggle("3-4"));
    expect(result.current.skippedSteps).toEqual(["1-3"]);
    const last = send.mock.calls.at(-1)?.[0] as { operationId: string };
    act(() => {
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "x",
        operationId: last.operationId,
      } as ServerMessage);
    });
    expect(result.current.skippedSteps).toEqual([]);
    expect(notify.error).toHaveBeenCalledTimes(1);
  });
});
