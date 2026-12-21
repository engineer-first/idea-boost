import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useSharingReactions } from "./use-sharing-reactions";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

const phase = { kind: "step", phase: 1, step: 2 } as const;
const event = {
  type: "reaction:received",
  id: "11111111-1111-4111-8111-111111111111",
  kind: "like",
  phaseRevision: 3,
} as const;

afterEach(() => {
  vi.useRealTimers();
  captureAnalyticsEvent.mockClear();
});

describe("useSharingReactions", () => {
  it.each(["like", "clap", "surprised", "insight", "question"] as const)(
    "選んだ%sを種類を変えずに送る",
    (kind) => {
      const send = vi.fn(() => true);
      const { result } = renderHook(() =>
        useSharingReactions({
          phase,
          phaseRevision: 3,
          connectionStatus: "open",
          send,
        }),
      );
      act(() => result.current.sendReaction(kind));
      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "reaction:send",
        kind,
        phaseRevision: 3,
      });
    },
  );

  it.each(["like", "clap", "surprised", "insight", "question"] as const)(
    "受信した%sの種類を表示用の状態へ保持する",
    (kind) => {
      const { result } = renderHook(() =>
        useSharingReactions({
          phase,
          phaseRevision: 3,
          connectionStatus: "open",
          send: vi.fn(),
        }),
      );
      act(() => result.current.applyMessage({ ...event, kind }));
      expect(result.current.reactions).toEqual([
        expect.objectContaining({ id: event.id, kind }),
      ]);
    },
  );

  function setup() {
    vi.useFakeTimers();
    const send = vi.fn<(message: ClientMessage) => boolean>(() => true);
    const view = renderHook(
      ({
        revision,
        blocked,
        connectionStatus,
      }: {
        revision: number;
        blocked: boolean;
        connectionStatus: "open" | "closed";
      }) =>
        useSharingReactions({
          phase,
          phaseRevision: revision,
          blocked,
          connectionStatus,
          send,
        }),
      {
        initialProps: { revision: 3, blocked: false, connectionStatus: "open" },
      },
    );
    return { send, ...view };
  }

  it("最初の1回はすぐ送り、間隔の中の連打は1通にまとめて回数を送る", () => {
    const { send, result } = setup();
    act(() => {
      for (let n = 0; n < 4; n++) result.current.sendReaction("like");
    });
    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "reaction:send",
      kind: "like",
      phaseRevision: 3,
    });
    expect(result.current.canSendReaction).toBe(true);
    act(() => vi.advanceTimersByTime(299));
    expect(send).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(1));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith({
      type: "reaction:send",
      kind: "like",
      count: 3,
      phaseRevision: 3,
    });
    act(() => vi.advanceTimersByTime(3_000));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("種類を変えた連打も、押した順に間隔を空けて1通ずつ送る", () => {
    const { send, result } = setup();
    act(() => {
      result.current.sendReaction("like");
      result.current.sendReaction("question");
      result.current.sendReaction("clap");
      result.current.sendReaction("question");
    });
    act(() => vi.advanceTimersByTime(300));
    expect(send).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(300));
    expect(send.mock.calls.map(([message]) => message)).toEqual([
      { type: "reaction:send", kind: "like", phaseRevision: 3 },
      { type: "reaction:send", kind: "question", count: 2, phaseRevision: 3 },
      { type: "reaction:send", kind: "clap", phaseRevision: 3 },
    ]);
  });

  it("どれだけ速く押しても、1通の回数は上限で止める", () => {
    const { send, result } = setup();
    act(() => {
      for (let n = 0; n < 50; n++) result.current.sendReaction("like");
    });
    act(() => vi.advanceTimersByTime(1_000));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ count: 6 }),
    );
  });

  it.each(["工程更新", "操作停止", "切断", "snapshot"] as const)(
    "%sで、まだ送っていない連打を捨てる",
    (interruption) => {
      const { send, result, rerender } = setup();
      act(() => {
        result.current.sendReaction("like");
        result.current.sendReaction("like");
      });
      if (interruption === "snapshot")
        act(() =>
          result.current.applyMessage({
            type: "snapshot",
            phase,
            phaseRevision: 3,
          } as ServerMessage),
        );
      else
        rerender({
          revision: interruption === "工程更新" ? 4 : 3,
          blocked: interruption === "操作停止",
          connectionStatus: interruption === "切断" ? "closed" : "open",
        });
      act(() => vi.advanceTimersByTime(1_000));
      expect(send).toHaveBeenCalledTimes(1);
    },
  );

  it("工程更新後も直前の送信からの間隔を守り、新しい工程の世代で送る", () => {
    const { send, result, rerender } = setup();
    act(() => result.current.sendReaction("like"));
    act(() => vi.advanceTimersByTime(100));
    rerender({ revision: 4, blocked: false, connectionStatus: "open" });
    act(() => result.current.sendReaction("like"));
    expect(send).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(200));
    expect(send).toHaveBeenLastCalledWith({
      type: "reaction:send",
      kind: "like",
      phaseRevision: 4,
    });
  });

  it("画面を離れたら、まとめていた連打を送らない", () => {
    const { send, result, unmount } = setup();
    act(() => {
      result.current.sendReaction("like");
      result.current.sendReaction("like");
    });
    unmount();
    vi.advanceTimersByTime(1_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("受信したいいねを3秒だけ表示し、同じイベントを重複表示しない", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useSharingReactions({
        phase,
        phaseRevision: 3,
        connectionStatus: "open",
        send: vi.fn(),
      }),
    );
    act(() => {
      result.current.applyMessage(event);
      result.current.applyMessage(event);
    });
    expect(result.current.reactions).toHaveLength(1);
    act(() => vi.advanceTimersByTime(2999));
    expect(result.current.reactions).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.reactions).toHaveLength(0);
  });

  it("古い工程の受信は表示せず、切断したら表示と送信を止める", () => {
    const send = vi.fn(() => true);
    const { result, rerender } = renderHook(
      ({ connectionStatus }: { connectionStatus: "open" | "closed" }) =>
        useSharingReactions({
          phase,
          phaseRevision: 3,
          connectionStatus,
          send,
        }),
      { initialProps: { connectionStatus: "open" } },
    );
    act(() => result.current.applyMessage({ ...event, phaseRevision: 2 }));
    expect(result.current.reactions).toHaveLength(0);
    act(() => result.current.applyMessage(event));
    rerender({ connectionStatus: "closed" });
    expect(result.current.reactions).toHaveLength(0);
    act(() => result.current.sendReaction("like"));
    expect(send).not.toHaveBeenCalled();
  });

  it("大量に届いても上限の数で止め、工程更新で古い反応を消す", () => {
    const { result } = renderHook(() =>
      useSharingReactions({
        phase,
        phaseRevision: 3,
        connectionStatus: "open",
        send: vi.fn(),
      }),
    );
    act(() => {
      for (let n = 0; n < 20; n++)
        result.current.applyMessage({
          ...event,
          id: `reaction-${n}`,
        });
    });
    expect(result.current.reactions).toHaveLength(18);
    act(() =>
      result.current.applyMessage({
        type: "phase:updated",
        phase: { kind: "step", phase: 1, step: 3 },
        phaseRevision: 4,
      } as ServerMessage),
    );
    expect(result.current.reactions).toHaveLength(0);
    act(() => result.current.applyMessage(event));
    expect(result.current.reactions).toHaveLength(0);
  });

  it("押した数は、ステップごとに最初の 1 回と帯（2・5 回目）が変わったときだけ数え、誰に向けたかは送らない", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ revision }: { revision: number }) =>
        useSharingReactions({
          phase,
          phaseRevision: revision,
          connectionStatus: "open",
          send: vi.fn(() => true),
        }),
      { initialProps: { revision: 3 } },
    );
    for (let index = 0; index < 7; index += 1)
      act(() => result.current.sendReaction(index === 0 ? "clap" : "like"));
    expect(captureAnalyticsEvent.mock.calls).toEqual([
      ["sharing_reaction_sent", { kind: "clap", presses: "1", phase: "1" }],
      ["sharing_reaction_sent", { kind: "like", presses: "2-4", phase: "1" }],
      [
        "sharing_reaction_sent",
        { kind: "like", presses: "5-plus", phase: "1" },
      ],
    ]);
    // 次の共有（工程の番号が変わる）では数え直す。
    rerender({ revision: 4 });
    act(() => result.current.sendReaction("insight"));
    expect(captureAnalyticsEvent).toHaveBeenLastCalledWith(
      "sharing_reaction_sent",
      { kind: "insight", presses: "1", phase: "1" },
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledTimes(4);
  });
});
