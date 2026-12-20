import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DemoAction } from "./demo-step";
import { SOLO_FILL_DELAY_MS, useSoloDemoFill } from "./use-solo-demo";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

type Props = {
  solo: boolean;
  action: DemoAction | null;
  disabled: boolean;
  phaseRevision: number;
};
function setup(initialProps: Partial<Props> = {}) {
  const onFill = vi.fn();
  const base: Props = {
    solo: true,
    action: "fill",
    disabled: false,
    phaseRevision: 1,
    ...initialProps,
  };
  const hook = renderHook(
    (props: Props) => useSoloDemoFill({ ...props, onFill }),
    {
      initialProps: base,
    },
  );
  return { ...hook, onFill, base };
}
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));

it("ステップに入ると、押さなくても見本が 1 回だけ入る", () => {
  const { result, rerender, onFill, base } = setup();
  expect(result.current).toBe(true);
  expect(onFill).not.toHaveBeenCalled();
  tick(SOLO_FILL_DELAY_MS);
  expect(onFill).toHaveBeenCalledOnce();
  rerender({ ...base, action: "next" });
  expect(result.current).toBe(false);
  rerender({ ...base, phaseRevision: 2 });
  tick(SOLO_FILL_DELAY_MS);
  expect(onFill).toHaveBeenCalledTimes(2);
});

it("入った見本を取り消したら、勝手に入れ直さず「見本を入れる」に戻す", () => {
  const { result, rerender, onFill, base } = setup();
  tick(SOLO_FILL_DELAY_MS);
  rerender({ ...base, action: "next" });
  rerender(base);
  expect(result.current).toBe(false);
  tick(10_000);
  expect(onFill).toHaveBeenCalledOnce();
});

it("見本が届かないままなら、待たせ続けず押せるように戻す", () => {
  const { result, onFill } = setup();
  tick(10_000);
  expect(onFill).toHaveBeenCalledOnce();
  expect(result.current).toBe(false);
});

it("予告中・切断中は入れず、展示のデモでは自動で入れない", () => {
  const blocked = setup({ disabled: true });
  tick(10_000);
  expect(blocked.onFill).not.toHaveBeenCalled();
  const booth = setup({ solo: false });
  tick(10_000);
  expect(booth.onFill).not.toHaveBeenCalled();
  expect(booth.result.current).toBe(false);
});

it.each([
  ["再読み込みした後", 1],
  ["前のステップへ戻った後", 2],
])("%sに見本を取り消しても、勝手に入れ直さない", (_name, phaseRevision) => {
  const { result, rerender, onFill, base } = setup({ action: "next" });
  rerender({ ...base, action: "next", phaseRevision });
  rerender({ ...base, action: "fill", phaseRevision });
  expect(result.current).toBe(false);
  tick(10_000);
  expect(onFill).not.toHaveBeenCalled();
});
