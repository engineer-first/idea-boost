import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomPhase } from "@/contracts/phase";
import {
  getPhaseTransition,
  PHASE_TRANSITION_MS,
  REDUCED_PHASE_TRANSITION_MS,
  usePhaseTransition,
} from "./use-phase-transition";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

const step = (phase: 1 | 2 | 3, stepNumber: number): RoomPhase =>
  ({ kind: "step", phase, step: stepNumber }) as RoomPhase;

describe("getPhaseTransition", () => {
  it("課題から問い、問いからアイデアへ進んだときだけ盤面を移る", () => {
    expect(getPhaseTransition(step(1, 5), step(2, 1))).toEqual({
      from: 1,
      to: 2,
    });
    expect(getPhaseTransition(step(2, 4), step(3, 1))).toEqual({
      from: 2,
      to: 3,
    });
    // 外したステップを飛ばして、フェーズの途中から入っても盤面を移る。
    expect(getPhaseTransition(step(1, 4), step(2, 2))).toEqual({
      from: 1,
      to: 2,
    });
  });

  it("同じフェーズの中の切り替え・戻す操作・初めの表示では移らない", () => {
    expect(getPhaseTransition(step(1, 4), step(1, 5))).toBeNull();
    expect(getPhaseTransition(step(2, 1), step(1, 5))).toBeNull();
    expect(getPhaseTransition(null, step(2, 1))).toBeNull();
    expect(getPhaseTransition({ kind: "lobby" }, step(1, 1))).toBeNull();
    expect(getPhaseTransition({ kind: "free" }, step(3, 4))).toBeNull();
  });
});

describe("usePhaseTransition", () => {
  let reduced = false;
  beforeEach(() => {
    vi.useFakeTimers();
    reduced = false;
    captureAnalyticsEvent.mockClear();
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("prefers-reduced-motion") && reduced,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
  });

  function setup(initial: RoomPhase, live = true) {
    return renderHook(({ phase, live }) => usePhaseTransition(phase, live), {
      initialProps: { phase: initial, live },
    });
  }

  it("再読み込み・途中参加で開いた盤面では動かない", () => {
    const { result } = setup(step(2, 1));
    expect(result.current).toBeNull();
  });

  it("フェーズが進んだら動きを出し、決めた長さで消える", () => {
    const { result, rerender } = setup(step(1, 5));
    rerender({ live: true, phase: step(2, 1) });
    expect(result.current).toMatchObject({ from: 1, to: 2, reduced: false });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("room_phase_entered", {
      phase: "hmw",
      motion: "full",
    });
    act(() => vi.advanceTimersByTime(PHASE_TRANSITION_MS - 1));
    expect(result.current).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBeNull();
  });

  it("視差効果を減らす設定では短いフェードにする", () => {
    reduced = true;
    const { result, rerender } = setup(step(2, 4));
    rerender({ live: true, phase: step(3, 1) });
    expect(result.current).toMatchObject({ from: 2, to: 3, reduced: true });
    act(() => vi.advanceTimersByTime(REDUCED_PHASE_TRANSITION_MS));
    expect(result.current).toBeNull();
  });

  it("タブが裏にあるときは動かさず、動きの途中で裏に回ったら消す", () => {
    const { result, rerender } = setup(step(1, 5));
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    rerender({ live: true, phase: step(2, 1) });
    expect(result.current).toBeNull();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("room_phase_entered", {
      phase: "hmw",
      motion: "skipped",
    });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    rerender({ live: true, phase: step(3, 1) });
    expect(result.current).not.toBeNull();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBeNull();
  });

  it("切断の間に進んだフェーズは、つなぎ直して届いても動かない", () => {
    const { result, rerender } = setup(step(1, 5));
    rerender({ live: false, phase: step(1, 5) });
    rerender({ live: true, phase: step(2, 1) });
    expect(result.current).toBeNull();
    // つながっている間に進んだ次の変わり目では動く。
    rerender({ live: true, phase: step(3, 1) });
    expect(result.current).toMatchObject({ from: 2, to: 3 });
  });

  it("同じフェーズのステップの切り替えでは動かない", () => {
    const { result, rerender } = setup(step(1, 4));
    rerender({ live: true, phase: step(1, 5) });
    expect(result.current).toBeNull();
    expect(captureAnalyticsEvent).not.toHaveBeenCalled();
  });
});
