import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FlowSteps } from "@/contracts/flow-steps";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useFlowSteps } from "./use-flow-steps";

const notify = vi.hoisted(() => ({ error: vi.fn() }));

const PRESET: FlowSteps = [
  { id: "1-1", phase: 1, kind: "write" },
  { id: "1-2", phase: 1, kind: "share" },
  { id: "1-3", phase: 1, kind: "group" },
  { id: "1-4", phase: 1, kind: "vote" },
  { id: "1-5", phase: 1, kind: "decide" },
];
const MOVED: FlowSteps = [
  PRESET[0],
  PRESET[1],
  PRESET[3],
  PRESET[2],
  PRESET[4],
];

function snapshot(flowSteps?: FlowSteps): ServerMessage {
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
    ...(flowSteps === undefined ? {} : { flowSteps }),
  };
}

function setup(flowSteps: FlowSteps | null) {
  const send = vi.fn((_message: ClientMessage) => true);
  const hook = renderHook(() =>
    useFlowSteps({
      flowSteps,
      connected: true,
      blocked: false,
      send,
      onFailure: notify.error,
    }),
  );
  return { send, ...hook };
}

beforeEach(() => notify.error.mockClear());

describe("開始待ちでステップを並べ替える", () => {
  it("並びを配らないサーバーにつながっている間は変えられない", () => {
    const { result, send } = setup(null);
    act(() => {
      result.current.applyMessage(snapshot());
    });
    expect(result.current.disabled).toBe(true);
    act(() => result.current.arrange(MOVED));
    expect(send).not.toHaveBeenCalled();
  });

  it("並び全体を送ってすぐ表示し、断られたら元の並びに戻して知らせる", () => {
    const { result, send } = setup(PRESET);
    act(() => {
      result.current.applyMessage(snapshot(PRESET));
    });
    act(() => result.current.arrange(MOVED));
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: "room:flow-steps", steps: MOVED }),
    );
    expect(result.current.flowSteps).toEqual(MOVED);
    const last = send.mock.calls.at(-1)?.[0] as { operationId: string };
    act(() => {
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "x",
        operationId: last.operationId,
      } as ServerMessage);
    });
    expect(result.current.flowSteps).toEqual(PRESET);
    expect(notify.error).toHaveBeenCalledTimes(1);
  });
});
