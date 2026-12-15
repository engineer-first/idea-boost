import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SharingState } from "@/contracts/room-protocol";
import {
  buildMembers,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import {
  type UseOwnTurnAlertOptions,
  useOwnTurnAlert,
} from "./use-own-turn-alert";
import { TIMER_ALERT_VISIBLE_MS } from "./use-timer-alert";

const ME = "11111111-1111-4111-8111-111111111111";
const FIRST_TURN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SECOND_TURN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const THIRD_TURN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

// 順番は 自分 → 2 人目 → 3 人目。
const order = buildMembers(3, ME);

const turnOf = (
  index: number,
  revision: string,
  overrides: Partial<SharingState> = {},
): SharingState =>
  buildSharingState({
    order,
    status: "active",
    currentIndex: index,
    results: order.slice(0, index).map(() => "done" as const),
    revision,
    startsAt: 2_000,
    ...overrides,
  });

function render(initial: Partial<UseOwnTurnAlertOptions>) {
  return renderHook(
    (props: Partial<UseOwnTurnAlertOptions>) =>
      useOwnTurnAlert({ sharing: null, currentUserId: ME, ...props }),
    { initialProps: initial },
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("共有で自分の番になった知らせ", () => {
  it("番が自分に回ってきたときに出し、しばらくすると自動で消す", () => {
    const { result, rerender } = render({ sharing: turnOf(1, FIRST_TURN) });
    expect(result.current).toBe(false);

    rerender({ sharing: turnOf(0, SECOND_TURN) });
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(TIMER_ALERT_VISIBLE_MS - 1));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(false);
  });

  it("ステップに入った時点で最初の番が自分でも出す", () => {
    const { result, rerender } = render({
      sharing: buildSharingState({ order, status: "inactive" }),
    });
    expect(result.current).toBe(false);
    rerender({ sharing: turnOf(0, FIRST_TURN) });
    expect(result.current).toBe(true);
  });

  it("ほかの人の番では出さない", () => {
    const { result, rerender } = render({ sharing: turnOf(1, FIRST_TURN) });
    rerender({ sharing: turnOf(2, SECOND_TURN) });
    expect(result.current).toBe(false);
  });

  it("同じ番のうちは、発表の開始や名前の変更で状態が届き直しても出し直さない", () => {
    const { result, rerender } = render({ sharing: turnOf(0, FIRST_TURN) });
    act(() => vi.advanceTimersByTime(TIMER_ALERT_VISIBLE_MS));
    expect(result.current).toBe(false);

    rerender({ sharing: turnOf(0, FIRST_TURN, { startsAt: null }) });
    expect(result.current).toBe(false);
  });

  it("一巡して番が自分に戻ってきたら、もう一度出す", () => {
    const { result, rerender } = render({ sharing: turnOf(0, FIRST_TURN) });
    act(() => vi.advanceTimersByTime(TIMER_ALERT_VISIBLE_MS));
    rerender({ sharing: turnOf(1, SECOND_TURN) });
    expect(result.current).toBe(false);

    rerender({ sharing: turnOf(0, THIRD_TURN, { results: [] }) });
    expect(result.current).toBe(true);
  });

  it("再読み込みや入り直しで同じ番の状態を受け取り直しても、出し直さない", () => {
    const first = render({ sharing: turnOf(0, FIRST_TURN) });
    expect(first.result.current).toBe(true);
    first.unmount();

    const reloaded = render({ sharing: turnOf(0, FIRST_TURN) });
    expect(reloaded.result.current).toBe(false);
  });

  it("順番に自分しかいないときは出さない", () => {
    const { result } = render({
      sharing: turnOf(0, FIRST_TURN, { order: order.slice(0, 1) }),
    });
    expect(result.current).toBe(false);
  });

  it("出している途中で番がほかの人へ移ったら、すぐ消す", () => {
    const { result, rerender } = render({ sharing: turnOf(0, FIRST_TURN) });
    expect(result.current).toBe(true);
    rerender({ sharing: turnOf(1, SECOND_TURN) });
    expect(result.current).toBe(false);
  });

  it("接続が切れている間に番が回ってきたら、つながり直したときに出す", () => {
    const { result, rerender } = render({
      sharing: turnOf(1, FIRST_TURN),
      active: false,
    });
    rerender({ sharing: turnOf(0, SECOND_TURN), active: false });
    expect(result.current).toBe(false);

    rerender({ sharing: turnOf(0, SECOND_TURN), active: true });
    expect(result.current).toBe(true);
  });

  it("端末に記録を残せなくても、番が回ってきたら出す", () => {
    const getItem = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    const { result } = render({ sharing: turnOf(0, FIRST_TURN) });
    expect(result.current).toBe(true);
    getItem.mockRestore();
    setItem.mockRestore();
  });
});
