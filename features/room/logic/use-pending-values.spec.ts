import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PENDING_VALUE_TTL_MS, usePendingValues } from "./use-pending-values";

type Point = { x: number; y: number };
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

function setup(initial: Record<string, Point>) {
  return renderHook(
    (props: { current: Record<string, Point> }) =>
      usePendingValues(
        new Map(Object.entries(props.current)) as ReadonlyMap<string, Point>,
        samePoint,
      ),
    { initialProps: { current: initial } },
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("usePendingValues", () => {
  it("送った値を、届くまで板の値の代わりに返す（離した直後に元の位置へ戻らない）", () => {
    const hook = setup({ a: { x: 0, y: 0 } });
    act(() => hook.result.current.hold([["a", { x: 40, y: 10 }]]));
    expect(hook.result.current.shownOf("a", { x: 0, y: 0 })).toEqual({
      x: 40,
      y: 10,
    });
    // 届いたら、板の値を返す。
    hook.rerender({ current: { a: { x: 40, y: 10 } } });
    expect(hook.result.current.shownOf("a", { x: 40, y: 10 })).toEqual({
      x: 40,
      y: 10,
    });
  });

  it("届いた後に元の値へ戻されたら（取り消し等）、送った値で上書きしない", () => {
    const hook = setup({ a: { x: 0, y: 0 } });
    act(() => hook.result.current.hold([["a", { x: 40, y: 10 }]]));
    hook.rerender({ current: { a: { x: 40, y: 10 } } });
    hook.rerender({ current: { a: { x: 0, y: 0 } } });
    expect(hook.result.current.shownOf("a", { x: 0, y: 0 })).toEqual({
      x: 0,
      y: 0,
    });
  });

  it("ほかの人が先に別の値にしたら、板の値を返す", () => {
    const hook = setup({ a: { x: 0, y: 0 } });
    act(() => hook.result.current.hold([["a", { x: 40, y: 10 }]]));
    hook.rerender({ current: { a: { x: 99, y: 99 } } });
    expect(hook.result.current.shownOf("a", { x: 99, y: 99 })).toEqual({
      x: 99,
      y: 99,
    });
  });

  it("届かなければ、しばらくして板の値に戻す", () => {
    const hook = setup({ a: { x: 0, y: 0 } });
    act(() => hook.result.current.hold([["a", { x: 40, y: 10 }]]));
    act(() => vi.advanceTimersByTime(PENDING_VALUE_TTL_MS));
    expect(hook.result.current.shownOf("a", { x: 0, y: 0 })).toEqual({
      x: 0,
      y: 0,
    });
  });

  it("板にまだ値の無い物も、送った値を届くまで返す", () => {
    const hook = setup({});
    act(() => hook.result.current.hold([["a", { x: 40, y: 10 }]]));
    expect(hook.result.current.shownOf("a", undefined)).toEqual({
      x: 40,
      y: 10,
    });
    hook.rerender({ current: { a: { x: 40, y: 10 } } });
    expect(hook.result.current.shownOf("a", { x: 40, y: 10 })).toEqual({
      x: 40,
      y: 10,
    });
  });

  it("同じ値を間に挟んで続けて送っても、途中の返事で手放さない（右・左・右）", () => {
    const hook = setup({ a: { x: 0, y: 0 } });
    act(() => hook.result.current.hold([["a", { x: 1, y: 0 }]]));
    act(() => hook.result.current.hold([["a", { x: 0, y: 0 }]]));
    act(() => hook.result.current.hold([["a", { x: 1, y: 0 }]]));
    hook.rerender({ current: { a: { x: 1, y: 0 } } });
    hook.rerender({ current: { a: { x: 0, y: 0 } } });
    expect(hook.result.current.shownOf("a", { x: 0, y: 0 })).toEqual({
      x: 1,
      y: 0,
    });
    hook.rerender({ current: { a: { x: 1, y: 0 } } });
    expect(hook.result.current.pending.size).toBe(0);
  });

  it("続けて送ったときは、後の値を最初の送る前の値から届くまで返す", () => {
    const hook = setup({ a: { x: 0, y: 0 } });
    act(() => hook.result.current.hold([["a", { x: 40, y: 10 }]]));
    act(() => hook.result.current.hold([["a", { x: 80, y: 20 }]]));
    expect(hook.result.current.shownOf("a", { x: 0, y: 0 })).toEqual({
      x: 80,
      y: 20,
    });
    // 先に送った値が届いても、後の値が届くまで途中の位置へ戻らない。
    hook.rerender({ current: { a: { x: 40, y: 10 } } });
    expect(hook.result.current.shownOf("a", { x: 40, y: 10 })).toEqual({
      x: 80,
      y: 20,
    });
    hook.rerender({ current: { a: { x: 80, y: 20 } } });
    expect(hook.result.current.shownOf("a", { x: 80, y: 20 })).toEqual({
      x: 80,
      y: 20,
    });
  });
});
