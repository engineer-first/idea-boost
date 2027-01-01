import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FREE_BOARD_OFFER_SETTLE_MS,
  FREE_BOARD_TIMER_OFFER_IDLE_MS,
  FREE_BOARD_VOTE_OFFER_NOTES,
  type FreeBoardToolOfferInput,
  nextFreeBoardToolOffer,
  useFreeBoardToolOffer,
} from "./free-board-tool-offer";

const base: FreeBoardToolOfferInput = {
  active: true,
  noteCount: 0,
  busy: false,
  timerIdle: true,
  idleMs: 0,
  offered: new Set(),
};

describe("nextFreeBoardToolOffer", () => {
  it("盤面が空なら、付箋を書くことを差し出す", () => {
    expect(nextFreeBoardToolOffer(base)).toBe("write");
  });

  it("案が 8 枚出たら、投票を差し出す。7 枚では出さない", () => {
    expect(nextFreeBoardToolOffer({ ...base, noteCount: 8 })).toBe("vote");
    expect(nextFreeBoardToolOffer({ ...base, noteCount: 7 })).toBeNull();
  });

  it("書く手が 2 分止まったら（迷ったら）、タイマーを差し出す。タイマーを計っている間は出さない", () => {
    const stalled = {
      ...base,
      noteCount: 3,
      idleMs: FREE_BOARD_TIMER_OFFER_IDLE_MS,
    };
    expect(nextFreeBoardToolOffer(stalled)).toBe("timer");
    expect(nextFreeBoardToolOffer({ ...stalled, idleMs: 60_000 })).toBeNull();
    expect(nextFreeBoardToolOffer({ ...stalled, timerIdle: false })).toBeNull();
  });

  it("一度差し出した道具は、もう差し出さない", () => {
    expect(
      nextFreeBoardToolOffer({ ...base, offered: new Set(["write"]) }),
    ).toBeNull();
  });

  it("投票中・決定中・決めた後と、つながっていない間は何も差し出さない", () => {
    expect(nextFreeBoardToolOffer({ ...base, busy: true })).toBeNull();
    expect(nextFreeBoardToolOffer({ ...base, active: false })).toBeNull();
  });
});

describe("useFreeBoardToolOffer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  const props = {
    active: true,
    noteCount: 0,
    busy: false,
    timerIdle: true,
  };

  it("盤面の様子が少し落ち着いてから差し出し、閉じたら同じ道具は二度と出さない", () => {
    const { result, rerender } = renderHook(
      (input: typeof props) => useFreeBoardToolOffer(input),
      { initialProps: props },
    );
    expect(result.current.offer).toBeNull();
    act(() => vi.advanceTimersByTime(FREE_BOARD_OFFER_SETTLE_MS));
    expect(result.current.offer).toBe("write");

    act(() => result.current.close());
    expect(result.current.offer).toBeNull();
    rerender({ ...props, noteCount: 1 });
    rerender({ ...props, noteCount: 0 });
    act(() => vi.advanceTimersByTime(FREE_BOARD_OFFER_SETTLE_MS));
    expect(result.current.offer).toBeNull();
  });

  it("差し出している間に様子が変われば引っ込め、その道具はもう出さない", () => {
    const { result, rerender } = renderHook(
      (input: typeof props) => useFreeBoardToolOffer(input),
      { initialProps: props },
    );
    act(() => vi.advanceTimersByTime(FREE_BOARD_OFFER_SETTLE_MS));
    expect(result.current.offer).toBe("write");
    rerender({ ...props, noteCount: 1 });
    expect(result.current.offer).toBeNull();
    rerender({ ...props, noteCount: 0 });
    act(() => vi.advanceTimersByTime(FREE_BOARD_OFFER_SETTLE_MS));
    expect(result.current.offer).toBeNull();
  });

  it("付箋が増えないまま 2 分たつと、タイマーを差し出す", () => {
    const { result } = renderHook(
      (input: typeof props) => useFreeBoardToolOffer(input),
      { initialProps: { ...props, noteCount: 2 } },
    );
    act(() => vi.advanceTimersByTime(FREE_BOARD_TIMER_OFFER_IDLE_MS - 1_000));
    expect(result.current.offer).toBeNull();
    act(() => vi.advanceTimersByTime(1_000));
    act(() => vi.advanceTimersByTime(FREE_BOARD_OFFER_SETTLE_MS));
    expect(result.current.offer).toBe("timer");
  });

  it("タイマーと投票は、押すたびに新しい合図を出して右上の欄を開き、差し出すのをやめる", () => {
    const { result } = renderHook(
      (input: typeof props) => useFreeBoardToolOffer(input),
      { initialProps: { ...props, noteCount: FREE_BOARD_VOTE_OFFER_NOTES } },
    );
    act(() => vi.advanceTimersByTime(FREE_BOARD_OFFER_SETTLE_MS));
    expect(result.current.offer).toBe("vote");
    expect(result.current.request).toBeNull();

    act(() => result.current.take("vote"));
    expect(result.current.offer).toBeNull();
    expect(result.current.request).toEqual({ tool: "vote", key: 1 });
    act(() => result.current.take("timer"));
    expect(result.current.request).toEqual({ tool: "timer", key: 2 });
  });

  it("「書く」は右上の欄を開かず、書く欄にフォーカスを入れる", () => {
    document.body.innerHTML =
      '<div data-testid="free-board-composer"><textarea></textarea></div>';
    const { result } = renderHook(
      (input: typeof props) => useFreeBoardToolOffer(input),
      { initialProps: props },
    );
    act(() => result.current.take("write"));
    expect(document.activeElement).toBe(document.querySelector("textarea"));
    expect(result.current.request).toBeNull();
  });
});
