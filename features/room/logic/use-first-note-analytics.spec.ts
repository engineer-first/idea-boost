// 参加者がそのルームで初めて自分の付箋を出したとき、盤面とステップの種類だけを 1 回送る。
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomPhase } from "@/contracts/phase";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { useFirstNoteAnalytics } from "./use-first-note-analytics";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(captureAnalyticsEvent).mockClear();
  window.localStorage.clear();
});

const roomId = "60000000-0000-4000-8000-000000000001";
const write: RoomPhase = { kind: "step", phase: 1, step: 1 };

type Props = {
  roomId: string;
  phase: RoomPhase;
  receipt: { operationId: string; noteId: string } | null;
};

function setup(initial: Props) {
  return renderHook((props: Props) => useFirstNoteAnalytics(props), {
    initialProps: initial,
  });
}

describe("useFirstNoteAnalytics", () => {
  it("流れに沿う盤面で初めて付箋を出したら、盤面とステップの種類を 1 回だけ送る", () => {
    const hook = setup({ roomId, phase: write, receipt: null });
    expect(captureAnalyticsEvent).not.toHaveBeenCalled();
    hook.rerender({
      roomId,
      phase: write,
      receipt: { operationId: "op-1", noteId: "n-1" },
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("note_first_added", {
      board: "step",
      kind: "write",
      phase: "1",
      step: "1",
    });
    hook.rerender({
      roomId,
      phase: write,
      receipt: { operationId: "op-2", noteId: "n-2" },
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledTimes(1);
  });

  it("フリーボードは free として送り、付箋の本文やルーム ID は送らない", () => {
    const hook = setup({ roomId, phase: { kind: "free" }, receipt: null });
    hook.rerender({
      roomId,
      phase: { kind: "free" },
      receipt: { operationId: "op-1", noteId: "n-1" },
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("note_first_added", {
      board: "free",
      kind: "free",
    });
    expect(
      JSON.stringify(vi.mocked(captureAnalyticsEvent).mock.calls),
    ).not.toContain(roomId);
  });

  it("同じ端末で同じルームに入り直しても、2 度は数えない。別のルームでは数える", () => {
    const first = setup({ roomId, phase: write, receipt: null });
    first.rerender({
      roomId,
      phase: write,
      receipt: { operationId: "op-1", noteId: "n-1" },
    });
    first.unmount();
    const again = setup({ roomId, phase: write, receipt: null });
    again.rerender({
      roomId,
      phase: write,
      receipt: { operationId: "op-3", noteId: "n-3" },
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledTimes(1);

    const other = "60000000-0000-4000-8000-000000000002";
    const next = setup({ roomId: other, phase: write, receipt: null });
    next.rerender({
      roomId: other,
      phase: write,
      receipt: { operationId: "op-4", noteId: "n-4" },
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledTimes(2);
  });
});
