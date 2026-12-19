import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DECISION_SMILE_MS, useDecisionSmile } from "./use-decision-smile";

type Props = { phaseKey: string; decidedNoteId: string | null };
const setup = (initialProps: Props) =>
  renderHook((props: Props) => useDecisionSmile(props), { initialProps });

describe("決まった瞬間のにっこり", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("決まった瞬間だけにっこりし、少しすると戻る", () => {
    const { result, rerender } = setup({
      phaseKey: "1-5",
      decidedNoteId: null,
    });
    expect(result.current).toBe(false);
    rerender({ phaseKey: "1-5", decidedNoteId: "a" });
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(DECISION_SMILE_MS));
    expect(result.current).toBe(false);
  });

  it("入ったときに決まっていた決定では、にっこりしない", () => {
    expect(setup({ phaseKey: "1-5", decidedNoteId: "a" }).result.current).toBe(
      false,
    );
  });

  it("ステップを移って前の決定が見えただけでは、にっこりしない", () => {
    const { result, rerender } = setup({
      phaseKey: "2-1",
      decidedNoteId: null,
    });
    rerender({ phaseKey: "1-5", decidedNoteId: "a" });
    expect(result.current).toBe(false);
  });

  it("取り消すとすぐ戻り、決め直すとまたにっこりする", () => {
    const { result, rerender } = setup({
      phaseKey: "1-5",
      decidedNoteId: null,
    });
    rerender({ phaseKey: "1-5", decidedNoteId: "a" });
    rerender({ phaseKey: "1-5", decidedNoteId: null });
    expect(result.current).toBe(false);
    rerender({ phaseKey: "1-5", decidedNoteId: "b" });
    expect(result.current).toBe(true);
  });
});
