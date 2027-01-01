import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClientMessage } from "@/contracts/room-protocol";
import { useMemberRemoval } from "./use-member-removal";

const TARGET = "22222222-2222-4222-8222-222222222222";
const HOST = "11111111-1111-4111-8111-111111111111";
const SEAT = "33333333-3333-4333-8333-333333333333";
const OTHER_SEAT = "44444444-4444-4444-8444-444444444444";
function setup(
  overrides: Partial<Parameters<typeof useMemberRemoval>[0]> = {},
) {
  const send = vi.fn((_message: ClientMessage) => true);
  const props = {
    currentUserId: HOST,

    connected: true,
    blocked: false,
    members: [{ userId: TARGET, name: "Hana Sato", color: "blue" as const }],
    aiSeats: [{ seatId: SEAT }, { seatId: OTHER_SEAT }],
    send,
    ...overrides,
  };
  return {
    ...renderHook((options) => useMemberRemoval(options), {
      initialProps: props,
    }),
    props,
    send,
  };
}
afterEach(() => vi.useRealTimers());
describe("参加者の退出操作", () => {
  it("参加者は接続中の他の在籍者を除外できる", () => {
    const { result, send } = setup({});
    act(() => result.current.request(TARGET));
    expect(result.current.open).toBe(true);
    act(() => result.current.onConfirm());
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: "member:remove", targetUserId: TARGET }),
    );
    expect(send.mock.calls[0][0]).not.toHaveProperty("expectedHostRevision");
  });
  it.each([{ connected: false }, { blocked: true }])(
    "権限・接続が揃わなければ確認を開かない %o",
    (state) => {
      const { result, send } = setup(state);
      act(() => result.current.request(TARGET));
      expect(result.current.open).toBe(false);
      expect(send).not.toHaveBeenCalled();
    },
  );
  it("自己と存在しない対象を選択しない", () => {
    const { result } = setup();
    act(() => result.current.request(HOST));
    expect(result.current.open).toBe(false);
    act(() => result.current.request("absent"));
    expect(result.current.open).toBe(false);
  });
  it("確認後のみ送信し、二重送信と無関係の応答を抑止、拒否後は再試行できる", () => {
    const { result, send } = setup();
    act(() => result.current.request(TARGET));
    expect(send).not.toHaveBeenCalled();
    act(() => {
      result.current.onConfirm();
      result.current.onConfirm();
    });
    expect(send).toHaveBeenCalledOnce();
    expect(result.current.pending).toBe(true);
    const op = send.mock.calls[0][0] as Extract<
      ClientMessage,
      { type: "member:remove" }
    >;
    act(() =>
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "別操作",
        operationId: crypto.randomUUID(),
      }),
    );
    expect(result.current.pending).toBe(true);
    act(() =>
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "退出できません",
        operationId: op.operationId,
      }),
    );
    expect(result.current.error).toBe("退出できません");
    act(() => result.current.onConfirm());
    expect(send).toHaveBeenCalledTimes(2);
    const retry = send.mock.calls[1][0] as Extract<
      ClientMessage,
      { type: "member:remove" }
    >;
    act(() =>
      result.current.applyMessage({
        type: "member:removed",
        targetUserId: TARGET,
        operationId: op.operationId,
      }),
    );
    expect(result.current.pending).toBe(true);
    act(() =>
      result.current.applyMessage({
        type: "member:removed",
        targetUserId: TARGET,
        operationId: retry.operationId,
      }),
    );
    expect(result.current.open).toBe(false);
    expect(result.current.pending).toBe(false);
  });
  it("除外の実行中と閉じる途中は、外した参加者を対象として保ち退出済みと扱わない", () => {
    const { result, rerender, props, send } = setup();
    act(() => result.current.request(TARGET));
    act(() => result.current.onConfirm());
    const op = send.mock.calls[0][0] as Extract<
      ClientMessage,
      { type: "member:remove" }
    >;
    // サーバーは member:removed より先に member_left と在籍一覧の更新を配信する。
    rerender({ ...props, members: [] });
    expect(result.current.target?.userId).toBe(TARGET);
    act(() =>
      result.current.applyMessage({ type: "member_left", userId: TARGET }),
    );
    act(() =>
      result.current.applyMessage({
        type: "member:removed",
        targetUserId: TARGET,
        operationId: op.operationId,
      }),
    );
    expect(result.current.open).toBe(false);
    expect(result.current.target?.userId).toBe(TARGET);
  });
  it("AI の席も同じ確認から外し、閉じる途中も選んだ席を示す", () => {
    const { result, rerender, props, send } = setup();
    act(() => result.current.request(OTHER_SEAT));
    expect(result.current.target).toEqual({
      userId: OTHER_SEAT,
      aiSeat: { index: 1, count: 2 },
    });
    act(() => result.current.onConfirm());
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: "member:remove",
        targetUserId: OTHER_SEAT,
      }),
    );
    const op = send.mock.calls[0][0] as Extract<
      ClientMessage,
      { type: "member:remove" }
    >;
    rerender({ ...props, aiSeats: [{ seatId: SEAT }] });
    expect(result.current.target).toMatchObject({ userId: OTHER_SEAT });
    act(() =>
      result.current.applyMessage({
        type: "member:removed",
        targetUserId: OTHER_SEAT,
        operationId: op.operationId,
      }),
    );
    expect(result.current.open).toBe(false);
  });
  it("確認中に、選んだ AI の席だけが外れたら確認を閉じる", () => {
    const { result } = setup();
    act(() => result.current.request(SEAT));
    act(() =>
      result.current.applyMessage({
        type: "ai-seat:left",
        seatId: OTHER_SEAT,
      }),
    );
    expect(result.current.open).toBe(true);
    act(() =>
      result.current.applyMessage({ type: "ai-seat:left", seatId: SEAT }),
    );
    expect(result.current.open).toBe(false);
  });
  it("確認中に対象が他の操作で退出したら対象なしにする", () => {
    const { result, rerender, props } = setup();
    act(() => result.current.request(TARGET));
    rerender({ ...props, members: [] });
    expect(result.current.open).toBe(true);
    expect(result.current.target).toBeNull();
  });
  it("切断・timeout・送信失敗で再試行可能にする", () => {
    vi.useFakeTimers();
    const { result, rerender, props } = setup();
    act(() => result.current.request(TARGET));
    act(() => result.current.onConfirm());
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.error).toContain("結果を確認できません");
    act(() => result.current.onConfirm());
    rerender({ ...props, connected: false });
    expect(result.current.pending).toBe(false);
    expect(result.current.error).toContain("接続が切れました");
    rerender({ ...props, send: () => false });
    act(() => result.current.onConfirm());
    expect(result.current.error).toContain("送信できません");
  });
});
