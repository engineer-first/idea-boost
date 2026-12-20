import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LandingReplay } from "./landing-replay";

const animation = { cancel: vi.fn(), play: vi.fn() };
let show: (visible: boolean) => void;
let reduced = false;

beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: !reduced && query.includes("no-preference"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        show = (visible) => callback([{ isIntersecting: visible }]);
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function setup() {
  render(
    <LandingReplay periodMs={1000} data-testid="replay">
      実演
    </LandingReplay>,
  );
  screen.getByTestId("replay").getAnimations = () =>
    [animation] as unknown as Animation[];
}

describe("LandingReplay", () => {
  it("見えている間は、1 周ごとに中の動きを最初から流し直す", () => {
    setup();
    act(() => show(true));
    expect(animation.play).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2100));
    expect(animation.play).toHaveBeenCalledTimes(2);
  });

  it("画面から外れている間は流し直さず、戻ったら最初から始める", () => {
    setup();
    act(() => show(true));
    act(() => show(false));
    act(() => vi.advanceTimersByTime(5000));
    expect(animation.play).not.toHaveBeenCalled();
    act(() => show(true));
    expect(animation.play).toHaveBeenCalledTimes(1);
  });

  it("動きを減らす設定では流し直さない", () => {
    reduced = true;
    setup();
    act(() => vi.advanceTimersByTime(5000));
    expect(animation.play).not.toHaveBeenCalled();
  });
});
