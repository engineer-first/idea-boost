import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DemoAction } from "./demo-step";
import { useSoloDemoTurn } from "./use-solo-demo-turn";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

type Props = {
  ownTurn: boolean;
  action: DemoAction | null;
  disabled: boolean;
  phaseRevision: number;
  votes: number;
};
function setup(initialProps: Partial<Props> = {}) {
  const onFill = vi.fn();
  const base: Props = {
    ownTurn: true,
    action: "fill",
    disabled: false,
    phaseRevision: 1,
    votes: 0,
    ...initialProps,
  };
  const hook = renderHook(
    (props: Props) => useSoloDemoTurn({ ...props, solo: true, onFill }),
    { initialProps: base },
  );
  return { ...hook, onFill, base };
}
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));

it("何も触らなければ、6 秒で見本を 1 回だけ入れる", () => {
  const { result, onFill } = setup();
  expect(result.current.ownTurn).toBe(true);
  tick(5_900);
  expect(onFill).not.toHaveBeenCalled();
  tick(200);
  expect(onFill).toHaveBeenCalledOnce();
});

it("盤面を触ったら、そこから 8 秒待つ", () => {
  const { result, onFill } = setup();
  tick(5_000);
  act(() => result.current.touch("board"));
  tick(7_900);
  expect(onFill).not.toHaveBeenCalled();
  tick(200);
  expect(onFill).toHaveBeenCalledOnce();
});

it("シールだけ選んで止まったら、付箋を押すまで待つ。それでも 20 秒で見本を入れる", () => {
  const { result, onFill } = setup();
  tick(3_000);
  act(() => result.current.touch("tool"));
  tick(10_000);
  // 盤面を触っても、シールを選んだ時の待ちは縮めない。
  act(() => result.current.touch("board"));
  tick(9_900);
  expect(onFill).not.toHaveBeenCalled();
  tick(200);
  expect(onFill).toHaveBeenCalledOnce();
});

it("残りの票は、最後に自分が貼ってから 2 秒後に入れる", () => {
  const { result, rerender, onFill, base } = setup();
  tick(3_000);
  act(() => result.current.touch("board"));
  rerender({ ...base, votes: 1 });
  tick(1_500);
  act(() => result.current.touch("board"));
  rerender({ ...base, votes: 2 });
  tick(1_900);
  expect(onFill).not.toHaveBeenCalled();
  tick(200);
  expect(onFill).toHaveBeenCalledOnce();
});

it("自分の票を使い切っても、ほかの人の票は見本で入れる", () => {
  const { result, rerender, onFill, base } = setup({ votes: 3 });
  rerender({ ...base, action: "next", votes: 4 });
  expect(result.current.ownTurn).toBe(false);
  tick(2_100);
  expect(onFill).toHaveBeenCalledOnce();
  tick(30_000);
  expect(onFill).toHaveBeenCalledOnce();
});

it("迷ってから自分で決めたら、見本は決めない。取り消しても入れ直さない", () => {
  const { result, rerender, onFill, base } = setup();
  tick(5_000);
  act(() => result.current.touch("board"));
  tick(6_000);
  rerender({ ...base, action: "publish" });
  tick(30_000);
  rerender(base);
  expect(result.current).toMatchObject({ filling: false, ownTurn: false });
  tick(30_000);
  expect(onFill).not.toHaveBeenCalled();
});

it("入れた見本を取り消した後は、触っても入れ直さない", () => {
  const { result, rerender, onFill, base } = setup();
  tick(6_100);
  rerender({ ...base, action: "next", votes: 4 });
  rerender(base);
  act(() => result.current.touch("board"));
  tick(30_000);
  expect(onFill).toHaveBeenCalledOnce();
});

it("予告中・切断中は数えず、押せるようになってから待つ", () => {
  const { rerender, onFill, base } = setup({ disabled: true });
  tick(30_000);
  expect(onFill).not.toHaveBeenCalled();
  rerender({ ...base, disabled: false });
  tick(5_900);
  expect(onFill).not.toHaveBeenCalled();
  tick(200);
  expect(onFill).toHaveBeenCalledOnce();
});

it("次のステップでは、触った時の待ちを持ち越さない", () => {
  const { result, rerender, onFill, base } = setup();
  act(() => result.current.touch("tool"));
  rerender({ ...base, phaseRevision: 2 });
  tick(6_100);
  expect(onFill).toHaveBeenCalledOnce();
});

it("自分の番でないステップは、今までどおりすぐ見本を入れる", () => {
  const { result, onFill } = setup({ ownTurn: false });
  expect(result.current).toMatchObject({ filling: true, ownTurn: false });
  tick(900);
  expect(onFill).toHaveBeenCalledOnce();
});

it("ルームの状態が届く前に数え始めず、届いてから自分の番を待つ", () => {
  const { result, rerender, onFill, base } = setup({ action: null });
  tick(30_000);
  rerender({ ...base, action: "fill" });
  expect(result.current.ownTurn).toBe(true);
  tick(5_900);
  expect(onFill).not.toHaveBeenCalled();
  tick(200);
  expect(onFill).toHaveBeenCalledOnce();
});

it("マウスを動かしただけでは、票を貼った後の 2 秒を延ばさない", () => {
  const { result, rerender, onFill, base } = setup();
  act(() => result.current.touch("move"));
  tick(7_000);
  expect(onFill).not.toHaveBeenCalled();
  rerender({ ...base, votes: 1 });
  tick(1_000);
  act(() => result.current.touch("move"));
  tick(1_100);
  expect(onFill).toHaveBeenCalledOnce();
});
