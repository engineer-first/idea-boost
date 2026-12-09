import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import { useStepMinutes } from "./use-step-minutes";

const notify = vi.hoisted(() => ({ error: vi.fn(), recovered: vi.fn() }));

function snapshot(stepMinutes?: StepMinutesMap): ServerMessage {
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
    ...(stepMinutes === undefined ? {} : { stepMinutes }),
  };
}

type Sent = Extract<ClientMessage, { type: "room:step-minutes" }>;

function setup(initial: { connected?: boolean } = {}) {
  const send = vi.fn((_message: ClientMessage) => true);
  const hook = renderHook(
    (props: { stepMinutes: StepMinutesMap; connected: boolean }) =>
      useStepMinutes({
        ...props,
        blocked: false,
        send,
        onFailure: notify.error,
        onRecovered: notify.recovered,
      }),
    {
      initialProps: {
        stepMinutes: {},
        connected: initial.connected ?? true,
      },
    },
  );
  return { send, ...hook };
}

beforeEach(() => {
  notify.error.mockClear();
  notify.recovered.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("ステップの時間の変更", () => {
  it("時間を扱えるサーバーにつながるまで変えられない", () => {
    const { result } = setup();
    expect(result.current.disabled).toBe(true);
    act(() => {
      result.current.applyMessage(snapshot());
    });
    expect(result.current.disabled).toBe(true);
    act(() => {
      result.current.applyMessage(snapshot({}));
    });
    expect(result.current.disabled).toBe(false);
  });

  it("送った時間をすぐ表示し、届いたらサーバーの時間に任せる", () => {
    const { result, send, rerender } = setup();
    act(() => {
      result.current.applyMessage(snapshot({}));
    });
    act(() => {
      result.current.change("1-2", 8);
      result.current.change("3-1", 2);
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]?.[0]).toMatchObject({
      type: "room:step-minutes",
      step: "1-2",
      minutes: 8,
    });
    expect(result.current.stepMinutes).toEqual({ "1-2": 8, "3-1": 2 });

    const first = send.mock.calls[0]?.[0] as Sent;
    let handled = true;
    act(() => {
      handled = result.current.applyMessage({
        type: "room:step-minutes-changed",
        stepMinutes: { "1-2": 8 },
        operationId: first.operationId,
      });
    });
    // 全員の状態としては useRoomState にも渡す。
    expect(handled).toBe(false);
    rerender({ stepMinutes: { "1-2": 8 }, connected: true });
    expect(result.current.stepMinutes).toEqual({ "1-2": 8, "3-1": 2 });
  });

  it("断られたら元の時間に戻して知らせる", () => {
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(snapshot({ "1-2": 5 }));
    });
    act(() => {
      result.current.change("1-2", 9);
    });
    const sent = send.mock.calls[0]?.[0] as Sent;
    act(() => {
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "この操作を行う権限がありません。",
        operationId: sent.operationId,
      });
    });
    expect(result.current.stepMinutes).toEqual({});
    expect(notify.error).toHaveBeenCalledOnce();
  });

  it("5 秒を過ぎてから通ったと届いたら、出した失敗を取り下げる", () => {
    vi.useFakeTimers();
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(snapshot({}));
    });
    act(() => {
      result.current.change("2-2", 9);
    });
    const sent = send.mock.calls[0]?.[0] as Sent;
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(notify.error).toHaveBeenCalledOnce();
    act(() => {
      result.current.applyMessage({
        type: "room:step-minutes-changed",
        stepMinutes: { "2-2": 9 },
        operationId: sent.operationId,
      });
    });
    expect(notify.recovered).toHaveBeenCalledExactlyOnceWith(
      notify.error.mock.calls[0]?.[0],
    );
  });

  it("返事が来ないときや送れないときも元に戻して知らせる", () => {
    vi.useFakeTimers();
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(snapshot({}));
    });
    act(() => {
      result.current.change("2-2", 9);
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.stepMinutes).toEqual({});
    expect(notify.error).toHaveBeenCalledOnce();

    send.mockReturnValueOnce(false);
    act(() => {
      result.current.change("2-2", 9);
    });
    expect(result.current.stepMinutes).toEqual({});
    expect(notify.error).toHaveBeenCalledTimes(2);
  });
});
